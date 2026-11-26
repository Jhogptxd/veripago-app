"use client";

import { useActionState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { adminLogin } from "../actions";

export function AdminLoginForm({ defaultEmail }: { defaultEmail: string }) {
  const [state, action, pending] = useActionState(adminLogin, undefined);
  const input = "h-11 w-full rounded-lg border border-white/15 bg-white/5 px-3 text-sm";
  return (
    <form action={action} className="space-y-4 rounded-2xl border border-white/10 bg-card p-6">
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">Correo SuperAdmin</span>
        <input name="email" type="email" required defaultValue={defaultEmail} autoComplete="username" className={input} />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">Contraseña</span>
        <input name="password" type="password" required autoComplete="current-password" className={input} />
      </label>
      {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
      <button disabled={pending} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-signal font-bold text-ink disabled:opacity-60">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Entrar al panel maestro
      </button>
    </form>
  );
}
