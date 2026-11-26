import "server-only";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

/** Cliente de Anthropic (resuelve credenciales desde ANTHROPIC_API_KEY). */
export function getAnthropic(): Anthropic {
  client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
  return client;
}

/**
 * Los modelos Opus 5.x / Sonnet 5.5 / Fable aceptan el fallback server-side
 * ante una negativa de los clasificadores de seguridad (refusal).
 */
export function supportsServerFallback(model: string): boolean {
  return /^claude-(opus-5|sonnet-5-5|fable-5)/.test(model);
}

export class AiUnavailableError extends Error {
  constructor(message = "ANTHROPIC_API_KEY no está configurada") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

export class AiExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiExtractionError";
  }
}

export { Anthropic };
