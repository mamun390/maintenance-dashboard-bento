import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

export async function GET() {
  const auth = await requireAuth();
  if ("response" in auth) return auth.response;
  const categories = await dataStore.listCategories();
  return NextResponse.json({ categories });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth("addm");
  if ("response" in auth) return auth.response;
  try {
    const body = (await req.json()) as { name?: string };
    const name = String(body.name ?? "").trim();
    if (!name || name.length > 40) {
      return apiError("BAD_REQUEST", "Category name must be 1–40 characters.", 400);
    }
    const category = await dataStore.addCategory(name, auth.user);
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return apiError("BAD_REQUEST", err instanceof Error ? err.message : "Failed to add category", 400);
  }
}
