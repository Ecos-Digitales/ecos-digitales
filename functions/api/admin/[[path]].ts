// API de administración sobre D1 y R2. Toda petición exige un JWT válido de Cloudflare Access
// (ver functions/_lib/access.ts). Solo SQL parametrizado; los campos escribibles están en listas blancas.
//
// Contrato (todas las rutas bajo /api/admin):
//   GET    /me                                   -> { user:{email}, author }
//   GET    /authors                              -> [{id,name}] activos
//   GET    /categories                           -> [{id,name}] activas
//   POST   /categories        {name,slug}        -> {id,name}
//   GET    /articles?status&source&q&sort&dir&page&pageSize -> {items,total}
//   GET    /articles/:id                         -> artículo completo para el editor
//   POST   /articles          {campos}           -> {id}
//   PATCH  /articles/:id      {campos parciales} -> {ok:true}
//   DELETE /articles/:id                         -> {ok:true}
//   POST   /articles/bulk     {ids,action,author_id?} -> {ok:true,changed}
//   GET    /articles/:id/editions                -> [{id,slug,year,month,edition_number,title,is_published,included,position}]
//   GET    /editions                             -> [{id,slug,year,month,edition_number,title,hero_description,is_published,article_count}]
//   GET    /editions/:id/articles                -> [{article_id,position,slug,title,published_at,category_name}]
//   POST   /editions/:id/articles {article_id}   -> {position}   (posición = máximo + 1)
//   DELETE /editions/:id/articles/:articleId     -> {ok:true}
//   GET    /settings                             -> ajustes del video y del banner
//   PUT    /settings          {video?,banner?}   -> ajustes actualizados
//   POST   /uploads           multipart(file,folder) -> {url,key}   (R2 news-images)
import { allRows, bool, clampInt, containsSql, firstRow, isLookupSlug, json, jsonError, methodNotAllowed, naiveUtc, SLUG_RE, UUID_RE, type ApiEnv } from "../../_lib/api";
import { verifyAccessRequest, type AdminIdentity } from "../../_lib/access";

type Ctx = { request: Request; env: ApiEnv; params: Record<string, string | string[]> };

const ARTICLE_WRITE_FIELDS = [
  "title", "subtitle", "slug", "content", "excerpt", "author_id", "category_id",
  "featured_image_url", "featured_image_alt", "status", "source", "published_at",
  "reading_time_minutes", "meta_title", "meta_description", "og_image_url",
  "video_platform", "video_code", "video_embed_url", "article_tags",
  "is_pinned", "pinned_order",
] as const;
const ARTICLE_STATUSES = ["draft", "published", "archived", "scheduled"];
const ARTICLE_SOURCES = ["Human", "AI"];
const BULK_ACTIONS = ["set_author", "publish", "unpublish"];

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown, max = 20000): string | null => (typeof v === "string" && v.length <= max ? v : null);
const optStr = (v: unknown, max = 20000): string | null | undefined => (v === null ? null : str(v, max) ?? undefined);

