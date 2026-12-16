import { NextRequest, NextResponse } from "next/server";
import {
  isSupabaseConfigured,
  loadWorkspaceFromSupabase,
  saveWorkspaceToSupabase,
} from "@/lib/storage/supabase-server";
import { WorkspaceIdSchema, WorkspaceStateSchema } from "@/lib/storage/types";

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ mode: "local", workspace: null });
  }

  const rawId = req.nextUrl.searchParams.get("workspaceId")?.trim() ?? "";
  const idCheck = WorkspaceIdSchema.safeParse(rawId);
  if (!idCheck.success) {
    return NextResponse.json(
      { error: idCheck.error.issues[0]?.message || "Valid workspaceId query parameter is required." },
      { status: 400 }
    );
  }

  const workspace = await loadWorkspaceFromSupabase(idCheck.data);
  return NextResponse.json({
    mode: "supabase",
    workspace,
  });
}

export async function PUT(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON workspace payload." },
      { status: 400 }
    );
  }

  const parsed = WorkspaceStateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || "Invalid workspace state.",
      },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ mode: "local", saved: false });
  }

  const saved = await saveWorkspaceToSupabase(parsed.data);
  return NextResponse.json({ mode: "supabase", saved });
}
