"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { QrCode } from "lucide-react";
import { cn } from "@/lib/utils";

/** Muestra el QR de DeUna del negocio: imagen subida por el dueño o generado desde su código/enlace. */
export function QrDisplay({ image, payload, className }: { image: string | null; payload: string | null; className?: string }) {
  const [generated, setGenerated] = useState<string | null>(null);

  useEffect(() => {
    if (image || !payload) return setGenerated(null);
    let cancelled = false;
    QRCode.toDataURL(payload, { errorCorrectionLevel: "M", margin: 1, width: 640, color: { dark: "#121a2e", light: "#ffffff" } })
      .then((url) => !cancelled && setGenerated(url))
      .catch(() => !cancelled && setGenerated(null));
    return () => {
      cancelled = true;
    };
  }, [image, payload]);

  const src = image ?? generated;
  if (!src) {
    return (
      <div className={cn("flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-center text-xs text-muted-foreground", className)}>
        <QrCode className="size-8" />
        Sin QR configurado
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR de DeUna del negocio" className={cn("aspect-square rounded-2xl bg-white object-contain p-2", className)} />;
}
