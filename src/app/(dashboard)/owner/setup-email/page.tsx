import { CheckCircle2, Circle, KeyRound } from "lucide-react";
import { requireOwner } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { formatDateTimeEC } from "@/lib/format";
import { CopyButton } from "./copy-button";

export const metadata = { title: "Conectar correo del banco" };

const GMAIL_FILTER_FROM = "notificaciones@pichincha.com OR bancoguayaquil.com OR produbanco.com OR deuna";
const GMAIL_FILTER_SUBJECT = "recibiste OR transferencia OR acreditación OR crédito OR pago";

export default async function SetupEmailPage() {
  const { org } = await requireOwner();
  const [confirmation, firstParsed] = await Promise.all([
    prisma.inboundEmailLog.findFirst({
      where: { organizationId: org.id, status: "FORWARDING_CONFIRMATION" },
      orderBy: { createdAt: "desc" },
    }),
    prisma.inboundEmailLog.findFirst({
      where: { organizationId: org.id, status: "PARSED" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Conecta los correos de tu banco</h1>
        <p className="mt-1 text-muted-foreground">
          Se configura una sola vez. Tu banco te sigue enviando los correos a ti; Gmail/Outlook nos reenvía una copia
          automática solo de las notificaciones de pago. Nunca pedimos tus claves bancarias.
        </p>
      </div>

      <div className="rounded-2xl bg-ink p-6 text-white">
        <p className="text-xs font-semibold uppercase tracking-wider text-signal">Tu dirección única de VeriPago</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <code className="break-all font-mono text-xl font-bold sm:text-2xl">{org.inboundEmailAlias}</code>
          <CopyButton value={org.inboundEmailAlias} />
        </div>
        <p className="mt-3 text-sm text-white/60">No la publiques: es como una llave para recibir tus notificaciones.</p>
      </div>

      <ol className="space-y-4">
        <Step n={1} title="Agrega la dirección de reenvío en Gmail" done={!!confirmation}>
          Gmail → ⚙️ Ver toda la configuración → <b>Reenvío y correo POP/IMAP</b> → <b>Agregar una dirección de reenvío</b> →
          pega tu dirección de VeriPago.
        </Step>
        <Step n={2} title="Confirma con el código" done={!!confirmation}>
          Gmail enviará un código de confirmación a tu dirección de VeriPago. Lo capturamos automáticamente:
          {confirmation ? (
            <div className="mt-3 inline-flex items-center gap-3 rounded-xl border-2 border-ok bg-ok-soft px-4 py-3">
              <KeyRound className="size-5 text-ok" />
              <span className="font-mono text-2xl font-bold tracking-widest">{confirmation.reason ?? "—"}</span>
              <span className="text-xs text-muted-foreground">recibido {formatDateTimeEC(confirmation.createdAt)}</span>
              {org.gmailForwardingLink && (
                <a href={org.gmailForwardingLink} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-ok px-3 py-1.5 text-xs font-bold text-white">
                  Confirmar en Gmail
                </a>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm italic text-muted-foreground">Esperando el correo de confirmación de Gmail… (recarga esta página)</p>
          )}
        </Step>
        <Step n={3} title="Crea el filtro de reenvío solo para notificaciones de pago" done={!!firstParsed}>
          En la barra de búsqueda de Gmail → <b>Mostrar opciones de búsqueda</b>:
          <div className="mt-3 space-y-2 rounded-xl border bg-muted/50 p-4 font-mono text-sm">
            <p>
              <span className="text-muted-foreground">De: </span>
              {GMAIL_FILTER_FROM}
            </p>
            <p>
              <span className="text-muted-foreground">Asunto: </span>
              {GMAIL_FILTER_SUBJECT}
            </p>
          </div>
          <p className="mt-2">
            → <b>Crear filtro</b> → marca <b>Reenviarlo a</b> tu dirección de VeriPago → <b>Crear filtro</b>.
          </p>
        </Step>
        <Step n={4} title="Haz una transferencia de prueba de $0.01" done={!!firstParsed}>
          {firstParsed ? (
            <span className="font-semibold text-ok">¡Listo! Ya recibimos notificaciones de tu banco ({formatDateTimeEC(firstParsed.createdAt)}).</span>
          ) : (
            "Pide a alguien que te pague con DeUna o transferencia: el pago debe aparecer en la pantalla de caja en segundos."
          )}
        </Step>
      </ol>

      <details className="rounded-2xl border bg-card p-5">
        <summary className="cursor-pointer font-bold">¿Usas Outlook / Hotmail?</summary>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Outlook.com → Configuración → Correo → <b>Reglas</b> → Agregar nueva regla.</li>
          <li>Condición: <b>De</b> contiene <code>pichincha.com</code>, <code>bancoguayaquil.com</code> o <code>produbanco.com</code>.</li>
          <li>Acción: <b>Reenviar a</b> → tu dirección de VeriPago. Guarda.</li>
        </ol>
      </details>
    </div>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-4 rounded-2xl border bg-card p-5">
      <div className="pt-0.5">
        {done ? <CheckCircle2 className="size-6 text-ok" /> : <Circle className="size-6 text-muted-foreground/50" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold">
          <span className="font-mono text-muted-foreground">0{n} · </span>
          {title}
        </p>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}
