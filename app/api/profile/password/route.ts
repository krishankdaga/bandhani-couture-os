import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isApiError, requireUser, validationError } from "@/lib/api";
import { revokeUserSessions } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isRateLimited, recordFailure, resetRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(100),
});

export async function POST(request: NextRequest) {
  const user = await requireUser(request);
  if (isApiError(user)) return user;
  try {
    const { currentPassword, newPassword } = schema.parse(await request.json());
    // A hijacked session must not be able to brute-force the current password.
    const key = `password-change:${user.id}`;
    if (isRateLimited(key, 5).limited) return NextResponse.json({ error: "Too many incorrect attempts. Please wait 15 minutes." }, { status: 429 });
    const record = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
    if (!record || !(await bcrypt.compare(currentPassword, record.passwordHash))) {
      recordFailure(key, 15 * 60 * 1000);
      return NextResponse.json({ error: "Your current password is incorrect" }, { status: 400 });
    }
    resetRateLimit(key);
    if (currentPassword === newPassword) return NextResponse.json({ error: "Choose a password you are not already using" }, { status: 400 });
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 12) } });
      // Stay signed in here; every other device is signed out.
      await revokeUserSessions(tx, user.id, user.sessionId);
      await writeAudit(tx, { userId: user.id, action: "PASSWORD_CHANGE", entity: "User", entityId: user.id });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return validationError(error);
  }
}
