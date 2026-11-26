import Link from "next/link";
import { CheckCircle2, ExternalLink, KeyRound, MailCheck, MailWarning } from "lucide-react";
import type { Organization } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDateTimeEC, relativeMinutes } from "@/lib/format";
import { CopyButton } from "@/components/copy-button";
import { cn } from "@/lib/utils";
import {
  BANK_SENDERS,
  GMAIL_FILTER_QUERY,
  GMAIL_FORWARDING_SETTINGS_URL,
  GMAIL_SEARCH_URL,
} from "@/lib/gmail-filter";

/** "Configuración de Correo Bancario": código de verificación de Gmail capturado + guía de 3 pasos. */
export async function BankEmailCard({ org }: { org: Organization }) {
  const lastParsed = await prisma.inboundEmailLog.findFirst({
    where: { organizationId: org.id, status: "PARSED" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const confirmationFresh = org.gmailForwardingAt && Date.now() - org.gmailForwardingAt.getTime() < 24 * 3600_000;
  const connected = !!lastParsed;

  if (connected && !confirmationFresh) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ok/30 bg-ok-soft px-5 py-3">
        <MailCheck className="size-5 text-ok" />
        <p className="text-sm">
          <span className="font-bold">Correo bancario conectado.</span>{" "}
          <span className="text-muted-foreground">Última notificación {relativeMinutes(lastParsed.createdAt)} · {org.inboundEmailAlias}</span>
        </p>
        <Link href="/owner/setup-email" className="ml-auto text-xs font-semibold text-ok hover:underline">
          Ver guía
        </Link>
      </div>
    );
  }

  const hasCode = !!org.gmailForwardingCode;
  return (
    <section className="overflow-hidden rounded-2xl border-2 border-ink/80 bg-card">
      <div className="flex flex-wrap items-center gap-3 bg-ink px-6 py-4 text-white">
        {connected ? <MailCheck className="size-5 text-signal" /> : <MailWarning className="size-5 text-warn" />}
        <h2 className="font-bold">Configuración de Correo Bancario</h2>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", connected ? "bg-signal text-ink" : "bg-warn text-ink")}>
          {connected ? "Conectado" : hasCode ? "Falta confirmar en Gmail" : "Pendiente"}
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-sm sm:ml-auto">
          <span className="text-white/60">Tu dirección:</span>
          <span className="break-all font-bold">{org.inboundEmailAlias}</span>
          <CopyButton value={org.inboundEmailAlias} />
        </div>
      </div>

      <ol className="grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
        {/* Paso 1 */}
        <li className="space-y-3 p-6">
          <StepTitle n={1} done={hasCode} title="Confirma el reenvío en Gmail" />
          <p className="text-sm text-muted-foreground">
            Gmail → ⚙️ Configuración → <b>Reenvío y correo POP/IMAP</b> → <b>Agregar una dirección de reenvío</b> → pega tu dirección de VeriPago.
          </p>
          {hasCode ? (
            <div className="space-y-3 rounded-xl border-2 border-ok bg-ok-soft p-4">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ok">
                <KeyRound className="size-4" /> Código capturado automáticamente
              </p>
              <div className="flex items-center gap-3">
                <span className="font-mono text-3xl font-bold tracking-[0.15em]">{org.gmailForwardingCode}</span>
                <CopyButton value={org.gmailForwardingCode!} tone="light" />
              </div>
              <p className="text-xs text-muted-foreground">
                {org.gmailForwardingFrom ? `Solicitado por ${org.gmailForwardingFrom} · ` : ""}
                {org.gmailForwardingAt && formatDateTimeEC(org.gmailForwardingAt)}
              </p>
              {org.gmailForwardingLink ? (
                <a
                  href={org.gmailForwardingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-ok px-3 py-2 text-sm font-bold text-white"
                >
                  Confirmar en Gmail <ExternalLink className="size-3.5" />
                </a>
              ) : (
                <p className="text-xs">Pega este código en Gmail, en la ventana de verificación.</p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
              Esperando el correo de verificación de Gmail… aparecerá aquí en segundos.
              <a href={GMAIL_FORWARDING_SETTINGS_URL} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 font-semibold text-foreground hover:underline">
                Abrir ajustes de reenvío <ExternalLink className="size-3.5" />
              </a>
            </div>
          )}
        </li>

        {/* Paso 2 */}
        <li className="space-y-3 p-6">
          <StepTitle n={2} done={connected} title="Crea el filtro de tus bancos" />
          <p className="text-sm text-muted-foreground">Busca en Gmail solo las notificaciones de acreditación:</p>
          <ul className="space-y-1.5">
            {BANK_SENDERS.map((b) => (
              <li key={b.bank} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold">{b.bank}</span>
                <code className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{b.match}</code>
              </li>
            ))}
          </ul>
          <div className="rounded-lg bg-muted/60 p-3 font-mono text-[11px] leading-relaxed break-all">{GMAIL_FILTER_QUERY}</div>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={GMAIL_FILTER_QUERY} label="Copiar búsqueda" tone="light" />
            <a href={GMAIL_SEARCH_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted">
              Abrir en Gmail <ExternalLink className="size-3.5" />
            </a>
          </div>
        </li>

        {/* Paso 3 */}
        <li className="space-y-3 p-6">
          <StepTitle n={3} done={connected} title="Reenvía a VeriPago" />
          <p className="text-sm text-muted-foreground">
            En la búsqueda, abre ▾ <b>Mostrar opciones de búsqueda</b> → <b>Crear filtro</b> → marca <b>Reenviarlo a</b>{" "}
            <code className="font-mono text-foreground">{org.inboundEmailAlias}</code> → <b>Crear filtro</b>.
          </p>
          <p className="text-sm text-muted-foreground">
            Luego pide a alguien que te pague <b>$0.01 con DeUna</b>: debe aparecer en la caja en segundos.
          </p>
          {connected ? (
            <p className="flex items-center gap-2 text-sm font-semibold text-ok">
              <CheckCircle2 className="size-4" /> Recibimos tu primera notificación bancaria.
            </p>
          ) : (
            <Link href="/owner/setup-email" className="inline-block text-sm font-semibold text-ok hover:underline">
              Ver guía detallada (Gmail y Outlook) →
            </Link>
          )}
        </li>
      </ol>
    </section>
  );
}

function StepTitle({ n, done, title }: { n: number; done: boolean; title: string }) {
  return (
    <p className="flex items-center gap-2 font-bold">
      <span
        className={cn(
          "flex size-7 items-center justify-center rounded-full font-mono text-sm",
          done ? "bg-ok text-white" : "bg-muted text-muted-foreground",
        )}
      >
        {done ? "✓" : n}
      </span>
      {title}
    </p>
  );
}
