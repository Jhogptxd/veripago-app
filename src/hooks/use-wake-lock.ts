"use client";

import { useEffect, useState } from "react";

export type WakeLockState = "unsupported" | "pending" | "active" | "released" | "denied";

/**
 * Screen Wake Lock API: evita que el celular/tablet de la caja se apague y corte la conexión en vivo.
 * - Se vuelve a pedir al regresar a la pestaña (el navegador lo suelta al ocultarla).
 * - Fallback silencioso si el navegador no lo soporta o lo niega (batería baja, iframe, etc.).
 */
export function useWakeLock(enabled = true): WakeLockState {
  const [state, setState] = useState<WakeLockState>("pending");

  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      setState("unsupported");
      return;
    }
    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;

    async function acquire() {
      if (disposed || document.visibilityState !== "visible") return;
      if (sentinel && !sentinel.released) return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
        setState("active");
        sentinel.addEventListener("release", () => {
          if (!disposed) setState("released");
        });
      } catch (err) {
        // NotAllowedError: pestaña oculta, ahorro de energía o permiso negado (p. ej. navegadores embebidos).
        // Se reintenta al volver a la pestaña o en el próximo toque.
        const visible = document.visibilityState === "visible";
        setState(visible && err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "released");
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    // Algunos navegadores exigen un gesto: se reintenta en el primer toque
    window.addEventListener("pointerdown", acquire);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointerdown", acquire);
      void sentinel?.release().catch(() => {});
    };
  }, [enabled]);

  return state;
}
