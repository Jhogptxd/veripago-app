import "server-only";

/** Configuración derivada de variables de entorno (solo servidor). */

function filled(v: string | undefined): v is string {
  return !!v && v.trim() !== "" && !v.includes("[PROJECT-REF]") && !v.endsWith("...");
}

export const config = {
  get supabaseConfigured() {
    return (
      filled(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      filled(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    );
  },
  get supabaseServiceConfigured() {
    return this.supabaseConfigured && filled(process.env.SUPABASE_SERVICE_ROLE_KEY);
  },
  get anthropicConfigured() {
    return filled(process.env.ANTHROPIC_API_KEY) || filled(process.env.ANTHROPIC_AUTH_TOKEN);
  },
  get visionModel() {
    return process.env.ANTHROPIC_VISION_MODEL?.trim() || "claude-sonnet-5-5";
  },
  get parserModel() {
    return process.env.ANTHROPIC_PARSER_MODEL?.trim() || "claude-haiku-5-5";
  },
  get inboundDomain() {
    return process.env.INBOUND_EMAIL_DOMAIN?.trim() || "inbound.veripago.app";
  },
  get webhookSecret() {
    return process.env.INBOUND_EMAIL_WEBHOOK_SECRET ?? "";
  },
  get demoOwnerPassword() {
    return process.env.DEMO_OWNER_PASSWORD || "demo1234";
  },
  /**
   * Herramientas de desarrollo visibles sin sesión (pistas de demo, simulador abierto).
   * En producción el simulador solo se abre con sesión de SuperAdmin (ver lib/dev/guard.ts).
   */
  get devSimulatorEnabled() {
    return process.env.NODE_ENV !== "production";
  },
  /** SuperAdmin del fundador. En desarrollo hay valores por defecto; en producción son obligatorios. */
  get superadminEmail(): string | null {
    const v = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
    if (v) return v;
    return process.env.NODE_ENV === "production" ? null : "admin@veripago.app";
  },
  get superadminPassword(): string | null {
    const v = process.env.SUPERADMIN_PASSWORD;
    const prod = process.env.NODE_ENV === "production";
    // Producción: mínimo 8 caracteres (si no, el panel queda deshabilitado). Desarrollo: cualquier valor.
    if (v && (v.length >= 8 || !prod)) return v;
    return prod ? null : "admin1234";
  },
  /** WhatsApp de soporte de VeriPago para renovaciones (formato 5939XXXXXXXX). */
  get supportWhatsapp(): string | null {
    const v = (process.env.VERIPAGO_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
    return /^\d{10,15}$/.test(v) ? v : null;
  },
  get sessionSecret() {
    const s = process.env.SESSION_SECRET;
    if (s && s.length >= 16) return s;
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET (16+ caracteres) es obligatorio en producción");
    }
    return "veripago-insecure-dev-secret";
  },
};
