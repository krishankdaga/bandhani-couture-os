import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, startSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { safeJsonParse } from "@/lib/json";
import { prisma } from "@/lib/prisma";
import { isRateLimited, recordFailure, resetRateLimit } from "@/lib/rate-limit";

const schema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(6).max(200) });

// Failed attempts allowed per window, per account and per client address.
const WINDOW_MS = 15 * 60 * 1000;
const ACCOUNT_LIMIT = 10;
const IP_LIMIT = 50;

// Compared against when the email is unknown, so a miss costs the same bcrypt
// time as a wrong password and response timing does not reveal which emails exist.
const DUMMY_HASH = "$2b$12$4TrhESWX0NRUtLLtwzfCwOqKp4O2BuGnc8w9nED.HlbGjAhMPZCzC";

const INVALID = { error: "Invalid email or password" };

function tooMany(resetAt: number) {
  return NextResponse.json(
    { error: "Too many failed sign-in attempts. Please wait a few minutes and try again." },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) } },
  );
}

export async function POST(request: NextRequest) {
  try {
    const parsed = schema.safeParse(safeJsonParse(await request.text(), null));
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password" }, { status: 400 });

    const email = parsed.data.email.toLowerCase();
    const accountKey = `login:account:${email}`;
    const ipKey = `login:ip:${clientIp(request)}`;
    const account = isRateLimited(accountKey, ACCOUNT_LIMIT);
    if (account.limited) return tooMany(account.resetAt);
    const ip = isRateLimited(ipKey, IP_LIMIT);
    if (ip.limited) return tooMany(ip.resetAt);

    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, active: true, passwordHash: true } });
    const passwordOk = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.active || !passwordOk) {
      recordFailure(accountKey, WINDOW_MS);
      recordFailure(ipKey, WINDOW_MS);
      if (user) await writeAudit(prisma, { userId: user.id, action: "LOGIN_FAILED", entity: "User", entityId: user.id, metadata: { ip: clientIp(request) } });
      return NextResponse.json(INVALID, { status: 401 });
    }

    resetRateLimit(accountKey);
    const response = NextResponse.json({ ok: true });
    await startSession(response, user.id, request);
    await writeAudit(prisma, { userId: user.id, action: "LOGIN", entity: "User", entityId: user.id, metadata: { ip: clientIp(request) } });
    return response;
  } catch (error) {
    console.error("Login error", error);
    return NextResponse.json({ error: "Sign in is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
