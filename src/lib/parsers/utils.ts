import * as cheerio from "cheerio";
import type { BankSource } from "@prisma/client";
import type { NormalizedEmail, ParseOutcome } from "./types";

/** Convierte el HTML/Texto del correo en líneas "Etiqueta: Valor" fáciles de buscar. */
export function emailToText(email: Pick<NormalizedEmail, "html" | "text">): string {
  const parts: string[] = [];
  if (email.html) {
    const $ = cheerio.load(email.html);
    $("script,style,head,title").remove();
    // Las tablas bancarias (Monto | $18.50) se convierten en "Monto: $18.50"
    $("tr").each((_, tr) => {
      const cells = $(tr)
        .children("td,th")
        .map((__, c) => squash($(c).text()))
        .get()
        .filter(Boolean);
      if (cells.length >= 2 && cells[0].length <= 60) {
        parts.push(`${cells[0].replace(/:$/, "")}: ${cells.slice(1).join(" ")}`);
      }
    });
    $("br").replaceWith("\n");
    $("p,div,li,h1,h2,h3,h4,h5,tr,table").each((_, el) => {
      $(el).append("\n");
    });
    parts.push($.root().text());
  }
  if (email.text) parts.push(email.text);
  return parts
    .join("\n")
    .split(/\r?\n/)
    .map(squash)
    .filter(Boolean)
    .join("\n");
}

export function squash(s: string): string {
  return s.replace(/[ \s]+/g, " ").trim();
}

export function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * Busca el valor de un campo por sus posibles etiquetas.
 * Soporta "Etiqueta: valor" en la misma línea o la etiqueta sola con el valor en la línea siguiente.
 */
export function findField(
  text: string,
  labels: string[],
  accept: (value: string) => boolean = () => true,
): string | null {
  const lines = text.split("\n");
  const plainLines = lines.map(stripAccents);
  // Probamos etiqueta por etiqueta (de la más específica a la más genérica)
  for (const label of labels) {
    const sameLine = new RegExp(`^(?:${label})\\s*(?:[:\\-–]|\\s)\\s*(.+)$`, "i");
    const onlyLabel = new RegExp(`^(?:${label})\\s*:?$`, "i");
    const inline = new RegExp(`(?:^|\\s)(?:${label})\\s*:\\s*(.+)$`, "i");
    for (let i = 0; i < lines.length; i++) {
      const line = plainLines[i];
      const m = line.match(sameLine) ?? line.match(inline);
      if (m) {
        // stripAccents conserva la longitud de textos NFC → recortamos el original
        const value = lines[i].slice(lines[i].length - m[1].length).trim();
        if (accept(value)) return value;
      } else if (onlyLabel.test(line) && lines[i + 1] && accept(lines[i + 1])) {
        return lines[i + 1].trim();
      }
    }
  }
  return null;
}

/** "$1.250,50" | "USD 1,250.50" | "18,50" | "$ 18.50" → número con 2 decimales. */
export function parseAmount(raw: string | null | undefined): number | null {
  if (!raw) return null;
  // Token numérico completo (con separadores), sin puntuación final: "1.250,50." → "1.250,50"
  const m = raw.match(/[0-9][0-9.,]*/);
  if (!m) return null;
  let s = m[0].replace(/[.,]+$/, "");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // El último separador es el decimal: "1.250,50" | "1,250.50"
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else {
    const sep = lastComma > -1 ? "," : lastDot > -1 ? "." : null;
    if (sep) {
      const occurrences = s.split(sep).length - 1;
      const decimals = s.length - s.lastIndexOf(sep) - 1;
      // Un solo separador con 1-2 decimales = decimal ("18,50", "1250.4"); si no, son miles ("1.250", "1,250,000")
      s = occurrences === 1 && decimals <= 2 ? s.replace(sep, ".") : s.split(sep).join("");
    }
  }
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return null;
  return Math.round(n * 100) / 100;
}

/** Primer monto en dólares que aparezca en el texto. */
export function findFirstAmount(text: string): number | null {
  const m = text.match(/(?:US\s?\$|USD|\$)\s*[0-9][0-9.,]*/i);
  return m ? parseAmount(m[0]) : null;
}

