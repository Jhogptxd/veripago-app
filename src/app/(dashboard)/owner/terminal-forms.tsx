"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Bike, KeyRound, Loader2, Plus, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { createTerminal, resetTerminalPin } from "./actions";

export function CreateTerminalForm() {
  const [state, action, pending] = useActionState(createTerminal, undefined);
  const [kind, setKind] = useState<"CAJA" | "MOTORIZADO">("CAJA");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3 rounded-2xl border-2 border-dashed bg-card p-5">
      <p className="flex items-center gap-2 font-bold">
        <Plus className="size-4" /> Agregar caja o motorizado
      </p>
      <input type="hidden" name="kind" value={kind} />
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs font-semibold">
        {(["CAJA", "MOTORIZADO"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 transition",
              kind === k ? "bg-card shadow-sm" : "text-muted-foreground",
            )}
          >
            {k === "CAJA" ? <Store className="size-3.5" /> : <Bike className="size-3.5" />}
            {k === "CAJA" ? "Caja" : "Motorizado"}
          </button>
        ))}
      </div>
      <input
        name="name"
        required
        placeholder={kind === "CAJA" ? "Ej: Caja 3" : "Ej: Motorizado Pedro"}
        className="h-9 rounded-lg border bg-background px-3 text-sm"
      />
      <input
        name="pin"
        required
        inputMode="numeric"
        pattern="\d{4,6}"
        maxLength={6}
        placeholder="PIN de 4 a 6 dígitos"
        className="h-9 rounded-lg border bg-background px-3 font-mono text-sm tracking-[0.2em]"
      />
      {state?.error && <p className="text-xs font-medium text-danger">{state.error}</p>}
      {state?.ok && <p className="text-xs font-medium text-ok">{state.ok}</p>}
      <button disabled={pending} className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-ink text-sm font-semibold text-white disabled:opacity-60">
        {pending && <Loader2 className="size-3.5 animate-spin" />} Crear
      </button>
    </form>
  );
}

export function ResetPinForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(resetTerminalPin, undefined);

  useEffect(() => {
    if (state?.ok) setOpen(false);
  }, [state]);

  if (!open) {
    return (
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted">
          <KeyRound className="size-3.5" /> Cambiar PIN
        </button>
        {state?.ok && <span className="text-xs text-ok">{state.ok}</span>}
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input
        name="pin"
        inputMode="numeric"
        pattern="\d{4,6}"
        maxLength={6}
        required
        autoFocus
        placeholder="Nuevo PIN"
        className="h-8 w-28 rounded-lg border bg-background px-2 font-mono text-sm"
      />
      <button disabled={pending} className="h-8 rounded-lg bg-ink px-3 text-xs font-semibold text-white">
        Guardar
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted-foreground hover:underline">
        Cancelar
      </button>
      {state?.error && <span className="w-full text-xs text-danger">{state.error}</span>}
    </form>
  );
}
