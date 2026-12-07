import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { Machine } from "@/lib/types";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const machine = await dataStore.getMachineDetail(Number(id));
  if (!machine) return apiError("NOT_FOUND", "Machine not found.", 404);
  return NextResponse.json({ machine });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("edit");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = (await req.json()) as Partial<Machine>;
  const machine = await dataStore.updateMachine(Number(id), body, auth.user);
  if (!machine) return apiError("NOT_FOUND", "Machine not found.", 404);
  return NextResponse.json({ machine });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("addm");
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    await dataStore.deleteMachine(Number(id), auth.user);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError("BAD_REQUEST", err instanceof Error ? err.message : "Delete failed", 400);
  }
}
