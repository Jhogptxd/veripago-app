// Hash de PINs de terminal y contraseñas locales con scrypt (sin dependencias externas).
// Usado también por prisma/seed.ts, por eso no importa "server-only".
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEYLEN = 32;

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

/** Hash genérico (PIN de caja o contraseña del dueño en modo local). */
export function hashSecret(secret: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(secret, salt, KEYLEN).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifySecret(secret: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(secret, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const hashPin = hashSecret;
export const verifyPin = verifySecret;
