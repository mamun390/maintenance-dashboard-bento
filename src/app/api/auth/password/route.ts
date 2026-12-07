import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function POST(req: NextRequest) {
  const auth = await requireAuth("password");
  if ("response" in auth) return auth.response;
  const body = (await req.json()) as { currentPassword?: string; newPassword?: string };
  const currentPassword = String(body.currentPassword ?? "");
  const newPassword = String(body.newPassword ?? "");
  if (newPassword.length < 4) {
    return apiError("BAD_REQUEST", "New password must be at least 4 characters.", 400);
  }
  const ok = await dataStore.changeOwnPassword(auth.user, currentPassword, newPassword);
  if (!ok) {
    return apiError("INVALID_PASSWORD", "Current password is wrong.", 400);
  }
  return NextResponse.json({ ok: true });
}
