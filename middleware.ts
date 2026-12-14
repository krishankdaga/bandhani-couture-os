import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session-token";

/**
 * First line of defence, applied to every page and API request:
 *  1. Deny-by-default authentication: every API route except the few public
 *     ones needs a validly *signed* session token, and every page redirects to
 *     /login without one. (Route handlers and page guards then re-check the
 *     session row and permissions against the database.)
 *  2. CSRF: state-changing API calls must come from this site.
 *  3. Oversized request bodies are rejected before they are parsed.
 *  4. A per-request Content-Security-Policy nonce for pages.
 */

// Paths ending in a file extension (.png, .svg, .ico, .woff2, .css ...) are static assets.
const STATIC_FILE = /\.[a-zA-Z0-9]+$/;
const PUBLIC_API = new Set(["/api/auth/login", "/api/auth/logout", "/api/health"]);
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const MAX_BODY_BYTES = 1_000_000; // profile pictures are capped at ~700 KB of data URL

function json(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Same-origin check using Origin, falling back to Fetch Metadata. Non-browser clients send neither. */
function isSameSite(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    const expectedHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
    try {
      return new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://images.unsplash.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (!SAFE_METHODS.has(request.method)) {
      if (!isSameSite(request)) return json(403, "Cross-site request blocked");
      const length = Number(request.headers.get("content-length") ?? 0);
      if (length > MAX_BODY_BYTES) return json(413, "Request body is too large");
    }
    if (!PUBLIC_API.has(pathname) && !(await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value))) {
      return json(401, "Authentication required");
    }
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  if (STATIC_FILE.test(pathname)) return NextResponse.next();

  if (pathname !== "/login" && !pathname.startsWith("/login/")) {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (!(await verifySessionToken(token))) {
      const response = NextResponse.redirect(new URL("/login", request.url));
      if (token) response.cookies.delete(SESSION_COOKIE);
      return response;
    }
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp); // Next.js reads the nonce from here for its own scripts
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
