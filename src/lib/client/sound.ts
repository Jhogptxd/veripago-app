"use client";

// Señales sonoras sin archivos de audio (Web Audio API).
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Llamar en el primer toque del usuario (los navegadores bloquean audio sin interacción). */
export function unlockAudio() {
  audio();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.18) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, a.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  osc.connect(g).connect(a.destination);
  osc.start(a.currentTime + start);
  osc.stop(a.currentTime + start + dur + 0.05);
}

export function playChime() {
  tone(880, 0, 0.18);
  tone(1320, 0.12, 0.3);
}

export function playSuccess() {
  tone(660, 0, 0.12);
  tone(880, 0.1, 0.12);
  tone(1320, 0.2, 0.35);
}

export function playAlarm() {
  for (let i = 0; i < 4; i++) {
    tone(880, i * 0.32, 0.15, "square", 0.12);
    tone(440, i * 0.32 + 0.16, 0.15, "square", 0.12);
  }
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([300, 100, 300, 100, 300]);
}

export function playWarning() {
  tone(520, 0, 0.25, "triangle", 0.2);
  tone(520, 0.35, 0.25, "triangle", 0.2);
}
