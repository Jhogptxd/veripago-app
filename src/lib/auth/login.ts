import "server-only";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { config } from "@/lib/env";
import { verifySecret } from "@/lib/auth/pin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, clearRateLimit, pruneRateLimits, RATE_RULES, registerFailure } from "@/lib/rate-limit";

/**
 * Autenticación compartida por las server actions (formularios) y las APIs JSON
 * (/api/cashier/login, /api/auth/login, /api/admin/login), con rate limiting por IP.
 */

export type AuthFailure = { ok: false; status: 400 | 401 | 429; error: string; message: string; retryAfterSec?: number };

function limited(retryAfterSec: number): AuthFailure {
  return {
    ok: false,
    status: 429,
    error: "rate_limited",
    message: `Demasiados intentos fallidos. Espera ${Math.ceil(retryAfterSec / 60)} min y vuelve a intentar.`,
    retryAfterSec,
  };
}

// ─── Caja / motorizado (código de tienda + PIN) ───

export async function authenticateTerminal(input: { storeCode: string; pin: string; ip: string }) {
  const storeCode = input.storeCode.trim().toLowerCase();
  const pin = input.pin.trim();
  if (!storeCode) return { ok: false, status: 400, error: "invalid", message: "Ingresa el código de tienda" } as AuthFailure;
  if (!/^\d{4,6}$/.test(pin)) return { ok: false, status: 400, error: "invalid", message: "El PIN tiene 4 a 6 dígitos" } as AuthFailure;

  const ipKey = `pin:${input.ip}:${storeCode}`;
  const storeKey = `pin-store:${storeCode}`;
  const block = await checkRateLimit([ipKey, storeKey]);
  if (block.blocked) return limited(block.retryAfterSec);

  const org = await prisma.organization.findUnique({
    where: { storeCode },
    include: { terminals: { where: { isActive: true } } },
  });
  const matches = org?.terminals.filter((t) => verifySecret(pin, t.accessPinHash)) ?? [];
  if (matches.length > 1) {
    return { ok: false, status: 401, error: "ambiguous_pin", message: "Este PIN está asignado a más de una caja. Pide al dueño que lo cambie." } as AuthFailure;
  }
  const terminal = matches[0];
  if (!org || !terminal) {
    const [ipStatus] = await Promise.all([registerFailure(ipKey, RATE_RULES.pin), registerFailure(storeKey, RATE_RULES.pinStore)]);
    void pruneRateLimits();
    if (ipStatus.blocked) return limited(ipStatus.retryAfterSec);
    return {
      ok: false,
      status: 401,
      error: "invalid_credentials",
      message: `Código de tienda o PIN incorrecto (${ipStatus.remaining} ${ipStatus.remaining === 1 ? "intento restante" : "intentos restantes"})`,
    } as AuthFailure;
  }
  await clearRateLimit(ipKey);
  return { ok: true as const, org, terminal };
}

// ─── Dueño (correo + contraseña) ───

export async function authenticateOwner(input: { email: string; password: string; ip: string }) {
  const email = input.email.trim().toLowerCase();
  const key = `owner:${input.ip}:${email}`;
  const block = await checkRateLimit([key]);
  if (block.blocked) return limited(block.retryAfterSec);

  const org = await prisma.organization.findUnique({ where: { ownerEmail: email } });
  let ok: boolean;
  if (config.supabaseConfigured) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password: input.password });
    ok = !error;
  } else {
    ok = org?.ownerPasswordHash ? verifySecret(input.password, org.ownerPasswordHash) : !!org && input.password === config.demoOwnerPassword;
  }
  if (!ok || !org) {
    const st = await registerFailure(key, RATE_RULES.ownerLogin);
    if (st.blocked) return limited(st.retryAfterSec);
    return { ok: false, status: 401, error: "invalid_credentials", message: "Correo o contraseña incorrectos" } as AuthFailure;
  }
  await clearRateLimit(key);
  return { ok: true as const, org };
}

// ─── SuperAdmin del fundador ───

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function authenticateAdmin(input: { email: string; password: string; ip: string }) {
  const expectedEmail = config.superadminEmail;
  const expectedPassword = config.superadminPassword;
  if (!expectedEmail || !expectedPassword) {
    return { ok: false, status: 401, error: "admin_disabled", message: "Panel de administración deshabilitado: define SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD." } as AuthFailure;
  }
  const key = `admin:${input.ip}`;
  const block = await checkRateLimit([key]);
  if (block.blocked) return limited(block.retryAfterSec);

  const ok = safeEqual(input.email.trim().toLowerCase(), expectedEmail) && safeEqual(input.password, expectedPassword);
  if (!ok) {
    const st = await registerFailure(key, RATE_RULES.adminLogin);
    if (st.blocked) return limited(st.retryAfterSec);
    return { ok: false, status: 401, error: "invalid_credentials", message: "Credenciales de SuperAdmin incorrectas" } as AuthFailure;
  }
  await clearRateLimit(key);
  return { ok: true as const, email: expectedEmail };
}
