import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { UserRole } from "@/lib/types";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("users");
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    const body = (await req.json()) as { role?: UserRole; password?: string };
    const user = await dataStore.updateUser(id, body, auth.user);
    return NextResponse.json({ user });
  } catch (err) {
    return apiError("BAD_REQUEST", err instanceof Error ? err.message : "Update failed", 400);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("users");
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    await dataStore.deleteUser(id, auth.user);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError("BAD_REQUEST", err instanceof Error ? err.message : "Delete failed", 400);
  }
}
