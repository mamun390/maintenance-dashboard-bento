import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if ("response" in auth) return auth.response;
  const includeDetails = req.nextUrl.searchParams.get("details") === "1";
  if (includeDetails) {
    const machineDetails = await dataStore.listAllMachineDetails();
    return NextResponse.json({
      machines: machineDetails.map(({ monthly: _m, downtimeEvents: _d, actionPlans: _a, ...rest }) => rest),
      machineDetails,
    });
  }
  const machines = await dataStore.listMachines();
  return NextResponse.json({ machines });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth("addm");
  if ("response" in auth) return auth.response;
  try {
    const body = (await req.json()) as { equipmentName?: string; assetId?: string };
    const equipmentName = String(body.equipmentName ?? "").trim();
    const assetId = String(body.assetId ?? "").trim();
    if (!equipmentName || !assetId) {
      return apiError("BAD_REQUEST", "Equipment name and Asset ID are required.", 400);
    }
    const machine = await dataStore.createMachine({ equipmentName, assetId }, auth.user);
    return NextResponse.json({ machine }, { status: 201 });
  } catch (err) {
    return apiError("BAD_REQUEST", err instanceof Error ? err.message : "Failed to create machine", 400);
  }
}
