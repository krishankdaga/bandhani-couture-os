import { IncentiveStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { isApiError, requireAnyPermission, requireUser, validationError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { storeScope } from "@/lib/scope";

// Incentive amounts are fixed per employee, so management here only moves the
// record through its lifecycle (Pending → Approved → Paid).
const schema = z.object({ status: z.nativeEnum(IncentiveStatus), notes: z.string().max(1000).optional().nullable() });

const forbidden = (error: string) => NextResponse.json({ error }, { status: 403 });

/** Load an incentive the caller may manage: within their store, and never their own (separation of duties). */
async function findManageable(user: SessionUser, id: string) {
  const incentive = await prisma.incentive.findUnique({ where: { id } });
  if (!incentive) return { error: NextResponse.json({ error: "Incentive not found" }, { status: 404 }) };
  const owner = await prisma.user.findFirst({ where: { id: incentive.userId, ...storeScope(user) }, select: { id: true } });
  if (!owner) return { error: NextResponse.json({ error: "Incentive not found" }, { status: 404 }) };
  if (incentive.userId === user.id && user.companyStatus !== "OWNER") return { error: forbidden("You cannot approve, pay or delete your own incentive") };
  return { incentive };
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAnyPermission(request, ["incentives.approve", "incentives.pay"]);
  if (isApiError(user)) return user;
  try {
    const { id } = await params;
    const input = schema.parse(await request.json());
    const found = await findManageable(user, id);
    if (found.error) return found.error;
    const old = found.incentive;
    // Each transition needs its own permission: approving (or sending back to
    // pending) needs incentives.approve; paying needs incentives.pay and an
    // approved incentive.
    if (input.status !== old.status) {
      if (input.status === IncentiveStatus.PAID) {
        if (!hasPermission(user, "incentives.pay")) return forbidden("You do not have permission to mark incentives as paid");
        if (old.status !== IncentiveStatus.APPROVED) return NextResponse.json({ error: "Only an approved incentive can be marked as paid" }, { status: 400 });
      } else if (!hasPermission(user, "incentives.approve")) {
        return forbidden("You do not have permission to approve incentives");
      }
      if (old.status === IncentiveStatus.PAID && user.companyStatus !== "OWNER") return forbidden("Only the owner can reopen a paid incentive");
    }
    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.incentive.update({ where: { id }, data: { status: input.status, ...(input.notes !== undefined && { notes: input.notes }) } });
      await writeAudit(tx, { userId: user.id, action: old.status !== item.status ? "STATUS_CHANGE" : "UPDATE", entity: "Incentive", entityId: id, oldValue: old, newValue: item });
      return item;
    });
    return NextResponse.json({ incentive: updated });
  } catch (error) {
    return validationError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(request, "incentives.approve");
  if (isApiError(user)) return user;
  try {
    const { id } = await params;
    const found = await findManageable(user, id);
    if (found.error) return found.error;
    const old = found.incentive;
    if (old.status === IncentiveStatus.PAID && user.companyStatus !== "OWNER") return forbidden("Only the owner can delete a paid incentive");
    await prisma.$transaction(async (tx) => {
      await writeAudit(tx, { userId: user.id, action: "DELETE", entity: "Incentive", entityId: id, oldValue: old });
      await tx.incentive.delete({ where: { id } });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return validationError(error);
  }
}
