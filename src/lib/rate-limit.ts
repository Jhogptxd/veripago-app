import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Rate limiting persistente en PostgreSQL (tabla RateLimit): funciona igual con una o varias
 * instancias serverless. Se cuentan los intentos FALLIDOS dentro de una ventana; al llegar al
 * límite se bloquea la clave durante `blockMs` y las rutas responden 429 Too Many Requests.
 */

export type RateRule = { limit: number; windowMs: number; blockMs: number };

const MIN = 60_000;
export const RATE_RULES = {
  /** PIN de caja: 5 fallos por minuto por IP + tienda */
  pin: { limit: 5, windowMs: MIN, blockMs: 5 * MIN },
  /** Toda la tienda (protege contra fuerza bruta distribuida desde muchas IPs) */
  pinStore: { limit: 30, windowMs: MIN, blockMs: 5 * MIN },
  /** Contraseña del dueño: 5 fallos por minuto por IP + correo */
  ownerLogin: { limit: 5, windowMs: MIN, blockMs: 5 * MIN },
  /** SuperAdmin: 5 fallos por minuto por IP */
  adminLogin: { limit: 5, windowMs: MIN, blockMs: 15 * MIN },
  /** Buscador por últimos dígitos: 8 búsquedas sin resultado por minuto por caja + IP */
  digits: { limit: 8, windowMs: MIN, blockMs: 5 * MIN },
  /** Demo pública: 40 acciones cada 10 minutos por IP */
  demo: { limit: 40, windowMs: 10 * MIN, blockMs: 10 * MIN },
} satisfies Record<string, RateRule>;

export type RateStatus = { blocked: boolean; retryAfterSec: number; remaining: number };

/** IP del cliente (primer valor de x-forwarded-for, que fija el proxy/CDN en producción). */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "local"
  ).slice(0, 64);
}

const secs = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

/** ¿Alguna de las claves está bloqueada ahora? */
export async function checkRateLimit(keys: string[]): Promise<RateStatus> {
  const rows = await prisma.rateLimit.findMany({ where: { key: { in: keys }, blockedUntil: { gt: new Date() } } });
  if (rows.length === 0) return { blocked: false, retryAfterSec: 0, remaining: -1 };
  const until = Math.max(...rows.map((r) => r.blockedUntil!.getTime()));
  return { blocked: true, retryAfterSec: secs(until - Date.now()), remaining: 0 };
}

/** Registra un intento fallido (o una acción contada) y bloquea si se alcanza el límite. */
export async function registerFailure(key: string, rule: RateRule): Promise<RateStatus> {
  const now = new Date();
  const row = await prisma.rateLimit.findUnique({ where: { key } });
  const windowExpired = !row || now.getTime() - row.windowStartedAt.getTime() > rule.windowMs || (row.blockedUntil && row.blockedUntil <= now);
  const count = windowExpired ? 1 : row!.count + 1;
  const blockedUntil = count >= rule.limit ? new Date(now.getTime() + rule.blockMs) : null;
  await prisma.rateLimit.upsert({
    where: { key },
    create: { key, count, windowStartedAt: now, blockedUntil },
    update: { count, windowStartedAt: windowExpired ? now : row!.windowStartedAt, blockedUntil },
  });
  return {
    blocked: !!blockedUntil,
    retryAfterSec: blockedUntil ? secs(rule.blockMs) : 0,
    remaining: Math.max(0, rule.limit - count),
  };
}

export async function clearRateLimit(key: string) {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

/** Limpieza oportunista de filas viejas (se llama de vez en cuando, sin cron). */
export async function pruneRateLimits() {
  if (Math.random() > 0.05) return;
  await prisma.rateLimit.deleteMany({
    where: { updatedAt: { lt: new Date(Date.now() - 24 * 3600_000) }, OR: [{ blockedUntil: null }, { blockedUntil: { lt: new Date() } }] },
  });
}

export function tooManyRequests(status: RateStatus, message = "Demasiados intentos. Espera un momento.") {
  return Response.json(
    { error: "rate_limited", message: `${message} Vuelve a intentar en ${status.retryAfterSec} s.`, retryAfterSec: status.retryAfterSec },
    { status: 429, headers: { "Retry-After": String(status.retryAfterSec) } },
  );
}
