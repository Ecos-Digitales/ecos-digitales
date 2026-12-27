// Cliente HTTP de la API en Cloudflare Pages Functions (D1 + R2).
// Lecturas públicas: /api/v1/*. Administración: /api/admin/* (protegida por Cloudflare Access).

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

async function parse<T>(response: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : `Error ${response.status}`;
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export async function publicGet<T>(path: string, query?: Query): Promise<T> {
  const response = await fetch(withQuery(`/api/v1${path}`, query), {
    headers: { Accept: "application/json" },
  });
  return parse<T>(response);
}

export async function adminRequest<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown, query?: Query): Promise<T> {
  const init: RequestInit = {
    method,
    credentials: "same-origin",
    headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  const response = await fetch(withQuery(`/api/admin${path}`, query), init);
  return parse<T>(response);
}

export async function uploadImage(file: File, folder: string): Promise<{ url: string; key: string }> {
  const form = new FormData();
  form.append("file", file);
  form.append("folder", folder);
  const response = await fetch("/api/admin/uploads", {
    method: "POST",
    credentials: "same-origin",
    body: form,
  });
  return parse<{ url: string; key: string }>(response);
}
