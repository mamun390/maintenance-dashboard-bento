import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function GET(req: NextRequest) {
  const auth = await requireAuth("users");
  if ("response" in auth) return auth.response;
  const sp = req.nextUrl.searchParams;
  const logs = await dataStore.listAuditLogs({
    user: sp.get("user") || undefined,
    action: sp.get("action") || undefined,
    machineLabel: sp.get("machine") || undefined,
    q: sp.get("q") || undefined,
  });
  return NextResponse.json({ logs });
}
