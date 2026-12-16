import { serializeCsv } from "@/lib/domain/csv";
import { TARGET_PROFILES } from "@/lib/domain/mapper";
import type {
  EntityKind,
  MigrationRun,
  WorkspaceState,
} from "@/lib/storage/types";

export async function computeSha256Hex(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(bytes).digest("hex");
}

export function buildCleanEntityCsv(
  run: MigrationRun,
  entity: EntityKind,
  strictFormulaNeutralization: boolean
): string {
  const specs = TARGET_PROFILES[run.targetProfile].fields[entity];
  const headers = specs.map((s) => s.key);
  const report = run.audit.entityReports[entity];

  const cleanRows = report.auditedRows
    .filter((row) => row.status !== "QUARANTINED")
    .map((row) => {
      const record: Record<string, string> = {};
      for (const h of headers) {
        record[h] = row.repaired[h] ?? row.mapped[h] ?? "";
      }
      return record;
    });

  return serializeCsv(headers, cleanRows, { strictFormulaNeutralization });
}

export function buildQuarantineCsv(run: MigrationRun): string {
  const headers = [
    "entity",
    "rowIndex",
    "externalId",
    "code",
    "field",
    "value",
    "message",
    "blocking",
    "resolved",
    "resolutionNote",
  ];

  const rows = run.audit.issues.map((issue) => ({
    entity: issue.entity,
    rowIndex: String(issue.rowIndex + 1),
    externalId: issue.externalId,
    code: issue.code,
    field: issue.field,
    value: issue.value,
    message: issue.message,
    blocking: issue.blocking ? "YES" : "NO",
    resolved: issue.resolved ? "RESOLVED" : "OPEN",
    resolutionNote: issue.resolutionNote,
  }));

  return serializeCsv(headers, rows, { strictFormulaNeutralization: true });
}

export async function computeRunManifestSha256(
  run: MigrationRun,
  strictFormulaNeutralization: boolean
): Promise<string> {
  const bundle = [
    run.targetProfile,
    buildCleanEntityCsv(run, "accounts", strictFormulaNeutralization),
    buildCleanEntityCsv(run, "contacts", strictFormulaNeutralization),
    buildCleanEntityCsv(run, "deals", strictFormulaNeutralization),
  ].join("\n---\n");
  return computeSha256Hex(bundle);
}

export function buildCutoverRunbookText(state: WorkspaceState): string {
  const { activeRun, policy, signOff } = state;
  const { audit } = activeRun;
  const profile = TARGET_PROFILES[activeRun.targetProfile];

  const lines: string[] = [
    "CUTOVERPILOT PRODUCTION CUTOVER AND ROLLBACK RUNBOOK",
    "====================================================",
    `Run ID:             ${activeRun.id}`,
    `Run Name:           ${activeRun.runName}`,
    `Target CRM/ERP:     ${profile.name} (${profile.vendor})`,
    `Cutover Window UTC: ${signOff.cutoverWindowUtc}`,
    `Gate Status:        ${audit.gateStatus}`,
    `Readiness Index:    ${audit.readinessPct.toFixed(1)}% (Threshold: ${policy.goThresholdPct}%)`,
    `Dataset SHA-256:    ${activeRun.manifestSha256 || "PENDING_SEAL"}`,
    "",
    "1. STAGED RECORD SUMMARY",
    "------------------------",
    `Total Staged Rows:  ${audit.totalRows}`,
    `Clean Rows:         ${audit.cleanRows}`,
    `Repaired Rows:      ${audit.repairedRows} (Approved: ${audit.approvedRepairedRows})`,
    `Quarantined Rows:   ${audit.quarantinedRows} (Open Issues: ${audit.unresolvedQuarantineCount})`,
    `Orphan FKs:         ${audit.orphanFkCount}`,
    `Duplicate Entities: ${audit.duplicateCount}`,
    `Ambiguous Dates:    ${audit.ambiguousDateCount}`,
    "",
    "2. PRE-FLIGHT GO/NO-GO CHECKLIST",
    "--------------------------------",
    `[${signOff.backupSnapshotVerified ? "X" : " "}] Target CRM snapshot backup taken and verified`,
    `[${signOff.orphanFksReviewed ? "X" : " "}] Orphan foreign keys reviewed and dispositioned`,
    `[${signOff.rollbackWindowConfirmed ? "X" : " "}] Rollback window and batch revert IDs confirmed`,
    `[${audit.readinessPct >= policy.goThresholdPct ? "X" : " "}] Readiness >= ${policy.goThresholdPct}%`,
    `[${audit.gateStatus === "GO_READY" ? "X" : " "}] Automated 6-pass dry-run gate unlocked`,
    "",
    "3. DUAL HUMAN SIGN-OFF",
    "----------------------",
    `Solutions Engineer: ${signOff.solutionsEngineerName || "UNASSIGNED"} (${signOff.solutionsEngineerSignedAt || "PENDING"})`,
    `Client Sponsor:     ${signOff.clientSponsorName || "UNASSIGNED"} (${signOff.clientSponsorSignedAt || "PENDING"})`,
    "",
    "4. EXECUTION SEQUENCE",
    "---------------------",
    "Step 1: Enable CRM maintenance banner and pause legacy ERP write sync.",
    "Step 2: Import clean_accounts.csv first and record batch import job ID.",
    "Step 3: Import clean_contacts.csv mapped via externalId -> accountExternalId.",
    "Step 4: Import clean_deals.csv mapped via externalId -> accountExternalId.",
    "Step 5: Run 10-record spot verification on E.164 phones and UTF-8 diacritics.",
    "Step 6: Re-enable CRM automations and post confirmation to #migration-war-room.",
    "",
    "5. DETERMINISTIC ROLLBACK PROCEDURE",
    "-----------------------------------",
    "If any post-import reconciliation fails:",
    "1. Pause CRM workflow triggers immediately.",
    "2. Delete imported records in reverse dependency order: Deals -> Contacts -> Accounts by batch import ID.",
    "3. Restore pre-cutover CRM snapshot and reopen legacy ERP write access.",
    "4. Export quarantine_report.csv and schedule remediation before next cutover window.",
  ];

  if (audit.gateBlockReasons.length > 0) {
    lines.push("", "ACTIVE GATE BLOCKERS", "--------------------");
    for (const reason of audit.gateBlockReasons) {
      lines.push(`- ${reason}`);
    }
  }

  return lines.join("\n");
}