/** Normaliza un número de comprobante/referencia: mayúsculas, solo alfanumérico. */
export function normalizeRef(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function extractRef(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.toUpperCase().match(/[A-Z0-9][A-Z0-9-]{3,}/);
  if (!m) return null;
  const ref = normalizeRef(m[0]);
  return /\d/.test(ref) ? ref : null;
}

export function cleanName(raw: string | null): string | null {
  if (!raw) return null;
  const name = squash(raw.replace(/[^\p{L}\s.*'-]/gu, " "))
    .toUpperCase()
    .slice(0, 80);
  return name.length >= 3 ? name : null;
}

const MONTHS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

function ecDate(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): Date | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  // Ecuador continental = UTC-5
  return new Date(Date.UTC(y, mo - 1, d, h + 5, mi, s));
}

function applyAmPm(h: number, ampm?: string) {
  if (!ampm) return h;
  const pm = /p/i.test(ampm);
  if (pm && h < 12) return h + 12;
  if (!pm && h === 12) return 0;
  return h;
}

/** Interpreta fechas bancarias ecuatorianas en hora local (UTC-5). */
export function parseEcDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const s = stripAccents(raw).toLowerCase();
  const time = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?/i);
  const h = time ? applyAmPm(Number(time[1]), time[4]) : 0;
  const mi = time ? Number(time[2]) : 0;
  const sec = time?.[3] ? Number(time[3]) : 0;

  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ecDate(+m[1], +m[2], +m[3], h, mi, sec);
  m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return ecDate(+m[3], +m[2], +m[1], h, mi, sec);
  m = s.match(/(\d{1,2})\s*(?:de\s+)?([a-z]{3})[a-z]*\.?\s*(?:de\s+|del\s+)?(\d{4})/);
  if (m && MONTHS[m[2]]) return ecDate(+m[3], MONTHS[m[2]], +m[1], h, mi, sec);
  return null;
}

export function senderDomain(from: string): string {
  return (from.split("@")[1] ?? "").toLowerCase();
}

export function domainIs(from: string, ...domains: string[]): boolean {
  const d = senderDomain(from);
  return domains.some((x) => d === x || d.endsWith(`.${x}`));
}

// ─── Reglas compartidas de acreditación (Sección 7 del blueprint) ───

const PENDING_RE =
  /(en proceso|pendiente de acreditaci|sera acreditad|seran acreditad|se acreditara|en transito|spi\b[^.\n]{0,60}(proceso|pendiente)|proximo dia habil)/i;
const CREDIT_RE =
  /(recibiste|has recibido|hemos acreditado|ha sido acreditad|fue acreditad|acreditad[oa] (en|a) tu cuenta|credito a (su|tu) cuenta|transferencia recibida|pago recibido|te (ha )?(transferido|enviado|pagado)|te (pago|transfirio|envio))/i;
const DEBIT_RE = /(realizaste|has enviado|enviaste|debitad|pagaste|transferencia enviada|retiro)/i;

/**
 * Lógica común para parsers basados en etiquetas. Cada banco solo declara sus etiquetas.
 */
export function parseWithLabels(
  email: NormalizedEmail,
  opts: {
    parser: string;
    bankSource: BankSource;
    amountLabels: string[];
    refLabels: string[];
    senderLabels: string[];
    dateLabels: string[];
    timeLabels?: string[];
  },
): ParseOutcome {
  const text = emailToText(email);
  const haystack = stripAccents(`${email.subject}\n${text}`);

  if (PENDING_RE.test(haystack)) {
    return { kind: "ignored", parser: opts.parser, reason: "SPI_PENDING: transferencia interbancaria aún no acreditada" };
  }
  if (!CREDIT_RE.test(haystack)) {
    return {
      kind: "ignored",
      parser: opts.parser,
      reason: DEBIT_RE.test(haystack) ? "NOT_A_CREDIT: es un débito/envío" : "NOT_A_CREDIT: no es una acreditación",
    };
  }

  const amount =
    parseAmount(findField(text, opts.amountLabels, (v) => parseAmount(v) != null)) ??
    findFirstAmount(text);
  const referenceNumber = extractRef(findField(text, opts.refLabels, (v) => extractRef(v) != null));
  let senderName = cleanName(findField(text, opts.senderLabels, (v) => cleanName(v) != null));
  if (!senderName) {
    const m = stripAccents(text).match(/(?:te pago|te transfirio|te envio|de parte de)\s+([A-Za-z\s]{3,60}?)(?:\s+(?:por|un|la|el|\$|usd)|[.,\n]|$)/i);
    senderName = cleanName(m?.[1] ?? null);
  }
  const dateRaw = findField(text, opts.dateLabels, (v) => /\d/.test(v));
  const timeRaw = opts.timeLabels ? findField(text, opts.timeLabels, (v) => /\d:\d/.test(v)) : null;
  const transactionAt =
    parseEcDate([dateRaw, timeRaw].filter(Boolean).join(" ")) ?? email.date ?? new Date();

  if (!amount || !referenceNumber) {
    return {
      kind: "unrecognized",
      parser: opts.parser,
      reason: `Faltan campos: ${!amount ? "monto " : ""}${!referenceNumber ? "referencia" : ""}`.trim(),
    };
  }
  return {
    kind: "notification",
    parser: opts.parser,
    data: { bankSource: opts.bankSource, amount, referenceNumber, senderName, transactionAt },
  };
}
