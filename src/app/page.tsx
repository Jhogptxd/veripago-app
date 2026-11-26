import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Bike,
  Camera,
  Check,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  MailCheck,
  MessageCircle,
  PlayCircle,
  Repeat2,
  ShieldCheck,
  Store,
  Volume2,
} from "lucide-react";
import { Logo } from "@/components/brand";
import { config } from "@/lib/env";

export const metadata: Metadata = {
  title: { absolute: "VeriPago — Cero capturas falsas de DeUna y transferencias" },
  description:
    "Tu cajero valida pagos reales de DeUna y transferencias en 1 segundo, sin ver tu cuenta bancaria. Para restaurantes, minimarkets, farmacias y distribuidoras en Ecuador.",
};

const STEPS = [
  {
    icon: MailCheck,
    title: "Conecta tu correo bancario",
    text: "Reenvía automáticamente desde Gmail las notificaciones de DeUna, Pichincha, Guayaquil y Produbanco. Una sola vez, en 5 minutos. Nunca pedimos tus claves.",
  },
  {
    icon: Store,
    title: "Tus cajas entran con un PIN",
    text: "Cada caja o motorizado abre VeriPago en su celular o PC con el código de tienda y su PIN. Solo ve los pagos por cobrar, jamás tu saldo.",
  },
  {
    icon: BadgeCheck,
    title: "Valida en 1 segundo",
    text: "El pago real aparece en pantalla y se reclama con un toque. Si el cliente muestra una captura, la foto se cruza con el banco: verde o alarma roja.",
  },
];

const BENEFITS = [
  { icon: Volume2, title: "Parlante con voz en caja", text: "“Pago recibido en DeUna por 18 dólares con 50 centavos”. El cajero no tiene que mirar la pantalla." },
  { icon: Repeat2, title: "Bloqueo de comprobantes repetidos", text: "Cada pago se usa una sola vez. Si alguien reutiliza la misma captura en otra caja, suena la alarma." },
  { icon: Camera, title: "Escáner anti-capturas editadas", text: "Detecta montos alterados, capturas falsas y transferencias SPI que todavía no llegan al banco." },
  { icon: MessageCircle, title: "Cuadre de turno por WhatsApp", text: "Cada caja te envía su cierre: pagos por DeUna y cada banco, total del turno e intentos de estafa." },
  { icon: EyeOff, title: "Tu banca se queda contigo", text: "Tus empleados nunca ven tu cuenta, tu saldo ni tus movimientos. Solo los pagos que deben cobrar." },
  { icon: FileSpreadsheet, title: "Reporte diario en Excel", text: "Exporta todas las transacciones conciliadas y los intentos de fraude del día para tu contador." },
];

const PLANS = [
  {
    name: "Emprende",
    price: "9,99",
    tagline: "Para el local con una sola caja",
    features: ["1 caja", "Monitor de pagos en vivo con voz", "Bloqueo de comprobantes repetidos", "100 escaneos de capturas al mes", "Cierre de turno por WhatsApp"],
    cta: "Probar 7 días gratis",
    highlight: false,
  },
  {
    name: "Negocio",
    price: "24,99",
    tagline: "Restaurantes y minimarkets con delivery",
    features: ["Hasta 5 cajas y motorizados", "Todo lo de Emprende", "1.000 escaneos de capturas al mes", "Alertas de fraude en tu panel", "Reporte diario en Excel"],
    cta: "Probar 7 días gratis",
    highlight: true,
  },
  {
    name: "Cadena",
    price: "59,00",
    tagline: "Farmacias, distribuidoras y sucursales",
    features: ["Cajas y motorizados ilimitados", "Todo lo de Negocio", "Escaneos ilimitados", "Varias sucursales en un panel", "Soporte prioritario por WhatsApp"],
    cta: "Hablar con ventas",
    highlight: false,
  },
];

const FAQ = [
  {
    q: "¿Necesito darles mi usuario o clave del banco?",
    a: "No. Solo configuras en Gmail un reenvío automático de los correos de notificación que tu banco ya te envía. VeriPago nunca accede a tu banca en línea.",
  },
  {
    q: "¿Qué pasa si un cliente me muestra una captura editada?",
    a: "Si el pago no llegó a tu cuenta, VeriPago muestra la alarma roja “Pago no encontrado”. Si el monto fue alterado o la captura ya se usó antes, también lo detecta.",
  },
  {
    q: "¿Funciona con transferencias de otros bancos?",
    a: "Sí. Si el cliente transfiere por SPI y el dinero aún no se acredita, verás una alerta amarilla: “Dinero aún no acreditado en banco”.",
  },
  {
    q: "¿Mis cajeros necesitan instalar algo?",
    a: "No. Abren una página web en el celular o la computadora de caja, ingresan el código de tienda y su PIN. Pueden instalarla como app.",
  },
];

