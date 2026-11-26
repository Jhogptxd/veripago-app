// Metadatos de comprobantes de PRUEBA dentro del PNG (chunk tEXt "veripago-demo").
// El generador del simulador los escribe; en desarrollo y SIN ANTHROPIC_API_KEY,
// /api/payments/verify-photo los usa en lugar de Claude Vision para poder probar
// el flujo completo de cámara. Con API key siempre se usa Claude Vision.
// Funciones puras (sirven en navegador y servidor).

export const DEMO_PNG_KEYWORD = "veripago-demo";

const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function isPng(b: Uint8Array) {
  return PNG_SIG.every((v, i) => b[i] === v);
}

function u32(b: Uint8Array, o: number) {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

/** Inserta un chunk tEXt justo después de IHDR. `text` debe ser ASCII (usar base64 para JSON). */
export function insertPngText(png: Uint8Array, keyword: string, text: string): Uint8Array {
  if (!isPng(png)) throw new Error("No es PNG");
  const ihdrEnd = 8 + 12 + u32(png, 8); // firma + (len+type+data+crc) de IHDR
  const enc = new TextEncoder();
  const data = new Uint8Array([...enc.encode(keyword), 0, ...enc.encode(text)]);
  const type = enc.encode("tEXt");
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(type, 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(new Uint8Array([...type, ...data])));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(png.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return out;
}

export function readPngText(png: Uint8Array, keyword: string): string | null {
  if (!isPng(png)) return null;
  const dec = new TextDecoder();
  let o = 8;
  while (o + 12 <= png.length) {
    const len = u32(png, o);
    const type = dec.decode(png.subarray(o + 4, o + 8));
    if (type === "tEXt") {
      const data = png.subarray(o + 8, o + 8 + len);
      const sep = data.indexOf(0);
      if (sep > 0 && dec.decode(data.subarray(0, sep)) === keyword) return dec.decode(data.subarray(sep + 1));
    }
    if (type === "IEND") break;
    o += 12 + len;
  }
  return null;
}

/** JSON → base64 ASCII (soporta tildes y Ñ). */
export function encodeDemoPayload(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

export function decodeDemoPayload(b64: string): unknown {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
