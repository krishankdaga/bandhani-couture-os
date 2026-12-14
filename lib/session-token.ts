/**
 * Session token signing and verification. Edge-safe (jose only, no Prisma), so
 * it is shared by middleware.ts and the Node.js route handlers.
 *
 * The token proves *which session* a request belongs to and nothing else: it
 * carries only the session id (`sid`) and user id (`sub`). Who the user is and
 * what they may do is always re-read from the database (see lib/auth.ts), so a
 * token can never grant more than the server currently allows.
 */
import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "cbos_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12;
const MIN_SECRET_LENGTH = 32;
const ALGORITHM = "HS256";

let warnedShortSecret = false;

/**
 * The HMAC key for session tokens. There is deliberately no built-in fallback:
 * a known default would let anyone mint an owner session. Production refuses
 * to start signing or verifying without a strong secret; development accepts a
 * short one but warns.
 */
export function sessionSecret(): Uint8Array {
  const value = process.env.AUTH_SECRET?.trim();
  if (!value) {
    throw new Error("AUTH_SECRET is not set. Generate one with `openssl rand -base64 48` and add it to the environment.");
  }
  if (value.length < MIN_SECRET_LENGTH) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters in production.`);
    }
    if (!warnedShortSecret) {
      warnedShortSecret = true;
      console.warn(`[auth] AUTH_SECRET is shorter than ${MIN_SECRET_LENGTH} characters. Generate a stronger one with \`openssl rand -base64 48\`.`);
    }
  }
  return new TextEncoder().encode(value);
}

export type SessionClaims = { sid: string; sub: string };

export async function signSessionToken(claims: SessionClaims) {
  return new SignJWT({ sid: claims.sid })
    .setProtectedHeader({ alg: ALGORITHM, typ: "JWT" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(sessionSecret());
}

/** Returns the claims of a validly signed, unexpired token, or null. Never throws for bad input. */
export async function verifySessionToken(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token || token.length > 4096) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), { algorithms: [ALGORITHM] });
    if (typeof payload.sid !== "string" || !payload.sid || typeof payload.sub !== "string" || !payload.sub) return null;
    return { sid: payload.sid, sub: payload.sub };
  } catch (error) {
    // A missing/weak secret is a configuration error and must surface loudly.
    if (error instanceof Error && error.message.startsWith("AUTH_SECRET")) throw error;
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};
