import "server-only";
import type { BankParser, NormalizedEmail, ParseOutcome } from "./types";
import { pichinchaDeunaParser } from "./pichincha-deuna";
import { guayaquilParser } from "./guayaquil";
import { produbancoParser } from "./produbanco";
import { aiFallbackParse } from "./ai-fallback-parser";
import { domainIs } from "./utils";

/**
 * Orquestador de parsers bancarios de Ecuador.
 *
 * 1. Solo se aceptan remitentes de dominios bancarios conocidos (anti-spoofing básico;
 *    en producción además se exige DKIM válido con REQUIRE_DKIM=true).
 * 2. Se prueba el parser específico del banco (Regex/HTML).
 * 3. Si el banco cambió su plantilla y faltan campos → parser IA de respaldo.
 */

export const PARSERS: BankParser[] = [pichinchaDeunaParser, guayaquilParser, produbancoParser];

export const ALLOWED_BANK_DOMAINS = [
  "pichincha.com",
  "bancopichincha.com.ec",
  "deuna.app",
  "deuna.ec",
  "bancoguayaquil.com",
  "peigo.com.ec",
  "peigo.app",
  "produbanco.com",
  "produbanco.com.ec",
  "coopjep.fin.ec",
  "bancodelpacifico.com",
  "bancointernacional.com.ec",
  "bolivariano.com",
];

export function isAllowedBankSender(from: string) {
  return domainIs(from, ...ALLOWED_BANK_DOMAINS);
}

/** Verifica la firma DKIM del banco usando los headers del proveedor de inbound. */
export function dkimVerdict(email: NormalizedEmail): "pass" | "fail" | "unknown" {
  const auth = `${email.headers["authentication-results"] ?? ""} ${email.headers["arc-authentication-results"] ?? ""}`.toLowerCase();
  if (!auth.trim()) return "unknown";
  const domain = email.from.split("@")[1] ?? "";
  const passes = [...auth.matchAll(/dkim=pass[^;]*header\.(?:d|i)=@?([a-z0-9.-]+)/g)].map((m) => m[1]);
  if (passes.some((d) => domain === d || domain.endsWith(`.${d}`) || d.endsWith(`.${domain}`) || d === domain)) {
    return "pass";
  }
  return /dkim=(fail|none|neutral|policy)/.test(auth) || passes.length > 0 ? "fail" : "unknown";
}

export async function parseBankEmail(email: NormalizedEmail): Promise<ParseOutcome> {
  if (!isAllowedBankSender(email.from)) {
    return { kind: "ignored", parser: "none", reason: `SENDER_NOT_ALLOWED: ${email.from}` };
  }
  if (process.env.REQUIRE_DKIM === "true" && dkimVerdict(email) !== "pass") {
    return { kind: "ignored", parser: "none", reason: "DKIM_NOT_VERIFIED: posible correo falsificado" };
  }

  const parser = PARSERS.find((p) => p.matches(email));
  if (parser) {
    const outcome = parser.parse(email);
    if (outcome.kind !== "unrecognized") return outcome;
    // Plantilla cambiada → respaldo con IA
    const ai = await aiFallbackParse(email);
    return ai.kind === "unrecognized"
      ? { ...outcome, reason: `${outcome.reason}; ${ai.reason}` }
      : ai;
  }
  // Banco permitido sin parser dedicado (JEP, Pacífico, etc.) → IA
  return aiFallbackParse(email);
}

export type { NormalizedEmail, ParseOutcome } from "./types";
