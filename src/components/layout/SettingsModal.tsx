"use client";

import React, { useEffect, useState } from "react";
import { X, Key, WebhooksLogo, Database, ArrowCounterClockwise } from "@phosphor-icons/react";
import { useWorkspace } from "@/lib/storage/store";

function SettingsModalBody({ onClose }: { onClose: () => void }) {
  const {
    state,
    persistenceMode,
    webhookUrl,
    byokApiKey,
    setWebhookUrl,
    setByokApiKey,
    updatePolicy,
    resetToLegacySeed,
    pushToast,
  } = useWorkspace();

  const [draftWebhook, setDraftWebhook] = useState(webhookUrl);
  const [draftKey, setDraftKey] = useState(byokApiKey);
  const [threshold, setThreshold] = useState(String(state.policy.goThresholdPct));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setWebhookUrl(draftWebhook);
    setByokApiKey(draftKey);
    const parsedThreshold = Number(threshold);
    if (Number.isFinite(parsedThreshold) && parsedThreshold >= 80 && parsedThreshold <= 100) {
      updatePolicy({ goThresholdPct: parsedThreshold });
    }
    pushToast({
      tone: "success",
      title: "Settings saved",
      detail: "Workspace threshold, webhook URL, and BYOK key updated locally.",
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-700/80 bg-[#162032] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-700/70 pb-3">
          <h2 id="settings-modal-title" className="text-base font-semibold text-slate-100">
            Workspace Configuration
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="btn-control rounded-md border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="rounded-lg border border-slate-700/60 bg-slate-900/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <Database size={15} className="text-teal-400" aria-hidden="true" />
                Persistence Layer
              </span>
              <span className="badge-pill rounded bg-teal-500/15 px-2 py-0.5 font-mono text-[11px] text-teal-300">
                {persistenceMode === "supabase" ? "Supabase Postgres + RLS" : "Browser Local Storage"}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              Workspace ID: {state.workspaceId}
            </p>
          </div>

          <div>
            <label
              htmlFor="settings-threshold"
              className="block text-xs font-medium text-slate-200"
            >
              Go/No-Go Readiness Threshold (%)
            </label>
            <input
              id="settings-threshold"
              type="number"
              min={80}
              max={100}
              step={1}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-400 bg-[#0F172A] px-3 py-2 font-mono text-sm text-slate-100 focus:border-teal-400"
            />
          </div>

          <div>
            <label
              htmlFor="settings-webhook"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
            >
              <WebhooksLogo size={14} className="text-teal-400" aria-hidden="true" />
              War-Room Webhook URL (HTTPS only)
            </label>
            <input
              id="settings-webhook"
              type="url"
              placeholder="https://hooks.slack.com/services/..."
              value={draftWebhook}
              onChange={(e) => setDraftWebhook(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-400 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-teal-400"
            />
          </div>

          <div>
            <label
              htmlFor="settings-byok"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
            >
              <Key size={14} className="text-amber-400" aria-hidden="true" />
              Optional Gemini BYOK API Key (browser-local only)
            </label>
            <input
              id="settings-byok"
              type="password"
              placeholder="AIza..."
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-400 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-teal-400"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/70 pt-3">
            <button
              type="button"
              onClick={() => {
                resetToLegacySeed();
                onClose();
              }}
              className="btn-control rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-400 hover:text-white"
            >
              <ArrowCounterClockwise size={14} aria-hidden="true" />
              Restore ERP Sample
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-control rounded-lg border border-slate-700 bg-transparent px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-control rounded-lg bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-[#042F2E] hover:bg-teal-300"
              >
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <SettingsModalBody onClose={onClose} />;
}
