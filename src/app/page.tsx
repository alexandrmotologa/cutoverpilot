"use client";

import React from "react";
import Link from "next/link";
import {
  CheckCircle,
  WarningCircle,
  ArrowRight,
  PaperPlaneTilt,
  ShieldCheck,
  TerminalWindow,
  ClockCounterClockwise,
} from "@phosphor-icons/react";
import { useWorkspace } from "@/lib/storage/store";
import { TARGET_PROFILES } from "@/lib/domain/mapper";
import type { PipelineStage } from "@/lib/storage/types";
import {
  DiffCell,
  GateStatusBadge,
  HitlBadge,
  QuarantineBadge,
} from "@/components/shared/UiPrimitives";

const PIPELINE_STAGES: Array<{
  id: PipelineStage;
  label: string;
  href: string;
}> = [
  { id: "UPLOAD", label: "Upload", href: "/dry-run" },
  { id: "MAP", label: "Map", href: "/dry-run" },
  { id: "DRY_RUN", label: "6-Pass Dry-Run", href: "/dry-run" },
  { id: "QUARANTINE", label: "Quarantine Diff", href: "/dry-run" },
  { id: "GO_NO_GO", label: "Go/No-Go", href: "/runbook" },
];

const STAGE_ORDER: Record<PipelineStage, number> = {
  UPLOAD: 0,
  MAP: 1,
  DRY_RUN: 2,
  QUARANTINE: 3,
  GO_NO_GO: 4,
};

const MATRIX_ROWS: Array<{
  stage: string;
  owner: "AUTOPILOT" | "HUMAN_GATE";
  rule: string;
}> = [
  {
    stage: "RFC-4180 CSV Intake & Delimiter Scan",
    owner: "AUTOPILOT",
    rule: "Enforces 5 MB / 2,500-row cap, strips BOM, and normalizes ragged columns.",
  },
  {
    stage: "CRM Header Alias & Schema Mapping",
    owner: "AUTOPILOT",
    rule: "Infers field mapping via LLM or deterministic alias table; manual overrides stay locked.",
  },
  {
    stage: "Orphan FK & Duplicate VAT Detection",
    owner: "AUTOPILOT",
    rule: "Quarantines Contacts/Deals missing a staged Account and flags colliding VAT/IDNO keys.",
  },
  {
    stage: "UTF-8 Mojibake & E.164 Diff Approval",
    owner: "HUMAN_GATE",
    rule: "Engineer reviews Before/After diacritics and phone normalizations before clean export.",
  },
  {
    stage: "Go/No-Go Sign-Off & SHA-256 Seal",
    owner: "HUMAN_GATE",
    rule: "Requires >= 98% readiness, 0 orphan FKs, and dual Engineer + Client Sponsor sign-off.",
  },
];

