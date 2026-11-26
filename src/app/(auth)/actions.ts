"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import { config } from "@/lib/env";
import { hashSecret, isValidPin } from "@/lib/auth/pin";
import { authenticateOwner, authenticateTerminal } from "@/lib/auth/login";
import { clientIp } from "@/lib/rate-limit";
import { TRIAL_DAYS } from "@/lib/subscription";
import { clearSession, setOwnerSession, setTerminalSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateInboundLocalPart, isValidStoreCode } from "@/lib/org";
import { normalizeEcuadorWhatsapp } from "@/lib/shift";

export type FormState = { error?: string; field?: string; values?: Record<string, string> } | undefined;

// ─── Dueño: ingreso ───

const LoginSchema = z.object({
  email: z.email("Correo inválido").transform((s) => s.toLowerCase().trim()),
  password: z.string().min(6, "Mínimo 6 caracteres"),
});

export async function loginOwner(_: FormState, form: FormData): Promise<FormState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;

  // Misma lógica (y mismo rate limit por IP + correo) que /api/auth/login
  const auth = await authenticateOwner({ email, password, ip: clientIp(await headers()) });
  if (!auth.ok) return { error: auth.message };
  await setOwnerSession(auth.org.id, email);
  redirect("/owner");
}

export async function logoutOwner() {
  if (config.supabaseConfigured) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  await clearSession("owner");
  redirect("/login");
}

// ─── Dueño: registro de un negocio nuevo (/register) ───

const RegisterSchema = z.object({
  businessName: z.string().trim().min(3, "Escribe el nombre de tu negocio").max(80),
  storeCode: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidStoreCode, "Código de tienda inválido: 3 a 24 letras minúsculas, números o guiones"),
  email: z.email("Correo inválido").transform((s) => s.toLowerCase().trim()),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
  whatsapp: z.string().trim().refine((v) => !!normalizeEcuadorWhatsapp(v), "WhatsApp inválido. Ej: 0991234567"),
  terminalName: z.string().trim().min(2, "Nombre de la caja muy corto").max(40).default("Caja Principal"),
  pin: z.string().refine(isValidPin, "El PIN de la caja debe tener 4 a 6 dígitos"),
});

export async function registerBusiness(_: FormState, form: FormData): Promise<FormState> {
  const raw = Object.fromEntries(form) as Record<string, string>;
  // Valores para re-llenar el formulario si hay un error (nunca la contraseña ni el PIN)
  const values = { email: raw.email ?? "", whatsapp: raw.whatsapp ?? "", terminalName: raw.terminalName ?? "" };
  const parsed = RegisterSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue.message, field: String(issue.path[0] ?? ""), values };
  }
  const d = parsed.data;

  if (await prisma.organization.findUnique({ where: { ownerEmail: d.email } })) {
    return { error: "Ya existe un negocio con ese correo. Inicia sesión en tu panel.", field: "email", values };
  }
  if (await prisma.organization.findUnique({ where: { storeCode: d.storeCode } })) {
    return { error: `El código "${d.storeCode}" ya está en uso. Prueba otro.`, field: "storeCode", values };
  }

  if (config.supabaseConfigured) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signUp({ email: d.email, password: d.password });
    if (error) return { error: error.message, field: "email", values };
  }

  // Alias de correo único y no adivinable: <código>-<6 hex>@inbound.veripago.app
  let alias = "";
  for (let i = 0; i < 5; i++) {
    alias = `${generateInboundLocalPart(d.storeCode)}@${config.inboundDomain}`;
    if (!(await prisma.organization.findUnique({ where: { inboundEmailAlias: alias } }))) break;
  }

  const org = await prisma.organization.create({
    data: {
      name: d.businessName,
      storeCode: d.storeCode,
      ownerEmail: d.email,
      ownerPasswordHash: config.supabaseConfigured ? null : hashSecret(d.password),
      ownerWhatsapp: normalizeEcuadorWhatsapp(d.whatsapp),
      inboundEmailAlias: alias,
      // Prueba gratis de 7 días; el fundador activa el plan pagado desde /admin
      plan: "TRIAL",
      subscriptionStatus: "TRIAL_ACTIVE",
      trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86_400_000),
      terminals: { create: { name: d.terminalName, kind: "CAJA", accessPinHash: hashSecret(d.pin) } },
    },
  });
  await setOwnerSession(org.id, d.email);
  redirect("/owner?bienvenida=1");
}

// ─── Cajero / Motorizado ───

/** El PIN identifica automáticamente a qué caja o motorizado pertenece (rate limit persistente por IP + tienda). */
export async function loginTerminal(_: FormState, form: FormData): Promise<FormState> {
  const auth = await authenticateTerminal({
    storeCode: String(form.get("storeCode") ?? ""),
    pin: String(form.get("pin") ?? ""),
    ip: clientIp(await headers()),
  });
  if (!auth.ok) return { error: auth.message };
  await setTerminalSession(auth.org.id, auth.terminal.id);
  redirect("/cashier");
}

export async function logoutTerminal() {
  await clearSession("terminal");
  redirect("/cashier-pin");
}
