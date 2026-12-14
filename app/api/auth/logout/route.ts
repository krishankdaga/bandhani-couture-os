import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, revokeSessionToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session-token";

/** Revoke this device's session server-side (so a copied token stops working) and clear the cookie. */
export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  try {
    await revokeSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  } catch (error) {
    console.error("Logout revoke failed", error);
  } finally {
    clearSessionCookie(response);
  }
  return response;
}
