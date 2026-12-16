import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkWebhookRateLimit } from "@/lib/ai/rate-limit";
import { extractClientIp, validateWebhookUrlWithDns } from "@/lib/utils/security";

const DispatchSchema = z.object({
  webhookUrl: z.string().min(1).max(500),
  runId: z.string().min(1).max(120),
  runName: z.string().min(1).max(200),
  gateStatus: z.enum(["GO_READY", "NO_GO_BLOCKED"]),
  readinessPct: z.number().min(0).max(100),
  manifestSha256: z.string().max(128).optional().default(""),
});

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req.headers);
  const rate = checkWebhookRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Webhook rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = DispatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid webhook payload." },
      { status: 400 }
    );
  }

  const urlCheck = await validateWebhookUrlWithDns(parsed.data.webhookUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return NextResponse.json(
      { error: urlCheck.reason || "Webhook URL failed SSRF validation." },
      { status: 400 }
    );
  }

  const slackPayload = {
    text: `[CutoverPilot] ${parsed.data.runName} (${parsed.data.runId}) -> ${parsed.data.gateStatus} | Readiness ${parsed.data.readinessPct.toFixed(1)}%${parsed.data.manifestSha256 ? ` | SHA-256 ${parsed.data.manifestSha256.slice(0, 12)}` : ""}`,
  };

  try {
    const res = await fetch(urlCheck.normalizedUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(slackPayload),
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { delivered: false, error: `Remote webhook responded with HTTP ${res.status}.` },
        { status: 502 }
      );
    }

    return NextResponse.json({ delivered: true, status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        delivered: false,
        error: err instanceof Error ? err.message : "Webhook delivery timed out.",
      },
      { status: 502 }
    );
  }
}
