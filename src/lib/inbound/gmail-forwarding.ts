import "server-only";
import * as cheerio from "cheerio";
import type { NormalizedEmail } from "@/lib/parsers/types";
import { emailToText } from "@/lib/parsers/utils";
import { dkimVerdict } from "@/lib/parsers";

/**
 * Correo de verificación que Gmail envía al agregar una dirección de reenvío:
 *   De: forwarding-noreply@google.com
 *   Asunto: (#123456789) Confirmación de reenvío de Gmail - Recibir correo de dueno@gmail.com
 *   Cuerpo: código de confirmación + enlace https://mail-settings.google.com/mail/vf-...
 */

export type ForwardingConfirmation = {
  code: string | null;
  link: string | null; // solo se conserva si es https en un host de Google
  requestedBy: string | null;
};

const GOOGLE_SENDER = "forwarding-noreply@google.com";
const ALLOWED_LINK_HOSTS = new Set(["mail-settings.google.com", "mail.google.com", "isolated.mail.google.com"]);

export function isForwardingConfirmation(email: NormalizedEmail): boolean {
  return (
    email.from === GOOGLE_SENDER ||
    /(confirmaci[oó]n de reenv[ií]o|forwarding confirmation)/i.test(email.subject)
  );
}

function safeGoogleLink(raw: string): string | null {
  try {
    const url = new URL(raw.replace(/&amp;/g, "&"));
    return url.protocol === "https:" && ALLOWED_LINK_HOSTS.has(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function extractForwardingConfirmation(email: NormalizedEmail): ForwardingConfirmation {
  const text = emailToText(email);

  const code =
    text.match(/(?:c[oó]digo de confirmaci[oó]n|confirmation code)\s*:?\s*(\d{6,12})/i)?.[1] ??
    email.subject.match(/\(#(\d{6,12})\)/)?.[1] ??
    null;

  const requestedBy =
    email.subject.match(/(?:recibir correo de|receive mail from)\s+([^\s@]+@[^\s@]+)/i)?.[1]?.toLowerCase() ??
    text.match(/([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\s+(?:ha solicitado|has requested)/i)?.[1]?.toLowerCase() ??
    null;

  // El enlace solo se confía si el remitente es Google (y con REQUIRE_DKIM, si la firma es válida):
  // así un estafador no puede mostrarle al dueño un enlace de phishing en el panel.
  let link: string | null = null;
  const trustedSender =
    email.from === GOOGLE_SENDER && (process.env.REQUIRE_DKIM !== "true" || dkimVerdict(email) === "pass");
  if (trustedSender) {
    const candidates: string[] = [];
    if (email.html) {
      const $ = cheerio.load(email.html);
      $("a[href]").each((_, a) => {
        candidates.push($(a).attr("href") ?? "");
      });
    }
    candidates.push(...(`${email.text}\n${text}`.match(/https:\/\/[^\s"'<>]+/g) ?? []));
    link = candidates.map(safeGoogleLink).find((l): l is string => !!l && /\/mail\/(u\/\d+\/)?vf-/.test(l)) ?? null;
  }

  return { code, link, requestedBy };
}
