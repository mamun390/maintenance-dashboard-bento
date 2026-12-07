import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const auth = await requireAuth("edit");
  if ("response" in auth) return auth.response;
  const { eventId } = await context.params;
  const body = (await req.json()) as {
    eventDate?: string | null;
    reason?: string;
    categoryName?: string;
    breakdownHrs?: number;
  };
  const machine = await dataStore.updateDowntimeEvent(Number(eventId), body, auth.user);
  if (!machine) return apiError("NOT_FOUND", "Downtime event not found.", 404);
  return NextResponse.json({ machine });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const auth = await requireAuth("del");
  if ("response" in auth) return auth.response;
  const { eventId } = await context.params;
  const machine = await dataStore.deleteDowntimeEvent(Number(eventId), auth.user);
  if (!machine) return apiError("NOT_FOUND", "Downtime event not found.", 404);
  return NextResponse.json({ machine });
}