export default function Home() {
  const demo = config.devSimulatorEnabled;
  return (
    <div className="min-h-dvh bg-background">
      {/* Navegación */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3">
          <Logo className="text-white" />
          <nav className="hidden items-center gap-5 text-sm text-white/70 md:flex">
            <a href="#como-funciona" className="hover:text-white">Cómo funciona</a>
            <a href="#beneficios" className="hover:text-white">Beneficios</a>
            <a href="#precios" className="hover:text-white">Precios</a>
            <Link href="/demo" className="font-semibold text-signal hover:text-white">Demo en vivo</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2 text-sm font-semibold">
            <Link href="/cashier-pin" className="hidden rounded-lg px-3 py-2 text-white/70 hover:text-white sm:inline-block">
              Soy cajero
            </Link>
            <Link href="/owner" className="rounded-lg px-3 py-2 text-white/80 hover:text-white">
              Entrar
            </Link>
            <Link href="/register" className="rounded-lg bg-signal px-4 py-2 text-ink">
              Crear cuenta
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="grid-paper pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 lg:grid-cols-[1.15fr_1fr] lg:py-24">
          <div className="space-y-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-signal/40 bg-signal/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-signal">
              <ShieldCheck className="size-3.5" /> Anti-estafas para negocios en Ecuador
            </p>
            <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Cero capturas falsas de <span className="text-signal">DeUna</span> y transferencias en tu negocio.
            </h1>
            <p className="max-w-xl text-lg text-white/75">
              Tu cajero valida pagos reales en 1 segundo <b className="text-white">sin ver tu cuenta bancaria</b>. VeriPago cruza las
              notificaciones oficiales de tu banco con lo que el cliente muestra en caja.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/register" className="inline-flex items-center gap-2 rounded-xl bg-signal px-6 py-3.5 font-bold text-ink shadow-[0_10px_40px_-12px_var(--signal)]">
                Crear cuenta de mi negocio <ArrowRight className="size-4" />
              </Link>
              <Link href="/demo" className="inline-flex items-center gap-2 rounded-xl border-2 border-signal px-5 py-3.5 font-bold text-signal hover:bg-signal/10">
                <PlayCircle className="size-4" /> Probar Demo en Vivo
              </Link>
              <Link href="/owner" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3.5 font-bold hover:bg-white/15">
                Entrar a mi Panel
              </Link>
              <Link href="/cashier-pin" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3.5 font-bold hover:bg-white/5">
                <Store className="size-4" /> Abrir Monitor de Caja
              </Link>
            </div>
            <p className="font-mono text-xs text-white/45">Funciona con DeUna! · Banco Pichincha · Banco Guayaquil · Produbanco</p>
          </div>

          {/* Ilustración: monitor de caja */}
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-6 rounded-[2rem] bg-signal/20 blur-3xl" />
            <div className="relative space-y-3 rounded-[1.75rem] border border-white/10 bg-ink-2 p-5 shadow-2xl">
              <div className="flex items-center justify-between text-xs text-white/50">
                <span className="flex items-center gap-1.5 font-semibold text-white">
                  <Store className="size-3.5 text-signal" /> Caja Principal
                </span>
                <span className="inline-flex items-center gap-1.5 text-signal">
                  <Volume2 className="size-3.5" /> Voz activa
                </span>
              </div>
              {[
                { a: "$18,50", n: "CARLOS ANDRES PEREZ", b: "DeUna! · hace segundos", hi: true },
                { a: "$25,00", n: "MARIA JOSE LOPEZ", b: "Pichincha · hace 4 min" },
                { a: "$12,75", n: "ANA LUCIA TORRES", b: "Guayaquil · hace 9 min" },
              ].map((p) => (
                <div key={p.n} className={`flex items-center gap-3 rounded-2xl border p-3.5 ${p.hi ? "border-signal/60 bg-signal/10" : "border-white/10 bg-white/[0.03]"}`}>
                  <div className="flex-1">
                    <p className="font-mono text-2xl font-bold">{p.a}</p>
                    <p className="text-sm font-semibold">{p.n}</p>
                    <p className="text-xs text-white/50">{p.b}</p>
                  </div>
                  <span className={`rounded-lg px-3 py-2 text-xs font-bold ${p.hi ? "bg-signal text-ink" : "bg-white/10"}`}>Reclamar</span>
                </div>
              ))}
              <div className="rounded-2xl bg-danger px-4 py-3 text-center text-sm font-extrabold">¡COMPROBANTE YA USADO! · Caja 2</div>
            </div>
          </div>
        </div>
      </section>

      {/* Para quién */}
      <section className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-5 py-5 text-sm font-semibold text-muted-foreground">
          <span>Restaurantes</span>
          <span>Minimarkets</span>
          <span>Farmacias</span>
          <span>Distribuidoras</span>
          <span>Tiendas de ropa</span>
          <span className="inline-flex items-center gap-1.5">
            <Bike className="size-4" /> Delivery
          </span>
        </div>
      </section>

      {/* Cómo funciona */}
      <section id="como-funciona" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-ok">Cómo funciona</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">Listo en 3 pasos. Sin tocar tu banca en línea.</h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border bg-card p-6">
                <span className="absolute right-5 top-4 font-mono text-5xl font-bold text-muted/80">{i + 1}</span>
                <s.icon className="size-7 text-ok" />
                <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Beneficios */}
      <section id="beneficios" className="scroll-mt-20 bg-ink py-20 text-white">
        <div className="mx-auto max-w-6xl px-5">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">Beneficios</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">
            Tu fila avanza. Tu dinero llega. Nadie te estafa con una captura.
          </h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((b) => (
              <div key={b.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <b.icon className="size-6 text-signal" />
                <h3 className="mt-4 font-bold">{b.title}</h3>
                <p className="mt-1.5 text-sm text-white/65">{b.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Precios */}
      <section id="precios" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <div className="text-center">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-ok">Precios en dólares</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Cuesta menos que una sola estafa al mes</h2>
            <p className="mt-2 text-muted-foreground">Sin contratos. Cancela cuando quieras. Precios de lanzamiento, IVA no incluido.</p>
          </div>
          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {PLANS.map((p) => (
              <div
                key={p.name}
                className={`relative flex flex-col rounded-2xl border p-7 ${p.highlight ? "border-2 border-ok bg-card shadow-xl lg:-translate-y-2" : "bg-card"}`}
              >
                {p.highlight && (
                  <span className="absolute -top-3 left-7 rounded-full bg-ok px-3 py-1 text-xs font-bold text-white">Más elegido</span>
                )}
                <h3 className="text-lg font-bold">{p.name}</h3>
                <p className="text-sm text-muted-foreground">{p.tagline}</p>
                <p className="mt-5 flex items-baseline gap-1">
                  <span className="font-mono text-4xl font-bold tabular">${p.price}</span>
                  <span className="text-sm text-muted-foreground">/mes</span>
                </p>
                <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-ok" /> {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/register"
                  className={`mt-7 rounded-xl py-3 text-center font-bold ${p.highlight ? "bg-ink text-white" : "border hover:bg-muted"}`}
                >
                  {p.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Preguntas */}
      <section className="border-t bg-card py-20">
        <div className="mx-auto max-w-3xl px-5">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Preguntas frecuentes</h2>
          <div className="mt-8 space-y-3">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-xl border bg-background p-5">
                <summary className="cursor-pointer list-none font-bold">
                  <span className="mr-2 inline-block text-ok transition group-open:rotate-45">+</span>
                  {f.q}
                </summary>
                <p className="mt-2 pl-5 text-sm text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="bg-ink py-16 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-5 text-center">
          <h2 className="max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">Registra tu negocio en 30 segundos</h2>
          <p className="max-w-xl text-white/70">7 días gratis. Crea tu cuenta, recibe tu dirección única de VeriPago y abre tu primera caja hoy mismo.</p>
          <Link href="/demo" className="inline-flex items-center gap-2 font-semibold text-signal hover:underline">
            <PlayCircle className="size-4" /> Antes, mira la demo en vivo (1 minuto)
          </Link>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/register" className="inline-flex items-center gap-2 rounded-xl bg-signal px-6 py-3.5 font-bold text-ink">
              Crear cuenta de mi negocio <ArrowRight className="size-4" />
            </Link>
            <Link href="/owner" className="rounded-xl bg-white/10 px-5 py-3.5 font-bold hover:bg-white/15">
              Entrar a mi Panel
            </Link>
            <Link href="/cashier-pin" className="rounded-xl border border-white/20 px-5 py-3.5 font-bold hover:bg-white/5">
              Abrir Monitor de Caja
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-ink text-white/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-6 text-xs">
          <Logo className="text-white" />
          <span>Hecho en Ecuador para negocios que cobran con DeUna y transferencias.</span>
          {demo && (
            <Link href="/dev/simulator" className="ml-auto inline-flex items-center gap-1.5 hover:text-white">
              <FlaskConical className="size-3.5" /> Modo demo
            </Link>
          )}
        </div>
      </footer>
    </div>
  );
}
