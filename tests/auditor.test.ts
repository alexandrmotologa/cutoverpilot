import { describe, expect, it } from "vitest";
import { runSixPassAudit } from "@/lib/domain/auditor";
import { parseCsvText } from "@/lib/domain/csv";
import { buildCleanEntityCsv, computeRunManifestSha256 } from "@/lib/domain/manifest";
import { buildDeterministicMappings } from "@/lib/domain/mapper";
import { createSeedWorkspaceState } from "@/lib/data/seed";
import { WorkspaceIdSchema } from "@/lib/storage/types";
import { validateWebhookUrl } from "@/lib/utils/security";

describe("6-pass dry-run audit, readiness gate, and anti-SSRF", () => {
  it("detects 3 orphan FKs, duplicate VAT, ambiguous date, and mojibake/E.164 repairs in seed dataset", () => {
    const ws = createSeedWorkspaceState();
    const { audit } = ws.activeRun;

    expect(audit.totalRows).toBe(37);
    expect(audit.orphanFkCount).toBe(3);
    expect(audit.duplicateCount).toBeGreaterThanOrEqual(1);
    expect(audit.ambiguousDateCount).toBe(1);
    expect(audit.repairs.some((r) => r.rule === "MOJIBAKE_UTF8")).toBe(true);
    expect(audit.repairs.some((r) => r.rule === "E164_PHONE")).toBe(true);
    expect(audit.gateStatus).toBe("NO_GO_BLOCKED");
  });

  it("unlocks GO_READY once locale is resolved, blockers are remediated, and repairs are approved", async () => {
    const ws = createSeedWorkspaceState();

    // First resolve ambiguous date locale and drop the 3 orphan contacts + 1 duplicate account
    const remediatedDatasets = {
      ...ws.activeRun.datasets,
      accounts: {
        ...ws.activeRun.datasets.accounts,
        rows: ws.activeRun.datasets.accounts.rows.slice(0, 11),
      },
      contacts: {
        ...ws.activeRun.datasets.contacts,
        rows: ws.activeRun.datasets.contacts.rows.slice(0, 14),
      },
    };

    const firstPass = runSixPassAudit({
      datasets: remediatedDatasets,
      targetProfile: "hubspot",
      policy: {
        ...ws.policy,
        dateLocale: "EU_DMY",
      },
    });

    expect(firstPass.ambiguousDateCount).toBe(0);
    expect(firstPass.orphanFkCount).toBe(0);
    expect(firstPass.pendingRepairsCount).toBeGreaterThan(0);

    const approvedRepairs = firstPass.repairs.map((r) => ({
      ...r,
      status: "APPROVED" as const,
    }));

    const auditClean = runSixPassAudit({
      datasets: remediatedDatasets,
      targetProfile: "hubspot",
      policy: {
        ...ws.policy,
        dateLocale: "EU_DMY",
      },
      priorRepairs: approvedRepairs,
    });

    expect(auditClean.pendingRepairsCount).toBe(0);
    expect(auditClean.unresolvedQuarantineCount).toBe(0);
    expect(auditClean.readinessPct).toBe(100);
    expect(auditClean.gateStatus).toBe("GO_READY");

    const updatedRun = { ...ws.activeRun, datasets: remediatedDatasets, audit: auditClean };
    const cleanContactsCsv = buildCleanEntityCsv(updatedRun, "contacts", false);
    expect(cleanContactsCsv).toContain("Ion Ștefănescu");
    expect(cleanContactsCsv).toContain("+37369214550");

    const sha = await computeRunManifestSha256(updatedRun, false);
    expect(sha).toMatch(/^[a-f0-9]{64}$/);
  });

  it("blocks private, loopback, HTTP, and metadata webhook URLs and validates workspaceId", () => {
    expect(validateWebhookUrl("http://hooks.slack.com/services/a/b/c").valid).toBe(false);
    expect(validateWebhookUrl("https://localhost/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://169.254.169.254/latest").valid).toBe(false);
    expect(validateWebhookUrl("https://192.168.1.10/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX").valid).toBe(
      true
    );
    expect(WorkspaceIdSchema.safeParse("ws_cutover_demo").success).toBe(true);
    expect(WorkspaceIdSchema.safeParse("../admin").success).toBe(false);
    expect(WorkspaceIdSchema.safeParse("a").success).toBe(false);
  });

  it("reverts REJECTED repairs in clean export, honors strictFkMode=false, parses EU decimals, and keeps newest duplicate", () => {
    const ws = createSeedWorkspaceState();

    // 1. Test REJECTED repair rollback on first repair
    const firstRepair = ws.activeRun.audit.repairs[0];
    const rejectedAudit = runSixPassAudit({
      datasets: ws.activeRun.datasets,
      targetProfile: "hubspot",
      policy: ws.policy,
      priorRepairs: [{ ...firstRepair, status: "REJECTED" }],
    });
    expect(rejectedAudit.rejectedRepairsCount).toBe(1);
    const affectedRow = rejectedAudit.entityReports[firstRepair.entity].auditedRows[firstRepair.rowIndex];
    expect(affectedRow.repaired[firstRepair.field]).toBe(firstRepair.before);
    expect(
      rejectedAudit.gateBlockReasons.some((r) => r.includes("rejected"))
    ).toBe(true);

    // 2. Test strictFkMode=false allows GO_READY when other checks pass
    const advisoryWs = createSeedWorkspaceState();
    advisoryWs.activeRun.datasets.accounts.rows =
      advisoryWs.activeRun.datasets.accounts.rows.slice(0, 11);
    const preAdvisory = runSixPassAudit({
      datasets: advisoryWs.activeRun.datasets,
      targetProfile: "hubspot",
      policy: { ...advisoryWs.policy, strictFkMode: false, dateLocale: "EU_DMY" },
    });
    const advisoryApproved = runSixPassAudit({
      datasets: advisoryWs.activeRun.datasets,
      targetProfile: "hubspot",
      policy: { ...advisoryWs.policy, strictFkMode: false, dateLocale: "EU_DMY" },
      priorRepairs: preAdvisory.repairs.map((r) => ({ ...r, status: "APPROVED" })),
    });
    expect(advisoryApproved.orphanFkCount).toBe(3);
    expect(advisoryApproved.gateStatus).toBe("GO_READY");

    // 3. Test EU decimal amount parsing and newest updatedAt duplicate tie-breaking
    const acctParsed = parseCsvText(
      "erp_id,company_name,idno_vat,country_code,updated_at\n" +
        "ACC-OLD,Old Name SRL,MD-555,MD,2026-01-01\n" +
        "ACC-NEW,New Name SRL,555,MD,2026-11-20"
    );
    const dealParsed = parseCsvText(
      'deal_id,account_id,deal_name,amount,stage,close_date\nDL-1,ACC-NEW,EU Deal,"48.500,50",Commit,2026-12-20'
    );
    const customAudit = runSixPassAudit({
      datasets: {
        accounts: {
          entity: "accounts",
          fileName: "a.csv",
          delimiter: acctParsed.delimiter,
          byteSize: acctParsed.byteSize,
          headers: acctParsed.headers,
          rows: acctParsed.rows,
          mappings: buildDeterministicMappings(acctParsed.headers, "accounts", "hubspot"),
        },
        contacts: {
          entity: "contacts",
          fileName: "c.csv",
          delimiter: ",",
          byteSize: 0,
          headers: [],
          rows: [],
          mappings: [],
        },
        deals: {
          entity: "deals",
          fileName: "d.csv",
          delimiter: dealParsed.delimiter,
          byteSize: dealParsed.byteSize,
          headers: dealParsed.headers,
          rows: dealParsed.rows,
          mappings: buildDeterministicMappings(dealParsed.headers, "deals", "hubspot"),
        },
      },
      targetProfile: "hubspot",
      policy: ws.policy,
    });

    // Older ACC-OLD (row 0) should be quarantined, newer ACC-NEW (row 1) should stay CLEAN
    expect(customAudit.entityReports.accounts.auditedRows[0].status).toBe("QUARANTINED");
    expect(customAudit.entityReports.accounts.auditedRows[1].status).toBe("CLEAN");
    expect(customAudit.entityReports.deals.auditedRows[0].repaired.amount).toBe("48500.5");
  });
});
