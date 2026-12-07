import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import type { UserRole } from "@/lib/types";

export async function GET() {
  const auth = await requireAuth("users");
  if ("response" in auth) return auth.response;
  const users = await dataStore.listUsers();
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth("users");
  if ("response" in auth) return auth.response;
  try {
    const body = (await req.json()) as {
      loginId?: string;
      fullName?: string;
      password?: string;
      role?: UserRole;
    };
    const user = await dataStore.createUser(
      {
        loginId: String(body.loginId ?? ""),
        fullName: String(body.fullName ?? ""),
        password: String(body.password ?? ""),
        role: body.role || "maint",
      },
      auth.user
    );
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return apiError("BAD_REQUEST", err instanceof Error ? err.message : "Failed to create user", 400);
  }
}