// Valida y normaliza los campos escribibles de un artículo. Devuelve error o los valores.
function sanitizeArticle(body: Record<string, unknown>, partial: boolean): { error?: string; values?: Record<string, unknown> } {
  const values: Record<string, unknown> = {};
  for (const key of ARTICLE_WRITE_FIELDS) {
    if (!(key in body)) continue;
    const v = body[key];
    switch (key) {
      case "title":
        if (typeof v !== "string" || !v.trim() || v.length > 500) return { error: "Título inválido" };
        values.title = v.trim();
        break;
      case "slug":
        if (typeof v !== "string" || !isLookupSlug(v)) return { error: "Slug inválido" };
        values.slug = v;
        break;
      case "status":
        if (typeof v !== "string" || !ARTICLE_STATUSES.includes(v)) return { error: "Estado inválido" };
        values.status = v;
        break;
      case "source":
        if (typeof v !== "string" || !ARTICLE_SOURCES.includes(v)) return { error: "Origen inválido" };
        values.source = v;
        break;
      case "author_id":
      case "category_id":
        if (v !== null && (typeof v !== "string" || !UUID_RE.test(v))) return { error: "Identificador inválido" };
        values[key] = v;
        break;
      case "published_at":
        if (v !== null && (typeof v !== "string" || Number.isNaN(Date.parse(v)))) return { error: "Fecha inválida" };
        // Con zona explícita se convierte a UTC; sin zona ya está en el formato guardado.
        values.published_at = typeof v === "string" && /(?:Z|[+-]\d{2}:?\d{2})$/.test(v) ? naiveUtc(new Date(v)) : v;
        break;
      case "reading_time_minutes":
      case "pinned_order":
        if (v !== null && (typeof v !== "number" || !Number.isSafeInteger(v))) return { error: "Número inválido" };
        values[key] = v;
        break;
      case "is_pinned":
        if (typeof v !== "boolean") return { error: "Valor inválido" };
        values.is_pinned = v ? 1 : 0;
        break;
      case "content":
        if (typeof v !== "string" || v.length > 2_000_000) return { error: "Contenido inválido" };
        values.content = v;
        break;
      case "article_tags":
        if (v !== null && (typeof v !== "string" || v.length > 2000)) return { error: "Etiquetas inválidas" };
        values.article_tags = v;
        break;
      default: {
        const s = optStr(v, 4000);
        if (s === undefined) return { error: `Campo inválido: ${key}` };
        values[key] = s;
      }
    }
  }
  if (!partial) {
    for (const required of ["title", "slug", "content", "status"]) {
      if (!(required in values)) return { error: `Falta ${required}` };
    }
  }
  if (Object.keys(values).length === 0) return { error: "Sin cambios" };
  return { values };
}

async function assertAdmin(ctx: Ctx): Promise<AdminIdentity | Response> {
  const identity = await verifyAccessRequest(ctx.request, ctx.env);
  if (!identity) return jsonError("No autorizado", 401);
  return identity;
}

