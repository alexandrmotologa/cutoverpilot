"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createSeedWorkspaceState } from "@/lib/data/seed";
import { runSixPassAudit } from "@/lib/domain/auditor";
import { parseCsvText } from "@/lib/domain/csv";
import { computeRunManifestSha256 } from "@/lib/domain/manifest";
import { buildDeterministicMappings } from "@/lib/domain/mapper";
import {
  getOrCreateWorkspaceId,
  loadByokApiKey,
  loadLocalWorkspace,
  loadWebhookUrlSetting,
  saveByokApiKey,
  saveLocalWorkspace,
  saveWebhookUrlSetting,
} from "@/lib/storage/local-store";
import type {
  CutoverPolicy,
  EntityKind,
  GoNoGoSignOff,
  PipelineStage,
  RepairStatus,
  TargetProfileId,
  WorkspaceState,
} from "@/lib/storage/types";

export interface ToastMessage {
  id: string;
  tone: "success" | "warning" | "error" | "info";
  title: string;
  detail?: string;
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  hydrated: boolean;
  persistenceMode: "local" | "supabase";
  busyAction: string | null;
  toasts: ToastMessage[];
  webhookUrl: string;
  byokApiKey: string;
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, "id">) => void;
  setWebhookUrl: (url: string) => void;
  setByokApiKey: (key: string) => void;
  setTargetProfile: (profile: TargetProfileId) => void;
  updatePolicy: (patch: Partial<CutoverPolicy>) => void;
  setPipelineStage: (stage: PipelineStage) => void;
  uploadEntityCsv: (entity: EntityKind, fileName: string, rawText: string) => Promise<boolean>;
  autoMapEntityColumns: (entity: EntityKind) => Promise<void>;
  updateColumnMapping: (entity: EntityKind, sourceHeader: string, targetField: string | null) => void;
  setRepairStatus: (repairId: string, status: RepairStatus) => void;
  approveAllPendingRepairs: () => void;
  updateRowCell: (entity: EntityKind, rowIndex: number, sourceHeader: string, nextValue: string) => void;
  dropStagedRow: (entity: EntityKind, rowIndex: number, externalId: string) => void;
  updateSignOff: (patch: Partial<GoNoGoSignOff>) => void;
  sealCutoverManifest: () => Promise<string | null>;
  dispatchWarRoomWebhook: () => Promise<boolean>;
  resetToLegacySeed: () => void;
  clearWorkspaceStaging: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function computeStageFromAudit(state: WorkspaceState): PipelineStage {
  const { audit } = state.activeRun;
  if (audit.totalRows === 0) return "UPLOAD";
  if (audit.gateStatus === "GO_READY") return "GO_NO_GO";
  if (audit.quarantinedRows > 0 || audit.pendingRepairsCount > 0) return "QUARANTINE";
  return "DRY_RUN";
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(() =>
    createSeedWorkspaceState("ws_cutover_demo")
  );
  const [hydrated, setHydrated] = useState(false);
  const [persistenceMode, setPersistenceMode] = useState<"local" | "supabase">("local");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [webhookUrl, setWebhookUrlState] = useState("");
  const [byokApiKey, setByokApiKeyState] = useState("");
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushToast = useCallback((toast: Omit<ToastMessage, "id">) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistState = useCallback((next: WorkspaceState) => {
    saveLocalWorkspace(next);
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
        });
        if (res.ok) {
          const data = (await res.json()) as { mode?: "local" | "supabase" };
          if (data.mode) setPersistenceMode(data.mode);
        }
      } catch {
        // Local storage remains authoritative offline
      }
    }, 350);
  }, []);

  const commit = useCallback(
    (updater: (prev: WorkspaceState) => WorkspaceState) => {
      setState((prev) => {
        const next = updater(prev);
        persistState(next);
        return next;
      });
    },
    [persistState]
  );

  useEffect(() => {
    let cancelled = false;
    const local = loadLocalWorkspace();
    const workspaceId = getOrCreateWorkspaceId();

    Promise.resolve().then(() => {
      if (cancelled) return;
      setState(local);
      setWebhookUrlState(loadWebhookUrlSetting());
      setByokApiKeyState(loadByokApiKey());
      setHydrated(true);
    });

    fetch(`/api/workspace?workspaceId=${encodeURIComponent(workspaceId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { mode?: "local" | "supabase"; workspace?: WorkspaceState | null } | null) => {
        if (cancelled || !data) return;
        if (data.mode) setPersistenceMode(data.mode);
        if (data.workspace) {
          setState(data.workspace);
          saveLocalWorkspace(data.workspace);
        } else if (data.mode === "supabase") {
          persistState(local);
        }
      })
      .catch(() => {
        // Ignore network error during initial hydration
      });

    return () => {
      cancelled = true;
    };
  }, [persistState]);

  const setWebhookUrl = useCallback((url: string) => {
    setWebhookUrlState(url);
    saveWebhookUrlSetting(url);
  }, []);

  const setByokApiKey = useCallback((key: string) => {
    setByokApiKeyState(key);
    saveByokApiKey(key);
  }, []);

  const reAuditRun = useCallback(
    (
      base: WorkspaceState,
      overrides?: {
        datasets?: WorkspaceState["activeRun"]["datasets"];
        targetProfile?: TargetProfileId;
        policy?: CutoverPolicy;
        repairs?: WorkspaceState["activeRun"]["audit"]["repairs"];
        issues?: WorkspaceState["activeRun"]["audit"]["issues"];
        mappingSource?: WorkspaceState["activeRun"]["mappingSource"];
        mappingProvider?: string;
        auditSummary?: string;
        actionName?: string;
      }
    ): WorkspaceState => {
      const targetProfile = overrides?.targetProfile ?? base.activeTargetProfile;
      const policy = overrides?.policy ?? base.policy;
      const datasets = overrides?.datasets ?? base.activeRun.datasets;
      const audit = runSixPassAudit({
        datasets,
        targetProfile,
        policy,
        priorRepairs: overrides?.repairs ?? base.activeRun.audit.repairs,
        priorIssues: overrides?.issues ?? base.activeRun.audit.issues,
      });

      const now = new Date().toISOString();
      const updatedRun = {
        ...base.activeRun,
        targetProfile,
        datasets,
        audit,
        mappingSource: overrides?.mappingSource ?? base.activeRun.mappingSource,
        mappingProvider: overrides?.mappingProvider ?? base.activeRun.mappingProvider,
        manifestSha256: "",
        updatedAt: now,
      };

      const nextState: WorkspaceState = {
        ...base,
        activeTargetProfile: targetProfile,
        policy,
        activeRun: {
          ...updatedRun,
          stage: computeStageFromAudit({ ...base, activeRun: updatedRun }),
        },
        signOff: {
          ...base.signOff,
          orphanFksReviewed: audit.orphanFkCount === 0,
        },
        auditLog: overrides?.auditSummary
          ? [
              {
                id: `log_${Date.now()}`,
                actor: "Solutions Engineer",
                action: overrides.actionName ?? "AUDIT_UPDATED",
                targetId: updatedRun.id,
                summary: overrides.auditSummary,
                createdAt: now,
              },
              ...base.auditLog,
            ].slice(0, 50)
          : base.auditLog,
        metrics: {
          ...base.metrics,
          rowsAudited: audit.totalRows,
        },
      };

      return nextState;
    },
    []
  );

  const setTargetProfile = useCallback(
    (profile: TargetProfileId) => {
      commit((prev) => {
        const remappedDatasets = {
          accounts: {
            ...prev.activeRun.datasets.accounts,
            mappings: buildDeterministicMappings(
              prev.activeRun.datasets.accounts.headers,
              "accounts",
              profile
            ),
          },
          contacts: {
            ...prev.activeRun.datasets.contacts,
            mappings: buildDeterministicMappings(
              prev.activeRun.datasets.contacts.headers,
              "contacts",
              profile
            ),
          },
          deals: {
            ...prev.activeRun.datasets.deals,
            mappings: buildDeterministicMappings(
              prev.activeRun.datasets.deals.headers,
              "deals",
              profile
            ),
          },
        };
        return reAuditRun(prev, {
          targetProfile: profile,
          datasets: remappedDatasets,
          actionName: "SWITCH_TARGET_PROFILE",
          auditSummary: `Switched target schema profile to ${profile} and re-ran 6-pass audit.`,
        });
      });
      pushToast({
        tone: "info",
        title: "Target schema switched",
        detail: `Re-mapped staged CSV columns to ${profile.toUpperCase()} profile.`,
      });
    },
    [commit, pushToast, reAuditRun]
  );

  const updatePolicy = useCallback(
    (patch: Partial<CutoverPolicy>) => {
      commit((prev) => {
        const nextPolicy = { ...prev.policy, ...patch };
        return reAuditRun(prev, {
          policy: nextPolicy,
          actionName: "UPDATE_POLICY",
          auditSummary: `Updated validation policy (threshold ${nextPolicy.goThresholdPct}%, locale ${nextPolicy.dateLocale}, strict FK ${nextPolicy.strictFkMode ? "ON" : "OFF"}).`,
        });
      });
      pushToast({
        tone: "success",
        title: "Validation policy updated",
        detail: "6-pass dry-run audit recalculated.",
      });
    },
    [commit, pushToast, reAuditRun]
  );

  const setPipelineStage = useCallback(
    (stage: PipelineStage) => {
      commit((prev) => ({
        ...prev,
        activeRun: {
          ...prev.activeRun,
          stage,
        },
      }));
    },
    [commit]
  );

  const uploadEntityCsv = useCallback(
    async (entity: EntityKind, fileName: string, rawText: string): Promise<boolean> => {
      setBusyAction(`Parsing ${fileName}...`);
      try {
        const parsed = parseCsvText(rawText);
        const mappings = buildDeterministicMappings(
          parsed.headers,
          entity,
          state.activeTargetProfile
        );

        commit((prev) => {
          const nextDatasets = {
            ...prev.activeRun.datasets,
            [entity]: {
              entity,
              fileName,
              delimiter: parsed.delimiter,
              byteSize: parsed.byteSize,
              headers: parsed.headers,
              rows: parsed.rows,
              mappings,
            },
          };
          const next = reAuditRun(prev, {
            datasets: nextDatasets,
            actionName: "CSV_UPLOADED",
            auditSummary: `Uploaded ${fileName} (${parsed.rows.length} ${entity} rows, delimiter "${parsed.delimiter}").`,
          });
          return {
            ...next,
            metrics: {
              ...next.metrics,
              runsExecuted: next.metrics.runsExecuted + 1,
            },
          };
        });

        pushToast({
          tone: parsed.warnings.length > 0 ? "warning" : "success",
          title: `Staged ${parsed.rows.length} ${entity} rows`,
          detail: parsed.warnings[0] ?? `${fileName} passed RFC-4180 intake validation.`,
        });
        return true;
      } catch (err) {
        pushToast({
          tone: "error",
          title: `Failed to parse ${fileName}`,
          detail: err instanceof Error ? err.message : "Invalid CSV file.",
        });
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [commit, pushToast, reAuditRun, state.activeTargetProfile]
  );

  const autoMapEntityColumns = useCallback(
    async (entity: EntityKind) => {
      const ds = state.activeRun.datasets[entity];
      if (ds.headers.length === 0) {
        pushToast({
          tone: "warning",
          title: `No ${entity} headers staged`,
          detail: "Upload a CSV file before running column mapping.",
        });
        return;
      }

      setBusyAction(`Mapping ${entity} columns...`);
      try {
        const res = await fetch("/api/ai/map-schema", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entity,
            targetProfile: state.activeTargetProfile,
            headers: ds.headers,
            sampleRows: ds.rows.slice(0, 2),
            userApiKey: byokApiKey || undefined,
          }),
        });

        const data = (await res.json()) as {
          mappings?: WorkspaceState["activeRun"]["datasets"]["accounts"]["mappings"];
          source?: "deterministic" | "llm";
          provider?: string;
          note?: string;
          error?: string;
        };

        if (!res.ok || !data.mappings) {
          throw new Error(data.error ?? "Schema mapping request failed.");
        }

        commit((prev) => {
          const nextDatasets = {
            ...prev.activeRun.datasets,
            [entity]: {
              ...prev.activeRun.datasets[entity],
              mappings: data.mappings!,
            },
          };
          return reAuditRun(prev, {
            datasets: nextDatasets,
            mappingSource: data.source ?? "deterministic",
            mappingProvider: data.provider ?? "deterministic-alias-v1",
            actionName: "AUTO_MAP_COLUMNS",
            auditSummary: `Auto-mapped ${entity} headers via ${data.provider ?? "deterministic"} (${data.source ?? "deterministic"}).`,
          });
        });

        pushToast({
          tone: "success",
          title: `Mapped ${entity} columns`,
          detail: data.note ?? `Provider: ${data.provider}`,
        });
      } catch (err) {
        pushToast({
          tone: "error",
          title: "Column mapping failed",
          detail: err instanceof Error ? err.message : "Unknown mapping error.",
        });
      } finally {
        setBusyAction(null);
      }
    },
    [byokApiKey, commit, pushToast, reAuditRun, state.activeRun.datasets, state.activeTargetProfile]
  );

  const updateColumnMapping = useCallback(
    (entity: EntityKind, sourceHeader: string, targetField: string | null) => {
      commit((prev) => {
        const current = prev.activeRun.datasets[entity];
        const nextMappings = current.mappings.map((m) => {
          if (m.sourceHeader === sourceHeader) {
            return {
              ...m,
              targetField,
              confidence: targetField ? 1 : 0,
              source: "manual" as const,
            };
          }
          if (targetField && m.targetField === targetField) {
            return {
              ...m,
              targetField: null,
              confidence: 0,
              source: "manual" as const,
            };
          }
          return m;
        });

        const nextDatasets = {
          ...prev.activeRun.datasets,
          [entity]: {
            ...current,
            mappings: nextMappings,
          },
        };
        return reAuditRun(prev, {
          datasets: nextDatasets,
          actionName: "MANUAL_COLUMN_MAP",
          auditSummary: `Mapped ${entity}.${sourceHeader} -> ${targetField ?? "UNMAPPED"}.`,
        });
      });
    },
    [commit, reAuditRun]
  );

  const setRepairStatus = useCallback(
    (repairId: string, status: RepairStatus) => {
      commit((prev) => {
        const nextRepairs = prev.activeRun.audit.repairs.map((r) =>
          r.id === repairId ? { ...r, status } : r
        );
        const next = reAuditRun(prev, {
          repairs: nextRepairs,
          actionName: "REPAIR_DECISION",
          auditSummary: `Marked repair ${repairId} as ${status}.`,
        });
        return {
          ...next,
          metrics: {
            ...next.metrics,
            repairsApproved: next.activeRun.audit.repairs.filter(
              (r) => r.status === "APPROVED"
            ).length,
          },
        };
      });
    },
    [commit, reAuditRun]
  );

  const approveAllPendingRepairs = useCallback(() => {
    commit((prev) => {
      const pendingCount = prev.activeRun.audit.repairs.filter(
        (r) => r.status === "PENDING"
      ).length;
      if (pendingCount === 0) return prev;
      const nextRepairs = prev.activeRun.audit.repairs.map((r) =>
        r.status === "PENDING" ? { ...r, status: "APPROVED" as const } : r
      );
      const next = reAuditRun(prev, {
        repairs: nextRepairs,
        actionName: "APPROVE_ALL_REPAIRS",
        auditSummary: `Approved ${pendingCount} pending UTF-8, E.164, and ISO-8601 repairs.`,
      });
      return {
        ...next,
        metrics: {
          ...next.metrics,
          repairsApproved: next.activeRun.audit.repairs.filter(
            (r) => r.status === "APPROVED"
          ).length,
        },
      };
    });
    pushToast({
      tone: "success",
      title: "Batch repairs approved",
      detail: "All pending UTF-8, E.164, and date repairs are now applied to clean export.",
    });
  }, [commit, pushToast, reAuditRun]);

  const updateRowCell = useCallback(
    (entity: EntityKind, rowIndex: number, sourceHeader: string, nextValue: string) => {
      commit((prev) => {
        const ds = prev.activeRun.datasets[entity];
        const nextRows = ds.rows.map((row, idx) =>
          idx === rowIndex ? { ...row, [sourceHeader]: nextValue } : row
        );
        const nextDatasets = {
          ...prev.activeRun.datasets,
          [entity]: {
            ...ds,
            rows: nextRows,
          },
        };
        return reAuditRun(prev, {
          datasets: nextDatasets,
          actionName: "INLINE_ROW_FIX",
          auditSummary: `Edited ${entity} row #${rowIndex + 1} (${sourceHeader} = "${nextValue}").`,
        });
      });
      pushToast({
        tone: "success",
        title: "Record updated",
        detail: "6-pass dry-run audit re-evaluated.",
      });
    },
    [commit, pushToast, reAuditRun]
  );

  const dropStagedRow = useCallback(
    (entity: EntityKind, rowIndex: number, externalId: string) => {
      commit((prev) => {
        const ds = prev.activeRun.datasets[entity];
        const nextRows = ds.rows.filter((_, idx) => idx !== rowIndex);
        const nextDatasets = {
          ...prev.activeRun.datasets,
          [entity]: {
            ...ds,
            rows: nextRows,
          },
        };
        return reAuditRun(prev, {
          datasets: nextDatasets,
          actionName: "EXCLUDE_QUARANTINED_ROW",
          auditSummary: `Excluded quarantined ${entity} record ${externalId} (row #${rowIndex + 1}) from clean cutover staging.`,
        });
      });
      pushToast({
        tone: "info",
        title: `Excluded ${externalId}`,
        detail: "Removed quarantined record from clean import staging.",
      });
    },
    [commit, pushToast, reAuditRun]
  );

  const updateSignOff = useCallback(
    (patch: Partial<GoNoGoSignOff>) => {
      commit((prev) => ({
        ...prev,
        signOff: {
          ...prev.signOff,
          ...patch,
        },
      }));
    },
    [commit]
  );

  const sealCutoverManifest = useCallback(async (): Promise<string | null> => {
    if (state.activeRun.audit.gateStatus !== "GO_READY") {
      pushToast({
        tone: "error",
        title: "Cutover gate is NO_GO_BLOCKED",
        detail: state.activeRun.audit.gateBlockReasons[0] ?? "Resolve blockers first.",
      });
      return null;
    }

    const { signOff } = state;
    if (!signOff.backupSnapshotVerified || !signOff.rollbackWindowConfirmed) {
      pushToast({
        tone: "warning",
        title: "Pre-flight checklist incomplete",
        detail: "Confirm target CRM snapshot backup and rollback window before sealing.",
      });
      return null;
    }

    if (!signOff.solutionsEngineerSignedAt || !signOff.clientSponsorSignedAt) {
      pushToast({
        tone: "warning",
        title: "Dual human sign-off required",
        detail: "Both Solutions Engineer and Client Sponsor must sign before sealing SHA-256.",
      });
      return null;
    }

    setBusyAction("Computing SHA-256 manifest...");
    try {
      const sha = await computeRunManifestSha256(
        state.activeRun,
        state.policy.strictFormulaNeutralization
      );
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        activeRun: {
          ...prev.activeRun,
          manifestSha256: sha,
          stage: "GO_NO_GO",
          updatedAt: now,
        },
        auditLog: [
          {
            id: `log_${Date.now()}`,
            actor: prev.signOff.solutionsEngineerName || "Solutions Engineer",
            action: "MANIFEST_SEALED",
            targetId: prev.activeRun.id,
            summary: `Sealed SHA-256 dataset manifest (${sha.slice(0, 16)}...) at ${prev.activeRun.audit.readinessPct.toFixed(1)}% readiness.`,
            createdAt: now,
          },
          ...prev.auditLog,
        ].slice(0, 50),
        metrics: {
          ...prev.metrics,
          cutoversSealed: prev.metrics.cutoversSealed + 1,
        },
      }));
      pushToast({
        tone: "success",
        title: "Cutover manifest sealed",
        detail: `SHA-256: ${sha.slice(0, 16)}...`,
      });
      return sha;
    } finally {
      setBusyAction(null);
    }
  }, [commit, pushToast, state]);

  const dispatchWarRoomWebhook = useCallback(async (): Promise<boolean> => {
    if (!webhookUrl.trim()) {
      pushToast({
        tone: "warning",
        title: "Webhook URL not set",
        detail: "Add an HTTPS Slack or Teams webhook URL in Workspace Settings.",
      });
      return false;
    }

    setBusyAction("Dispatching #migration-war-room webhook...");
    try {
      const res = await fetch("/api/webhooks/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl,
          runId: state.activeRun.id,
          runName: state.activeRun.runName,
          gateStatus: state.activeRun.audit.gateStatus,
          readinessPct: state.activeRun.audit.readinessPct,
          manifestSha256: state.activeRun.manifestSha256,
        }),
      });
      const data = (await res.json()) as {
        delivered?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Webhook dispatch rejected.");
      }

      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        outbox: [
          {
            id: `out_${Date.now()}`,
            channel: "SLACK_WEBHOOK" as const,
            recipient: "#migration-war-room",
            payload: {
              runId: prev.activeRun.id,
              gateStatus: prev.activeRun.audit.gateStatus,
              readinessPct: prev.activeRun.audit.readinessPct,
            },
            status: data.delivered ? ("SENT" as const) : ("FAILED" as const),
            createdAt: now,
          },
          ...prev.outbox,
        ].slice(0, 50),
      }));

      pushToast({
        tone: "success",
        title: "War-room notification sent",
        detail: "Outbox updated with live delivery status.",
      });
      return true;
    } catch (err) {
      pushToast({
        tone: "error",
        title: "Webhook dispatch failed",
        detail: err instanceof Error ? err.message : "Anti-SSRF or delivery check failed.",
      });
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [commit, pushToast, state.activeRun, webhookUrl]);

  const resetToLegacySeed = useCallback(() => {
    const id = getOrCreateWorkspaceId();
    const seed = createSeedWorkspaceState(id);
    commit(() => seed);
    pushToast({
      tone: "info",
      title: "Loaded Legacy ERP sample",
      detail: "Staged 37 Accounts, Contacts, and Deals with realistic defects.",
    });
  }, [commit, pushToast]);

  const clearWorkspaceStaging = useCallback(() => {
    commit((prev) => {
      const emptyDatasets = {
        accounts: {
          ...prev.activeRun.datasets.accounts,
          fileName: "accounts.csv",
          headers: [],
          rows: [],
          mappings: [],
        },
        contacts: {
          ...prev.activeRun.datasets.contacts,
          fileName: "contacts.csv",
          headers: [],
          rows: [],
          mappings: [],
        },
        deals: {
          ...prev.activeRun.datasets.deals,
          fileName: "deals.csv",
          headers: [],
          rows: [],
          mappings: [],
        },
      };
      return reAuditRun(prev, {
        datasets: emptyDatasets,
        repairs: [],
        issues: [],
        actionName: "CLEAR_STAGING",
        auditSummary: "Cleared staged CSV datasets ready for fresh intake upload.",
      });
    });
    pushToast({
      tone: "info",
      title: "Staging cleared",
      detail: "Ready to upload clean or legacy CSV files.",
    });
  }, [commit, pushToast, reAuditRun]);

  return (
    <WorkspaceContext.Provider
      value={{
        state,
        hydrated,
        persistenceMode,
        busyAction,
        toasts,
        webhookUrl,
        byokApiKey,
        dismissToast,
        pushToast,
        setWebhookUrl,
        setByokApiKey,
        setTargetProfile,
        updatePolicy,
        setPipelineStage,
        uploadEntityCsv,
        autoMapEntityColumns,
        updateColumnMapping,
        setRepairStatus,
        approveAllPendingRepairs,
        updateRowCell,
        dropStagedRow,
        updateSignOff,
        sealCutoverManifest,
        dispatchWarRoomWebhook,
        resetToLegacySeed,
        clearWorkspaceStaging,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
