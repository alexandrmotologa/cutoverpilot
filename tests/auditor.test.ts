import { describe, expect, it } from "vitest";
import { runSixPassAudit } from "@/lib/domain/auditor";
import { buildCleanEntityCsv, computeRunManifestSha256 } from "@/lib/domain/manifest";
import { createSeedWorkspaceState } from "@/lib/data/seed";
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

  it("blocks private, loopback, HTTP, and metadata webhook URLs", () => {
    expect(validateWebhookUrl("http://hooks.slack.com/services/a/b/c").valid).toBe(false);
    expect(validateWebhookUrl("https://localhost/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://169.254.169.254/latest").valid).toBe(false);
    expect(validateWebhookUrl("https://192.168.1.10/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX").valid).toBe(
      true
    );
  });
});
