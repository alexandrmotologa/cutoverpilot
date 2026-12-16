"use client";

import React from "react";
import {
  DownloadSimple,
  CheckCircle,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import { TARGET_PROFILES } from "@/lib/domain/mapper";
import {
  buildCleanEntityCsv,
  buildQuarantineCsv,
} from "@/lib/domain/manifest";
import { useWorkspace } from "@/lib/storage/store";
import type {
  DateLocalePreference,
  EntityKind,
  TargetProfileId,
} from "@/lib/storage/types";
import { downloadTextFile } from "@/lib/utils/download";

const PROFILE_IDS: TargetProfileId[] = ["hubspot", "salesforce", "odoo"];

export default function SchemasPage() {
  const { state, setTargetProfile, updatePolicy, pushToast } = useWorkspace();
  const { activeRun, policy } = state;
  const activeProfile = TARGET_PROFILES[state.activeTargetProfile];

  const exportClean = (entity: EntityKind) => {
    const csv = buildCleanEntityCsv(
      activeRun,
      entity,
      policy.strictFormulaNeutralization
    );
    downloadTextFile(
      `${activeRun.id}_${activeProfile.id}_clean_${entity}.csv`,
      csv,
      "text/csv;charset=utf-8"
    );
    pushToast({
      tone: "success",
      title: `Downloaded clean ${entity} CSV`,
      detail: `Formatted for ${activeProfile.name}.`,
    });
  };

  const exportQuarantine = () => {
    const csv = buildQuarantineCsv(activeRun);
    downloadTextFile(
      `${activeRun.id}_quarantine_errors.csv`,
      csv,
      "text/csv;charset=utf-8"
    );
    pushToast({
      tone: "info",
      title: "Downloaded quarantine error CSV",
      detail: `${activeRun.audit.issues.length} flagged records exported.`,
    });
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#162032] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-50">
              Target CRM Schemas, Validation Rules &amp; Exports
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Select target CRM object definitions, tune dry-run validation strictness, and export clean or quarantined CSVs.
            </p>
          </div>
          <button
            type="button"
            onClick={exportQuarantine}
            className="btn-control rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            <DownloadSimple size={14} aria-hidden="true" />
            Download Quarantine CSV ({activeRun.audit.issues.length})
          </button>
        </div>

        {/* Target Profile Switcher */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {PROFILE_IDS.map((pid) => {
            const p = TARGET_PROFILES[pid];
            const selected = state.activeTargetProfile === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => setTargetProfile(pid)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  selected
                    ? "border-teal-400/60 bg-teal-500/12"
                    : "border-slate-800 bg-[#0F172A]/80 hover:border-slate-600"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">{p.name}</span>
                  {selected ? (
                    <CheckCircle
                      size={18}
                      weight="fill"
                      className="shrink-0 text-teal-400"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <p className="mt-1 font-mono text-[11px] text-teal-300">{p.vendor}</p>
                <p className="mt-2 text-xs text-slate-400">{p.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Validation Policy Rules */}
      <section className="rounded-xl border border-slate-800 bg-[#162032] p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <SlidersHorizontal size={16} className="text-teal-400" aria-hidden="true" />
          Dry-Run Validation Rules
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block rounded-lg border border-slate-800 bg-[#0F172A]/80 p-3 text-xs">
            <span className="font-medium text-slate-200">Readiness Gate (%)</span>
            <input
              type="number"
              min={80}
              max={100}
              value={policy.goThresholdPct}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 80 && v <= 100) {
                  updatePolicy({ goThresholdPct: v });
                }
              }}
              className="mt-2 w-full rounded border border-[#94A3B8] bg-[#0B1222] px-2.5 py-1.5 font-mono text-sm text-slate-100 focus:border-teal-400"
            />
          </label>

          <label className="block rounded-lg border border-slate-800 bg-[#0F172A]/80 p-3 text-xs">
            <span className="font-medium text-slate-200">Date Locale Parser</span>
            <select
              value={policy.dateLocale}
              onChange={(e) =>
                updatePolicy({
                  dateLocale: e.target.value as DateLocalePreference,
                })
              }
              className="mt-2 w-full rounded border border-[#94A3B8] bg-[#0B1222] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-teal-400"
            >
              <option value="AUTO">Auto-Detect (Flag Ambiguous)</option>
              <option value="EU_DMY">EU Standard (DD/MM/YYYY)</option>
              <option value="US_MDY">US Standard (MM/DD/YYYY)</option>
            </select>
          </label>

          <label className="block rounded-lg border border-slate-800 bg-[#0F172A]/80 p-3 text-xs">
            <span className="font-medium text-slate-200">Fallback Country ISO</span>
            <select
              value={policy.defaultCountryCode}
              onChange={(e) =>
                updatePolicy({ defaultCountryCode: e.target.value })
              }
              className="mt-2 w-full rounded border border-[#94A3B8] bg-[#0B1222] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-teal-400"
            >
              <option value="MD">MD (+373)</option>
              <option value="RO">RO (+40)</option>
              <option value="DE">DE (+49)</option>
              <option value="GB">GB (+44)</option>
              <option value="US">US (+1)</option>
            </select>
          </label>

          <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800 bg-[#0F172A]/80 p-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="font-medium text-slate-200">Strict FK Gate</span>
              <input
                type="checkbox"
                checked={policy.strictFkMode}
                onChange={(e) => updatePolicy({ strictFkMode: e.target.checked })}
                className="h-4 w-4 accent-[#14B8A6]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="font-medium text-slate-200">Strict Formula Guard</span>
              <input
                type="checkbox"
                checked={policy.strictFormulaNeutralization}
                onChange={(e) =>
                  updatePolicy({ strictFormulaNeutralization: e.target.checked })
                }
                className="h-4 w-4 accent-[#14B8A6]"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Per-Entity Schema Spec + Clean Export Buttons */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {(["accounts", "contacts", "deals"] as EntityKind[]).map((entity) => {
          const fields = activeProfile.fields[entity];
          const report = activeRun.audit.entityReports[entity];
          const cleanExportCount = report.totalRows - report.quarantinedRows;

          return (
            <section
              key={entity}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#162032] p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <h3 className="text-sm font-semibold capitalize text-slate-100">
                    {entity} Schema
                  </h3>
                  <span className="badge-pill rounded bg-teal-500/15 px-2 py-0.5 font-mono text-[11px] tabular-nums text-teal-300">
                    {cleanExportCount} ready
                  </span>
                </div>

                <ul className="mt-3 divide-y divide-slate-800/80">
                  {fields.map((f) => (
                    <li
                      key={f.key}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-slate-200">{f.key}</span>
                        <span className="ml-2 text-slate-400">{f.label}</span>
                      </div>
                      <span
                        className={`badge-pill rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          f.required
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {f.required ? "Required" : f.type}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => exportClean(entity)}
                className="btn-control mt-4 w-full rounded-lg bg-[#14B8A6] px-3 py-2 text-xs font-semibold text-[#042F2E] hover:bg-teal-300"
              >
                <DownloadSimple size={14} aria-hidden="true" />
                Download Clean {entity.charAt(0).toUpperCase() + entity.slice(1)} CSV
              </button>
            </section>
          );
        })}
      </div>
    </div>
  );
}
