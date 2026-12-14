import { CompanyStatus, Prisma, Role } from "@prisma/client";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { resolvePermissions } from "@/lib/permissions";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, sessionCookieOptions, signSessionToken, verifySessionToken } from "@/lib/session-token";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  companyStatus: CompanyStatus;
  companyRoleId: string | null;
  companyRoleName: string | null;
  storeId: string | null;
  permissions: string[];
  /** Id of the session row this request is authenticated with. Server-side only. */
  sessionId: string;
};

/** The fields of SessionUser that are safe to hand to the browser. */
export type PublicSessionUser = Omit<SessionUser, "sessionId">;
export function publicUser({ sessionId: _sessionId, ...user }: SessionUser): PublicSessionUser {
  return user;
}

type Db = typeof prisma | Prisma.TransactionClient;

/**
 * Resolve the signed-in user for this request, or null. The token's signature
 * and expiry are checked first, then the session row must exist, belong to the
 * token's user, be unexpired and unrevoked, and the user must still be active.
 * Permissions are rebuilt from the database every time.
 */
export async function getRequestUser(request?: NextRequest): Promise<SessionUser | null> {
  const token = request ? request.cookies.get(SESSION_COOKIE)?.value : (await cookies()).get(SESSION_COOKIE)?.value;
  const claims = await verifySessionToken(token);
  if (!claims) return null;

  const session = await prisma.session.findUnique({
    where: { id: claims.sid },
    select: {
      userId: true, expiresAt: true, revokedAt: true,
      user: {
        select: {
          id: true, name: true, email: true, image: true, role: true, companyStatus: true, companyRoleId: true, storeId: true, active: true,
          companyRole: { select: { name: true, permissions: { select: { permission: true } } } },
          permissionOverrides: { select: { permission: true, granted: true } },
        },
      },
    },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.userId !== claims.sub || !session.user.active) return null;

  const { user } = session;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    role: user.role,
    companyStatus: user.companyStatus,
    companyRoleId: user.companyRoleId,
    companyRoleName: user.companyRole?.name ?? null,
    storeId: user.storeId,
    sessionId: claims.sid,
    permissions: resolvePermissions({
      companyStatus: user.companyStatus,
      legacyRole: user.role,
      rolePermissions: user.companyRole?.permissions.map((item) => item.permission),
      overrides: user.permissionOverrides,
    }),
  };
}

/** Per-render cached lookup for server components (layouts and page guards share one query). */
export const getCurrentUser = cache(() => getRequestUser());

/** Create a session row and set its signed cookie on the response. */
export async function startSession(response: NextResponse, userId: string, request: NextRequest) {
  const now = new Date();
  // Housekeeping: drop this user's dead sessions so the table stays small.
  await prisma.session.deleteMany({ where: { userId, OR: [{ expiresAt: { lt: now } }, { revokedAt: { not: null } }] } });
  const session = await prisma.session.create({
    data: {
      userId,
      expiresAt: new Date(now.getTime() + SESSION_TTL_SECONDS * 1000),
      userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
      ipAddress: clientIp(request).slice(0, 64),
    },
  });
  response.cookies.set(SESSION_COOKIE, await signSessionToken({ sid: session.id, sub: userId }), sessionCookieOptions);
  return session.id;
}

/** Revoke every live session of a user, optionally keeping one (the caller's own). */
export async function revokeUserSessions(db: Db, userId: string, keepSessionId?: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}

/** Revoke the session behind a token (logout). Invalid tokens are ignored. */
export async function revokeSessionToken(token: string | undefined) {
  const claims = await verifySessionToken(token);
  if (!claims) return;
  await prisma.session.updateMany({ where: { id: claims.sid, userId: claims.sub, revokedAt: null }, data: { revokedAt: new Date() } });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
}

/** Best-effort client address for throttling and session records. */
export function clientIp(request: NextRequest) {
  return request.headers.get("x-real-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
