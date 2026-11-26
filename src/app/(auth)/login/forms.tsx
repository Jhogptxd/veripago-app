"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginOwner } from "../actions";

export function OwnerLoginForm({ defaultEmail }: { defaultEmail?: string }) {
  const [state, action, pending] = useActionState(loginOwner, undefined);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Entrar a mi panel</h1>
        <p className="text-sm text-muted-foreground">Gestiona tus cajas, pagos validados y alertas de fraude.</p>
      </div>
      <form action={action} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Correo del dueño</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={defaultEmail} className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Contraseña</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-11" />
        </div>
        {state?.error && <p className="text-sm font-medium text-danger">{state.error}</p>}
        <Button type="submit" className="h-11 w-full text-base" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Entrar al panel
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        ¿Aún no usas VeriPago?{" "}
        <Link href="/register" className="font-semibold text-ok hover:underline">
          Crea la cuenta de tu negocio
        </Link>
      </p>
    </div>
  );
}
