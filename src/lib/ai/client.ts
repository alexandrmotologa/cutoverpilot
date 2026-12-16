import { z } from "zod";
import {
  buildDeterministicMappings,
  TARGET_PROFILES,
} from "@/lib/domain/mapper";
import type {
  ColumnMappingEntry,
  EntityKind,
  TargetProfileId,
} from "@/lib/storage/types";

export const AiMappingRequestSchema = z.object({
  entity: z.enum(["accounts", "contacts", "deals"]),
  targetProfile: z.enum(["hubspot", "salesforce", "odoo"]),
  headers: z.array(z.string().min(1).max(120)).min(1).max(60),
  sampleRows: z
    .array(z.record(z.string(), z.string().max(400)))
    .max(3)
    .default([]),
  userApiKey: z.string().max(200).optional(),
});

export type AiMappingRequest = z.infer<typeof AiMappingRequestSchema>;

const AiResponsePayloadSchema = z.object({
  mappings: z.array(
    z.object({
      sourceHeader: z.string(),
      targetField: z.string().nullable(),
      confidence: z.number().min(0).max(1),
    })
  ),
});

export interface MappingInferenceResult {
  mappings: ColumnMappingEntry[];
  source: "deterministic" | "llm";
  provider: string;
  note?: string;
}

function resolveProvider(hasUserKey: boolean): {
  provider: "gemini" | "openai" | "anthropic" | "deterministic";
  apiKey?: string;
} {
  const override = (process.env.CUTOVERPILOT_AI_PROVIDER ?? "auto").toLowerCase();
  if (override === "deterministic" && !hasUserKey) {
    return { provider: "deterministic" };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();

  if (override === "gemini" && geminiKey) {
    return { provider: "gemini", apiKey: geminiKey };
  }
  if (override === "openai" && openaiKey) {
    return { provider: "openai", apiKey: openaiKey };
  }
  if (override === "anthropic" && anthropicKey) {
    return { provider: "anthropic", apiKey: anthropicKey };
  }

  if (geminiKey) return { provider: "gemini", apiKey: geminiKey };
  if (openaiKey) return { provider: "openai", apiKey: openaiKey };
  if (anthropicKey) return { provider: "anthropic", apiKey: anthropicKey };
  return { provider: "deterministic" };
}

function buildMappingPrompt(
  entity: EntityKind,
  profileId: TargetProfileId,
  headers: string[],
  sampleRows: Array<Record<string, string>>
): string {
  const targetFields = TARGET_PROFILES[profileId].fields[entity].map((f) => ({
    key: f.key,
    label: f.label,
    required: f.required,
    type: f.type,
  }));

  return JSON.stringify({
    task: "Map legacy ERP CSV headers to target CRM fields. Return strict JSON: { \"mappings\": [ { \"sourceHeader\": string, \"targetField\": string | null, \"confidence\": number } ] }.",
    entity,
    targetProfile: profileId,
    allowedTargetFields: targetFields,
    sourceHeaders: headers,
    sampleRows: sampleRows.slice(0, 2),
  });
}

async function callGeminiMapping(
  apiKey: string,
  prompt: string
): Promise<unknown> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini API returned ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  return JSON.parse(text);
}

async function callOpenAiMapping(
  apiKey: string,
  prompt: string
): Promise<unknown> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "You are a CRM schema mapping engine. Respond with valid JSON only.",
        },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`OpenAI API returned ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content ?? "{}";
  return JSON.parse(text);
}

async function callAnthropicMapping(
  apiKey: string,
  prompt: string
): Promise<unknown> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 1024,
      temperature: 0.1,
      system: "You are a CRM schema mapping engine. Respond with valid JSON only.",
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Anthropic API returned ${res.status}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === "text")?.text ?? "{}";
  return JSON.parse(text);
}

function sanitizeValidatedMappings(
  headers: string[],
  entity: EntityKind,
  profileId: TargetProfileId,
  candidate: z.infer<typeof AiResponsePayloadSchema>
): ColumnMappingEntry[] {
  const allowedKeys = new Set(
    TARGET_PROFILES[profileId].fields[entity].map((f) => f.key)
  );
  const deterministic = buildDeterministicMappings(headers, entity, profileId);
  const claimed = new Set<string>();

  return headers.map((header, idx) => {
    const match = candidate.mappings.find((m) => m.sourceHeader === header);
    if (
      match &&
      match.targetField &&
      allowedKeys.has(match.targetField) &&
      !claimed.has(match.targetField)
    ) {
      claimed.add(match.targetField);
      return {
        sourceHeader: header,
        targetField: match.targetField,
        confidence: match.confidence,
        source: "llm" as const,
      };
    }

    const fallback = deterministic[idx];
    if (fallback?.targetField && !claimed.has(fallback.targetField)) {
      claimed.add(fallback.targetField);
      return fallback;
    }

    return {
      sourceHeader: header,
      targetField: null,
      confidence: 0,
      source: "deterministic" as const,
    };
  });
}

export async function inferColumnMappings(
  req: AiMappingRequest,
  rateLimitedNote?: string
): Promise<MappingInferenceResult> {
  const deterministic = buildDeterministicMappings(
    req.headers,
    req.entity,
    req.targetProfile
  );

  if (rateLimitedNote) {
    return {
      mappings: deterministic,
      source: "deterministic",
      provider: "deterministic-alias-v1",
      note: rateLimitedNote,
    };
  }

  const userKey = req.userApiKey?.trim();
  const resolved = userKey
    ? { provider: "gemini" as const, apiKey: userKey }
    : resolveProvider(false);

  if (resolved.provider === "deterministic" || !resolved.apiKey) {
    return {
      mappings: deterministic,
      source: "deterministic",
      provider: "deterministic-alias-v1",
      note: "Server AI key not configured; mapped with deterministic CRM alias engine.",
    };
  }

  try {
    const prompt = buildMappingPrompt(
      req.entity,
      req.targetProfile,
      req.headers,
      req.sampleRows
    );
    const rawJson =
      resolved.provider === "openai"
        ? await callOpenAiMapping(resolved.apiKey, prompt)
        : resolved.provider === "anthropic"
          ? await callAnthropicMapping(resolved.apiKey, prompt)
          : await callGeminiMapping(resolved.apiKey, prompt);

    const parsed = AiResponsePayloadSchema.safeParse(rawJson);
    if (!parsed.success) {
      return {
        mappings: deterministic,
        source: "deterministic",
        provider: "deterministic-alias-v1",
        note: "AI response failed schema validation; fell back to deterministic alias mapper.",
      };
    }

    return {
      mappings: sanitizeValidatedMappings(
        req.headers,
        req.entity,
        req.targetProfile,
        parsed.data
      ),
      source: "llm",
      provider: resolved.provider,
    };
  } catch (err) {
    return {
      mappings: deterministic,
      source: "deterministic",
      provider: "deterministic-alias-v1",
      note:
        err instanceof Error
          ? `Provider unavailable (${err.message}); mapped with deterministic alias engine.`
          : "Provider unavailable; mapped with deterministic alias engine.",
    };
  }
}
