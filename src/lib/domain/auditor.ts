import {
  TARGET_PROFILES,
  type TargetFieldSpec,
} from "@/lib/domain/mapper";
import {
  analyzeDateColumn,
  normalizeCountryCode,
  normalizeDateValue,
  normalizePhoneE164,
  normalizeVatKey,
  repairMojibakeAndWhitespace,
} from "@/lib/domain/repairs";
import type {
  AuditedRow,
  AuditSummary,
  CutoverPolicy,
  EntityAuditReport,
  EntityKind,
  QuarantineCode,
  QuarantineIssue,
  RepairDiff,
  RepairStatus,
  StagedDataset,
  TargetProfileId,
} from "@/lib/storage/types";

export interface RunAuditInput {
  datasets: Record<EntityKind, StagedDataset>;
  targetProfile: TargetProfileId;
  policy: CutoverPolicy;
  priorRepairs?: RepairDiff[];
  priorIssues?: QuarantineIssue[];
}

function buildMappedRecord(
  rawRow: Record<string, string>,
  dataset: StagedDataset
): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const mapping of dataset.mappings) {
    if (!mapping.targetField) continue;
    mapped[mapping.targetField] = rawRow[mapping.sourceHeader] ?? "";
  }
  return mapped;
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

function parseNumericAmount(value: string): number | null {
  const cleaned = value.replace(/[\s€$£]/g, "").trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // European grouping: 48.500,50 -> 48500.50
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // US grouping: 48,500.50 -> 48500.50
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    // Single or multiple commas without dots: treat 1-2 trailing digits as decimal separator
    if (/,\d{1,2}$/.test(cleaned) && cleaned.indexOf(",") === lastComma) {
      normalized = cleaned.replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function parseComparableTimestamp(raw?: string): number {
  if (!raw) return -1;
  const trimmed = raw.trim();
  if (!trimmed) return -1;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? -1 : parsed;
}

export function runSixPassAudit(input: RunAuditInput): AuditSummary {
  const profile = TARGET_PROFILES[input.targetProfile];
  const priorRepairStatus = new Map<string, RepairStatus>();
  for (const r of input.priorRepairs ?? []) {
    priorRepairStatus.set(
      `${r.entity}:${r.rowIndex}:${r.field}:${r.before}=>${r.after}`,
      r.status
    );
  }

  const priorResolvedMap = new Map<string, { resolved: boolean; note: string }>();
  for (const issue of input.priorIssues ?? []) {
    priorResolvedMap.set(
      `${issue.entity}:${issue.rowIndex}:${issue.code}:${issue.field}`,
      { resolved: issue.resolved, note: issue.resolutionNote }
    );
  }

  const allRepairs: RepairDiff[] = [];
  const allIssues: QuarantineIssue[] = [];

  const createRepair = (params: {
    entity: EntityKind;
    rowIndex: number;
    externalId: string;
    field: string;
    rule: RepairDiff["rule"];
    before: string;
    after: string;
  }): RepairDiff => {
    const sig = `${params.entity}:${params.rowIndex}:${params.field}:${params.before}=>${params.after}`;
    const status = priorRepairStatus.get(sig) ?? "PENDING";
    const repair: RepairDiff = {
      id: `rep_${params.entity}_${params.rowIndex}_${params.field}`,
      entity: params.entity,
      rowIndex: params.rowIndex,
      externalId: params.externalId || `ROW-${params.rowIndex + 1}`,
      field: params.field,
      rule: params.rule,
      before: params.before,
      after: params.after,
      status,
    };
    allRepairs.push(repair);
    return repair;
  };

  const createIssue = (params: {
    entity: EntityKind;
    rowIndex: number;
    externalId: string;
    code: QuarantineCode;
    field: string;
    value: string;
    message: string;
    blocking: boolean;
  }): QuarantineIssue => {
    const sig = `${params.entity}:${params.rowIndex}:${params.code}:${params.field}`;
    const prev = priorResolvedMap.get(sig);
    const issue: QuarantineIssue = {
      id: `iss_${params.entity}_${params.rowIndex}_${params.code}_${params.field}`,
      entity: params.entity,
      rowIndex: params.rowIndex,
      externalId: params.externalId || `ROW-${params.rowIndex + 1}`,
      code: params.code,
      field: params.field,
      value: params.value,
      message: params.message,
      blocking: params.blocking,
      resolved: prev?.resolved ?? false,
      resolutionNote: prev?.note ?? "",
    };
    allIssues.push(issue);
    return issue;
  };

  // Precompute mapped records and account lookup for FK + country inheritance
  const accountLookup = new Map<
    string,
    { externalId: string; countryCode: string }
  >();

  const mappedByEntity: Record<EntityKind, Array<Record<string, string>>> = {
    accounts: input.datasets.accounts.rows.map((r) =>
      buildMappedRecord(r, input.datasets.accounts)
    ),
    contacts: input.datasets.contacts.rows.map((r) =>
      buildMappedRecord(r, input.datasets.contacts)
    ),
    deals: input.datasets.deals.rows.map((r) =>
      buildMappedRecord(r, input.datasets.deals)
    ),
  };

  for (const acc of mappedByEntity.accounts) {
    const extId = (acc.externalId ?? "").trim();
    if (!extId) continue;
    const key = extId.toLowerCase();
    if (!accountLookup.has(key)) {
      accountLookup.set(key, {
        externalId: extId,
        countryCode: normalizeCountryCode(
          acc.countryCode ?? "",
          input.policy.defaultCountryCode
        ),
      });
    }
  }

  const entityOrder: EntityKind[] = ["accounts", "contacts", "deals"];
  const entityReports = {} as Record<EntityKind, EntityAuditReport>;

  for (const entity of entityOrder) {
    const dataset = input.datasets[entity];
    const specs: TargetFieldSpec[] = profile.fields[entity];
    const mappedRows = mappedByEntity[entity];

    // Pass 4 preparation: analyze each mapped date column across the entire sheet
    const dateAnalyses = new Map<string, ReturnType<typeof analyzeDateColumn>>();
    for (const spec of specs) {
      if (spec.type !== "date") continue;
      const colValues = mappedRows.map((row, idx) => ({
        rowIndex: idx,
        value: row[spec.key] ?? "",
      }));
      dateAnalyses.set(spec.key, analyzeDateColumn(colValues, input.policy.dateLocale));
    }

    // Pass 3 preparation: newest-wins duplicate detection using updatedAt
    const duplicateHits = new Map<
      number,
      Array<{ field: string; value: string; winnerRowIndex: number }>
    >();

    const registerDuplicateKey = (
      map: Map<string, number>,
      key: string,
      rowIndex: number,
      field: string,
      value: string
    ) => {
      if (!key) return;
      const existingIdx = map.get(key);
      if (existingIdx === undefined) {
        map.set(key, rowIndex);
        return;
      }

      const existingTs = parseComparableTimestamp(mappedRows[existingIdx]?.updatedAt);
      const currentTs = parseComparableTimestamp(mappedRows[rowIndex]?.updatedAt);

      if (currentTs > existingTs) {
        map.set(key, rowIndex);
        const list = duplicateHits.get(existingIdx) ?? [];
        list.push({ field, value, winnerRowIndex: rowIndex });
        duplicateHits.set(existingIdx, list);
      } else {
        const list = duplicateHits.get(rowIndex) ?? [];
        list.push({ field, value, winnerRowIndex: existingIdx });
        duplicateHits.set(rowIndex, list);
      }
    };

    const seenExternalIds = new Map<string, number>();
    const seenEmails = new Map<string, number>();
    const seenVats = new Map<string, number>();

    for (let idx = 0; idx < mappedRows.length; idx++) {
      const m = mappedRows[idx];
      const extKey = (m.externalId ?? "").trim().toLowerCase();
      registerDuplicateKey(seenExternalIds, extKey, idx, "externalId", (m.externalId ?? "").trim());

      if (entity === "accounts") {
        const vatRaw = (m.vatId ?? "").trim();
        const vatKey = normalizeVatKey(vatRaw);
        registerDuplicateKey(seenVats, vatKey, idx, "vatId", vatRaw);
      }

      if (entity === "contacts") {
        const emailRaw = (m.email ?? "").trim().toLowerCase();
        if (emailRaw && isValidEmail(emailRaw)) {
          registerDuplicateKey(seenEmails, emailRaw, idx, "email", emailRaw);
        }
      }
    }

    const auditedRows: AuditedRow[] = [];
    let cleanRows = 0;
    let repairedRows = 0;
    let approvedRepairedRows = 0;
    let quarantinedRows = 0;
    let orphanFkCount = 0;
    let duplicateCount = 0;
    let ambiguousDateCount = 0;

    for (let rowIndex = 0; rowIndex < dataset.rows.length; rowIndex++) {
      const raw = dataset.rows[rowIndex];
      const mapped = mappedRows[rowIndex];
      const repaired: Record<string, string> = { ...mapped };
      const rowIssueCodes = new Set<QuarantineCode>();
      let rowHasBlockingQuarantine = false;
      const rowRepairIds: string[] = [];

      const externalId = (mapped.externalId ?? "").trim();

      // Pass 5a: Mojibake UTF-8 and whitespace repairs on string fields
      for (const spec of specs) {
        if (spec.type !== "string" && spec.type !== "email") continue;
        const original = mapped[spec.key] ?? "";
        if (!original) continue;
        const fixed = repairMojibakeAndWhitespace(original);
        if (spec.type === "email") {
          const lowerEmail = fixed.value.toLowerCase();
          if (lowerEmail !== original) {
            repaired[spec.key] = lowerEmail;
            const rep = createRepair({
              entity,
              rowIndex,
              externalId,
              field: spec.key,
              rule: fixed.changedByMojibake ? "MOJIBAKE_UTF8" : "WHITESPACE_TRIM",
              before: original,
              after: lowerEmail,
            });
            rowRepairIds.push(rep.id);
          }
          continue;
        }
        if (fixed.changedByMojibake || fixed.changedByWhitespace) {
          repaired[spec.key] = fixed.value;
          const rep = createRepair({
            entity,
            rowIndex,
            externalId,
            field: spec.key,
            rule: fixed.changedByMojibake ? "MOJIBAKE_UTF8" : "WHITESPACE_TRIM",
            before: original,
            after: fixed.value,
          });
          rowRepairIds.push(rep.id);
        }
      }

      // Pass 1: Required fields & schema types
      for (const spec of specs) {
        const val = (repaired[spec.key] ?? "").trim();
        if (spec.required && !val) {
          rowIssueCodes.add("QUARANTINE_MISSING_REQUIRED");
          rowHasBlockingQuarantine = true;
          createIssue({
            entity,
            rowIndex,
            externalId,
            code: "QUARANTINE_MISSING_REQUIRED",
            field: spec.key,
            value: val,
            message: `Missing required ${spec.label} (${spec.key}).`,
            blocking: true,
          });
          continue;
        }

        if (val && spec.type === "email" && !isValidEmail(val)) {
          rowIssueCodes.add("QUARANTINE_INVALID_TYPE");
          rowHasBlockingQuarantine = true;
          createIssue({
            entity,
            rowIndex,
            externalId,
            code: "QUARANTINE_INVALID_TYPE",
            field: spec.key,
            value: val,
            message: `Invalid email syntax "${val}".`,
            blocking: true,
          });
        }

        if (val && spec.type === "number") {
          const parsedAmt = parseNumericAmount(val);
          if (parsedAmt === null) {
            rowIssueCodes.add("QUARANTINE_INVALID_TYPE");
            rowHasBlockingQuarantine = true;
            createIssue({
              entity,
              rowIndex,
              externalId,
              code: "QUARANTINE_INVALID_TYPE",
              field: spec.key,
              value: val,
              message: `Invalid non-negative numeric amount "${val}".`,
              blocking: true,
            });
          } else {
            repaired[spec.key] = String(parsedAmt);
          }
        }
      }

      // Pass 2: Cross-Entity Foreign Key Integrity
      if (entity === "contacts" || entity === "deals") {
        const fk = (repaired.accountExternalId ?? "").trim();
        if (fk && !accountLookup.has(fk.toLowerCase())) {
          rowIssueCodes.add("QUARANTINE_ORPHAN_FK");
          const iss = createIssue({
            entity,
            rowIndex,
            externalId,
            code: "QUARANTINE_ORPHAN_FK",
            field: "accountExternalId",
            value: fk,
            message: `Parent Account "${fk}" does not exist in staged Accounts.csv.`,
            blocking: input.policy.strictFkMode,
          });
          if (!iss.resolved) {
            orphanFkCount++;
            if (input.policy.strictFkMode) {
              rowHasBlockingQuarantine = true;
            }
          }
        }
      }

      // Pass 3: Duplicate Natural Keys (newest updatedAt wins)
      const rowDuplicates = duplicateHits.get(rowIndex) ?? [];
      for (const dup of rowDuplicates) {
        rowIssueCodes.add("DUPLICATE_ENTITY");
        rowHasBlockingQuarantine = true;
        const iss = createIssue({
          entity,
          rowIndex,
          externalId,
          code: "DUPLICATE_ENTITY",
          field: dup.field,
          value: dup.value,
          message: `Duplicate ${dup.field} "${dup.value}" collides with newer row #${dup.winnerRowIndex + 1}.`,
          blocking: true,
        });
        if (!iss.resolved) {
          duplicateCount++;
        }
      }

      // Pass 4: Date-format ambiguity & ISO-8601 normalization
      for (const spec of specs) {
        if (spec.type !== "date") continue;
        const originalDate = (repaired[spec.key] ?? "").trim();
        if (!originalDate) continue;

        const analysis = dateAnalyses.get(spec.key);
        const order = analysis?.detectedOrder ?? "ISO";
        const dateRes = normalizeDateValue(originalDate, order);

        if (!dateRes.ok) {
          if (dateRes.ambiguous) {
            rowIssueCodes.add("AMBIGUOUS_DATE_LOCALE");
            rowHasBlockingQuarantine = true;
            const iss = createIssue({
              entity,
              rowIndex,
              externalId,
              code: "AMBIGUOUS_DATE_LOCALE",
              field: spec.key,
              value: originalDate,
              message: dateRes.reason,
              blocking: true,
            });
            if (!iss.resolved) {
              ambiguousDateCount++;
            }
          } else {
            rowIssueCodes.add("QUARANTINE_INVALID_TYPE");
            rowHasBlockingQuarantine = true;
            createIssue({
              entity,
              rowIndex,
              externalId,
              code: "QUARANTINE_INVALID_TYPE",
              field: spec.key,
              value: originalDate,
              message: dateRes.reason,
              blocking: true,
            });
          }
        } else if (dateRes.changed) {
          repaired[spec.key] = dateRes.value;
          const rep = createRepair({
            entity,
            rowIndex,
            externalId,
            field: spec.key,
            rule: "ISO_DATE",
            before: originalDate,
            after: dateRes.value,
          });
          rowRepairIds.push(rep.id);
        }
      }

      // Pass 5b: E.164 Phone Normalization
      const fkAccount =
        entity === "contacts"
          ? accountLookup.get((repaired.accountExternalId ?? "").trim().toLowerCase())
          : undefined;
      const effectiveCountry = normalizeCountryCode(
        repaired.countryCode || fkAccount?.countryCode || "",
        input.policy.defaultCountryCode
      );
      if (repaired.countryCode !== undefined && repaired.countryCode !== "") {
        repaired.countryCode = effectiveCountry;
      }

      const rawPhone = (repaired.phone ?? "").trim();
      if (rawPhone) {
        const phoneRes = normalizePhoneE164(
          rawPhone,
          effectiveCountry,
          input.policy.defaultCountryCode
        );
        if (!phoneRes.ok) {
          rowIssueCodes.add("INVALID_PHONE_E164");
          rowHasBlockingQuarantine = true;
          createIssue({
            entity,
            rowIndex,
            externalId,
            code: "INVALID_PHONE_E164",
            field: "phone",
            value: rawPhone,
            message: phoneRes.reason,
            blocking: true,
          });
        } else if (phoneRes.changed) {
          repaired.phone = phoneRes.value;
          const rep = createRepair({
            entity,
            rowIndex,
            externalId,
            field: "phone",
            rule: "E164_PHONE",
            before: rawPhone,
            after: phoneRes.value,
          });
          rowRepairIds.push(rep.id);
        }
      }

      // Revert any explicitly REJECTED repairs so clean exports preserve original value
      const rowRepairs = rowRepairIds
        .map((id) => allRepairs.find((r) => r.id === id))
        .filter((r): r is RepairDiff => Boolean(r));
      for (const rep of rowRepairs) {
        if (rep.status === "REJECTED") {
          repaired[rep.field] = rep.before;
        }
      }

      const allRowRepairsApproved =
        rowRepairs.length > 0 && rowRepairs.every((r) => r.status === "APPROVED");

      let status: AuditedRow["status"] = "CLEAN";
      if (rowHasBlockingQuarantine) {
        status = "QUARANTINED";
        quarantinedRows++;
      } else if (rowRepairs.length > 0) {
        status = "REPAIRED";
        repairedRows++;
        if (allRowRepairsApproved) {
          approvedRepairedRows++;
        }
      } else {
        cleanRows++;
      }

      auditedRows.push({
        rowIndex,
        externalId: externalId || `ROW-${rowIndex + 1}`,
        raw,
        mapped,
        repaired,
        status,
        issueCodes: Array.from(rowIssueCodes),
        repairIds: rowRepairIds,
      });
    }

    entityReports[entity] = {
      entity,
      totalRows: dataset.rows.length,
      cleanRows,
      repairedRows,
      approvedRepairedRows,
      quarantinedRows,
      orphanFkCount,
      duplicateCount,
      ambiguousDateCount,
      auditedRows,
    };
  }

  // Pass 6: Migration Readiness Index & Go/No-Go Gate
  const totalRows =
    entityReports.accounts.totalRows +
    entityReports.contacts.totalRows +
    entityReports.deals.totalRows;
  const cleanRows =
    entityReports.accounts.cleanRows +
    entityReports.contacts.cleanRows +
    entityReports.deals.cleanRows;
  const repairedRows =
    entityReports.accounts.repairedRows +
    entityReports.contacts.repairedRows +
    entityReports.deals.repairedRows;
  const approvedRepairedRows =
    entityReports.accounts.approvedRepairedRows +
    entityReports.contacts.approvedRepairedRows +
    entityReports.deals.approvedRepairedRows;
  const quarantinedRows =
    entityReports.accounts.quarantinedRows +
    entityReports.contacts.quarantinedRows +
    entityReports.deals.quarantinedRows;
  const orphanFkCount =
    entityReports.accounts.orphanFkCount +
    entityReports.contacts.orphanFkCount +
    entityReports.deals.orphanFkCount;
  const duplicateCount =
    entityReports.accounts.duplicateCount +
    entityReports.contacts.duplicateCount +
    entityReports.deals.duplicateCount;
  const ambiguousDateCount =
    entityReports.accounts.ambiguousDateCount +
    entityReports.contacts.ambiguousDateCount +
    entityReports.deals.ambiguousDateCount;

  const pendingRepairsCount = allRepairs.filter((r) => r.status === "PENDING").length;
  const rejectedRepairsCount = allRepairs.filter((r) => r.status === "REJECTED").length;
  const unresolvedQuarantineCount = allIssues.filter((i) => i.blocking && !i.resolved).length;

  const rawReadiness =
    (100 * (cleanRows + approvedRepairedRows)) / Math.max(1, totalRows);
  const readinessPct = Math.round(rawReadiness * 10) / 10;

  const gateBlockReasons: string[] = [];
  if (totalRows === 0) {
    gateBlockReasons.push("No staged rows found in Accounts, Contacts, or Deals.");
  }
  if (input.policy.strictFkMode && orphanFkCount > 0) {
    gateBlockReasons.push(
      `${orphanFkCount} orphan foreign-key record(s) still point to missing Accounts.`
    );
  }
  if (unresolvedQuarantineCount > 0) {
    gateBlockReasons.push(
      `${unresolvedQuarantineCount} blocking quarantine issue(s) require remediation or exclusion.`
    );
  }
  if (pendingRepairsCount > 0) {
    gateBlockReasons.push(
      `${pendingRepairsCount} automated UTF-8/E.164/ISO repair diff(s) await human approval.`
    );
  }
  if (rejectedRepairsCount > 0) {
    gateBlockReasons.push(
      `${rejectedRepairsCount} repair diff(s) were rejected; edit the affected cell manually or re-approve.`
    );
  }
  if (readinessPct < input.policy.goThresholdPct) {
    gateBlockReasons.push(
      `Readiness score ${readinessPct.toFixed(1)}% is below the ${input.policy.goThresholdPct}% Go/No-Go threshold.`
    );
  }

  const gateStatus =
    gateBlockReasons.length === 0 ? "GO_READY" : "NO_GO_BLOCKED";

  return {
    totalRows,
    cleanRows,
    repairedRows,
    approvedRepairedRows,
    pendingRepairsCount,
    rejectedRepairsCount,
    quarantinedRows,
    unresolvedQuarantineCount,
    orphanFkCount,
    duplicateCount,
    ambiguousDateCount,
    readinessPct,
    gateStatus,
    gateBlockReasons,
    entityReports,
    repairs: allRepairs,
    issues: allIssues,
  };
}
