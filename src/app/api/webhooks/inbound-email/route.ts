import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/env";
import { normalizeInboundPayload } from "@/lib/inbound/normalize";
import { ingestInboundEmail } from "@/lib/inbound/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Acepta el secreto por:
 *  - header `x-veripago-secret` (Cloudflare Email Worker / Resend)
 *  - Basic Auth en la URL del webhook (Postmark: https://user:SECRET@host/api/...)
 *  - query `?token=SECRET` (proveedores sin headers personalizables)
 */
function isAuthorized(req: NextRequest): boolean {
  const secret = config.webhookSecret;
  if (!secret) return false;
  const header = req.headers.get("x-veripago-secret");
  if (header && safeEqual(header, secret)) return true;
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const decoded = Buffer.from(auth.slice(6), "base64").toString();
    const password = decoded.slice(decoded.indexOf(":") + 1);
    if (safeEqual(password, secret)) return true;
  }
  if (auth?.startsWith("Bearer ") && safeEqual(auth.slice(7), secret)) return true;
  const token = req.nextUrl.searchParams.get("token");
  return !!token && safeEqual(token, secret);
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  }

  let payload: unknown;
  const contentType = req.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      payload = await req.json();
    } else if (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded")) {
      // SendGrid/Mailgun-style: campos de formulario (from, to, subject, html, text, email=raw)
      const form = await req.formData();
      const obj: Record<string, string> = {};
      form.forEach((v, k) => {
        if (typeof v === "string") obj[k] = v;
      });
      payload = obj.email ? { raw: obj.email, to: obj.to } : obj;
    } else {
      payload = await req.text(); // MIME crudo (message/rfc822)
    }
  } catch {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  try {
    const email = await normalizeInboundPayload(payload);
    const result = await ingestInboundEmail(email);
    // Siempre 2xx para resultados "de negocio" → el proveedor no reintenta en bucle
    const status = result.status === "created" ? 201 : result.status === "duplicate" ? 200 : 202;
    return NextResponse.json(result, { status });
  } catch (err) {
    console.error("[inbound-email] error procesando correo:", err);
    // 500 → el proveedor reintentará (útil ante caídas de BD)
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }
}
