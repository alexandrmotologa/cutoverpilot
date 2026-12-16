"use client";

import React from "react";
import { CheckCircle, WarningCircle, XCircle, Info, SpinnerGap } from "@phosphor-icons/react";
import type { QuarantineCode } from "@/lib/storage/types";

export const QUARANTINE_LABELS: Record<QuarantineCode, string> = {
  QUARANTINE_MISSING_REQUIRED: "Missing Required",
  QUARANTINE_INVALID_TYPE: "Invalid Type",
  QUARANTINE_ORPHAN_FK: "Orphan FK",
  DUPLICATE_ENTITY: "Duplicate Entity",
  AMBIGUOUS_DATE_LOCALE: "Ambiguous Date",
  INVALID_PHONE_E164: "Invalid E.164 Phone",
};

export function HitlBadge({
  owner,
}: {
  owner: "AUTOPILOT" | "HUMAN_GATE";
}) {
  if (owner === "AUTOPILOT") {
    return (
      <span className="badge-pill rounded-md border border-teal-500/35 bg-teal-500/12 px-2 py-0.5 font-mono text-[11px] font-medium text-teal-300">
        Autopilot
      </span>
    );
  }
  return (
    <span className="badge-pill rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-300">
      Human Gate
    </span>
  );
}

export function GateStatusBadge({
  status,
}: {
  status: "GO_READY" | "NO_GO_BLOCKED";
}) {
  if (status === "GO_READY") {
    return (
      <span className="badge-pill rounded-full border border-teal-400/40 bg-teal-500/15 px-3 py-1 font-mono text-xs font-semibold text-teal-300">
        <CheckCircle size={15} weight="fill" aria-hidden="true" />
        Go Ready
      </span>
    );
  }
  return (
    <span className="badge-pill rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 font-mono text-xs font-semibold text-rose-300">
      <XCircle size={15} weight="fill" aria-hidden="true" />
      No-Go Blocked
    </span>
  );
}

export function QuarantineBadge({ code }: { code: QuarantineCode }) {
  const isOrphanOrMissing =
    code === "QUARANTINE_ORPHAN_FK" ||
    code === "QUARANTINE_MISSING_REQUIRED" ||
    code === "QUARANTINE_INVALID_TYPE";

  const colorClasses = isOrphanOrMissing
    ? "border-rose-400/40 bg-rose-500/15 text-rose-300"
    : "border-amber-400/40 bg-amber-500/15 text-amber-300";

  return (
    <span
      className={`badge-pill rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${colorClasses}`}
    >
      <WarningCircle size={13} weight="fill" aria-hidden="true" />
      {QUARANTINE_LABELS[code]}
    </span>
  );
}

export function DiffCell({
  before,
  after,
  rule,
}: {
  before: string;
  after: string;
  rule?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300 line-through decoration-rose-400/60">
        {before || "(empty)"}
      </span>
      <span className="text-slate-400" aria-hidden="true">
        -&gt;
      </span>
      <span className="rounded bg-teal-500/15 px-1.5 py-0.5 text-teal-300">
        {after || "(empty)"}
      </span>
      {rule ? (
        <span className="badge-pill rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-300">
          {rule}
        </span>
      ) : null}
    </div>
  );
}

export function ActionLoader({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-lg border border-teal-400/40 bg-[#162032] px-3.5 py-2 text-xs font-medium text-teal-200 shadow-lg"
    >
      <SpinnerGap size={16} className="animate-spin text-teal-400" aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: Array<{
    id: string;
    tone: "success" | "warning" | "error" | "info";
    title: string;
    detail?: string;
  }>;
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed right-4 bottom-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((toast) => {
        const borderTone =
          toast.tone === "success"
            ? "border-teal-400/45"
            : toast.tone === "warning"
            ? "border-amber-400/45"
            : toast.tone === "error"
            ? "border-rose-400/45"
            : "border-slate-600";

        return (
          <div
            key={toast.id}
            className={`flex items-start justify-between gap-3 rounded-lg border ${borderTone} bg-[#162032] p-3 shadow-xl`}
          >
            <div className="flex items-start gap-2.5">
              {toast.tone === "success" ? (
                <CheckCircle size={18} className="mt-0.5 shrink-0 text-teal-400" aria-hidden="true" />
              ) : toast.tone === "warning" ? (
                <WarningCircle size={18} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
              ) : toast.tone === "error" ? (
                <XCircle size={18} className="mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
              ) : (
                <Info size={18} className="mt-0.5 shrink-0 text-slate-300" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-100">{toast.title}</p>
                {toast.detail ? (
                  <p className="mt-0.5 text-xs text-slate-300">{toast.detail}</p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="btn-control rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              Close
            </button>
          </div>
        );
      })}
    </div>
  );
}
