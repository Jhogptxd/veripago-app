"use client";

// "Parlante VeriPago": anuncio por voz con la Web Speech API nativa.

const SPOKEN_BANK: Record<string, string> = {
  DEUNA: "De Una",
  PICHINCHA: "Banco Pichincha",
  GUAYAQUIL: "Banco Guayaquil",
  PRODUBANCO: "Produbanco",
  JEP: "Cooperativa JEP",
  OTRO: "otro banco",
};

// Preferencia: español de Ecuador → latinoamericano → España → cualquier español
const LANG_PREFERENCE = ["es-EC", "es-419", "es-US", "es-MX", "es-CO", "es-PE", "es-ES"];

let cachedVoice: SpeechSynthesisVoice | null | undefined;

function supported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (!supported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  for (const lang of LANG_PREFERENCE) {
    const v = voices.find((x) => x.lang.replace("_", "-").toLowerCase() === lang.toLowerCase());
    if (v) return v;
  }
  return voices.find((x) => x.lang.toLowerCase().startsWith("es")) ?? null;
}

/** Las voces cargan asíncronamente en Chrome: re-elegir cuando cambien. */
export function initVoices() {
  if (!supported()) return;
  cachedVoice = pickVoice();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    cachedVoice = pickVoice();
  });
}

export function voiceName(): string | null {
  if (cachedVoice === undefined) cachedVoice = pickVoice();
  return cachedVoice ? `${cachedVoice.name} (${cachedVoice.lang})` : null;
}

export function speak(text: string) {
  if (!supported()) return;
  const synth = window.speechSynthesis;
  if (cachedVoice === undefined || cachedVoice === null) cachedVoice = pickVoice();
  // Evita una cola infinita si llegan muchos pagos seguidos
  if (synth.pending) synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = cachedVoice?.lang ?? "es-EC";
  if (cachedVoice) u.voice = cachedVoice;
  u.rate = 1;
  u.pitch = 1;
  u.volume = 1;
  synth.speak(u);
}

/** "18 dólares con 50 centavos" | "25 dólares exactos" */
export function amountInWords(amount: number): string {
  const cents = Math.round(amount * 100);
  const dollars = Math.floor(cents / 100);
  const rest = cents % 100;
  const d = `${dollars} ${dollars === 1 ? "dólar" : "dólares"}`;
  return rest === 0 ? `${d} exactos` : `${d} con ${rest} ${rest === 1 ? "centavo" : "centavos"}`;
}

/** "Pago recibido en De Una por 18 dólares con 50 centavos" */
export function paymentAnnouncement(bankSource: string, amount: number): string {
  return `Pago recibido en ${SPOKEN_BANK[bankSource] ?? "el banco"} por ${amountInWords(amount)}`;
}

export function isSpeechSupported() {
  return supported();
}
