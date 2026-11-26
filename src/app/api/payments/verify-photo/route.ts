import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getActiveTerminal } from "@/lib/auth/session";
import { subscriptionGuard } from "@/lib/subscription-server";
import { config } from "@/lib/env";
import { AiExtractionError, AiUnavailableError } from "@/lib/ai/anthropic";
import {
  extractReceipt,
  ReceiptExtractionSchema,
  SUPPORTED_IMAGE_TYPES,
  type ReceiptExtraction,
  type SupportedImageType,
} from "@/lib/ai/receipt-ocr";
import { reconcileImageReplay, reconcileReceipt } from "@/lib/matching/reconciler";
import { decodeDemoPayload, DEMO_PNG_KEYWORD, readPngText } from "@/lib/demo-png";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // límite de imagen de la API de Claude
/** Evidencia guardada para el dueño: la caja comprime a < 150 KB; con margen hasta 200 KB. */
const MAX_EVIDENCE_BYTES = 200 * 1024;

/** Solo en desarrollo y sin API key: lee la extracción embebida en un comprobante de prueba del simulador. */
function demoExtraction(bytes: Buffer, formPayload: string | null): ReceiptExtraction | null {
  if (config.anthropicConfigured || !config.devSimulatorEnabled) return null;
  // La caja comprime la imagen (lo que borra el chunk del PNG) y manda los datos de prueba en un campo aparte
  const raw = formPayload ?? readPngText(new Uint8Array(bytes), DEMO_PNG_KEYWORD);
  if (!raw) return null;
  try {
    const parsed = ReceiptExtractionSchema.safeParse(decodeDemoPayload(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Modo 2 — Escáner Anti-Fraude por Foto.
 * multipart/form-data con campo `image` → Claude Vision → Motor de conciliación.
 */
export async function POST(req: Request) {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Negocio suspendido o con prueba/mes vencido → 402 (la caja muestra la pantalla de renovación)
  const unpaid = await subscriptionGuard(auth.session.orgId);
  if (unpaid) return unpaid;

  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "missing_image", message: "Adjunta la foto del comprobante." }, { status: 400 });
  }
  if (!SUPPORTED_IMAGE_TYPES.includes(file.type as SupportedImageType)) {
    return NextResponse.json({ error: "unsupported_type", message: "Formato no soportado (usa JPG, PNG o WEBP)." }, { status: 415 });
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "too_large", message: "La imagen supera 5 MB." }, { status: 413 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const imageSha256 = createHash("sha256").update(bytes).digest("hex");
  const { orgId } = auth.session;
  const terminalId = auth.terminal.id;
  const terminalName = auth.terminal.name;
  // Evidencia visual para el panel del dueño ("Ver captura")
  const imageDataUri = bytes.length <= MAX_EVIDENCE_BYTES ? `data:${file.type};base64,${bytes.toString("base64")}` : null;
  const demoField = form?.get("demoPayload");

  // Atajo: la misma imagen ya validó un pago → replay sin gastar IA
  const replay = await reconcileImageReplay({ orgId, terminalId, terminalName, imageSha256, imageDataUri });
  if (replay) return NextResponse.json(replay);

  const demo = demoExtraction(bytes, typeof demoField === "string" && demoField.length < 10_000 ? demoField : null);
  if (demo) {
    const outcome = await reconcileReceipt({ orgId, terminalId, terminalName, extraction: demo, imageSha256, imageDataUri, aiModel: "demo-png (sin API key)" });
    return NextResponse.json(outcome);
  }

  try {
    const { extraction, model } = await extractReceipt({
      base64: bytes.toString("base64"),
      mediaType: file.type as SupportedImageType,
    });
    const outcome = await reconcileReceipt({ orgId, terminalId, terminalName, extraction, imageSha256, imageDataUri, aiModel: model });
    return NextResponse.json(outcome);
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      return NextResponse.json(
        {
          error: "ai_unavailable",
          message: `${err.message}. Configúrala en .env o usa los comprobantes de prueba del simulador (/dev/simulator).`,
        },
        { status: 503 },
      );
    }
    if (err instanceof AiExtractionError) {
      return NextResponse.json({ error: "extraction_failed", message: err.message }, { status: 422 });
    }
    console.error("[verify-photo]", err);
    return NextResponse.json({ error: "internal", message: "Error interno verificando el comprobante." }, { status: 500 });
  }
}
