# VeriPago — MVP

Validador anti-estafas de transferencias y pagos DeUna para comercios en Ecuador.
Cruza las **notificaciones oficiales del banco** (correo reenviado → webhook) con lo que el cliente muestra en caja
(**Monitor en vivo** o **foto del comprobante leída por Claude Vision**).

Stack: Next.js 15 (App Router) · TypeScript · Tailwind v4 + shadcn/ui · Prisma 6 + PostgreSQL (Supabase) · Supabase Realtime · Anthropic SDK · Zod · cheerio · mailparser.

## Arranque local (sin Supabase ni API key)

```bash
npm install
npm run db:local      # Postgres local (Prisma Dev) en :51214, en segundo plano
npx prisma migrate deploy
npm run db:seed       # "Comercial & Market Central", 3 cajas/motorizados, 5 notificaciones
npm run dev
npm run test:e2e      # (con el servidor corriendo) 5 baterías E2E en tests/e2e/ (181 verificaciones)
```

| URL | Qué es | Acceso demo |
|---|---|---|
| `/` | Landing comercial B2B con precios | público |
| `/register` | Registro de un negocio nuevo (código de tienda, dueño, WhatsApp, PIN de la primera caja) | público |
| `/cashier-pin` → `/cashier` | Monitor de caja en vivo + escáner. El PIN identifica la caja o motorizado | tienda `demo-comercio` · Caja Principal `1234` · Caja 2 `2468` · Motorizado Delivery `5678` |
| `/login` → `/owner` | Panel del dueño: métricas, **Mis Cajas y Motorizados**, correo bancario, cierres de turno | `demo@veripago.app` / `demo1234` |
| `/dev/simulator` | Simulador de correos bancarios, ataques y comprobantes PNG | libre (solo dev) |

**Cuentas locales sin Supabase:** la contraseña del dueño se guarda con hash scrypt en `Organization.ownerPasswordHash`.
Con Supabase Auth configurado, el registro y el ingreso usan Supabase y ese campo queda vacío.

**Código de tienda vs. alias de correo:** los cajeros entran con `storeCode` (corto y memorable); el alias de ingesta
es `<storeCode>-<6 hex>@inbound.veripago.app`, no adivinable, para que nadie pueda enviar correos falsos al negocio.

Sin `ANTHROPIC_API_KEY` todo funciona excepto la lectura de fotos reales (la caja responde 503 y el simulador
reemplaza a Claude Vision con extracciones simuladas que pasan por el **mismo** motor de conciliación).

## SaaS: SuperAdmin, suscripciones y seguridad

| Ruta | Qué es | Acceso |
|---|---|---|
| `/admin` | Panel del fundador: negocios activos, MRR, pagos y estafas globales; cambiar plan, activar mes pagado, +7 días de prueba, suspender/reactivar | `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` (en desarrollo: `admin@veripago.app` / `admin1234`; en producción son obligatorias) |
| `/demo` | Demo comercial guiada en pantalla dividida (motor real sobre un negocio *sandbox* aislado) | público, con rate limit por IP |

- **Planes:** Prueba (7 días) · Emprende $9.99 · Negocio $24.99 · Cadena $59.00. Estados: `TRIAL_ACTIVE`, `ACTIVE`, `PAST_DUE` (5 días de gracia), `SUSPENDED`.
- **Bloqueo:** con el negocio suspendido o la prueba/mes vencidos, las APIs de caja responden **402** y `/cashier` muestra la pantalla de renovación con WhatsApp de soporte (`VERIPAGO_SUPPORT_WHATSAPP`); `/owner` muestra un banner. El webhook sigue registrando los pagos del banco.
- **Verificar por N° de comprobante** (`POST /api/payments/lookup`): últimos 4–6 dígitos + monto exacto → disponible (reclamo en 1 toque), `ALREADY_CLAIMED`, `AMOUNT_MISMATCH` o `NOT_FOUND_IN_BANK`.
- **Rate limiting persistente** (tabla `RateLimit`, sirve con varias instancias): PIN 5 fallos/min por IP+tienda (y 30/min por tienda), dueño 5/min por IP+correo, SuperAdmin 5/min por IP, búsqueda por dígitos 8 sin resultado/min por caja+IP → **429** con `Retry-After`. APIs JSON: `/api/cashier/login`, `/api/auth/login`, `/api/admin/login`.
- **Simulador:** abierto en desarrollo; en producción `/dev/simulator` y `/api/dev/*` responden 404 salvo con sesión de SuperAdmin.

