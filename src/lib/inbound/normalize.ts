import "server-only";
import { simpleParser, type AddressObject } from "mailparser";
import type { NormalizedEmail } from "@/lib/parsers/types";

/**
 * Normaliza los distintos formatos de "Inbound Email" a NormalizedEmail:
 *  - Postmark Inbound (From, FromFull, ToFull, HtmlBody, TextBody, Headers[])
 *  - Cloudflare Email Workers / Resend / genérico (from, to, subject, html, text, headers)
 *  - MIME crudo (campo "raw" en JSON o body message/rfc822)
 */

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

function addresses(v: unknown): string[] {
  if (!v) return [];
  if (Array.isArray(v)) return v.flatMap(addresses);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return addresses(o.Email ?? o.email ?? o.address ?? o.value ?? "");
  }
  return String(v).match(EMAIL_RE)?.map((s) => s.toLowerCase()) ?? [];
}

function displayName(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    return (o.Name as string) || (o.name as string) || null;
  }
  const m = String(v).match(/^\s*"?([^"<]+?)"?\s*</);
  return m ? m[1].trim() : null;
}

function headerMap(h: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(h)) {
    for (const item of h) {
      const name = (item?.Name ?? item?.name ?? item?.key) as string | undefined;
      const value = (item?.Value ?? item?.value) as string | undefined;
      if (name && value != null) {
        const k = name.toLowerCase();
        out[k] = out[k] ? `${out[k]}; ${value}` : String(value);
      }
    }
  } else if (h && typeof h === "object") {
    for (const [k, v] of Object.entries(h as Record<string, unknown>)) out[k.toLowerCase()] = String(v);
  }
  return out;
}

function addrObj(a: AddressObject | AddressObject[] | undefined): string[] {
  if (!a) return [];
  return (Array.isArray(a) ? a : [a]).flatMap((x) =>
    x.value.map((v) => v.address?.toLowerCase()).filter((s): s is string => !!s),
  );
}

export async function normalizeRawMime(raw: string | Buffer): Promise<NormalizedEmail> {
  const mail = await simpleParser(raw);
  const headers: Record<string, string> = {};
  for (const line of mail.headerLines) headers[line.key.toLowerCase()] = line.line.split(/:\s?/).slice(1).join(":");
  const from = addrObj(mail.from)[0] ?? "";
  return {
    from,
    fromName: mail.from?.value[0]?.name || null,
    recipients: unique([
      ...addrObj(mail.to),
      ...addrObj(mail.cc),
      ...addresses(headers["delivered-to"]),
      ...addresses(headers["x-forwarded-to"]),
      ...addresses(headers["x-original-to"]),
    ]),
    subject: mail.subject ?? "",
    text: mail.text ?? "",
    html: typeof mail.html === "string" ? mail.html : null,
    headers,
    date: mail.date ?? null,
  };
}

function unique(a: string[]) {
  return [...new Set(a.filter(Boolean))];
}

export async function normalizeInboundPayload(body: unknown): Promise<NormalizedEmail> {
  if (typeof body === "string") return normalizeRawMime(body);
  if (!body || typeof body !== "object") throw new Error("Payload vacío");

  let p = body as Record<string, unknown>;
  // Resend / otros envuelven el correo en { type, data: {...} }
  if (p.data && typeof p.data === "object" && (p.type || p.event)) p = p.data as Record<string, unknown>;
  if (typeof p.raw === "string" && p.raw.length > 0) {
    const n = await normalizeRawMime(p.raw);
    // El envelope del proveedor manda sobre los headers del MIME
    const env = addresses(p.to ?? p.recipient ?? p.envelope);
    return { ...n, recipients: unique([...env, ...n.recipients]) };
  }

  const headers = headerMap(p.Headers ?? p.headers);
  const fromRaw = p.FromFull ?? p.From ?? p.from ?? p.sender ?? "";
  const from = addresses(fromRaw)[0] ?? "";
  const dateRaw = (p.Date ?? p.date ?? headers["date"]) as string | undefined;
  const date = dateRaw ? new Date(dateRaw) : null;

  return {
    from,
    fromName: displayName(fromRaw) ?? (p.FromName as string) ?? null,
    recipients: unique([
      ...addresses(p.OriginalRecipient),
      ...addresses(p.ToFull ?? p.To ?? p.to),
      ...addresses(p.CcFull ?? p.Cc ?? p.cc),
      ...addresses(p.recipient ?? p.envelope),
      ...addresses(headers["delivered-to"]),
      ...addresses(headers["x-forwarded-to"]),
      ...addresses(headers["x-original-to"]),
    ]),
    subject: String(p.Subject ?? p.subject ?? ""),
    text: String(p.TextBody ?? p.StrippedTextReply ?? p.text ?? p.plain ?? ""),
    html: ((p.HtmlBody ?? p.html) as string | undefined) ?? null,
    headers,
    date: date && !Number.isNaN(date.getTime()) ? date : null,
  };
}
