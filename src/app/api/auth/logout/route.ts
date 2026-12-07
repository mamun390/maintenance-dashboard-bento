import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth-crypto";
import { dataStore } from "@/lib/data-store";
import { requireAuth } from "@/lib/api-auth";
import { appendLocalAudit, readSnapshot, writeSnapshot } from "@/lib/local-store";

export async function POST() {
  const auth = await requireAuth();
  if ("user" in auth && dataStore.mode() === "local") {
    const snap = readSnapshot();
    appendLocalAudit(snap, {
      actorLoginId: auth.user.loginId,
      actorName: auth.user.fullName,
      actorRole: auth.user.role,
      action: "Logout",
      details: "Signed out",
    });
    writeSnapshot(snap, "audit");
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return res;
}
