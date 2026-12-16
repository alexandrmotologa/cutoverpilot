import { createSeedWorkspaceState } from "@/lib/data/seed";
import { WorkspaceStateSchema, type WorkspaceState } from "@/lib/storage/types";

const STORAGE_KEY = "cutoverpilot_workspace_v1";
const WORKSPACE_ID_KEY = "cutoverpilot_workspace_id";
const WEBHOOK_STORAGE_KEY = "cutoverpilot_webhook_url";
const BYOK_STORAGE_KEY = "cutoverpilot_user_gemini_key";

export function getOrCreateWorkspaceId(): string {
  if (typeof window === "undefined") return "ws_cutover_demo";
  const existing = window.localStorage.getItem(WORKSPACE_ID_KEY);
  if (existing) return existing;
  const id = `ws_${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(WORKSPACE_ID_KEY, id);
  return id;
}

export function loadLocalWorkspace(): WorkspaceState {
  const workspaceId = getOrCreateWorkspaceId();
  if (typeof window === "undefined") {
    return createSeedWorkspaceState(workspaceId);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedWorkspaceState(workspaceId);
      saveLocalWorkspace(seed);
      return seed;
    }
    const parsed = WorkspaceStateSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Fallback to seed on corrupted local payload
  }
  const seed = createSeedWorkspaceState(workspaceId);
  saveLocalWorkspace(seed);
  return seed;
}

export function saveLocalWorkspace(state: WorkspaceState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWebhookUrlSetting(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(WEBHOOK_STORAGE_KEY) ?? "";
}

export function saveWebhookUrlSetting(url: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(WEBHOOK_STORAGE_KEY, url.trim());
}

export function loadByokApiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(BYOK_STORAGE_KEY) ?? "";
}

export function saveByokApiKey(key: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(BYOK_STORAGE_KEY, key.trim());
}
