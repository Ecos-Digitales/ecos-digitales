// Synthetic local preview only. These guards are not a complete production schema.
import type { Article, ArticleListing } from "@/hooks/useArticles";
export type LocalArticle = Omit<Article, "article_tags" | "published_at"> & { article_tags: string | null; published_at: string | null };
type Row = Record<string, unknown>;
const canonicalNaive = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/;
function common(value: unknown, allowNullDate = false): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid local listing");
  const row = value as Row;
  for (const key of ["id", "slug", "title", "author_name", "category_name"]) {
    if (typeof row[key] !== "string") throw new Error("Invalid local listing");
  }
  // Prevent date-only text from being interpreted as UTC by new Date().
  if (!(allowNullDate && row.published_at === null) && (typeof row.published_at !== "string" || !canonicalNaive.test(row.published_at))) throw new Error("Unresolved local timestamp");
  return row;
}
function listing(value: unknown): ArticleListing {
  return common(value) as unknown as ArticleListing;
}
async function request(path: string, fetcher: typeof fetch) {
  return fetcher(`/_d1${path}`, { credentials: "omit", headers: { Accept: "application/json" } });
}
export async function fetchLocalArticle(slug: string, fetcher: typeof fetch = fetch): Promise<LocalArticle | null> {
  const response = await request(`/api/articles/${encodeURIComponent(slug)}`, fetcher);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Local D1 article request failed");
  const value: unknown = await response.json();
  const row = common(value, true);
  if (row.status !== "published" || typeof row.content !== "string") throw new Error("Invalid local article");
  // Preserve the source varchar as-is; do not infer a list grammar.
  if (row.article_tags !== null && typeof row.article_tags !== "string") throw new Error("Invalid article_tags");
  return row as unknown as LocalArticle;
}
export async function fetchLocalRelated(category: string, slug: string, fetcher: typeof fetch = fetch): Promise<ArticleListing[]> {
  const params = new URLSearchParams({ category, exclude: slug, limit: "11" });
  const response = await request(`/api/related?${params}`, fetcher);
  if (!response.ok) throw new Error("Local D1 related request failed");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object" || !Array.isArray((value as Row).items)) throw new Error("Invalid local D1 response");
  return ((value as Row).items as unknown[]).map(listing);
}

export async function fetchLocalPage(category: string | null, cursor: string | null, limit: number, fetcher: typeof fetch = fetch): Promise<{ items: ArticleListing[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (category) params.set('category', category);
  if (cursor) params.set('cursor', cursor);
  const response = await request(`/api/articles?${params}`, fetcher);
  if (!response.ok) throw new Error('Local D1 page request failed');
  const value: unknown = await response.json();
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid local D1 page');
  const row = value as Row;
  if (!Array.isArray(row.items) || !(row.nextCursor === null || (typeof row.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,4096}$/.test(row.nextCursor)))) throw new Error('Invalid local D1 page');
  return { items: row.items.map(listing), nextCursor: row.nextCursor as string | null };
}
// Synthetic preview only; not a production security boundary.
export type LocalSponsorship = {
  edition_slug: string; edition_year: number; edition_month: number; edition_number: number | null;
  sponsor_name: string | null; sponsor_logo: string | null;
};
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const nullableInteger = (v: unknown): v is number | null => v === null || integer(v);
const nullableString = (v: unknown): v is string | null => v === null || typeof v === 'string';
export async function fetchLocalSponsorship(slug: string, fetcher: typeof fetch = fetch): Promise<LocalSponsorship | null> {
  const response = await request(`/api/sponsorship/${encodeURIComponent(slug)}`, fetcher);
  if (!response.ok) throw new Error('Local sponsorship request failed');
  const value: unknown = await response.json();
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('sponsorship' in value)) throw new Error('Invalid local sponsorship');
  const item = (value as Row).sponsorship;
  if (item === null) return null;
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid local sponsorship');
  const r = item as Row;
  if (typeof r.edition_slug !== 'string' || !r.edition_slug || !integer(r.edition_year) || !integer(r.edition_month) || r.edition_month < 1 || r.edition_month > 12 || !nullableInteger(r.edition_number) || !nullableString(r.sponsor_name) || !nullableString(r.sponsor_logo)) throw new Error('Invalid local sponsorship');
  return { edition_slug: r.edition_slug, edition_year: r.edition_year, edition_month: r.edition_month, edition_number: r.edition_number, sponsor_name: r.sponsor_name, sponsor_logo: r.sponsor_logo };
}
