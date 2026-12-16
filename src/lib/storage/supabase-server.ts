import type { WorkspaceState } from "@/lib/storage/types";

function getSupabaseEnv(): {
  url: string;
  apiKey: string;
  serverSecret: string;
} | null {
  const url = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const serverSecret = process.env.CUTOVERPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !serverSecret) {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), apiKey, serverSecret };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}

function buildHeaders(env: {
  apiKey: string;
  serverSecret: string;
}): HeadersInit {
  return {
    "Content-Type": "application/json",
    apikey: env.apiKey,
    Authorization: `Bearer ${env.apiKey}`,
    "x-cutoverpilot-server-secret": env.serverSecret,
    Prefer: "resolution=merge-duplicates,return=representation",
  };
}

export async function loadWorkspaceFromSupabase(
  workspaceId: string
): Promise<WorkspaceState | null> {
  const env = getSupabaseEnv();
  if (!env) return null;

  const headers = buildHeaders(env);
  const wsRes = await fetch(
    `${env.url}/rest/v1/cutoverpilot_workspaces?id=eq.${encodeURIComponent(workspaceId)}&limit=1`,
    { headers, cache: "no-store" }
  );
  if (!wsRes.ok) return null;

  const wsRows = (await wsRes.json()) as Array<{
    id: string;
    version: number;
    active_target_profile: WorkspaceState["activeTargetProfile"];
    policy: WorkspaceState["policy"];
    active_run: WorkspaceState["activeRun"];
    signoff: WorkspaceState["signOff"];
    metrics: WorkspaceState["metrics"];
  }>;
  const ws = wsRows[0];
  if (!ws) return null;

  const [auditRes, outboxRes] = await Promise.all([
    fetch(
      `${env.url}/rest/v1/cutoverpilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc&limit=50`,
      { headers, cache: "no-store" }
    ),
    fetch(
      `${env.url}/rest/v1/cutoverpilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc&limit=50`,
      { headers, cache: "no-store" }
    ),
  ]);

  const auditRaw = auditRes.ok
    ? ((await auditRes.json()) as Array<Record<string, unknown>>)
    : [];
  const outboxRaw = outboxRes.ok
    ? ((await outboxRes.json()) as Array<Record<string, unknown>>)
    : [];

  return {
    workspaceId: ws.id,
    version: ws.version,
    activeTargetProfile: ws.active_target_profile,
    policy: ws.policy,
    activeRun: {
      ...ws.active_run,
      audit: {
        ...ws.active_run.audit,
        rejectedRepairsCount: ws.active_run.audit.rejectedRepairsCount ?? 0,
      },
    },
    signOff: ws.signoff,
    auditLog: auditRaw.map((a) => ({
      id: String(a.id),
      actor: String(a.actor),
      action: String(a.action),
      targetId: String(a.target_id ?? ""),
      summary: String(a.summary),
      createdAt: String(a.created_at),
    })),
    outbox: outboxRaw.map((o) => ({
      id: String(o.id),
      channel: String(o.channel) as WorkspaceState["outbox"][number]["channel"],
      recipient: String(o.recipient),
      payload: (o.payload ?? {}) as Record<string, unknown>,
      status: String(o.status) as WorkspaceState["outbox"][number]["status"],
      createdAt: String(o.created_at),
    })),
    metrics: ws.metrics,
  };
}

export async function saveWorkspaceToSupabase(
  state: WorkspaceState
): Promise<boolean> {
  const env = getSupabaseEnv();
  if (!env) return false;

  const headers = buildHeaders(env);
  const wsRes = await fetch(`${env.url}/rest/v1/cutoverpilot_workspaces`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: state.workspaceId,
      version: state.version,
      active_target_profile: state.activeTargetProfile,
      policy: state.policy,
      active_run: state.activeRun,
      signoff: state.signOff,
      metrics: state.metrics,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!wsRes.ok) return false;

  const { activeRun } = state;
  await fetch(`${env.url}/rest/v1/cutoverpilot_runs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: activeRun.id,
      workspace_id: state.workspaceId,
      run_name: activeRun.runName,
      target_profile: activeRun.targetProfile,
      readiness_pct: activeRun.audit.readinessPct,
      gate_status: activeRun.audit.gateStatus,
      total_rows: activeRun.audit.totalRows,
      quarantine_count: activeRun.audit.quarantinedRows,
      orphan_fk_count: activeRun.audit.orphanFkCount,
      manifest_sha256: activeRun.manifestSha256,
      mapping_source: activeRun.mappingSource,
      created_at: activeRun.createdAt,
      updated_at: activeRun.updatedAt,
    }),
  });

  if (state.auditLog.length > 0) {
    await fetch(`${env.url}/rest/v1/cutoverpilot_audit_log`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        state.auditLog.slice(0, 30).map((a) => ({
          id: a.id,
          workspace_id: state.workspaceId,
          actor: a.actor,
          action: a.action,
          target_id: a.targetId,
          summary: a.summary,
          created_at: a.createdAt,
        }))
      ),
    });
  }

  if (state.outbox.length > 0) {
    await fetch(`${env.url}/rest/v1/cutoverpilot_outbox`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        state.outbox.slice(0, 30).map((o) => ({
          id: o.id,
          workspace_id: state.workspaceId,
          channel: o.channel,
          recipient: o.recipient,
          payload: o.payload,
          status: o.status,
          created_at: o.createdAt,
        }))
      ),
    });
  }

  return true;
}
