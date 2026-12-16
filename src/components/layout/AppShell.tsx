"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  GitBranch,
  Funnel,
  ClipboardText,
  SlidersHorizontal,
  GearSix,
  List,
  X,
} from "@phosphor-icons/react";
import { useWorkspace } from "@/lib/storage/store";
import {
  ActionLoader,
  GateStatusBadge,
  ToastViewport,
} from "@/components/shared/UiPrimitives";
import { SettingsModal } from "@/components/layout/SettingsModal";

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: GitBranch },
  { href: "/dry-run", label: "Dry-Run & Quarantine", icon: Funnel },
  { href: "/runbook", label: "Go/No-Go Runbook", icon: ClipboardText },
  { href: "/schemas", label: "Target Schemas", icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { state, busyAction, toasts, dismissToast } = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-[100dvh] bg-[#0F172A] text-[#F8FAFC]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#14B8A6] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#042F2E]"
      >
        Skip to main content
      </a>
      <header className="no-print sticky top-0 z-40 border-b border-slate-800/90 bg-[#0F172A]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="btn-control flex items-center gap-2.5 rounded-lg py-1 pr-2 text-left"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-teal-400/40 bg-teal-500/15 font-mono text-xs font-bold text-teal-300">
                CP
              </span>
              <span className="font-semibold tracking-tight text-slate-100">
                CutoverPilot
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 lg:flex"
            >
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`btn-control rounded-lg px-3 py-1.5 text-xs font-medium ${
                      active
                        ? "border border-teal-400/35 bg-teal-500/15 text-teal-200"
                        : "border border-transparent text-slate-300 hover:bg-slate-800/80 hover:text-white"
                    }`}
                  >
                    <Icon size={15} weight={active ? "fill" : "regular"} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <GateStatusBadge status={state.activeRun.audit.gateStatus} />
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open workspace settings"
              className="btn-control rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              <GearSix size={15} aria-hidden="true" />
              <span className="hidden md:inline">Settings</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="btn-control rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-200 lg:hidden"
            >
              {mobileMenuOpen ? <X size={16} /> : <List size={16} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-slate-800 bg-[#162032] px-4 py-3 lg:hidden"
          >
            <div className="flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`btn-control justify-start rounded-lg px-3 py-2 text-xs font-medium ${
                      active
                        ? "border border-teal-400/35 bg-teal-500/15 text-teal-200"
                        : "border border-transparent text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6"
      >
        {children}
      </main>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ActionLoader label={busyAction} />
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