async function updateRow(db: D1Database, table: string, id: string, values: Record<string, unknown>) {
  const keys = Object.keys(values);
  const sets = keys.map((k) => `${k} = ?`).join(", ");
  await db.prepare(`UPDATE ${table} SET ${sets}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => values[k]), naiveUtc(), id).run();
}

async function listArticles(ctx: Ctx): Promise<Response> {
  const url = new URL(ctx.request.url);
  const where: string[] = [];
  const params: unknown[] = [];
  const status = url.searchParams.get("status");
  const source = url.searchParams.get("source");
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (status && status !== "all") {
    if (!ARTICLE_STATUSES.includes(status)) return jsonError("Estado inválido", 400);
    where.push("a.status = ?");
    params.push(status);
  }
  if (source) {
    if (!ARTICLE_SOURCES.includes(source)) return jsonError("Origen inválido", 400);
    where.push("a.source = ?");
    params.push(source);
  }
  if (q) {
    where.push(containsSql("a.title"));
    params.push(q.toLowerCase());
  }
  const sortMap: Record<string, string> = {
    title: "a.title", published_at: "a.published_at", status: "a.status", source: "a.source",
    category: "c.name", author: "au.name", updated_at: "a.updated_at",
  };
  const sort = sortMap[url.searchParams.get("sort") ?? "updated_at"] ?? "a.updated_at";
  const dir = url.searchParams.get("dir") === "asc" ? "ASC" : "DESC";
  const pageSize = clampInt(url.searchParams.get("pageSize"), 20, 1, 100);
  const page = clampInt(url.searchParams.get("page"), 0, 0, 100000);
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = `FROM articles a LEFT JOIN authors au ON au.id = a.author_id LEFT JOIN categories c ON c.id = a.category_id ${whereSql}`;

  const totalRow = await firstRow<{ n: number }>(ctx.env.DB, `SELECT COUNT(*) AS n ${from}`, params);
  const rows = await allRows<Record<string, unknown>>(
    ctx.env.DB,
    `SELECT a.id, a.title, a.slug, a.status, a.source, a.published_at, a.updated_at, a.created_at,
            a.is_pinned, a.pinned_order, c.name AS category_name, au.name AS author_name
     ${from}
     ORDER BY ${sort} IS NULL, ${sort} ${dir}, a.id
     LIMIT ? OFFSET ?`,
    [...params, pageSize, page * pageSize],
  );
  return json({ items: rows.map((r) => ({ ...r, is_pinned: bool(r.is_pinned) })), total: totalRow?.n ?? 0 });
}

async function getArticle(ctx: Ctx, id: string): Promise<Response> {
  const row = await firstRow<Record<string, unknown>>(ctx.env.DB, "SELECT * FROM articles WHERE id = ?", [id]);
  if (!row) return jsonError("No encontrado", 404);
  return json({ ...row, is_pinned: bool(row.is_pinned), is_featured: bool(row.is_featured), is_trending: bool(row.is_trending) });
}

async function createArticle(ctx: Ctx): Promise<Response> {
  const body = await readJson(ctx.request);
  if (!body) return jsonError("JSON inválido", 400);
  const { values, error } = sanitizeArticle(body, false);
  if (error || !values) return jsonError(error ?? "Datos inválidos", 400);
  const id = crypto.randomUUID();
  const now = naiveUtc();
  const row = { ...values, id, source: values.source ?? "Human", created_at: now, updated_at: now };
  const keys = Object.keys(row);
  await ctx.env.DB
    .prepare(`INSERT INTO articles (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)
    .bind(...keys.map((k) => (row as Record<string, unknown>)[k]))
    .run();
  return json({ id }, 201);
}

async function patchArticle(ctx: Ctx, id: string): Promise<Response> {
  if (!UUID_RE.test(id)) return jsonError("Identificador inválido", 400);
  const body = await readJson(ctx.request);
  if (!body) return jsonError("JSON inválido", 400);
  const { values, error } = sanitizeArticle(body, true);
  if (error || !values) return jsonError(error ?? "Datos inválidos", 400);
  if (values.is_pinned === 1) {
    const pinned = await firstRow<{ n: number }>(ctx.env.DB, "SELECT COUNT(*) AS n FROM articles WHERE is_pinned = 1 AND id <> ?", [id]);
    if ((pinned?.n ?? 0) >= 3) return jsonError("Máximo 3 notas fijadas", 409);
  }
  await updateRow(ctx.env.DB, "articles", id, values);
  return json({ ok: true });
}

async function deleteArticle(ctx: Ctx, id: string): Promise<Response> {
  if (!UUID_RE.test(id)) return jsonError("Identificador inválido", 400);
  await ctx.env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

async function bulkArticles(ctx: Ctx): Promise<Response> {
  const body = await readJson(ctx.request);
  if (!body || !Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 90) return jsonError("Lista de ids inválida", 400);
  if (!body.ids.every((x) => typeof x === "string" && UUID_RE.test(x))) return jsonError("Identificador inválido", 400);
  if (typeof body.action !== "string" || !BULK_ACTIONS.includes(body.action)) return jsonError("Acción inválida", 400);
  const ids = body.ids as string[];
  const marks = ids.map(() => "?").join(", ");
  const db = ctx.env.DB;
  const now = naiveUtc();
  let changed = 0;
  if (body.action === "set_author") {
    if (typeof body.author_id !== "string" || !UUID_RE.test(body.author_id)) return jsonError("Autor inválido", 400);
    const r = await db.prepare(`UPDATE articles SET author_id = ?, updated_at = ? WHERE id IN (${marks})`).bind(body.author_id, now, ...ids).run();
    changed = r.meta?.changes ?? 0;
  } else if (body.action === "publish") {
    // Conserva la fecha existente; solo fija published_at en las que no la tienen.
    const a = await db.prepare(`UPDATE articles SET status = 'published', published_at = ?, updated_at = ? WHERE id IN (${marks}) AND published_at IS NULL`).bind(now, now, ...ids).run();
    const b = await db.prepare(`UPDATE articles SET status = 'published', updated_at = ? WHERE id IN (${marks}) AND published_at IS NOT NULL`).bind(now, ...ids).run();
    changed = (a.meta?.changes ?? 0) + (b.meta?.changes ?? 0);
  } else {
    const r = await db.prepare(`UPDATE articles SET status = 'draft', updated_at = ? WHERE id IN (${marks})`).bind(now, ...ids).run();
    changed = r.meta?.changes ?? 0;
  }
  return json({ ok: true, changed });
}

async function articleEditions(ctx: Ctx, articleId: string): Promise<Response> {
  if (!UUID_RE.test(articleId)) return jsonError("Identificador inválido", 400);
  const rows = await allRows<Record<string, unknown>>(
    ctx.env.DB,
    `SELECT e.id, e.slug, e.year, e.month, e.edition_number, e.title, e.is_published,
            ea.position AS position, CASE WHEN ea.id IS NULL THEN 0 ELSE 1 END AS included
     FROM editions e LEFT JOIN edition_articles ea ON ea.edition_id = e.id AND ea.article_id = ?
     ORDER BY e.year DESC, e.month DESC`,
    [articleId],
  );
  return json(rows.map((r) => ({ ...r, is_published: bool(r.is_published), included: bool(r.included) })));
}

async function listEditions(ctx: Ctx): Promise<Response> {
  const rows = await allRows<Record<string, unknown>>(
    ctx.env.DB,
    `SELECT e.id, e.slug, e.year, e.month, e.edition_number, e.title, e.hero_description, e.is_published,
            (SELECT COUNT(*) FROM edition_articles ea WHERE ea.edition_id = e.id) AS article_count
     FROM editions e ORDER BY e.year DESC, e.month DESC`,
  );
  return json(rows.map((r) => ({ ...r, is_published: bool(r.is_published) })));
}

async function editionArticles(ctx: Ctx, editionId: string): Promise<Response> {
  if (!UUID_RE.test(editionId)) return jsonError("Identificador inválido", 400);
  const rows = await allRows<Record<string, unknown>>(
    ctx.env.DB,
    `SELECT ea.article_id, ea.position, a.slug, a.title, a.published_at, c.name AS category_name
     FROM edition_articles ea
     JOIN articles a ON a.id = ea.article_id
     LEFT JOIN categories c ON c.id = a.category_id
     WHERE ea.edition_id = ? ORDER BY ea.position ASC`,
    [editionId],
  );
  return json(rows);
}

async function addEditionArticle(ctx: Ctx, editionId: string): Promise<Response> {
  if (!UUID_RE.test(editionId)) return jsonError("Identificador inválido", 400);
  const body = await readJson(ctx.request);
  if (!body || typeof body.article_id !== "string" || !UUID_RE.test(body.article_id)) return jsonError("Artículo inválido", 400);
  const maxRow = await firstRow<{ m: number | null }>(ctx.env.DB, "SELECT MAX(position) AS m FROM edition_articles WHERE edition_id = ?", [editionId]);
  const position = (maxRow?.m ?? 0) + 1;
  if (position > 50) return jsonError("La edición ya tiene 50 notas", 409);
  await ctx.env.DB
    .prepare("INSERT INTO edition_articles (id, edition_id, article_id, position, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), editionId, body.article_id, position, new Date().toISOString())
    .run();
  return json({ position }, 201);
}

async function removeEditionArticle(ctx: Ctx, editionId: string, articleId: string): Promise<Response> {
  if (!UUID_RE.test(editionId) || !UUID_RE.test(articleId)) return jsonError("Identificador inválido", 400);
  await ctx.env.DB.prepare("DELETE FROM edition_articles WHERE edition_id = ? AND article_id = ?").bind(editionId, articleId).run();
  return json({ ok: true });
}

async function getSettings(ctx: Ctx): Promise<Response> {
  const row = await firstRow<Record<string, unknown>>(
    ctx.env.DB,
    `SELECT featured_video_url, featured_video_title, featured_video_description, is_video_active,
            banner_image_url, banner_link_url, banner_alt_text, is_banner_active
     FROM site_settings WHERE id = 1`,
  );
  return json({
    video: {
      featured_video_url: row?.featured_video_url ?? null,
      featured_video_title: row?.featured_video_title ?? null,
      featured_video_description: row?.featured_video_description ?? null,
      is_video_active: bool(row?.is_video_active),
    },
    banner: {
      banner_image_url: row?.banner_image_url ?? null,
      banner_link_url: row?.banner_link_url ?? null,
      banner_alt_text: row?.banner_alt_text ?? null,
      is_banner_active: bool(row?.is_banner_active),
    },
  });
}

async function putSettings(ctx: Ctx): Promise<Response> {
  const body = await readJson(ctx.request);
  if (!body) return jsonError("JSON inválido", 400);
  const values: Record<string, unknown> = {};
  const video = body.video as Record<string, unknown> | undefined;
  const banner = body.banner as Record<string, unknown> | undefined;
  const textOrNull = (v: unknown, max: number) => (v === null || v === undefined ? null : typeof v === "string" && v.length <= max ? v : "__invalid__");
  if (video) {
    const url = textOrNull(video.featured_video_url, 500);
    if (url === "__invalid__" || (url && !/^https:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//.test(url))) return jsonError("URL de video no permitida", 400);
    const title = textOrNull(video.featured_video_title, 300);
    const description = textOrNull(video.featured_video_description, 5000);
    if (title === "__invalid__" || description === "__invalid__") return jsonError("Título o descripción demasiado largos", 400);
    values.featured_video_url = url;
    values.featured_video_title = title;
    values.featured_video_description = description;
    values.is_video_active = video.is_video_active ? 1 : 0;
  }
  if (banner) {
    const img = textOrNull(banner.banner_image_url, 1000);
    const link = textOrNull(banner.banner_link_url, 1000);
    if (img === "__invalid__" || link === "__invalid__") return jsonError("Datos de banner inválidos", 400);
    if (link && !/^https:\/\//.test(link)) return jsonError("El enlace del banner debe usar https", 400);
    values.banner_image_url = img;
    values.banner_link_url = link;
    values.banner_alt_text = null;
    values.is_banner_active = banner.is_banner_active ? 1 : 0;
  }
  if (Object.keys(values).length === 0) return jsonError("Sin cambios", 400);
  const keys = Object.keys(values);
  await ctx.env.DB
    .prepare(`UPDATE site_settings SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = 1`)
    .bind(...keys.map((k) => values[k]), new Date().toISOString())
    .run();
  return getSettings(ctx);
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif", "text/html": "html",
};
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

async function upload(ctx: Ctx): Promise<Response> {
  if (!ctx.env.NEWS_IMAGES || !ctx.env.PUBLIC_IMAGE_BASE_URL) return jsonError("Almacenamiento no configurado", 503);
  const form = await ctx.request.formData();
  const file = form.get("file");
  const folderRaw = String(form.get("folder") ?? "");
  if (!(file instanceof File)) return jsonError("Archivo requerido", 400);
  if (file.size > MAX_UPLOAD_BYTES) return jsonError("Archivo demasiado grande", 413);
  const ext = ALLOWED_IMAGE_TYPES[file.type];
  if (!ext) return jsonError("Tipo de archivo no permitido", 415);
  const folder = folderRaw === "banners" ? "banners/" : "";
  const key = `${folder}${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  await ctx.env.NEWS_IMAGES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  return json({ key, url: `${ctx.env.PUBLIC_IMAGE_BASE_URL.replace(/\/$/, "")}/${key}` }, 201);
}

export const onRequest: PagesFunction<ApiEnv> = async (context) => {
  const ctx = context as unknown as Ctx;
  const { request, env } = ctx;
  const segments = (Array.isArray(ctx.params.path) ? ctx.params.path : [ctx.params.path].filter(Boolean)) as string[];
  const method = request.method;

  // La sesión puede llegar por cookie: rechazar escrituras iniciadas desde otro sitio.
  if (method !== "GET" && request.headers.get("Origin") !== new URL(request.url).origin) {
    return jsonError("Origen no permitido", 403);
  }

  const auth = await assertAdmin(ctx);
  if (auth instanceof Response) return auth;

  try {
    const [s0, s1, s2, s3] = segments;
    if (segments.length === 1 && s0 === "me" && method === "GET") {
      const author = await firstRow<Record<string, unknown>>(env.DB, "SELECT id, name, email, role, avatar_url FROM authors WHERE lower(email) = ? LIMIT 1", [auth.email]);
      return json({ user: { email: auth.email }, author });
    }
    if (segments.length === 1 && s0 === "authors" && method === "GET") {
      return json(await allRows(env.DB, "SELECT id, name FROM authors WHERE is_active = 1 ORDER BY name"));
    }
    if (segments.length === 1 && s0 === "categories") {
      if (method === "GET") return json(await allRows(env.DB, "SELECT id, name FROM categories WHERE is_active = 1 ORDER BY name"));
      if (method === "POST") {
        const body = await readJson(request);
        if (!body || typeof body.name !== "string" || !body.name.trim() || body.name.length > 100) return jsonError("Nombre inválido", 400);
        if (typeof body.slug !== "string" || !SLUG_RE.test(body.slug)) return jsonError("Slug inválido", 400);
        const id = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO categories (id, name, slug, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)").bind(id, body.name.trim(), body.slug, naiveUtc(), naiveUtc()).run();
        return json({ id, name: body.name.trim() }, 201);
      }
      return methodNotAllowed(["GET", "POST"]);
    }
    if (segments.length === 1 && s0 === "articles") {
      if (method === "GET") return await listArticles(ctx);
      if (method === "POST") return await createArticle(ctx);
      return methodNotAllowed(["GET", "POST"]);
    }
    if (segments.length === 2 && s0 === "articles" && s1 === "bulk" && method === "POST") return await bulkArticles(ctx);
    if (segments.length === 2 && s0 === "articles") {
      if (method === "GET") return await getArticle(ctx, s1);
      if (method === "PATCH") return await patchArticle(ctx, s1);
      if (method === "DELETE") return await deleteArticle(ctx, s1);
      return methodNotAllowed(["GET", "PATCH", "DELETE"]);
    }
    if (segments.length === 3 && s0 === "articles" && s2 === "editions" && method === "GET") return await articleEditions(ctx, s1);
    if (segments.length === 1 && s0 === "editions" && method === "GET") return await listEditions(ctx);
    if (segments.length === 3 && s0 === "editions" && s2 === "articles") {
      if (method === "GET") return await editionArticles(ctx, s1);
      if (method === "POST") return await addEditionArticle(ctx, s1);
    }
    if (segments.length === 4 && s0 === "editions" && s2 === "articles" && method === "DELETE") return await removeEditionArticle(ctx, s1, s3);
    if (segments.length === 1 && s0 === "settings") {
      if (method === "GET") return await getSettings(ctx);
      if (method === "PUT") return await putSettings(ctx);
      return methodNotAllowed(["GET", "PUT"]);
    }
    if (segments.length === 1 && s0 === "uploads" && method === "POST") return await upload(ctx);
    if (segments.length === 1 && s0 === "analytics" && method === "GET") {
      // Conteos del mes en UTC; las filas alimentan los gráficos del dashboard.
      const now = new Date();
      const monthStart = naiveUtc(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
      const counts = await firstRow<Record<string, number>>(
        env.DB,
        `SELECT
           SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS total_published,
           SUM(CASE WHEN status = 'published' AND published_at >= ? THEN 1 ELSE 0 END) AS published_this_month,
           SUM(CASE WHEN status = 'published' AND published_at >= ? AND source = 'AI' THEN 1 ELSE 0 END) AS ai_this_month,
           SUM(CASE WHEN status = 'published' AND published_at >= ? AND source = 'Human' THEN 1 ELSE 0 END) AS human_this_month
         FROM articles`,
        [monthStart, monthStart, monthStart],
      );
      const rows = await allRows(
        env.DB,
        `SELECT a.id, a.status, a.source, a.published_at, a.author_id, c.name AS category_name
         FROM articles a LEFT JOIN categories c ON c.id = a.category_id
         WHERE a.status = 'published' ORDER BY a.published_at DESC`,
      );
      return json({ counts, rows });
    }
  } catch (error) {
    if (String(error).includes("UNIQUE constraint failed")) return jsonError("Ya existe un registro con ese slug o posición", 409);
    console.error("[api/admin]", error);
    return jsonError("Error interno", 500);
  }

  return jsonError("No encontrado", 404);
};
