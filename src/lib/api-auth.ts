import { NextResponse } from "next/server";
import { getServerSession } from "./auth-crypto";
import { hasPermission, type Permission } from "./kpi-engine";
import type { UserProfile } from "./types";

export function apiError(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message, details: null } }, { status });
}

export async function requireAuth(
  perm?: Permission
): Promise<{ user: UserProfile } | { response: NextResponse }> {
  const session = await getServerSession();
  if (!session) {
    return { response: apiError("UNAUTHORIZED", "Authentication required.", 401) };
  }
  if (perm && !hasPermission(session.role, perm)) {
    return {
      response: apiError(
        "FORBIDDEN",
        "You do not have permission to perform this action.",
        403
      ),
    };
  }
  return {
    user: {
      id: session.id,
      loginId: session.loginId,
      fullName: session.fullName,
      role: session.role,
    },
  };
}
