"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, ImagePlus, RefreshCw } from "lucide-react";
import { BANK_LABEL, formatUSD } from "@/lib/format";
import { DEMO_PNG_KEYWORD, encodeDemoPayload, insertPngText } from "@/lib/demo-png";
import { cn } from "@/lib/utils";
import type { PaymentDTO } from "@/lib/payments/serialize";
import type { ReceiptExtraction } from "@/lib/ai/receipt-ocr";

/**
 * Genera 3 capturas PNG de comprobantes de PRUEBA a partir de las notificaciones reales
 * de la base local, para subirlas con el botón de cámara de la caja:
 *  1. Válido (pago disponible)  → VERIFIED
 *  2. Monto editado             → AMOUNT_MISMATCH
 *  3. Ya reclamado (replay)     → ALREADY_CLAIMED
 * Cada PNG lleva la extracción esperada en un chunk tEXt: sin ANTHROPIC_API_KEY, el servidor
 * de desarrollo la usa en lugar de Claude Vision. Con API key, Claude lee la imagen de verdad.
 */

type Kind = "valid" | "edited" | "claimed";
type Generated = { kind: Kind; title: string; expected: string; tone: "ok" | "danger"; url: string; fileName: string; payment: PaymentDTO; shownAmount: number };

const BRAND: Record<string, { color: string; name: string }> = {
  DEUNA: { color: "#5A2D82", name: "Deuna!" },
  PICHINCHA: { color: "#0F265C", name: "Banco Pichincha" },
  GUAYAQUIL: { color: "#E6007E", name: "Banco Guayaquil" },
  PRODUBANCO: { color: "#00843D", name: "Produbanco" },
};

const W = 720;
const H = 1280;
const SANS = "Arial, Helvetica, sans-serif";

