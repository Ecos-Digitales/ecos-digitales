// Cloudflare Pages Function: sitemap.xml dinámico.
// Genera el sitemap a partir de la base D1 en cada request, con caché
// de 1h en CDN. Reemplaza al sitemap estático que se hacía obsoleto rápido
// (los lastmod quedaban congelados y los nuevos artículos no aparecían).
//
// URLs incluidas:
//   - / (home)
//   - /noticias (índice)
//   - /ediciones (índice de ediciones del mes)
//   - /buscar
//   - /toolbox (índice)
//   - /toolbox/<slug> (cada herramienta)
//   - /noticias/<slug> (cada artículo publicado)
//   - /ediciones/<slug> (cada edición publicada)

interface Env {
  DB?: D1Database;
}

const SITE = "https://ecosdigitales.com";

interface SupaArticle {
  slug: string;
  updated_at: string | null;
  published_at: string | null;
}
interface SupaEdition {
  slug: string;
  updated_at: string | null;
}
interface SupaTool {
  slug: string;
  updated_at: string | null;
}

interface UrlEntry {
  loc: string;
  lastmod: string;
  changefreq?: string;
  priority?: string;
}

const xmlEscape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const safeUrl = (path: string): string => {
  // encodeURI no toca `:/`, pero codifica espacios y caracteres no ASCII en
  // slugs legacy (algunos slugs antiguos tienen espacios o tildes mal escapadas).
  return xmlEscape(encodeURI(`${SITE}${path}`));
};

const isoDate = (s: string | null | undefined, fallback: string): string => {
  if (!s) return fallback;
  // Devolvemos solo YYYY-MM-DD para sitemap (W3C-allowed simplest form).
  const d = s.length >= 10 ? s.slice(0, 10) : fallback;
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : fallback;
};

function buildXml(urls: UrlEntry[]): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  for (const u of urls) {
    lines.push("  <url>");
    lines.push(`    <loc>${u.loc}</loc>`);
    lines.push(`    <lastmod>${u.lastmod}</lastmod>`);
    if (u.changefreq) lines.push(`    <changefreq>${u.changefreq}</changefreq>`);
    if (u.priority) lines.push(`    <priority>${u.priority}</priority>`);
    lines.push("  </url>");
  }
  lines.push("</urlset>");
  return lines.join("\n");
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const today = new Date().toISOString().slice(0, 10);
  const urls: UrlEntry[] = [];

  // Páginas estáticas de alta prioridad
  urls.push({ loc: safeUrl("/"), lastmod: today, changefreq: "daily", priority: "1.0" });
  urls.push({ loc: safeUrl("/noticias"), lastmod: today, changefreq: "daily", priority: "0.9" });
  urls.push({ loc: safeUrl("/ediciones"), lastmod: today, changefreq: "weekly", priority: "0.9" });
  urls.push({ loc: safeUrl("/toolbox"), lastmod: today, changefreq: "weekly", priority: "0.7" });
  urls.push({ loc: safeUrl("/buscar"), lastmod: today, changefreq: "monthly", priority: "0.4" });
  urls.push({ loc: safeUrl("/prensa"), lastmod: today, changefreq: "monthly", priority: "0.6" });
  urls.push({ loc: safeUrl("/sobre-nosotros"), lastmod: today, changefreq: "monthly", priority: "0.6" });

  // Si no hay binding D1, devolvemos el sitemap mínimo en vez de error.
  if (!env.DB) {
    const xml = buildXml(urls);
    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "X-Sitemap-Source": "static-fallback",
      },
    });
  }

  try {
    // Las herramientas no tienen tabla en D1; el bloque de toolbox queda vacío.
    const db = env.DB;
    const [articlesResult, editionsResult] = await Promise.all([
      db
        .prepare(
          "SELECT slug, updated_at, published_at FROM articles WHERE status = 'published' AND published_at IS NOT NULL ORDER BY published_at DESC",
        )
        .all<SupaArticle>(),
      db
        .prepare("SELECT slug, updated_at FROM editions WHERE is_published = 1 ORDER BY year DESC, month DESC")
        .all<SupaEdition>(),
    ]);
    const articles = (articlesResult.results ?? []) as SupaArticle[];
    const editions = (editionsResult.results ?? []) as SupaEdition[];
    const tools: SupaTool[] = [];

    // Ediciones (priority alta, cambian poco después de publicadas)
    for (const e of editions) {
      urls.push({
        loc: safeUrl(`/ediciones/${e.slug}`),
        lastmod: isoDate(e.updated_at, today),
        changefreq: "monthly",
        priority: "0.8",
      });
    }

    // Toolbox individual (si hay)
    for (const t of tools) {
      urls.push({
        loc: safeUrl(`/toolbox/${t.slug}`),
        lastmod: isoDate(t.updated_at, today),
        changefreq: "monthly",
        priority: "0.6",
      });
    }

    // Artículos individuales
    for (const a of articles) {
      const lastmod = isoDate(a.updated_at, isoDate(a.published_at, today));
      urls.push({
        loc: safeUrl(`/noticias/${a.slug}`),
        lastmod,
        changefreq: "weekly",
        priority: "0.7",
      });
    }
  } catch (err) {
    // Loggear pero seguir con lo que tengamos. Mejor un sitemap parcial que un 500.
    console.error("sitemap.xml.ts error:", err);
  }

  const xml = buildXml(urls);
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // CDN cache 1h, browser cache 5min — los buscadores usan If-Modified-Since.
      "Cache-Control": "public, max-age=300, s-maxage=3600",
      "X-Sitemap-URL-Count": String(urls.length),
    },
  });
};
