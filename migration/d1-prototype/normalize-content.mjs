import { canonicalNaiveTimestamp } from './naive-time.mjs';
import { canonicalUtcTimestamp } from './utc-time.mjs';
// Synthetic prototype only: no I/O and no database connection.
const specs = {
  authors: { text: ["name", "slug", "email", "twitter_handle", "bio", "avatar_url", "role"], uuid: ["id", "auth_uid"], int: [], bool: ["is_active"], real: [], naive: ["created_at", "updated_at"], utc: [], required: ["id", "name", "slug"] },
  sponsors: { text: ["name", "slug", "logo_url", "tagline", "website_url"], uuid: ["id"], int: [], bool: ["is_active"], real: [], naive: [], utc: ["created_at", "updated_at"], required: ["id", "name", "slug", "logo_url", "is_active", "created_at", "updated_at"] },
  editions: { text: ["slug", "title", "hero_description", "cover_image_url", "meta_title", "meta_description"], uuid: ["id", "sponsor_id", "sponsored_article_id"], int: ["year", "month", "edition_number"], bool: ["is_published"], real: [], naive: [], utc: ["published_at", "created_at", "updated_at"], required: ["id", "slug", "year", "month", "hero_description", "is_published", "created_at", "updated_at"] },
  edition_articles: { text: [], uuid: ["id", "edition_id", "article_id"], int: ["position"], bool: [], real: [], naive: [], utc: ["created_at"], required: ["id", "edition_id", "article_id", "position", "created_at"] },
  related_articles: { text: [], uuid: ["article_id", "related_article_id"], int: [], bool: [], real: ["relevance_score"], naive: ["created_at"], utc: [], required: ["article_id", "related_article_id"] },
  redirects: { text: ["from_path", "to_path"], uuid: ["id"], int: ["redirect_type", "hit_count"], bool: ["is_active"], real: [], naive: ["created_at"], utc: [], required: ["id", "from_path", "to_path"] },
  site_settings: { text: ["featured_video_url", "featured_video_title", "featured_video_description", "banner_image_url", "banner_link_url", "banner_alt_text"], uuid: [], int: [], bool: ["id", "is_video_active", "is_banner_active"], real: [], naive: [], utc: ["updated_at", "created_at"], required: ["id", "is_video_active", "is_banner_active", "updated_at", "created_at"] },
  tags: { text: ["name", "slug"], uuid: ["id"], int: [], bool: [], real: [], naive: ["created_at"], utc: [], required: ["id", "name", "slug"] },
  categories: {
    text: ['name', 'slug', 'description'],
    uuid: ['id', 'parent_id'],
    int: ['display_order'],
    bool: ['is_active'],
    naive: ['created_at', 'updated_at'],
    utc: [],
    required: ['id', 'name', 'slug'],
  },
  articles: {
    text: ['slug', 'title', 'subtitle', 'content', 'excerpt', 'featured_image_url', 'featured_image_alt', 'video_platform', 'video_code', 'video_embed_url', 'status', 'meta_title', 'meta_description', 'meta_keywords', 'og_image_url', 'article_tags', 'source', 'link_source'],
    uuid: ['id', 'author_id', 'category_id'],
    int: ['legacy_id', 'views', 'likes', 'clicks', 'reading_time_minutes', 'pinned_order'],
    bool: ['is_featured', 'is_trending', 'is_pinned', 'published_to_socials'],
    naive: ['published_at', 'updated_at', 'created_at'],
    utc: ['socials_published_at'],
    required: ['id', 'slug', 'title', 'content'],
  },
};
const groups = ['text', 'uuid', 'int', 'bool', 'real', 'naive', 'utc'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function contentColumns(table) {
  if (!Object.hasOwn(specs, table)) throw new TypeError('unsupported table');
  return groups.flatMap(type => (specs[table][type] ?? []));
}
export function normalizeContentRow(table, row) {
  if (!Object.hasOwn(specs, table)) throw new TypeError('unsupported table');
  const spec = specs[table];
  if (!row || typeof row !== 'object' || Array.isArray(row) || ![Object.prototype, null].includes(Object.getPrototypeOf(row))) throw new TypeError('expected a plain object');
  const keys = groups.flatMap(type => (spec[type] ?? []));
  if (new Set(keys).size !== keys.length) throw new Error('invalid schema');
  if (Reflect.ownKeys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new TypeError('unexpected or missing columns');
  const out = {};
  for (const type of groups) {
    for (const key of (spec[type] ?? [])) {
      const value = row[key];
      if (value === null) {
        if (spec.required.includes(key)) throw new TypeError(`null ${key}`);
        out[key] = null;
      } else if (type === 'text' && typeof value === 'string') out[key] = value;
      else if (type === 'uuid' && typeof value === 'string' && uuid.test(value)) out[key] = value;
      else if (type === 'int' && Number.isSafeInteger(value)) out[key] = value;
      else if (type === 'bool' && typeof value === 'boolean') out[key] = value ? 1 : 0;
      else if (type === 'real' && typeof value === 'number' && Number.isFinite(value)) out[key] = value;
      else if (type === 'naive') out[key] = canonicalNaiveTimestamp(value);
      else if (type === 'utc') out[key] = canonicalUtcTimestamp(value);
      else throw new TypeError(`invalid ${key}`);
    }
  }
  return out;
}
