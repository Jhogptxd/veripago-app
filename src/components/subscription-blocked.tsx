import { Lock, MessageCircle } from "lucide-react";
import { LogoMark } from "@/components/brand";

/** Pantalla de la caja cuando el negocio está suspendido o su prueba/mes venció. */
export function SubscriptionBlocked({
  businessName,
  terminalName,
  title,
  message,
  supportUrl,
  logoutAction,
}: {
  businessName: string;
  terminalName: string;
  title: string;
  message: string;
  supportUrl: string;
  logoutAction: () => Promise<void>;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <LogoMark className="size-6" /> {terminalName} — {businessName}
        </div>
        <div className="mx-auto flex size-20 items-center justify-center rounded-3xl bg-danger/15 text-danger">
          <Lock className="size-10" />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-black tracking-tight">{title}</h1>
          <p className="text-muted-foreground">{message}</p>
          <p className="text-sm text-muted-foreground">
            Mientras tanto <b className="text-foreground">no se pueden reclamar ni escanear pagos</b> en esta caja. Verifica los pagos directamente en la app del banco.
          </p>
        </div>
        <a
          href={supportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] text-lg font-extrabold text-[#0b2e17]"
        >
          <MessageCircle className="size-5" /> Renovar plan por WhatsApp
        </a>
        <form action={logoutAction}>
          <button className="text-sm text-muted-foreground underline-offset-4 hover:underline">Cerrar caja</button>
        </form>
      </div>
    </main>
  );
}
