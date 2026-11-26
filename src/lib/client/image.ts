"use client";

/**
 * Compresión en el navegador con Canvas antes de subir una imagen.
 *  - Comprobantes: máx. 1200 px por lado y < 150 KB (WebP; JPEG si el navegador no codifica WebP).
 *    Se baja la calidad por pasos y, si no alcanza, se reduce el tamaño.
 *  - QR del negocio: PNG nítido (el QR debe seguir siendo escaneable).
 */

export const RECEIPT_MAX_SIDE = 1200;
export const RECEIPT_MAX_BYTES = 150 * 1024;

export type CompressedImage = { blob: Blob; width: number; height: number; type: string; quality: number | null };

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file);
  } catch {
    // Safari antiguo / formatos raros: vía <img>
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function draw(src: ImageBitmap | HTMLImageElement, maxSide: number) {
  const w0 = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h0 = "naturalHeight" in src ? src.naturalHeight : src.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w0 * scale));
  canvas.height = Math.max(1, Math.round(h0 * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // fondo blanco: los PNG con transparencia no quedan negros en JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
}

/** Comprobante → WebP/JPEG < 150 KB y ≤ 1200 px. */
export async function compressReceipt(file: File, maxBytes = RECEIPT_MAX_BYTES): Promise<CompressedImage> {
  if (!file.type.startsWith("image/")) throw new Error("El archivo no es una imagen");
  const src = await decode(file);
  let side = RECEIPT_MAX_SIDE;
  let best: CompressedImage | null = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    const canvas = draw(src, side);
    for (const q of [0.82, 0.72, 0.62, 0.52, 0.42]) {
      let blob = await toBlob(canvas, "image/webp", q);
      // Safari devuelve PNG si no soporta WebP → usar JPEG
      if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", q);
      if (!blob) continue;
      const out = { blob, width: canvas.width, height: canvas.height, type: blob.type, quality: q };
      if (!best || blob.size < best.blob.size) best = out;
      if (blob.size <= maxBytes) {
        if ("close" in src) src.close();
        return out;
      }
    }
    side = Math.round(side * 0.8); // todavía pesado: reducir dimensiones
  }
  if ("close" in src) src.close();
  if (!best) throw new Error("No se pudo comprimir la imagen");
  return best;
}

/** QR del negocio → PNG nítido ≤ maxSide (cae a WebP alta calidad si el PNG es pesado). */
export async function compressQr(file: File, maxSide = 640, maxBytes = 150 * 1024): Promise<Blob> {
  const src = await decode(file);
  const canvas = draw(src, maxSide);
  if ("close" in src) src.close();
  const png = await toBlob(canvas, "image/png");
  if (png && png.size <= maxBytes) return png;
  const webp = await toBlob(canvas, "image/webp", 0.92);
  if (webp && webp.type === "image/webp" && webp.size <= maxBytes) return webp;
  const jpg = await toBlob(canvas, "image/jpeg", 0.9);
  if (!jpg) throw new Error("No se pudo procesar la imagen del QR");
  return jpg;
}

export function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

/** Mantiene compatibilidad con el nombre anterior. */
export async function compressImage(file: File): Promise<Blob> {
  return (await compressReceipt(file)).blob;
}
