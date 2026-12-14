import { LeadStatus, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isApiError, requireUser, validationError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { storeScope } from "@/lib/scope";

const updateSchema = z.object({
  name: z.string().min(2).optional(), phone: z.string().min(8).optional(), stylistId: z.string().nullable().optional(),
  preferences: z.array(z.string().max(200)).max(50).optional(), budget: z.coerce.number().nonnegative().nullable().optional(),
  eventDate: z.string().date().nullable().optional(), followUpDate: z.string().datetime({ local: true }).nullable().optional(),
  status: z.nativeEnum(LeadStatus).optional(), notes: z.string().nullable().optional(),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(request, "leads.edit");
  if (isApiError(user)) return user;
  try {
    const { id } = await context.params;
    const input = updateSchema.parse(await request.json());
    const old = await prisma.lead.findFirst({ where: { id, ...storeScope(user) } });
    if (!old) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    if (input.stylistId && !(await prisma.user.findFirst({ where: { id: input.stylistId, active: true }, select: { id: true } }))) {
      return NextResponse.json({ error: "Select an active stylist" }, { status: 400 });
    }
    const data: Prisma.LeadUpdateInput = { ...input, preferences: input.preferences };
    if (input.eventDate !== undefined) data.eventDate = input.eventDate ? new Date(input.eventDate) : null;
    if (input.followUpDate !== undefined) data.followUpDate = input.followUpDate ? new Date(input.followUpDate) : null;
    const lead = await prisma.$transaction(async (tx) => {
      const updated = await tx.lead.update({ where: { id }, data });
      await writeAudit(tx, { userId: user.id, action: "UPDATE", entity: "Lead", entityId: id, oldValue: old, newValue: updated });
      return updated;
    });
    return NextResponse.json({ lead });
  } catch (error) { return validationError(error); }
}
