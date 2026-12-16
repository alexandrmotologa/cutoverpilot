import { NextRequest, NextResponse } from "next/server";
import { AiMappingRequestSchema, inferColumnMappings } from "@/lib/ai/client";
import { checkAiMappingRateLimit } from "@/lib/ai/rate-limit";
import { extractClientIp } from "@/lib/utils/security";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = AiMappingRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || "Invalid schema mapping request.",
      },
      { status: 400 }
    );
  }

  const ip = extractClientIp(req.headers);
  const rateCheck = await checkAiMappingRateLimit(ip);
  const result = await inferColumnMappings(
    parsed.data,
    rateCheck.allowed ? undefined : rateCheck.reason
  );

  return NextResponse.json({
    ...result,
    rateLimitRemaining: rateCheck.remaining,
  });
}
