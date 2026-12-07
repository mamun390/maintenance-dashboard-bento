import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { ActionOwner, ActionStatus } from "@/lib/types";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth("edit");
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = (await req.json()) as {
    issueItem?: string;
    actionText?: string;
    owner?: ActionOwner;
    status?: ActionStatus;
  };
  const issueItem = String(body.issueItem ?? "").trim();
  if (!issueItem) {
    return apiError("BAD_REQUEST", "Issue / Item is required.", 400);
  }
  const machine = await dataStore.addActionPlan(
    Number(id),
    {
      issueItem,
      actionText: String(body.actionText ?? "").trim(),
      owner: body.owner || "Maintenance",
      status: body.status || "Ongoing",
    },
    auth.user
  );
  if (!machine) return apiError("NOT_FOUND", "Machine not found.", 404);
  return NextResponse.json({ machine }, { status: 201 });
}
