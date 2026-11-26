"use client";

import { useActionState } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { setOwnerWhatsapp } from "./actions";

export function WhatsappForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState(setOwnerWhatsapp, undefined);
  return (
    <form action={action} className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="flex items-center gap-2 font-bold">
        <MessageCircle className="size-4 text-[#25D366]" /> WhatsApp para cierres de caja
      </h2>
      <p className="text-xs text-muted-foreground">Las cajas te enviarán su cierre de turno a este número.</p>
      <div className="flex gap-2">
        <input
          name="whatsapp"
          defaultValue={current ? `+${current}` : ""}
          placeholder="0991234567"
          inputMode="tel"
          className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 font-mono text-sm"
        />
        <button disabled={pending} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 text-sm font-semibold text-white disabled:opacity-60">
          {pending && <Loader2 className="size-3.5 animate-spin" />} Guardar
        </button>
      </div>
      {state?.error && <p className="text-xs font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="text-xs font-medium text-ok">{state.ok}</p>}
    </form>
  );
}
