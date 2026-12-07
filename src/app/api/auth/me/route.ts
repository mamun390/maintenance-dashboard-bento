import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function GET() {
  const auth = await requireAuth();
  if ("response" in auth) return auth.response;
  return NextResponse.json({ user: auth.user, mode: dataStore.mode() });
}