## Funciones para demos comerciales

- **Parlante VeriPago** (`/cashier`): cada pago nuevo se anuncia en voz (`speechSynthesis`, es-EC → latino → es-ES): *"Pago recibido en De Una por 18 dólares con 50 centavos"*. Toggle **Voz activa / Silencio** en la cabecera (las alarmas de fraude suenan siempre) y botón **Probar sonido y voz** para desbloquear el audio.
- **Ataques en vivo**: los escaneos del simulador disparan en la caja abierta con esa terminal la pantalla gigante roja/amarilla/verde con alarma (evento `scan.completed` → `/api/payments/scans/[id]`).
- **Comprobantes PNG de prueba** (simulador, sección 3): válido, monto editado y ya reclamado, generados con los pagos reales de la BD. Súbelos en la caja con *Escanear → Subir captura*. Sin `ANTHROPIC_API_KEY` el servidor de desarrollo lee la extracción embebida en el PNG (chunk `tEXt`); con API key los lee Claude Vision.
- **Cierre de turno** (icono 📋 en la caja): desglose por DeUna/Pichincha/Guayaquil/Produbanco y envío por `wa.me` al WhatsApp del dueño (configurable en el panel).
- **Exportar día a Excel (CSV)** en `/owner` (`;` y coma decimal para Excel en Ecuador).
- **Configuración de Correo Bancario** en `/owner`: el webhook captura el correo de verificación de Gmail (`forwarding-noreply@google.com`), guarda código y enlace (solo `https://*.google.com`) y muestra la guía de 3 pasos. Simulable con *"Simular correo de confirmación de Gmail"*.

> Migraciones con la BD local (PGlite) : `prisma migrate dev` no puede crear la shadow DB. Usa
> `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/<fecha>_<nombre>/migration.sql` y luego `npx prisma migrate deploy`.

## Arquitectura

```
Banco ──correo──▶ Gmail (filtro de reenvío) ──▶ Postmark/Cloudflare/Resend ──POST──▶ /api/webhooks/inbound-email
                                                                                       │ normalize → parsers (Regex/HTML → IA de respaldo)
                                                                                       ▼
                                                                           BankNotification (AVAILABLE)
                                                                                       │ SSE + Supabase Broadcast
                       Cajero ── "Reclamar" ──▶ /api/payments/claim ────────────────────┤ (update condicional → CLAIMED)
                       Cajero ── foto ────────▶ /api/payments/verify-photo ─▶ Claude Vision ─▶ reconciler
```

- `src/lib/parsers/` — un parser por banco + `ai-fallback-parser.ts` (Claude Haiku) si cambia la plantilla. Solo se aceptan dominios bancarios conocidos; con `REQUIRE_DKIM=true` se exige firma DKIM válida. Los avisos SPI "en proceso" se ignoran.
- `src/lib/matching/reconciler.ts` — referencia exacta/últimos 5 dígitos + monto → `VERIFIED` / `ALREADY_CLAIMED` / `AMOUNT_MISMATCH`; fallback monto + 20 min + similitud de nombre; `NOT_FOUND_IN_BANK` (amarillo si es SPI). Reclamo atómico en transacción: dos cajas nunca validan el mismo pago.
- La misma imagen (SHA-256) que ya validó un pago se bloquea sin volver a llamar a la IA.
- Índice único `(organizationId, bankSource, referenceNumber)`: un correo reenviado dos veces no duplica el pago.

## Producción

1. Supabase: `DATABASE_URL` (pooler 6543, `pgbouncer=true`) y `DIRECT_URL` (5432); `npx prisma migrate deploy`.
2. Supabase Auth (email/contraseña) para dueños; el Realtime usa Broadcast en el canal `org:<id>` (solo eventos, sin datos sensibles).
3. Proveedor inbound apuntando a `https://<host>/api/webhooks/inbound-email` con el secreto (`x-veripago-secret`, Basic Auth o `?token=`).
4. `REQUIRE_DKIM=true`, `SESSION_SECRET` aleatorio, `ENABLE_DEV_SIMULATOR=false`.