function ecDate(iso: string) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "short", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return `${date.replace(".", "")} - ${time}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawReceipt(p: PaymentDTO, shownAmount: number, orgName: string, tampered: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const brand = BRAND[p.bankSource] ?? { color: "#334155", name: BANK_LABEL[p.bankSource] ?? "Banco" };

  // Barra de estado del celular
  ctx.fillStyle = "#F3F1F7";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = brand.color;
  ctx.fillRect(0, 0, W, 300);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = `600 26px ${SANS}`;
  ctx.fillText("19:14", 36, 46);
  ctx.textAlign = "right";
  ctx.fillText("4G  ▮▮▮  87%", W - 36, 46);
  ctx.textAlign = "left";

  // Encabezado de la app
  ctx.fillStyle = "#fff";
  ctx.font = `bold 54px ${SANS}`;
  ctx.fillText(brand.name, 48, 150);
  ctx.font = `28px ${SANS}`;
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText("Comprobante de transferencia", 48, 200);

  // Tarjeta
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowBlur = 30;
  ctx.fillStyle = "#fff";
  roundRect(ctx, 32, 240, W - 64, 940, 32);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Check verde
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.arc(W / 2, 340, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(W / 2 - 24, 342);
  ctx.lineTo(W / 2 - 6, 362);
  ctx.lineTo(W / 2 + 28, 322);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#111827";
  ctx.font = `bold 40px ${SANS}`;
  ctx.fillText("¡Transferencia exitosa!", W / 2, 450);
  ctx.fillStyle = "#6b7280";
  ctx.font = `26px ${SANS}`;
  ctx.fillText("Monto transferido", W / 2, 510);

  const amountText = `$${shownAmount.toFixed(2)}`;
  if (tampered) {
    // Edición burda: parche de fondo, otra tipografía, cifra desalineada y levemente rotada
    ctx.fillStyle = "#FFFDF2";
    ctx.fillRect(W / 2 - 190, 528, 380, 112);
    ctx.save();
    ctx.translate(W / 2 + 8, 612);
    ctx.rotate(-0.012);
    ctx.fillStyle = "#1f2937";
    ctx.font = `bold 98px "Times New Roman", Georgia, serif`;
    ctx.fillText(amountText, 0, 0);
    ctx.restore();
  } else {
    ctx.fillStyle = "#111827";
    ctx.font = `bold 92px ${SANS}`;
    ctx.fillText(amountText, W / 2, 610);
  }
  ctx.textAlign = "left";

  // Detalle
  const rows: [string, string][] = [
    ["Pagado por", p.senderName ?? "—"],
    ["Para", orgName.toUpperCase()],
    ["Fecha", ecDate(p.transactionAt)],
    ["No. de comprobante", p.referenceNumber],
    ["Cuenta de origen", `Ahorros ****${p.referenceNumber.replace(/\D/g, "").slice(-4).padStart(4, "0")}`],
    ["Tipo", p.bankSource === "DEUNA" ? "Pago con Deuna!" : "Transferencia directa"],
  ];
  let y = 700;
  for (const [label, value] of rows) {
    ctx.fillStyle = "#6b7280";
    ctx.font = `26px ${SANS}`;
    ctx.fillText(label, 72, y);
    ctx.fillStyle = "#111827";
    ctx.font = `bold 27px ${SANS}`;
    ctx.textAlign = "right";
    ctx.fillText(value.length > 26 ? `${value.slice(0, 25)}…` : value, W - 72, y);
    ctx.textAlign = "left";
    ctx.strokeStyle = "#eef0f3";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, y + 26);
    ctx.lineTo(W - 72, y + 26);
    ctx.stroke();
    y += 72;
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#9ca3af";
  ctx.font = `20px ${SANS}`;
  ctx.fillText("IMAGEN DE PRUEBA · VeriPago Simulator · no es un comprobante real", W / 2, 1236);
  return canvas;
}

async function toPngWithMeta(canvas: HTMLCanvasElement, extraction: ReceiptExtraction): Promise<string> {
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const withMeta = insertPngText(bytes, DEMO_PNG_KEYWORD, encodeDemoPayload(extraction));
  return URL.createObjectURL(new Blob([withMeta as BlobPart], { type: "image/png" }));
}

function extractionFor(p: PaymentDTO, amount: number, tampered: boolean): ReceiptExtraction {
  return {
    is_bank_receipt: true,
    bank_detected: (["DEUNA", "PICHINCHA", "GUAYAQUIL", "PRODUBANCO", "JEP"].includes(p.bankSource) ? p.bankSource : "OTRO") as ReceiptExtraction["bank_detected"],
    amount,
    reference_number: p.referenceNumber,
    sender_name: p.senderName,
    date_time_string: ecDate(p.transactionAt),
    transfer_type: "DIRECT_OR_IMMEDIATE",
    visual_tampering_suspected: tampered,
    tampering_reasons: tampered
      ? ["La tipografía del monto no coincide con el resto del comprobante", "Parche de fondo y cifra desalineada alrededor del monto"]
      : [],
  };
}

export function ReceiptGenerator({ notifications, orgName, storeCode }: { notifications: PaymentDTO[]; orgName: string; storeCode: string }) {
  const [items, setItems] = useState<Generated[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const generate = useCallback(async () => {
    setBusy(true);
    setNote(null);
    items.forEach((i) => URL.revokeObjectURL(i.url));
    const available = notifications.filter((n) => n.status === "AVAILABLE");
    const preferred = available.filter((n) => n.bankSource === "DEUNA" || n.bankSource === "PICHINCHA");
    const valid = preferred[0] ?? available[0];
    const editedBase = available.find((n) => n.id !== valid?.id) ?? valid;
    const claimed = notifications.find((n) => n.status === "CLAIMED");
    const out: Generated[] = [];
    if (valid) {
      const url = await toPngWithMeta(drawReceipt(valid, valid.amount, orgName, false), extractionFor(valid, valid.amount, false));
      out.push({ kind: "valid", title: "Comprobante válido", expected: "VERIFIED · pantalla verde", tone: "ok", url, fileName: `comprobante-valido-${valid.referenceNumber}.png`, payment: valid, shownAmount: valid.amount });
    }
    if (editedBase) {
      const fake = Math.round((editedBase.amount + 50) * 100) / 100;
      const url = await toPngWithMeta(drawReceipt(editedBase, fake, orgName, true), extractionFor(editedBase, fake, true));
      out.push({ kind: "edited", title: "Monto editado", expected: "AMOUNT_MISMATCH · pantalla roja", tone: "danger", url, fileName: `comprobante-monto-editado-${editedBase.referenceNumber}.png`, payment: editedBase, shownAmount: fake });
    }
    if (claimed) {
      const url = await toPngWithMeta(drawReceipt(claimed, claimed.amount, orgName, false), extractionFor(claimed, claimed.amount, false));
      out.push({ kind: "claimed", title: "Ya reclamado (replay)", expected: "ALREADY_CLAIMED · pantalla roja", tone: "danger", url, fileName: `comprobante-ya-usado-${claimed.referenceNumber}.png`, payment: claimed, shownAmount: claimed.amount });
    }
    if (!valid) setNote("No hay pagos disponibles: envía un correo DeUna o reinicia la demo y vuelve a generar.");
    else if (!claimed) setNote("No hay pagos reclamados todavía para el comprobante de replay.");
    setItems(out);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications, orgName]);

  // Genera automáticamente la primera vez que hay datos
  const hasData = notifications.length > 0;
  useEffect(() => {
    if (hasData && items.length === 0) void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasData]);

  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <ImagePlus className="size-4" /> 3 · Comprobantes de prueba para la cámara de la caja
        </h2>
        <button
          onClick={generate}
          disabled={busy}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3.5", busy && "animate-spin")} /> Regenerar con los datos actuales
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Descárgalos y súbelos en la caja con <b>Escanear comprobante → Subir captura</b> (tienda <code>{storeCode}</code>). Se crean con los pagos reales de la base local.
      </p>
      {note && <p className="mt-2 text-xs font-semibold text-warn">{note}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {items.map((g) => (
          <figure key={g.kind} className="overflow-hidden rounded-xl border bg-muted/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={g.url} alt={g.title} className="mx-auto h-80 w-auto object-contain" />
            <figcaption className="space-y-2 p-3">
              <div>
                <p className="text-sm font-bold">{g.title}</p>
                <p className="text-xs text-muted-foreground">
                  {formatUSD(g.shownAmount)} · Ref. {g.payment.referenceNumber}
                </p>
                <p className={cn("mt-1 font-mono text-[11px] font-bold", g.tone === "ok" ? "text-ok" : "text-danger")}>→ {g.expected}</p>
              </div>
              <a href={g.url} download={g.fileName} className="flex items-center justify-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-xs font-bold text-white">
                <Download className="size-3.5" /> Descargar PNG
              </a>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
