"use client";

import React from "react";
import {
  ShieldCheck,
  Printer,
  DownloadSimple,
  PaperPlaneTilt,
  LockKey,
  CheckCircle,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  buildCleanEntityCsv,
  buildCutoverRunbookText,
  buildQuarantineCsv,
} from "@/lib/domain/manifest";
import { TARGET_PROFILES } from "@/lib/domain/mapper";
import { useWorkspace } from "@/lib/storage/store";
import { downloadTextFile } from "@/lib/utils/download";
import { GateStatusBadge } from "@/components/shared/UiPrimitives";

export default function RunbookPage() {
  const {
    state,
    updateSignOff,
    sealCutoverManifest,
    dispatchWarRoomWebhook,
    pushToast,
  } = useWorkspace();

  const { activeRun, policy, signOff } = state;
  const { audit } = activeRun;
  const profile = TARGET_PROFILES[activeRun.targetProfile];

  const handleDownloadRunbook = (ext: "txt" | "md") => {
    const content = buildCutoverRunbookText(state);
    downloadTextFile(
      `${activeRun.id}_cutover_runbook.${ext}`,
      content,
      ext === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8"
    );
    pushToast({
      tone: "success",
      title: `Downloaded runbook (.${ext})`,
      detail: "Included pre-flight checklist, sign-offs, and rollback sequence.",
    });
  };

  const handleDownloadCleanBundle = () => {
    const accountsCsv = buildCleanEntityCsv(
      activeRun,
      "accounts",
      policy.strictFormulaNeutralization
    );
    const contactsCsv = buildCleanEntityCsv(
      activeRun,
      "contacts",
      policy.strictFormulaNeutralization
    );
    const dealsCsv = buildCleanEntityCsv(
      activeRun,
      "deals",
      policy.strictFormulaNeutralization
    );
    downloadTextFile(`${activeRun.id}_clean_accounts.csv`, accountsCsv, "text/csv;charset=utf-8");
    downloadTextFile(`${activeRun.id}_clean_contacts.csv`, contactsCsv, "text/csv;charset=utf-8");
    downloadTextFile(`${activeRun.id}_clean_deals.csv`, dealsCsv, "text/csv;charset=utf-8");
    pushToast({
      tone: "success",
      title: "Exported clean import CSVs",
      detail: "Downloaded Accounts, Contacts, and Deals import files.",
    });
  };

  const handleDownloadQuarantine = () => {
    const csv = buildQuarantineCsv(activeRun);
    downloadTextFile(`${activeRun.id}_quarantine_report.csv`, csv, "text/csv;charset=utf-8");
    pushToast({
      tone: "info",
      title: "Exported quarantine report",
      detail: `${audit.issues.length} issue rows exported with OWASP formula neutralization.`,
    });
  };

  const checklistItems = [
    {
      id: "backup",
      label: "Target CRM production snapshot verified",
      checked: signOff.backupSnapshotVerified,
      onToggle: () =>
        updateSignOff({ backupSnapshotVerified: !signOff.backupSnapshotVerified }),
    },
    {
      id: "rollback",
      label: "Cutover rollback window & batch IDs confirmed",
      checked: signOff.rollbackWindowConfirmed,
      onToggle: () =>
        updateSignOff({ rollbackWindowConfirmed: !signOff.rollbackWindowConfirmed }),
    },
    {
      id: "fks",
      label: `Orphan foreign keys resolved (${audit.orphanFkCount} open)`,
      checked: audit.orphanFkCount === 0,
      readOnly: true,
    },
    {
      id: "threshold",
      label: `Readiness index >= ${policy.goThresholdPct}% (current ${audit.readinessPct.toFixed(1)}%)`,
      checked: audit.readinessPct >= policy.goThresholdPct,
      readOnly: true,
    },
  ];

  const dualSigned =
    Boolean(signOff.solutionsEngineerSignedAt) && Boolean(signOff.clientSponsorSignedAt);
  const canSealManifest =
    audit.gateStatus === "GO_READY" &&
    signOff.backupSnapshotVerified &&
    signOff.rollbackWindowConfirmed &&
    dualSigned;

  return (
    <div className="space-y-6">
      {/* Gate Action Bar */}
      <section className="no-print rounded-xl border border-slate-800 bg-[#162032] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-50">
              Go/No-Go Gate &amp; Cutover Runbook
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-400">
              {profile.name} | Cutover Window: {signOff.cutoverWindowUtc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GateStatusBadge status={audit.gateStatus} />
            <button
              type="button"
              onClick={() => void sealCutoverManifest()}
              title={
                canSealManifest
                  ? "Compute SHA-256 dataset manifest"
                  : "Requires Go Ready status, verified checklist, and dual sign-off"
              }
              className={`btn-control rounded-lg px-3.5 py-2 text-xs font-semibold ${
                canSealManifest
                  ? "bg-[#14B8A6] text-[#042F2E] hover:bg-teal-300"
                  : "border border-slate-600 bg-slate-800 text-slate-200 hover:border-amber-400/60"
              }`}
            >
              <LockKey size={14} aria-hidden="true" />
              Seal SHA-256 Manifest
            </button>
            <button
              type="button"
              onClick={() => void dispatchWarRoomWebhook()}
              className="btn-control rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-teal-400/50"
            >
              <PaperPlaneTilt size={14} aria-hidden="true" />
              Notify #migration-war-room
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Pre-Flight Checklist & Dual Sign-Off */}
        <section className="no-print space-y-5 rounded-xl border border-slate-800 bg-[#162032] p-5 lg:col-span-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <ShieldCheck size={17} className="text-teal-400" aria-hidden="true" />
              Pre-Flight Go/No-Go Checklist
            </h2>

            <ul className="mt-3 space-y-2">
              {checklistItems.map((item) => (
                <li key={item.id}>
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A]/75 px-3 py-2.5 text-xs">
                    <span className="flex items-center gap-2.5 text-slate-200">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={item.readOnly}
                        onChange={item.onToggle ?? (() => {})}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-[#14B8A6]"
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.checked ? (
                      <CheckCircle size={15} weight="fill" className="shrink-0 text-teal-400" aria-hidden="true" />
                    ) : (
                      <WarningCircle size={15} weight="fill" className="shrink-0 text-rose-400" aria-hidden="true" />
                    )}
                  </label>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-slate-800 pt-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Dual Human Sign-Off
            </h2>

            <div>
              <label
                htmlFor="se-name"
                className="block text-xs font-medium text-slate-300"
              >
                Solutions Engineer
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="se-name"
                  type="text"
                  value={signOff.solutionsEngineerName}
                  onChange={(e) =>
                    updateSignOff({ solutionsEngineerName: e.target.value })
                  }
                  className="min-w-0 flex-1 rounded-lg border border-slate-400 bg-[#0F172A] px-3 py-1.5 text-xs text-slate-100 focus:border-teal-400"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSignOff({
                      solutionsEngineerSignedAt: signOff.solutionsEngineerSignedAt
                        ? null
                        : new Date().toISOString(),
                    })
                  }
                  className={`btn-control rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    signOff.solutionsEngineerSignedAt
                      ? "bg-teal-500/20 text-teal-200 border border-teal-400/40"
                      : "bg-[#14B8A6] text-[#042F2E]"
                  }`}
                >
                  {signOff.solutionsEngineerSignedAt ? "Signed" : "Sign Gate"}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="sponsor-name"
                className="block text-xs font-medium text-slate-300"
              >
                Client Sponsor
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="sponsor-name"
                  type="text"
                  value={signOff.clientSponsorName}
                  onChange={(e) => updateSignOff({ clientSponsorName: e.target.value })}
                  className="min-w-0 flex-1 rounded-lg border border-slate-400 bg-[#0F172A] px-3 py-1.5 text-xs text-slate-100 focus:border-teal-400"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSignOff({
                      clientSponsorSignedAt: signOff.clientSponsorSignedAt
                        ? null
                        : new Date().toISOString(),
                    })
                  }
                  className={`btn-control rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    signOff.clientSponsorSignedAt
                      ? "bg-teal-500/20 text-teal-200 border border-teal-400/40"
                      : "border border-amber-400/50 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  {signOff.clientSponsorSignedAt ? "Signed" : "Approve Cutover"}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="cutover-window"
                className="block text-xs font-medium text-slate-300"
              >
                Scheduled Cutover Window (UTC)
              </label>
              <input
                id="cutover-window"
                type="text"
                value={signOff.cutoverWindowUtc}
                onChange={(e) => updateSignOff({ cutoverWindowUtc: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-400 bg-[#0F172A] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-teal-400"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleDownloadCleanBundle}
                className="btn-control rounded-lg bg-[#14B8A6] px-3 py-2 text-xs font-semibold text-[#042F2E] hover:bg-teal-300"
              >
                <DownloadSimple size={14} aria-hidden="true" />
                Export Clean CSVs
              </button>
              <button
                type="button"
                onClick={handleDownloadQuarantine}
                className="btn-control rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-400"
              >
                <DownloadSimple size={14} aria-hidden="true" />
                Export Quarantine CSV
              </button>
            </div>
          </div>
        </section>

        {/* Right: Printable A4 Cutover & Rollback Runbook */}
        <section className="print-surface min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-[#162032] p-5 lg:col-span-7">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                A4 Cutover &amp; Rollback Runbook
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                Dual Sign-Off: {dualSigned ? "COMPLETE" : "PENDING"} | SHA-256:{" "}
                {activeRun.manifestSha256
                  ? `${activeRun.manifestSha256.slice(0, 16)}...`
                  : "Unsealed"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadRunbook("txt")}
                className="btn-control rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-400"
              >
                .TXT
              </button>
              <button
                type="button"
                onClick={() => handleDownloadRunbook("md")}
                className="btn-control rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-400"
              >
                .MD
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-control rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white"
              >
                <Printer size={14} aria-hidden="true" />
                Print A4
              </button>
            </div>
          </div>

          <pre
            tabIndex={0}
            aria-label="Cutover and rollback runbook preview"
            className="mt-4 overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-200 print:border-slate-300 print:bg-white print:text-slate-900"
          >
            {buildCutoverRunbookText(state)}
          </pre>
        </section>
      </div>
    </div>
  );
}
