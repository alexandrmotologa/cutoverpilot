"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  UploadSimple,
  Sparkle,
  Check,
  X,
  Trash,
  ArrowCounterClockwise,
  PencilSimple,
  Broom,
} from "@phosphor-icons/react";
import { TARGET_PROFILES } from "@/lib/domain/mapper";
import { useWorkspace } from "@/lib/storage/store";
import type { EntityKind } from "@/lib/storage/types";
import {
  DiffCell,
  GateStatusBadge,
  QuarantineBadge,
} from "@/components/shared/UiPrimitives";

const ENTITIES: Array<{ id: EntityKind; label: string }> = [
  { id: "accounts", label: "Accounts" },
  { id: "contacts", label: "Contacts" },
  { id: "deals", label: "Deals" },
];

export default function DryRunWorkbenchPage() {
  const {
    state,
    uploadEntityCsv,
    autoMapEntityColumns,
    updateColumnMapping,
    setRepairStatus,
    approveAllPendingRepairs,
    updateRowCell,
    dropStagedRow,
    updatePolicy,
    resetToLegacySeed,
    clearWorkspaceStaging,
  } = useWorkspace();

  const [activeEntity, setActiveEntity] = useState<EntityKind>("contacts");
  const [filterMode, setFilterMode] = useState<"ALL" | "QUARANTINED" | "REPAIRED" | "CLEAN">("ALL");
  const [editingCell, setEditingCell] = useState<{
    entity: EntityKind;
    rowIndex: number;
    header: string;
    value: string;
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const f = params.get("filter");
    if (f === "QUARANTINED" || f === "REPAIRED" || f === "CLEAN") {
      Promise.resolve().then(() => setFilterMode(f));
    }
  }, []);

  const { activeRun, policy } = state;
  const { audit } = activeRun;
  const profile = TARGET_PROFILES[activeRun.targetProfile];
  const dataset = activeRun.datasets[activeEntity];
  const entityReport = audit.entityReports[activeEntity];
  const targetFieldSpecs = profile.fields[activeEntity];

  const validAccountOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ externalId: string; companyName: string }> = [];
    for (const row of audit.entityReports.accounts.auditedRows) {
      const id = (row.repaired.externalId ?? "").trim();
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      options.push({
        externalId: id,
        companyName: row.repaired.companyName || id,
      });
    }
    return options;
  }, [audit.entityReports.accounts.auditedRows]);

  const missingOrTypeCount = useMemo(
    () =>
      audit.issues.filter(
        (i) =>
          i.code === "QUARANTINE_MISSING_REQUIRED" ||
          i.code === "QUARANTINE_INVALID_TYPE" ||
          i.code === "INVALID_PHONE_E164"
      ).length,
    [audit.issues]
  );

  const sixPassStrip = [
    {
      label: "Pass 1: Required & Types",
      ok: missingOrTypeCount === 0,
      detail: missingOrTypeCount === 0 ? "Clear" : `${missingOrTypeCount} flagged`,
    },
    {
      label: "Pass 2: FK Integrity",
      ok: audit.orphanFkCount === 0,
      detail:
        audit.orphanFkCount === 0
          ? "Clear"
          : `${audit.orphanFkCount} orphan (${policy.strictFkMode ? "blocking" : "advisory"})`,
    },
    {
      label: "Pass 3: Natural Keys",
      ok: audit.duplicateCount === 0,
      detail: audit.duplicateCount === 0 ? "Clear" : `${audit.duplicateCount} dupes`,
    },
    {
      label: "Pass 4: Date Locale",
      ok: audit.ambiguousDateCount === 0,
      detail: audit.ambiguousDateCount === 0 ? "Clear" : `${audit.ambiguousDateCount} ambiguous`,
    },
    {
      label: "Pass 5: UTF-8 & E.164",
      ok: audit.pendingRepairsCount === 0 && (audit.rejectedRepairsCount ?? 0) === 0,
      detail:
        audit.pendingRepairsCount === 0 && (audit.rejectedRepairsCount ?? 0) === 0
          ? `${audit.approvedRepairedRows} approved`
          : `${audit.pendingRepairsCount} pending / ${audit.rejectedRepairsCount ?? 0} rejected`,
    },
    {
      label: "Pass 6: Readiness Gate",
      ok: audit.gateStatus === "GO_READY",
      detail: `${audit.readinessPct.toFixed(1)}% / ${policy.goThresholdPct}%`,
    },
  ];

  const handleFileUpload = async (
    entity: EntityKind,
    fileList: FileList | null
  ) => {
    const file = fileList?.[0];
    if (!file) return;
    const text = await file.text();
    await uploadEntityCsv(entity, file.name, text);
    setActiveEntity(entity);
  };

  const filteredRows = useMemo(() => {
    return entityReport.auditedRows.filter((row) => {
      if (filterMode === "ALL") return true;
      return row.status === filterMode;
    });
  }, [entityReport.auditedRows, filterMode]);

  const entityRepairsById = useMemo(() => {
    const map = new Map<string, (typeof audit.repairs)[number]>();
    for (const r of audit.repairs) {
      map.set(r.id, r);
    }
    return map;
  }, [audit]);

  const entityIssuesByRow = useMemo(() => {
    const map = new Map<number, (typeof audit.issues)[number][]>();
    for (const iss of audit.issues) {
      if (iss.entity !== activeEntity) continue;
      const list = map.get(iss.rowIndex) ?? [];
      list.push(iss);
      map.set(iss.rowIndex, list);
    }
    return map;
  }, [audit, activeEntity]);

  return (
    <div className="space-y-6">
      {/* Header & Intake Controls */}
      <section className="rounded-xl border border-slate-800 bg-[#162032] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-50">
              Dry-Run Schema Mapper &amp; Quarantine Workbench
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-400">
              Readiness: {audit.readinessPct.toFixed(1)}% | Pending Repairs: {audit.pendingRepairsCount} | Open Quarantine Issues: {audit.unresolvedQuarantineCount}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GateStatusBadge status={audit.gateStatus} />
            <button
              type="button"
              onClick={resetToLegacySeed}
              className="btn-control rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              <ArrowCounterClockwise size={14} aria-hidden="true" />
              Load Legacy ERP Sample
            </button>
            <button
              type="button"
              onClick={clearWorkspaceStaging}
              className="btn-control rounded-lg border border-slate-700 bg-transparent px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <Broom size={14} aria-hidden="true" />
              Clear Staging
            </button>
          </div>
        </div>

        {/* Multi-file CSV Drop/Upload Cards */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {ENTITIES.map((ent) => {
            const ds = activeRun.datasets[ent.id];
            const rep = audit.entityReports[ent.id];
            return (
              <div
                key={ent.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A]/80 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-100">{ent.label}</p>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {ds.rows.length > 0 ? ds.fileName : "No file staged"}
                    </p>
                  </div>
                  <span className="badge-pill rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-300">
                    {rep.totalRows} rows
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="btn-control cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-400/50 hover:text-white">
                    <UploadSimple size={14} aria-hidden="true" />
                    Upload {ent.label} CSV
                    <input
                      type="file"
                      accept=".csv,.txt"
                      className="sr-only"
                      onChange={(e) => {
                        void handleFileUpload(ent.id, e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setActiveEntity(ent.id)}
                    className={`btn-control rounded-md px-2.5 py-1.5 text-xs font-medium ${
                      activeEntity === ent.id
                        ? "bg-[#14B8A6] font-semibold text-[#042F2E]"
                        : "border border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    Inspect
                    <span className="sr-only"> {ent.label}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Compact 6-Pass Audit Strip */}
        <div
          aria-label="6-pass audit summary"
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6"
        >
          {sixPassStrip.map((pass) => (
            <div
              key={pass.label}
              className={`rounded-lg border px-3 py-2 text-xs ${
                pass.ok
                  ? "border-teal-500/30 bg-teal-500/8 text-teal-200"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-200"
              }`}
            >
              <p className="font-medium text-slate-200">{pass.label}</p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums">{pass.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Date Locale & Global Action Bar */}
      {audit.ambiguousDateCount > 0 ? (
        <section
          role="region"
          aria-label="Date format ambiguity resolution"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-200">
              Ambiguous Date Locale Detected ({audit.ambiguousDateCount} row)
            </p>
            <p className="mt-0.5 text-xs text-amber-100/80">
              Values like 04/05/2026 are valid in both DD/MM/YYYY and MM/DD/YYYY. Select the source ERP locale to normalize deterministically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => updatePolicy({ dateLocale: "EU_DMY" })}
              className="btn-control rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              Use EU DD/MM/YYYY
            </button>
            <button
              type="button"
              onClick={() => updatePolicy({ dateLocale: "US_MDY" })}
              className="btn-control rounded-lg border border-amber-400/50 bg-slate-900 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-slate-800"
            >
              Use US MM/DD/YYYY
            </button>
          </div>
        </section>
      ) : null}

      {/* Column Mapping Editor */}
      <section className="rounded-xl border border-slate-800 bg-[#162032] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              {ENTITIES.find((e) => e.id === activeEntity)?.label} Column Mapping ({profile.name})
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-400">
              Active mapper: {activeRun.mappingProvider}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void autoMapEntityColumns(activeEntity)}
              className="btn-control rounded-lg border border-teal-400/40 bg-teal-500/15 px-3 py-1.5 text-xs font-semibold text-teal-200 hover:bg-teal-500/25"
            >
              <Sparkle size={14} aria-hidden="true" />
              Auto-Map Columns
            </button>
            <button
              type="button"
              disabled={audit.pendingRepairsCount === 0}
              onClick={approveAllPendingRepairs}
              className="btn-control rounded-lg bg-[#14B8A6] px-3.5 py-1.5 text-xs font-semibold text-[#042F2E] hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check size={14} aria-hidden="true" />
              Approve All Repairs ({audit.pendingRepairsCount})
            </button>
          </div>
        </div>

        {dataset.mappings.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            No columns staged for {activeEntity}. Upload a CSV file above to inspect schema mappings.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {dataset.mappings.map((mapping) => (
              <div
                key={mapping.sourceHeader}
                className="rounded-lg border border-slate-800 bg-[#0F172A]/80 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs font-medium text-slate-200">
                    {mapping.sourceHeader}
                  </span>
                  <span className="badge-pill rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {Math.round(mapping.confidence * 100)}%
                  </span>
                </div>

                <label className="mt-2 block text-[11px] text-slate-400">
                  Target Field
                  <select
                    value={mapping.targetField ?? ""}
                    onChange={(e) =>
                      updateColumnMapping(
                        activeEntity,
                        mapping.sourceHeader,
                        e.target.value || null
                      )
                    }
                    className="mt-1 w-full rounded border border-[#94A3B8] bg-[#0B1222] px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-[#2DD4BF]"
                  >
                    <option value="">-- Ignore Column --</option>
                    {targetFieldSpecs.map((spec) => (
                      <option key={spec.key} value={spec.key}>
                        {spec.label} {spec.required ? "*" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Row-Level Quarantine & Auto-Repair Diff Table */}
      <section className="rounded-xl border border-slate-800 bg-[#162032] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {ENTITIES.map((ent) => (
              <button
                key={ent.id}
                type="button"
                onClick={() => setActiveEntity(ent.id)}
                className={`btn-control rounded-lg px-3 py-1.5 text-xs font-medium ${
                  activeEntity === ent.id
                    ? "bg-[#14B8A6] font-semibold text-[#042F2E]"
                    : "border border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white"
                }`}
              >
                {ent.label} ({audit.entityReports[ent.id].totalRows})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "QUARANTINED", "REPAIRED", "CLEAN"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`btn-control rounded-md px-2.5 py-1 font-mono text-[11px] ${
                  filterMode === mode
                    ? "border border-teal-400/50 bg-teal-500/15 text-teal-200"
                    : "border border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200"
                }`}
              >
                {mode === "ALL"
                  ? "All"
                  : mode === "QUARANTINED"
                    ? `Quarantined (${entityReport.quarantinedRows})`
                    : mode === "REPAIRED"
                      ? `Repaired (${entityReport.repairedRows})`
                      : `Clean (${entityReport.cleanRows})`}
              </button>
            ))}
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            No {activeEntity} rows match the selected filter.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 font-mono text-[11px] text-slate-400">
                  <th className="py-2 pr-3">Row</th>
                  <th className="py-2 pr-3">External ID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Findings &amp; Diffs</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredRows.map((row) => {
                  const rowIssues = entityIssuesByRow.get(row.rowIndex) ?? [];
                  const rowRepairs = row.repairIds
                    .map((id) => entityRepairsById.get(id))
                    .filter((r): r is NonNullable<typeof r> => Boolean(r));

                  const primaryHeaderForFix =
                    rowIssues[0]
                      ? dataset.mappings.find(
                          (m) => m.targetField === rowIssues[0].field
                        )?.sourceHeader ?? dataset.headers[0]
                      : dataset.headers[0];

                  return (
                    <tr key={`${activeEntity}-${row.rowIndex}`} className="align-top">
                      <td className="py-3 pr-3 font-mono text-slate-400 tabular-nums">
                        #{row.rowIndex + 1}
                      </td>
                      <td className="py-3 pr-3 font-mono font-medium text-slate-100">
                        <div>{row.externalId}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {row.repaired.companyName ||
                            row.repaired.fullName ||
                            row.repaired.dealName ||
                            ""}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        {row.status === "QUARANTINED" ? (
                          <div className="flex flex-wrap gap-1">
                            {row.issueCodes.map((code) => (
                              <QuarantineBadge key={code} code={code} />
                            ))}
                          </div>
                        ) : row.status === "REPAIRED" ? (
                          <span className="badge-pill rounded-md border border-teal-400/35 bg-teal-500/12 px-2 py-0.5 font-mono text-[11px] text-teal-300">
                            Repaired ({rowRepairs.filter((r) => r.status === "APPROVED").length}/{rowRepairs.length})
                          </span>
                        ) : (
                          <span className="badge-pill rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                            Clean
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3 space-y-2">
                        {rowIssues.map((iss) => {
                          const fkHeader =
                            iss.code === "QUARANTINE_ORPHAN_FK"
                              ? dataset.mappings.find(
                                  (m) => m.targetField === "accountExternalId"
                                )?.sourceHeader
                              : undefined;
                          return (
                            <div key={iss.id} className="space-y-1.5 text-xs text-rose-200">
                              <div>
                                <span className="font-mono text-rose-300">{iss.field}:</span>{" "}
                                {iss.message}
                              </div>
                              {fkHeader && validAccountOptions.length > 0 ? (
                                <label className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                                  <span>Assign Account</span>
                                  <select
                                    defaultValue=""
                                    onChange={(e) => {
                                      if (!e.target.value) return;
                                      updateRowCell(
                                        activeEntity,
                                        row.rowIndex,
                                        fkHeader,
                                        e.target.value
                                      );
                                    }}
                                    className="rounded border border-[#94A3B8] bg-[#0B1222] px-2 py-1 font-mono text-[11px] text-slate-100 focus:border-[#2DD4BF]"
                                  >
                                    <option value="">Select staged Account...</option>
                                    {validAccountOptions.map((acc) => (
                                      <option key={acc.externalId} value={acc.externalId}>
                                        {acc.externalId} - {acc.companyName}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : null}
                            </div>
                          );
                        })}

                        {rowRepairs.map((rep) => (
                          <div key={rep.id} className="flex flex-wrap items-center justify-between gap-2">
                            <DiffCell
                              before={rep.before}
                              after={rep.after}
                              rule={rep.rule}
                            />
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setRepairStatus(rep.id, "APPROVED")}
                                className={`btn-control rounded px-2 py-0.5 text-[11px] ${
                                  rep.status === "APPROVED"
                                    ? "bg-[#14B8A6] font-semibold text-[#042F2E]"
                                    : "border border-slate-700 text-slate-300 hover:border-teal-400"
                                }`}
                              >
                                <Check size={12} aria-hidden="true" />
                                Approve
                                <span className="sr-only">
                                  {" "}
                                  {row.externalId} {rep.field}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setRepairStatus(rep.id, "REJECTED")}
                                className={`btn-control rounded px-2 py-0.5 text-[11px] ${
                                  rep.status === "REJECTED"
                                    ? "bg-rose-500/25 text-rose-200 border border-rose-400/40"
                                    : "border border-slate-700 text-slate-400 hover:text-rose-200"
                                }`}
                              >
                                <X size={12} aria-hidden="true" />
                                Reject
                                <span className="sr-only">
                                  {" "}
                                  {row.externalId} {rep.field}
                                </span>
                              </button>
                            </div>
                          </div>
                        ))}

                        {rowIssues.length === 0 && rowRepairs.length === 0 ? (
                          <span className="font-mono text-[11px] text-slate-400">
                            {row.repaired.email || row.repaired.vatId || row.repaired.stage || "Validated"}
                            {row.repaired.phone ? ` | ${row.repaired.phone}` : ""}
                          </span>
                        ) : null}

                        {editingCell &&
                        editingCell.entity === activeEntity &&
                        editingCell.rowIndex === row.rowIndex ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              updateRowCell(
                                editingCell.entity,
                                editingCell.rowIndex,
                                editingCell.header,
                                editingCell.value
                              );
                              setEditingCell(null);
                            }}
                            className="mt-2 flex flex-wrap items-center gap-2"
                          >
                            <input
                              type="text"
                              value={editingCell.value}
                              onChange={(e) =>
                                setEditingCell({ ...editingCell, value: e.target.value })
                              }
                              aria-label={`Edit ${editingCell.header}`}
                              className="rounded border border-teal-400/70 bg-[#0F172A] px-2.5 py-1 font-mono text-xs text-slate-100"
                            />
                            <button
                              type="submit"
                              className="btn-control rounded bg-[#14B8A6] px-2.5 py-1 text-[11px] font-semibold text-[#042F2E]"
                            >
                              Save Fix
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCell(null)}
                              className="btn-control rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : null}
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {primaryHeaderForFix ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCell({
                                  entity: activeEntity,
                                  rowIndex: row.rowIndex,
                                  header: primaryHeaderForFix,
                                  value: row.raw[primaryHeaderForFix] ?? "",
                                })
                              }
                              className="btn-control rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:border-teal-400/50"
                            >
                              <PencilSimple size={12} aria-hidden="true" />
                              Edit Cell
                              <span className="sr-only"> {row.externalId}</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              dropStagedRow(activeEntity, row.rowIndex, row.externalId)
                            }
                            className="btn-control rounded border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20"
                          >
                            <Trash size={12} aria-hidden="true" />
                            Exclude
                            <span className="sr-only"> {row.externalId}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
