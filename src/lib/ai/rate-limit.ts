import { createHash } from "node:crypto";

interface RateEntry {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, RateEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  reason?: string;
}

function hashIp(ip: string): string {
  return createHash("sha256").update(`cutoverpilot:${ip}`).digest("hex").slice(0, 24);
}

function checkMemoryWindow(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const existing = memoryStore.get(key);

  if (!existing || existing.resetAt <= now) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  memoryStore.set(key, existing);

  if (memoryStore.size > 2000) {
    for (const [k, entry] of memoryStore.entries()) {
      if (entry.resetAt <= now) memoryStore.delete(k);
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

async function incrementSupabaseBucket(
  bucketKey: string,
  windowStart: number
): Promise<number | null> {
  const url = process.env.SUPABASE_URL?.trim()?.replace(/\/+$/, "");
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const secret = process.env.CUTOVERPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !secret) return null;

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    "x-cutoverpilot-server-secret": secret,
    Prefer: "resolution=merge-duplicates,return=representation",
  };

  try {
    const getRes = await fetch(
      `${url}/rest/v1/cutoverpilot_rate_limits?ip=eq.${encodeURIComponent(bucketKey)}&window_start=eq.${windowStart}&limit=1`,
      { headers, cache: "no-store" }
    );
    if (!getRes.ok) return null;
    const rows = (await getRes.json()) as Array<{ count: number }>;
    const nextCount = (rows[0]?.count ?? 0) + 1;

    await fetch(`${url}/rest/v1/cutoverpilot_rate_limits`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        ip: bucketKey,
        window_start: windowStart,
        count: nextCount,
      }),
    });

    return nextCount;
  } catch {
    return null;
  }
}

export async function checkAiMappingRateLimit(
  rawIp: string
): Promise<RateLimitResult> {
  const ipHash = hashIp(rawIp);

  // 1) Burst guard: 5 AI mapping requests per 2 minutes
  const burstCheck = checkMemoryWindow(`burst:${ipHash}`, 5, 120_000);
  if (!burstCheck.allowed) {
    return {
      ...burstCheck,
      reason: "Burst rate limit reached (5 requests per 2 minutes). Using deterministic alias mapper.",
    };
  }

  // 2) Daily IP cap (25/day) + Global cap (120/day) backed by Supabase when configured
  const dayBucket = Math.floor(Date.now() / 86_400_000);
  const memDay = checkMemoryWindow(`day:${ipHash}:${dayBucket}`, 25, 86_400_000);
  if (!memDay.allowed) {
    return {
      ...memDay,
      reason: "Daily per-IP AI quota reached (25/day). Using deterministic alias mapper.",
    };
  }

  const dbIpCount = await incrementSupabaseBucket(`ip:${ipHash}`, dayBucket);
  if (dbIpCount !== null && dbIpCount > 25) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 3600,
      reason: "Daily per-IP AI quota reached (25/day). Using deterministic alias mapper.",
    };
  }

  const dbGlobalCount = await incrementSupabaseBucket("global_ai_cap", dayBucket);
  if (dbGlobalCount !== null && dbGlobalCount > 120) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 3600,
      reason: "Daily workspace AI cap reached (120/day). Using deterministic alias mapper.",
    };
  }

  return burstCheck;
}

export function checkWebhookRateLimit(rawIp: string): RateLimitResult {
  const ipHash = hashIp(rawIp);
  return checkMemoryWindow(`webhook:${ipHash}`, 10, 60_000);
}
