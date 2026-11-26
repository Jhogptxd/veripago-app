import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { config } from "@/lib/env";
import { prisma } from "@/lib/prisma";

/**
 * Sesiones firmadas con HMAC-SHA256 en cookies httpOnly.
 * - vp_owner: dueño del negocio (acceso al dashboard).
 * - vp_terminal: caja/motorizado (solo ve pagos para reclamar, nunca saldos).
 */

export const OWNER_COOKIE = "vp_owner";
export const TERMINAL_COOKIE = "vp_terminal";
export const ADMIN_COOKIE = "vp_admin";
const ADMIN_TTL_S = 60 * 60 * 8; // jornada de trabajo

export type AdminSession = { kind: "admin"; email: string; exp: number };

const OWNER_TTL_S = 60 * 60 * 24 * 7; // 7 días
const TERMINAL_TTL_S = 60 * 60 * 14; // un turno largo

export type OwnerSession = { kind: "owner"; orgId: string; email: string; exp: number };
export type TerminalSession = {
  kind: "terminal";
  orgId: string;
  terminalId: string;
  shiftStartedAt: number;
  exp: number;
};

function sign(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

function unsign<T extends { exp: number }>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", config.sessionSecret).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    if (typeof data.exp !== "number" || data.exp * 1000 < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function setOwnerSession(orgId: string, email: string) {
  const exp = Math.floor(Date.now() / 1000) + OWNER_TTL_S;
  (await cookies()).set(OWNER_COOKIE, sign({ kind: "owner", orgId, email, exp }), {
    ...cookieBase,
    maxAge: OWNER_TTL_S,
  });
}

export async function setTerminalSession(orgId: string, terminalId: string) {
  const exp = Math.floor(Date.now() / 1000) + TERMINAL_TTL_S;
  const payload: TerminalSession = {
    kind: "terminal",
    orgId,
    terminalId,
    shiftStartedAt: Date.now(),
    exp,
  };
  (await cookies()).set(TERMINAL_COOKIE, sign(payload), { ...cookieBase, maxAge: TERMINAL_TTL_S });
}

export async function clearSession(which: "owner" | "terminal" | "admin") {
  (await cookies()).delete(which === "owner" ? OWNER_COOKIE : which === "admin" ? ADMIN_COOKIE : TERMINAL_COOKIE);
}

export async function setAdminSession(email: string) {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_TTL_S;
  (await cookies()).set(ADMIN_COOKIE, sign({ kind: "admin", email, exp }), {
    ...cookieBase,
    sameSite: "strict",
    maxAge: ADMIN_TTL_S,
  });
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const s = unsign<AdminSession>((await cookies()).get(ADMIN_COOKIE)?.value);
  // Debe coincidir con el SuperAdmin configurado: cambiar SUPERADMIN_EMAIL invalida sesiones viejas,
  // y sin SuperAdmin configurado (producción sin variables) no hay sesión válida posible.
  if (s?.kind !== "admin" || !config.superadminEmail || s.email !== config.superadminEmail) return null;
  return s;
}

/** Para páginas del panel del fundador. */
export async function requireAdmin() {
  const s = await getAdminSession();
  if (!s) redirect("/admin/login");
  return s;
}

export async function getOwnerSession(): Promise<OwnerSession | null> {
  const s = unsign<OwnerSession>((await cookies()).get(OWNER_COOKIE)?.value);
  return s?.kind === "owner" ? s : null;
}

export async function getTerminalSession(): Promise<TerminalSession | null> {
  const s = unsign<TerminalSession>((await cookies()).get(TERMINAL_COOKIE)?.value);
  return s?.kind === "terminal" ? s : null;
}

/** Para páginas del dueño: redirige a /login si no hay sesión válida. */
export async function requireOwner() {
  const s = await getOwnerSession();
  if (!s) redirect("/login");
  const org = await prisma.organization.findUnique({ where: { id: s.orgId } });
  if (!org) redirect("/login");
  return { session: s, org };
}

/** Para páginas de caja: valida que la terminal siga activa. */
export async function requireTerminal() {
  const s = await getTerminalSession();
  if (!s) redirect("/cashier-pin");
  const terminal = await prisma.cashierTerminal.findFirst({
    where: { id: s.terminalId, organizationId: s.orgId, isActive: true },
    include: { organization: { select: { id: true, name: true } } },
  });
  if (!terminal) redirect("/cashier-pin");
  return { session: s, terminal };
}

/** Para API routes: devuelve la terminal activa o null (sin redirigir). */
export async function getActiveTerminal() {
  const s = await getTerminalSession();
  if (!s) return null;
  const terminal = await prisma.cashierTerminal.findFirst({
    where: { id: s.terminalId, organizationId: s.orgId, isActive: true },
  });
  return terminal ? { session: s, terminal } : null;
}
