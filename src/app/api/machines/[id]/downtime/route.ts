import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("edit");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = (await req.json()) as {
    eventDate?: string | null;
    reason?: string;
    categoryName?: string;
    breakdownHrs?: number;
  };
  const machine = await dataStore.addDowntimeEvent(
    Number(id),
    {
      eventDate: body.eventDate ?? null,
      reason: String(body.reason ?? ""),
      categoryName: String(body.categoryName ?? ""),
      breakdownHrs: Number(body.breakdownHrs) || 0,
    },
    auth.user
  );
  if (!machine) return apiError("NOT_FOUND", "Machine not found.", 404);
  return NextResponse.json({ machine }, { status: 201 });
}
