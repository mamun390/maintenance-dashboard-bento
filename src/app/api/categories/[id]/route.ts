import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("addm");
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    await dataStore.deleteCategory(Number(id), auth.user);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError("CONFLICT", err instanceof Error ? err.message : "Cannot delete category", 409);
  }
}
