// API pública de solo lectura sobre D1. Solo expone contenido publicado.
// Mantiene la forma de respuesta que usaba el cliente de Supabase (ArticleListing / Article).
import { allRows, bool, containsSql, decodeSegment, firstRow, isLookupSlug, json, jsonError, methodNotAllowed, type ApiEnv } from "../../_lib/api";

// Los listados no llevan el contenido completo (eran ~14 MB por visita). Si falta el extracto,
// se deriva del inicio del contenido, igual que src/lib/getExcerpt.ts.
const LISTING_COLUMNS = `
  a.id, a.slug, a.title, a.excerpt,
  CASE WHEN a.excerpt IS NULL OR a.excerpt = '' THEN substr(a.content, 1, 3000) END AS lead,
  a.featured_image_url, a.featured_image_alt,
  a.published_at, a.reading_time_minutes,
  a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name,
  COALESCE(c.name, 'General') AS category_name
`;

const LISTING_FROM = `
  FROM articles a
  LEFT JOIN authors au ON au.id = a.author_id
  LEFT JOIN categories c ON c.id = a.category_id
`;

const ORDER_PUBLIC = `
  ORDER BY a.is_pinned DESC, a.pinned_order IS NULL, a.pinned_order ASC, a.published_at DESC, a.id
`;

interface ListingRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  lead?: string | null;
  featured_image_url: string | null;
  featured_image_alt: string | null;
  published_at: string;
  reading_time_minutes: number;
  is_pinned: number;
  pinned_order: number;
  author_name: string;
  category_name: string;
}

interface DetailRow extends ListingRow {
  content: string;
  subtitle: string | null;
  updated_at: string;
  created_at: string;
  status: string;
  views: number;
  likes: number;
  clicks: number;
  is_featured: number;
  is_trending: number;
  article_tags: string | null;
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  video_platform: string | null;
  video_code: string | null;
  video_embed_url: string | null;
}

