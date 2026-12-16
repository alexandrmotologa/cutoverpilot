-- Standalone Supabase migration script for cutoverpilot.
-- Run in Supabase SQL Editor or apply via Supabase MCP on testeazycode-apps (sudzuehzbxdtnhyhgrxn).
-- Required server env vars:
--   SUPABASE_URL, SUPABASE_API_KEY, CUTOVERPILOT_SERVER_DB_SECRET

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS cutoverpilot_internal;
REVOKE ALL ON SCHEMA cutoverpilot_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA cutoverpilot_internal TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS cutoverpilot_internal.app_config (
  key text PRIMARY KEY,
  secret_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE cutoverpilot_internal.app_config FROM PUBLIC, anon, authenticated;
ALTER TABLE cutoverpilot_internal.app_config ENABLE ROW LEVEL SECURITY;

-- Set server secret hash (lowercase hex SHA-256 of CUTOVERPILOT_SERVER_DB_SECRET):
-- INSERT INTO cutoverpilot_internal.app_config (key, secret_hash)
-- VALUES ('server_secret', '<SHA256_HEX>')
-- ON CONFLICT (key) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, updated_at = now();

CREATE OR REPLACE FUNCTION cutoverpilot_internal.verify_server_secret()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  provided text;
  expected_hash text;
BEGIN
  provided := coalesce(current_setting('request.headers', true)::jsonb ->> 'x-cutoverpilot-server-secret', '');
  IF provided = '' THEN
    RETURN false;
  END IF;
  SELECT secret_hash INTO expected_hash
  FROM cutoverpilot_internal.app_config
  WHERE key = 'server_secret'
  LIMIT 1;
  IF expected_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN encode(extensions.digest(convert_to(provided, 'UTF8'), 'sha256'), 'hex') = expected_hash;
END;
$$;

REVOKE ALL ON FUNCTION cutoverpilot_internal.verify_server_secret() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cutoverpilot_internal.verify_server_secret() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.cutoverpilot_workspaces (
  id text PRIMARY KEY,
  version int NOT NULL DEFAULT 1,
  active_target_profile text NOT NULL DEFAULT 'hubspot',
  policy jsonb NOT NULL,
  active_run jsonb NOT NULL,
  signoff jsonb NOT NULL,
  metrics jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cutoverpilot_runs (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.cutoverpilot_workspaces(id) ON DELETE CASCADE,
  run_name text NOT NULL,
  target_profile text NOT NULL,
  readiness_pct numeric NOT NULL,
  gate_status text NOT NULL,
  total_rows int NOT NULL,
  quarantine_count int NOT NULL,
  orphan_fk_count int NOT NULL,
  manifest_sha256 text NOT NULL DEFAULT '',
  mapping_source text NOT NULL DEFAULT 'deterministic',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cutoverpilot_audit_log (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.cutoverpilot_workspaces(id) ON DELETE CASCADE,
  actor text NOT NULL,
  action text NOT NULL,
  target_id text NOT NULL DEFAULT '',
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cutoverpilot_outbox (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.cutoverpilot_workspaces(id) ON DELETE CASCADE,
  channel text NOT NULL,
  recipient text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'QUEUED',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cutoverpilot_rate_limits (
  ip text NOT NULL,
  window_start bigint NOT NULL,
  count int NOT NULL DEFAULT 1,
  PRIMARY KEY (ip, window_start)
);

ALTER TABLE public.cutoverpilot_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cutoverpilot_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cutoverpilot_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cutoverpilot_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cutoverpilot_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cutoverpilot_workspaces_policy ON public.cutoverpilot_workspaces;
CREATE POLICY cutoverpilot_workspaces_policy ON public.cutoverpilot_workspaces
  FOR ALL USING (cutoverpilot_internal.verify_server_secret())
  WITH CHECK (cutoverpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS cutoverpilot_runs_policy ON public.cutoverpilot_runs;
CREATE POLICY cutoverpilot_runs_policy ON public.cutoverpilot_runs
  FOR ALL USING (cutoverpilot_internal.verify_server_secret())
  WITH CHECK (cutoverpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS cutoverpilot_audit_log_policy ON public.cutoverpilot_audit_log;
CREATE POLICY cutoverpilot_audit_log_policy ON public.cutoverpilot_audit_log
  FOR ALL USING (cutoverpilot_internal.verify_server_secret())
  WITH CHECK (cutoverpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS cutoverpilot_outbox_policy ON public.cutoverpilot_outbox;
CREATE POLICY cutoverpilot_outbox_policy ON public.cutoverpilot_outbox
  FOR ALL USING (cutoverpilot_internal.verify_server_secret())
  WITH CHECK (cutoverpilot_internal.verify_server_secret());

DROP POLICY IF EXISTS cutoverpilot_rate_limits_policy ON public.cutoverpilot_rate_limits;
CREATE POLICY cutoverpilot_rate_limits_policy ON public.cutoverpilot_rate_limits
  FOR ALL USING (cutoverpilot_internal.verify_server_secret())
  WITH CHECK (cutoverpilot_internal.verify_server_secret());
