import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { ActionOwner, ActionStatus } from "@/lib/types";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ actionId: string }> }
) {
  const auth = await requireAuth("edit");
  if ("response" in auth) return auth.response;
  const { actionId } = await context.params;
  const body = (await req.json()) as Partial<{
    issueItem: string;
    actionText: string;
    owner: ActionOwner;
    status: ActionStatus;
  }>;
  const machine = await dataStore.updateActionPlan(Number(actionId), body, auth.user);
  if (!machine) return apiError("NOT_FOUND", "Action item not found.", 404);
  return NextResponse.json({ machine });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ actionId: string }> }
) {
  const auth = await requireAuth("del");
  if ("response" in auth) return auth.response;
  const { actionId } = await context.params;
  const machine = await dataStore.deleteActionPlan(Number(actionId), auth.user);
  if (!machine) return apiError("NOT_FOUND", "Action item not found.", 404);
  return NextResponse.json({ machine });
}