function excerptFromLead(lead: string | null | undefined): string | null {
  if (!lead) return null;
  const text = lead.replace(/<[^>]*>/g, "").replace(/<[^>]*$/, "");
  const cut = text.substring(0, 200);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > 0 ? cut.substring(0, lastSpace) : cut}...`;
}

function toListing({ lead, ...row }: ListingRow) {
  return { ...row, excerpt: row.excerpt || excerptFromLead(lead), content: null, is_pinned: bool(row.is_pinned) };
}

function toDetail({ lead: _lead, ...row }: DetailRow) {
  return {
    ...row,
    is_pinned: bool(row.is_pinned),
    is_featured: bool(row.is_featured),
    is_trending: bool(row.is_trending),
  };
}

async function listArticles(env: ApiEnv): Promise<Response> {
  const rows = await allRows<ListingRow>(
    env.DB,
    `SELECT ${LISTING_COLUMNS} ${LISTING_FROM}
     WHERE a.status = 'published' AND a.published_at IS NOT NULL
     ${ORDER_PUBLIC}`,
  );
  return json({ items: rows.map(toListing) });
}

async function getArticle(env: ApiEnv, slug: string): Promise<Response> {
  if (!isLookupSlug(slug)) return jsonError("Slug inválido", 400);
  const row = await firstRow<DetailRow>(
    env.DB,
    `SELECT ${LISTING_COLUMNS},
       a.content, a.subtitle, a.updated_at, a.created_at, a.status, a.views, a.likes, a.clicks,
       a.is_featured, a.is_trending, a.article_tags, a.meta_title, a.meta_description,
       a.og_image_url, a.video_platform, a.video_code, a.video_embed_url
     ${LISTING_FROM}
     WHERE a.slug = ? AND a.status = 'published'`,
    [slug],
  );
  if (!row) return jsonError("No encontrado", 404);
  return json(toDetail(row));
}

async function searchArticles(env: ApiEnv, url: URL): Promise<Response> {
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  if (q.length < 2 || q.length > 200) return jsonError("Búsqueda inválida", 400);
  // in=content busca también en el cuerpo (relacionados de una herramienta).
  const inContent = url.searchParams.get("in") === "content";
  const match = inContent ? `(${containsSql("a.title")} OR ${containsSql("a.content")})` : containsSql("a.title");
  const rows = await allRows<ListingRow>(
    env.DB,
    `SELECT ${LISTING_COLUMNS} ${LISTING_FROM}
     WHERE a.status = 'published' AND a.published_at IS NOT NULL AND ${match}
     ORDER BY a.published_at DESC, a.id
     LIMIT 50`,
    inContent ? [q, q] : [q],
  );
  return json({ items: rows.map(toListing) });
}

async function getSiteSettings(env: ApiEnv): Promise<Response> {
  const row = await firstRow<Record<string, unknown>>(
    env.DB,
    `SELECT featured_video_url, featured_video_title, featured_video_description, is_video_active,
            banner_image_url, banner_link_url, banner_alt_text, is_banner_active
     FROM site_settings WHERE id = 1`,
  );
  if (!row) return json({ video: null, banner: null });
  return json({
    video: bool(row.is_video_active)
      ? {
          url: row.featured_video_url,
          title: row.featured_video_title,
          description: row.featured_video_description,
        }
      : null,
    banner: bool(row.is_banner_active) && row.banner_image_url
      ? {
          imageUrl: row.banner_image_url,
          linkUrl: row.banner_link_url,
          altText: row.banner_alt_text,
        }
      : null,
  });
}

// Ediciones: solo meses anteriores al actual y publicados (mismo criterio que la app).
function pastMonthFilter(alias = "e"): { sql: string; params: unknown[] } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  return {
    sql: `(${alias}.year < ? OR (${alias}.year = ? AND ${alias}.month < ?)) AND ${alias}.is_published = 1`,
    params: [y, y, m],
  };
}

function sponsorFields(row: Record<string, unknown>) {
  if (!row.sponsor_id) return null;
  return {
    id: row.sponsor_id, name: row.sponsor_name, slug: row.sponsor_slug,
    logo_url: row.sponsor_logo_url, tagline: row.sponsor_tagline, website_url: row.sponsor_website_url,
  };
}

const SPONSOR_COLUMNS = `s.id AS sponsor_id, s.name AS sponsor_name, s.slug AS sponsor_slug,
  s.logo_url AS sponsor_logo_url, s.tagline AS sponsor_tagline, s.website_url AS sponsor_website_url`;

async function listEditions(env: ApiEnv): Promise<Response> {
  const f = pastMonthFilter();
  const rows = await allRows<Record<string, unknown>>(
    env.DB,
    `SELECT e.id, e.slug, e.year, e.month, e.edition_number, e.title, e.hero_description,
            e.cover_image_url, e.published_at, ${SPONSOR_COLUMNS},
            (SELECT a.featured_image_url FROM edition_articles ea JOIN articles a ON a.id = ea.article_id
              WHERE ea.edition_id = e.id AND a.featured_image_url IS NOT NULL ORDER BY ea.position ASC LIMIT 1) AS cover_fallback_url,
            (SELECT a.featured_image_alt FROM edition_articles ea JOIN articles a ON a.id = ea.article_id
              WHERE ea.edition_id = e.id AND a.featured_image_url IS NOT NULL ORDER BY ea.position ASC LIMIT 1) AS cover_fallback_alt
     FROM editions e LEFT JOIN sponsors s ON s.id = e.sponsor_id
     WHERE ${f.sql}
     ORDER BY e.year DESC, e.month DESC`,
    f.params,
  );
  return json({ items: rows.map((r) => ({ ...r, sponsor: sponsorFields(r) })) });
}

async function getEdition(env: ApiEnv, slug: string): Promise<Response> {
  if (!isLookupSlug(slug)) return jsonError("Slug inválido", 400);
  const f = pastMonthFilter();
  const edition = await firstRow<Record<string, unknown>>(
    env.DB,
    `SELECT e.id, e.slug, e.year, e.month, e.edition_number, e.title, e.hero_description, e.cover_image_url,
            e.meta_title, e.meta_description, e.published_at, e.sponsored_article_id, ${SPONSOR_COLUMNS}
     FROM editions e LEFT JOIN sponsors s ON s.id = e.sponsor_id
     WHERE e.slug = ? AND ${f.sql}`,
    [slug, ...f.params],
  );
  if (!edition) return jsonError("No encontrado", 404);
  const articles = await allRows<ListingRow>(
    env.DB,
    `SELECT ea.position, ${LISTING_COLUMNS}
     FROM edition_articles ea
     JOIN articles a ON a.id = ea.article_id AND a.status = 'published'
     LEFT JOIN authors au ON au.id = a.author_id
     LEFT JOIN categories c ON c.id = a.category_id
     WHERE ea.edition_id = ? ORDER BY ea.position ASC`,
    [edition.id],
  );
  let sponsored: ListingRow | null = null;
  if (edition.sponsored_article_id) {
    sponsored = await firstRow<ListingRow>(
      env.DB,
      `SELECT ${LISTING_COLUMNS}
       FROM articles a LEFT JOIN authors au ON au.id = a.author_id LEFT JOIN categories c ON c.id = a.category_id
       WHERE a.id = ? AND a.status = 'published'`,
      [edition.sponsored_article_id],
    );
  }
  return json({ ...edition, sponsor: sponsorFields(edition), articles: articles.map(toListing), sponsored_article: sponsored ? toListing(sponsored) : null });
}

async function adjacentEditions(env: ApiEnv, slug: string): Promise<Response> {
  if (!isLookupSlug(slug)) return jsonError("Slug inválido", 400);
  const current = await firstRow<{ year: number; month: number }>(env.DB, "SELECT year, month FROM editions WHERE slug = ?", [slug]);
  if (!current) return jsonError("No encontrado", 404);
  const f = pastMonthFilter();
  const prev = await firstRow<{ slug: string; year: number; month: number }>(
    env.DB,
    `SELECT e.slug, e.year, e.month FROM editions e
     WHERE ${f.sql} AND (e.year < ? OR (e.year = ? AND e.month < ?))
     ORDER BY e.year DESC, e.month DESC LIMIT 1`,
    [...f.params, current.year, current.year, current.month],
  );
  const next = await firstRow<{ slug: string; year: number; month: number }>(
    env.DB,
    `SELECT e.slug, e.year, e.month FROM editions e
     WHERE ${f.sql} AND (e.year > ? OR (e.year = ? AND e.month > ?))
     ORDER BY e.year ASC, e.month ASC LIMIT 1`,
    [...f.params, current.year, current.year, current.month],
  );
  return json({ prev: prev ?? null, next: next ?? null });
}

async function articleSponsorship(env: ApiEnv, slug: string): Promise<Response> {
  if (!isLookupSlug(slug)) return jsonError("Slug inválido", 400);
  const f = pastMonthFilter();
  const row = await firstRow<Record<string, unknown>>(
    env.DB,
    `SELECT e.slug AS edition_slug, e.year AS edition_year, e.month AS edition_month, e.edition_number,
            s.name AS sponsor_name, s.logo_url AS sponsor_logo
     FROM editions e
     JOIN articles a ON a.id = e.sponsored_article_id AND a.slug = ? AND a.status = 'published'
     LEFT JOIN sponsors s ON s.id = e.sponsor_id
     WHERE ${f.sql}
     ORDER BY e.year DESC, e.month DESC LIMIT 1`,
    [slug, ...f.params],
  );
  return json({ sponsorship: row });
}

async function route(segments: string[], url: URL, env: ApiEnv): Promise<Response> {
  const [resource, slug, sub] = segments;
  if (segments.length === 1) {
    if (resource === "articles") return listArticles(env);
    if (resource === "search") return searchArticles(env, url);
    if (resource === "site-settings") return getSiteSettings(env);
    if (resource === "editions") return listEditions(env);
  }
  if (segments.length === 2) {
    if (resource === "articles") return getArticle(env, slug);
    if (resource === "editions") return getEdition(env, slug);
  }
  if (segments.length === 3) {
    if (resource === "articles" && sub === "sponsorship") return articleSponsorship(env, slug);
    if (resource === "editions" && sub === "adjacent") return adjacentEditions(env, slug);
  }
  return jsonError("No encontrado", 404);
}

// Un cambio en el admin tarda como máximo unos 2 minutos en verse en público.
const PUBLIC_CACHE = "public, max-age=30, s-maxage=90";

export const onRequest: PagesFunction<ApiEnv> = async ({ request, env, params, waitUntil }) => {
  if (request.method !== "GET") return methodNotAllowed(["GET"]);

  const segments = (Array.isArray(params.path) ? params.path : [params.path]).filter(Boolean).map((s) => decodeSegment(s as string));
  const url = new URL(request.url);
  const cache = (caches as unknown as { default: Cache }).default;
  const cacheKey = new Request(url.toString());

  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const response = await route(segments, url, env);
    if (response.status !== 200) return response;
    response.headers.set("Cache-Control", PUBLIC_CACHE);
    waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (error) {
    // No exponer detalles internos de D1 al cliente público.
    console.error("[api/v1]", error);
    return jsonError("Error interno", 500);
  }
};
