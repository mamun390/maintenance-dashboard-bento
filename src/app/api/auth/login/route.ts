import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-auth";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth-crypto";
import { dataStore } from "@/lib/data-store";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { loginId?: string; password?: string };
    const loginId = String(body.loginId ?? "").trim();
    const password = String(body.password ?? "");
    if (!loginId || !password) {
      return apiError("BAD_REQUEST", "User ID and password are required.", 400);
    }

    const user = await dataStore.authenticate(loginId, password);
    if (!user) {
      return apiError("INVALID_CREDENTIALS", "Wrong user ID or password.", 401);
    }

    const token = signSessionToken({
      id: user.id,
      loginId: user.loginId,
      fullName: user.fullName,
      role: user.role,
    });

    const res = NextResponse.json({ user, mode: dataStore.mode() });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Login failed",
      500
    );
  }
}
