"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label = "Copiar", tone = "dark" }: { value: string; label?: string; tone?: "dark" | "light" }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {}
      }}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
        tone === "dark" ? "bg-white/10 text-white hover:bg-white/20" : "border bg-background hover:bg-muted",
      )}
    >
      {copied ? <Check className={cn("size-3.5", tone === "dark" ? "text-signal" : "text-ok")} /> : <Copy className="size-3.5" />}
      {copied ? "Copiado" : label}
    </button>
  );
}
