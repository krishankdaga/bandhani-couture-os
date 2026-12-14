
import { WhatsAppTemplateType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isApiError, requireUser, validationError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";

const schema = z.object({
  name: z.string().min(2),
  type: z.nativeEnum(WhatsAppTemplateType),
  message: z.string().min(5).max(4000),
  active: z.boolean().default(true),
});

export async function GET(request: NextRequest) {
  const user = await requireUser(request, "whatsapp.view");
  if (isApiError(user)) return user;

  const templates = await prisma.whatsAppTemplate.findMany({ orderBy: { updatedAt: "desc" } });
  return NextResponse.json({ templates });
}

export async function POST(request: NextRequest) {
  const user = await requireUser(request, "whatsapp.edit");
  if (isApiError(user)) return user;

  try {
    const data = schema.parse(await request.json());
    const template = await prisma.$transaction(async (tx) => {
      const created = await tx.whatsAppTemplate.create({ data });
      await writeAudit(tx, { userId: user.id, action: "CREATE", entity: "WhatsAppTemplate", entityId: created.id, newValue: created });
      return created;
    });
    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    return validationError(error);
  }
}
