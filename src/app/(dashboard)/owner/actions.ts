"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import { requireOwner } from "@/lib/auth/session";
import { hashPin, isValidPin, verifyPin } from "@/lib/auth/pin";
import { publish } from "@/lib/realtime/bus";
import { normalizeEcuadorWhatsapp } from "@/lib/shift";

export type ActionState = { error?: string; ok?: string } | undefined;

function refresh() {
  revalidatePath("/owner");
}

/** Un PIN identifica a UNA sola terminal activa del negocio. */
async function pinInUse(orgId: string, pin: string, exceptId?: string) {
  const terminals = await prisma.cashierTerminal.findMany({
    where: { organizationId: orgId, isActive: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { accessPinHash: true },
  });
  return terminals.some((t) => verifyPin(pin, t.accessPinHash));
}

async function nameInUse(orgId: string, name: string) {
  const t = await prisma.cashierTerminal.findFirst({
    where: { organizationId: orgId, name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  return !!t;
}

const TerminalSchema = z.object({
  name: z.string().trim().min(2, "Nombre muy corto").max(40),
  kind: z.enum(["CAJA", "MOTORIZADO"]).default("CAJA"),
  pin: z.string().refine(isValidPin, "El PIN debe tener 4 a 6 dígitos"),
});

export async function createTerminal(_: ActionState, form: FormData): Promise<ActionState> {
  const { org } = await requireOwner();
  const parsed = TerminalSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, kind, pin } = parsed.data;
  if (await nameInUse(org.id, name)) return { error: `Ya existe "${name}". Usa otro nombre.` };
  if (await pinInUse(org.id, pin)) return { error: "Ese PIN ya lo usa otra caja o motorizado activo" };

  await prisma.cashierTerminal.create({ data: { organizationId: org.id, name, kind, accessPinHash: hashPin(pin) } });
  refresh();
  return { ok: `${kind === "MOTORIZADO" ? "Motorizado" : "Caja"} "${name}" creado. Entra con el código de tienda y su PIN.` };
}

export async function resetTerminalPin(_: ActionState, form: FormData): Promise<ActionState> {
  const { org } = await requireOwner();
  const id = String(form.get("id"));
  const pin = String(form.get("pin") ?? "");
  if (!isValidPin(pin)) return { error: "PIN de 4 a 6 dígitos" };
  if (await pinInUse(org.id, pin, id)) return { error: "Ese PIN ya lo usa otra terminal" };
  const res = await prisma.cashierTerminal.updateMany({
    where: { id, organizationId: org.id },
    data: { accessPinHash: hashPin(pin) },
  });
  refresh();
  return res.count ? { ok: "PIN actualizado" } : { error: "Terminal no encontrada" };
}

export async function toggleTerminal(form: FormData) {
  const { org } = await requireOwner();
  const id = String(form.get("id"));
  const t = await prisma.cashierTerminal.findFirst({ where: { id, organizationId: org.id } });
  if (!t) return;
  await prisma.cashierTerminal.update({ where: { id }, data: { isActive: !t.isActive } });
  // La caja desactivada se cierra sola en su próxima sincronización (en vivo)
  await publish(org.id, { type: "settings.updated" });
  refresh();
}

/** Número de WhatsApp del dueño al que las cajas envían el cierre de turno. */
export async function setOwnerWhatsapp(_: ActionState, form: FormData): Promise<ActionState> {
  const { org } = await requireOwner();
  const raw = String(form.get("whatsapp") ?? "").trim();
  const normalized = raw ? normalizeEcuadorWhatsapp(raw) : null;
  if (raw && !normalized) return { error: "Número inválido. Ej: 0991234567 o +593 99 123 4567" };
  await prisma.organization.update({ where: { id: org.id }, data: { ownerWhatsapp: normalized } });
  refresh();
  return { ok: normalized ? `Guardado: +${normalized}` : "Número eliminado" };
}

/** Bloquea un pago sospechoso (FLAGGED) o lo libera para que la caja pueda reclamarlo. */
export async function setPaymentFlag(form: FormData) {
  const { org } = await requireOwner();
  const id = String(form.get("id"));
  const flag = form.get("flag") === "1";
  const res = await prisma.bankNotification.updateMany({
    where: { id, organizationId: org.id, status: flag ? "AVAILABLE" : "FLAGGED" },
    data: { status: flag ? "FLAGGED" : "AVAILABLE" },
  });
  if (res.count) await publish(org.id, { type: flag ? "payment.flagged" : "payment.released", id });
  refresh();
}
