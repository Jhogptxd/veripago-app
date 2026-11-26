"use client";

import { useEffect, useState } from "react";
import { Image as ImageIcon, Loader2, X, ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";

export type CaptureMeta = {
  scanId: string;
  title: string;
  subtitle: string;
  tone: "danger" | "warn" | "ok";
  reasons: string[];
};

/** Botón "Ver captura" + modal con la foto exacta del comprobante que intentaron pasar. */
export function CaptureButton({ meta }: { meta: CaptureMeta }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold hover:bg-muted"
      >
        <ImageIcon className="size-3.5" /> Ver captura
      </button>
      {open && <CaptureModal meta={meta} onClose={() => setOpen(false)} />}
    </>
  );
}

function CaptureModal({ meta, onClose }: { meta: CaptureMeta; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal>
      <div className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className={cn("font-bold", meta.tone === "danger" && "text-danger", meta.tone === "warn" && "text-warn", meta.tone === "ok" && "text-ok")}>{meta.title}</p>
            <p className="text-xs text-muted-foreground">{meta.subtitle}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-muted" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 gap-0 overflow-auto md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="relative flex min-h-64 items-center justify-center bg-[repeating-conic-gradient(#0000000a_0_25%,transparent_0_50%)] bg-[length:18px_18px] p-4">
            {!loaded && !error && <Loader2 className="absolute size-6 animate-spin text-muted-foreground" />}
            {error ? (
              <p className="text-sm text-muted-foreground">Captura no disponible</p>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/owner/scans/${meta.scanId}/image`}
                alt="Captura del comprobante escaneado"
                onLoad={() => setLoaded(true)}
                onError={() => setError(true)}
                onClick={() => setZoom((z) => !z)}
                className={cn(
                  "rounded-lg shadow-lg transition",
                  zoom ? "max-w-none cursor-zoom-out" : "max-h-[70dvh] max-w-full cursor-zoom-in object-contain",
                  !loaded && "opacity-0",
                )}
              />
            )}
          </div>
          <div className="space-y-3 border-t p-5 text-sm md:border-l md:border-t-0">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ZoomIn className="size-3.5" /> Toca la imagen para ampliarla
            </p>
            {meta.reasons.length > 0 ? (
              <>
                <p className="font-semibold">Señales de edición detectadas</p>
                <ul className="space-y-1.5 text-muted-foreground">
                  {meta.reasons.map((r) => (
                    <li key={r}>• {r}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-muted-foreground">Revisa monto, número de comprobante, fecha y tipografías.</p>
            )}
            <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
              Imagen comprimida en el celular de la caja antes de enviarse. Guárdala como evidencia si presentas una denuncia.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
