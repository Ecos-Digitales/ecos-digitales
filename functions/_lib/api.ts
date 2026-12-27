// Helpers compartidos de la API sobre D1 (Cloudflare Pages Functions).
// Solo SQL parametrizado; nunca interpolar entrada del cliente en el texto SQL.

export interface ApiEnv {
  DB: D1Database;
  NEWS_IMAGES?: R2Bucket;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ADMIN_EMAILS?: string;
  PUBLIC_IMAGE_BASE_URL?: string;
}

export const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}

export function jsonError(message: string, status: number): Response {
  return json({ error: message }, status);
}

// D1 devuelve 0/1 para booleanos; la app espera true/false.
export function bool(value: unknown): boolean {
  return value === 1 || value === true || value === "1";
}

export async function allRows<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await db.prepare(sql).bind(...params).all<T>();
  return (result.results ?? []) as T[];
}

export async function firstRow<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T | null> {
  const row = await db.prepare(sql).bind(...params).first<T>();
  return (row ?? null) as T | null;
}

export function methodNotAllowed(allowed: string[]): Response {
  return new Response("Método no permitido", { status: 405, headers: { Allow: allowed.join(", ") } });
}

// Slugs nuevos (categorías) siguen kebab-case. Los de notas pueden ser antiguos: hay 179 con
// mayúsculas, tildes, puntos o espacios que deben seguir abriendo.
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function isLookupSlug(slug: string): boolean {
  // eslint-disable-next-line no-control-regex
  return slug.length > 0 && slug.length <= 300 && !/[/\\?#\u0000-\u001f]/.test(slug);
}

// Pages entrega los segmentos de ruta sin decodificar.
export function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

// Búsqueda literal sin LIKE: D1 limita los patrones LIKE a 50 bytes. lower() de SQLite solo cubre
// ASCII, así que las vocales acentuadas en mayúscula se convierten aparte.
export function containsSql(column: string): string {
  const folded = [["Á", "á"], ["É", "é"], ["Í", "í"], ["Ó", "ó"], ["Ú", "ú"], ["Ñ", "ñ"], ["Ü", "ü"]]
    .reduce((sql, [from, to]) => `replace(${sql}, '${from}', '${to}')`, column);
  return `instr(lower(${folded}), ?) > 0`;
}

// Las columnas de fecha de artículos son "timestamp without time zone" con hora UTC, igual que en Postgres.
export function naiveUtc(date: Date = new Date()): string {
  return date.toISOString().replace("Z", "000");
}
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const n = raw === null ? NaN : Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
