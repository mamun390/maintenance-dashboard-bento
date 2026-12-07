import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { V20Snapshot } from "@/lib/local-store";

export async function POST(req: NextRequest) {
  const auth = await requireAuth("imp");
  if ("response" in auth) return auth.response;
  try {
    const body = (await req.json()) as V20Snapshot;
    const result = await dataStore.importV20Snapshot(body, auth.user);
    return NextResponse.json(result);
  } catch (err) {
    return apiError(
      "BAD_REQUEST",
      err instanceof Error ? err.message : "Failed to import JSON snapshot",
      400
    );
  }
}
