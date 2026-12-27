// Verificación del JWT de Cloudflare Access para la API de administración.
// Access bloquea la ruta del admin en el borde; esta comprobación evita confiar
// solo en el borde: cada escritura valida firma, emisor, audiencia y expiración.

export interface AccessEnv {
  ACCESS_TEAM_DOMAIN?: string; // p. ej. https://ecosdigitales.cloudflareaccess.com
  ACCESS_AUD?: string;         // audiencia de la aplicación de Access
  ADMIN_EMAILS?: string;       // lista separada por comas; defensa en profundidad
}

export interface AdminIdentity {
  email: string;
}

type Jwk = JsonWebKey & { kid?: string };
let jwksCache: { team: string; fetchedAt: number; keys: Jwk[] } | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000;

function b64urlToBytes(input: string): Uint8Array {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJsonPart(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

async function loadKeys(team: string): Promise<Jwk[]> {
  const now = Date.now();
  if (jwksCache && jwksCache.team === team && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }
  const res = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("No se pudieron obtener las claves de Access");
  const body = (await res.json()) as { keys?: Jwk[] };
  const keys = body.keys ?? [];
  jwksCache = { team, fetchedAt: now, keys };
  return keys;
}

// Access solo añade el encabezado a rutas cubiertas por la aplicación; la API vive en /api/admin,
// así que también aceptamos la cookie CF_Authorization (mismo JWT firmado). La firma se verifica igual.
function accessToken(request: Request): string | null {
  const header = request.headers.get("Cf-Access-Jwt-Assertion");
  if (header) return header;
  const cookie = request.headers.get("Cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function verifyAccessRequest(request: Request, env: AccessEnv): Promise<AdminIdentity | null> {
  const token = accessToken(request);
  const team = env.ACCESS_TEAM_DOMAIN?.replace(/\/$/, "");
  const aud = env.ACCESS_AUD;
  if (!token || !team || !aud) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;

  let header: { alg?: string; kid?: string };
  let payload: { aud?: string[] | string; iss?: string; exp?: number; nbf?: number; email?: string };
  try {
    header = decodeJsonPart(headerPart) as typeof header;
    payload = decodeJsonPart(payloadPart) as typeof payload;
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= now) return null;
  if (typeof payload.nbf === "number" && payload.nbf > now + 60) return null;
  if (payload.iss !== team) return null;
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(aud)) return null;

  const keys = await loadKeys(team);
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;

  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true } as JsonWebKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(sigPart),
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
  if (!valid) return null;

  const email = (payload.email ?? "").toLowerCase();
  if (!email) return null;
  const allowed = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length > 0 && !allowed.includes(email)) return null;

  return { email };
}
