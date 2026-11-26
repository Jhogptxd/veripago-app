import { randomBytes } from "node:crypto";

/** "Comercial & Market Central" → "comercial-market-central" */
export function slugify(text: string, max = 24): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

export const RESERVED_STORE_CODES = new Set([
  "admin", "api", "app", "demo", "owner", "cashier", "caja", "login", "register", "dev",
  "www", "soporte", "support", "veripago", "inbound", "dashboard", "panel",
]);

/** Código de tienda: 3–24 caracteres, minúsculas, números y guiones (no al inicio/fin). */
export function isValidStoreCode(code: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{1,22}[a-z0-9])$/.test(code) && !code.includes("--") && !RESERVED_STORE_CODES.has(code);
}

/**
 * Alias de recepción de correos: código de tienda + sufijo aleatorio, para que nadie
 * pueda adivinarlo a partir del código que conocen los cajeros.
 */
export function generateInboundLocalPart(storeCode: string): string {
  return `${storeCode}-${randomBytes(3).toString("hex")}`;
}
