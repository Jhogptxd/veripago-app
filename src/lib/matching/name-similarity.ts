// Similitud de nombres de ordenante entre la foto y el correo del banco.
// Los bancos a veces muestran nombres parciales ("CARLOS P****") o en otro orden.

const STOPWORDS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "Y", "SR", "SRA", "SRTA"]);

export function nameTokens(name: string | null | undefined): string[] {
  if (!name) return [];
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z*\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/\*+$/, ""))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function tokenMatch(a: string, b: string) {
  if (a === b) return true;
  // Nombres enmascarados o iniciales: "P" ~ "PEREZ", "CARL" ~ "CARLOS"
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 1 && long.startsWith(short) && (short.length >= 4 || short.length === 1);
}

/**
 * Puntaje 0..1 = tokens coincidentes / tokens del nombre más corto.
 * Exigimos al menos 2 coincidencias cuando ambos nombres tienen 2+ tokens.
 */
export function nameSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const used = new Set<number>();
  let hits = 0;
  let strongHits = 0;
  for (const x of ta) {
    const j = tb.findIndex((y, idx) => !used.has(idx) && tokenMatch(x, y));
    if (j >= 0) {
      used.add(j);
      hits++;
      if (x.length >= 3 && tb[j].length >= 3) strongHits++;
    }
  }
  if (strongHits === 0) return 0;
  const minLen = Math.min(ta.length, tb.length);
  if (minLen >= 2 && hits < 2) return 0.4;
  return hits / minLen;
}

export const NAME_MATCH_THRESHOLD = 0.6;