export default function CommandCenterPage() {
  const {
    state,
    approveAllPendingRepairs,
    setRepairStatus,
    dispatchWarRoomWebhook,
    resetToLegacySeed,
  } = useWorkspace();

  const { activeRun, policy, auditLog, outbox } = state;
  const { audit } = activeRun;
  const profile = TARGET_PROFILES[activeRun.targetProfile];
  const currentStageIdx = STAGE_ORDER[activeRun.stage];

  // SVG Ring math (radius 54 -> circumference ~ 339.29)
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const clampedPct = Math.max(0, Math.min(100, audit.readinessPct));
  const strokeDashoffset = circumference - (clampedPct / 100) * circumference;
  const thresholdAngle = (policy.goThresholdPct / 100) * 360 - 90;
  const rad = (thresholdAngle * Math.PI) / 180;
  const markerX = 70 + radius * Math.cos(rad);
  const markerY = 70 + radius * Math.sin(rad);

  const visibleRepairs = audit.repairs.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Top 5-Stage Live Pipeline Stepper + 98% Readiness Ring + UTF-8/E.164 Diff Ticker */}
      <section className="rounded-xl border border-slate-800 bg-[#162032] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
              {activeRun.runName}
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-400">
              Target: {profile.name} | Staged: {audit.totalRows} rows | Threshold: {policy.goThresholdPct}%
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dry-run"
              className="btn-control rounded-lg bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-[#042F2E] hover:bg-teal-300"
            >
              Open Quarantine Workbench
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link
              href="/runbook"
              className="btn-control rounded-lg border border-slate-700 bg-slate-800/90 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              Go/No-Go Gate
            </Link>
          </div>
        </div>

        {/* 5-Stage Pipeline Stepper */}
        <ol
          aria-label="5-stage migration pipeline"
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
        >
          {PIPELINE_STAGES.map((stage, idx) => {
            const isComplete =
              idx < currentStageIdx ||
              (stage.id === "GO_NO_GO" && audit.gateStatus === "GO_READY");
            const isCurrent = idx === currentStageIdx && !isComplete;

            return (
              <li key={stage.id}>
                <Link
                  href={stage.href}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                    isCurrent
                      ? "border-teal-400/55 bg-teal-500/12 text-teal-100"
                      : isComplete
                        ? "border-slate-700/80 bg-slate-800/50 text-slate-200 hover:border-slate-600"
                        : "border-slate-800 bg-[#0F172A]/60 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 font-medium">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
                        isCurrent
                          ? "bg-[#14B8A6] text-[#042F2E]"
                          : isComplete
                            ? "bg-teal-500/20 text-teal-300"
                            : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span>{stage.label}</span>
                  </span>
                  {isComplete ? (
                    <CheckCircle
                      size={15}
                      weight="fill"
                      className="shrink-0 text-teal-400"
                      aria-hidden="true"
                    />
                  ) : isCurrent ? (
                    <WarningCircle
                      size={15}
                      weight="fill"
                      className="shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ol>

        {/* 98% Readiness Ring + Live UTF-8/E.164 Diff Ticker */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0F172A]/85 p-4 sm:flex-row lg:col-span-5">
            <div className="relative h-[140px] w-[140px] shrink-0">
              <svg
                viewBox="0 0 140 140"
                className="h-full w-full"
                role="img"
                aria-label={`Migration readiness ${audit.readinessPct.toFixed(1)} percent against ${policy.goThresholdPct} percent threshold`}
              >
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.16)"
                  strokeWidth="10"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={
                    audit.gateStatus === "GO_READY"
                      ? "#14B8A6"
                      : audit.readinessPct >= 85
                        ? "#F59E0B"
                        : "#F43F5E"
                  }
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  transform="rotate(-90 70 70)"
                />
                <circle
                  cx={markerX}
                  cy={markerY}
                  r="4"
                  fill="#F8FAFC"
                  stroke="#0F172A"
                  strokeWidth="1.5"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-2xl font-bold tabular-nums text-slate-50">
                  {audit.readinessPct.toFixed(1)}%
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  Gate {policy.goThresholdPct}%
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  Readiness Gate
                </span>
                <GateStatusBadge status={audit.gateStatus} />
              </div>

              <div className="space-y-1 font-mono text-xs text-slate-300 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Clean rows</span>
                  <span>{audit.cleanRows}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Approved repairs</span>
                  <span className="text-teal-300">
                    {audit.approvedRepairedRows} / {audit.repairedRows}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Quarantined rows</span>
                  <span className="text-rose-300">{audit.quarantinedRows}</span>
                </div>
              </div>

              {audit.gateBlockReasons.length > 0 ? (
                <div className="space-y-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                  <ul className="space-y-1">
                    {audit.gateBlockReasons.map((reason) => (
                      <li key={reason} className="flex items-start gap-1.5">
                        <span aria-hidden="true">-</span>
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/dry-run?filter=QUARANTINED"
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-teal-300 hover:underline"
                  >
                    Review blockers in Dry-Run Workbench
                    <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <p className="rounded-md border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-xs text-teal-200">
                  All 6 dry-run passes clear. Ready for dual sign-off on Runbook.
                </p>
              )}
            </div>
          </div>

          {/* Live UTF-8 / E.164 Repair Diff Ticker */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0F172A]/85 p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <TerminalWindow size={16} className="shrink-0 text-teal-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-100">
                  UTF-8 &amp; E.164 Repair Ticker
                </h2>
                <span className="badge-pill rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-300">
                  {audit.pendingRepairsCount} pending
                </span>
              </div>

              <button
                type="button"
                disabled={audit.pendingRepairsCount === 0}
                onClick={approveAllPendingRepairs}
                className="btn-control rounded-md bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-[#042F2E] hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Approve All Repairs
              </button>
            </div>

            {visibleRepairs.length === 0 ? (
              <div className="flex flex-1 items-center justify-between gap-3 py-6 text-xs text-slate-400">
                <span>No pending UTF-8 or E.164 repair diffs in current run.</span>
                <button
                  type="button"
                  onClick={resetToLegacySeed}
                  className="btn-control rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                >
                  Load ERP Sample
                </button>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-800/80">
                {visibleRepairs.map((repair) => (
                  <li
                    key={repair.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                        <span className="text-slate-200">{repair.externalId}</span>
                        <span>{repair.entity}.{repair.field}</span>
                      </div>
                      <DiffCell
                        before={repair.before}
                        after={repair.after}
                        rule={repair.rule}
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      {repair.status === "APPROVED" ? (
                        <span className="badge-pill rounded bg-teal-500/15 px-2 py-1 font-mono text-[11px] text-teal-300">
                          Approved
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRepairStatus(repair.id, "APPROVED")}
                          className="btn-control rounded border border-teal-500/40 bg-teal-500/10 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
                        >
                          Approve
                          <span className="sr-only">
                            {" "}
                            {repair.externalId} {repair.field}
                          </span>
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Live Operational Counters */}
      <section aria-label="Pipeline telemetry" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#162032] p-4">
          <p className="text-xs font-medium text-slate-400">Records Staged</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-50">
            {audit.totalRows}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
            {audit.entityReports.accounts.totalRows} acct / {audit.entityReports.contacts.totalRows} cont / {audit.entityReports.deals.totalRows} deal
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#162032] p-4">
          <p className="text-xs font-medium text-slate-400">Orphan Foreign Keys</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-300">
            {audit.orphanFkCount}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Strict FK mode: {policy.strictFkMode ? "Blocking" : "Advisory"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#162032] p-4">
          <p className="text-xs font-medium text-slate-400">Duplicates &amp; Date Flags</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-300">
            {audit.duplicateCount + audit.ambiguousDateCount}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
            {audit.duplicateCount} dupes / {audit.ambiguousDateCount} ambiguous dates
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#162032] p-4">
          <p className="text-xs font-medium text-slate-400">Active Quarantine Queue</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-50">
            {audit.issues.length}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {audit.issues.slice(0, 2).map((iss) => (
              <QuarantineBadge key={iss.id} code={iss.code} />
            ))}
          </div>
        </div>
      </section>

      {/* Autopilot vs Human Gate Matrix + Audit Outbox */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-800 bg-[#162032] p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-teal-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">
                Autopilot vs. Human Responsibility Matrix
              </h2>
            </div>
          </div>

          <div className="mt-3 divide-y divide-slate-800/80">
            {MATRIX_ROWS.map((item) => (
              <div
                key={item.stage}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100">{item.stage}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{item.rule}</p>
                </div>
                <HitlBadge owner={item.owner} />
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-[#162032] p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ClockCounterClockwise size={18} className="text-amber-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">
                Audit Log &amp; War-Room Outbox
              </h2>
            </div>
            <button
              type="button"
              onClick={() => dispatchWarRoomWebhook()}
              className="btn-control rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-teal-400/50 hover:text-white"
            >
              <PaperPlaneTilt size={13} aria-hidden="true" />
              Notify War Room
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {auditLog.slice(0, 4).map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-slate-800 bg-[#0F172A]/75 p-3"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
                  <span className="text-teal-300">{entry.actor}</span>
                  <span>{new Date(entry.createdAt).toISOString().slice(11, 19)} UTC</span>
                </div>
                <p className="mt-1 text-xs text-slate-200">{entry.summary}</p>
              </div>
            ))}

            {outbox.slice(0, 2).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0F172A]/50 px-3 py-2 font-mono text-[11px]"
              >
                <span className="truncate text-slate-300">
                  {item.recipient} ({item.channel})
                </span>
                <span
                  className={`badge-pill rounded px-2 py-0.5 ${
                    item.status === "SENT"
                      ? "bg-teal-500/15 text-teal-300"
                      : item.status === "FAILED"
                        ? "bg-rose-500/15 text-rose-300"
                        : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
