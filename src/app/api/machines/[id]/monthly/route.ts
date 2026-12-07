import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { MonthlyMetric } from "@/lib/types";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("edit");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = (await req.json()) as { rows?: MonthlyMetric[] };
  if (!Array.isArray(body.rows)) {
    return apiError("BAD_REQUEST", "rows array is required.", 400);
  }
  const machine = await dataStore.upsertMonthly(Number(id), body.rows, auth.user);
  if (!machine) return apiError("NOT_FOUND", "Machine not found.", 404);
  return NextResponse.json({ machine });
}
