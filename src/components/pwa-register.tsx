"use client";

import { useEffect } from "react";

/** Registra el service worker (requisito para instalar la PWA en Android/Chrome). */
export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Sin SW la app sigue funcionando; solo no será instalable/offline
    });
  }, []);
  return null;
}
