"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { cn } from "@/lib/utils";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
}

/**
 * "Instalar app": usa el prompt nativo (Chrome/Edge/Android). En iOS Safari muestra
 * las instrucciones de "Compartir → Agregar a inicio". Se oculta si ya está instalada.
 */
export function InstallAppButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (isStandalone()) return setInstalled(true);
    setIos(isIos());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!prompt && !ios)) return null;

  return (
    <>
      <button
        type="button"
        onClick={async () => {
          if (prompt) {
            await prompt.prompt();
            await prompt.userChoice.catch(() => null);
            setPrompt(null);
          } else setShowIosHelp(true);
        }}
        className={cn("inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/15", className)}
        title="Instalar VeriPago en este equipo"
      >
        <Download className="size-4" />
        <span className={cn(compact && "hidden sm:inline")}>Instalar app</span>
      </button>
      {showIosHelp && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4" onClick={() => setShowIosHelp(false)}>
          <div className="w-full max-w-sm space-y-3 rounded-3xl bg-card p-6 text-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-bold">Instalar en iPhone / iPad</p>
              <button type="button" onClick={() => setShowIosHelp(false)} aria-label="Cerrar">
                <X className="size-5" />
              </button>
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>
                Toca <Share className="inline size-4" /> <b>Compartir</b> en Safari.
              </li>
              <li>
                Elige <b>Agregar a pantalla de inicio</b>.
              </li>
              <li>Abre VeriPago desde el ícono: se verá a pantalla completa.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
