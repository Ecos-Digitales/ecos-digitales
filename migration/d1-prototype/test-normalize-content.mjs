import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeContentRow as normalize } from './normalize-content.mjs';
const id = '00000000-0000-0000-0000-000000000001';
const category = () => ({ id, name: 'Tecnología', slug: 'tecnologia', description: null, parent_id: null, display_order: 0, is_active: false, created_at: '2024-02-29 03:04:05.12', updated_at: null });
const article = () => ({
  id, legacy_id: null, slug: 'demo', title: 'Título', subtitle: null, content: 'Texto', excerpt: null,
  author_id: null, category_id: id, featured_image_url: null, featured_image_alt: null,
  video_platform: null, video_code: null, video_embed_url: null, published_at: '2024-01-01 00:00:00.000001', updated_at: null, created_at: null,
  status: 'published', views: 0, likes: null, clicks: null, reading_time_minutes: null, meta_title: null, meta_description: null,
  meta_keywords: null, og_image_url: null, is_featured: true, is_trending: false, article_tags: 'a,b', source: null,
  is_pinned: null, pinned_order: null, link_source: null, published_to_socials: true, socials_published_at: '2024-03-10 10:00:00+00',
});
test('preserves explicit content and converts typed values without defaults', () => {
  const input = Object.freeze(category());
  const out = normalize('categories', input);
  assert.equal(out.id, id);
  assert.equal(out.description, null);
  assert.equal(out.is_active, 0);
  assert.equal(out.created_at, '2024-02-29T03:04:05.120000');
  assert.equal(input.created_at, '2024-02-29 03:04:05.12');
  const a = normalize('articles', article());
  assert.equal(a.article_tags, 'a,b');
  assert.equal(a.is_featured, 1);
  assert.equal(a.is_trending, 0);
  assert.equal(a.is_pinned, null);
  assert.equal(a.published_at, '2024-01-01T00:00:00.000001');
  assert.equal(a.socials_published_at, '2024-03-10T10:00:00.000000Z');
});
test('fails closed on missing or unexpected fields and unsupported tables', () => {
  const missing = category(); delete missing.description;
  assert.throws(() => normalize('categories', missing));
  assert.throws(() => normalize('articles', { ...article(), search_vector: 'unhandled' }));
  assert.throws(() => normalize('__proto__', {}));
  assert.throws(() => normalize('authors', {}));
  assert.throws(() => normalize('categories', { ...category(), id: null }));
});
test('rejects coercion and ambiguous or invalid data', () => {
  for (const patch of [{ is_active: 1 }, { display_order: Number.MAX_SAFE_INTEGER + 1 }, { id: 'BAD' }, { created_at: '2024-02-30 00:00:00' }, { name: undefined }]) {
    assert.throws(() => normalize('categories', { ...category(), ...patch }));
  }
  assert.throws(() => normalize('articles', { ...article(), socials_published_at: '2024-03-10 03:00:00-07' }));
  assert.throws(() => normalize('articles', { ...article(), published_at: '2024-01-01T00:00:00Z' }));
});
test('normalizes remaining synthetic content tables and rejects ambiguity', () => {
  const utc = '2024-02-29 03:04:05+00';
  const naive = '2024-02-29 03:04:05';
  const fixtures = {
    authors: { id, name: 'A', slug: 'a', email: null, twitter_handle: null, bio: null, avatar_url: null, role: null, auth_uid: null, is_active: true, created_at: naive, updated_at: null },
    sponsors: { id, name: 'S', slug: 's', logo_url: 'logo', tagline: null, website_url: null, is_active: false, created_at: utc, updated_at: utc },
    editions: { id, slug: 'e', title: null, hero_description: 'H', cover_image_url: null, meta_title: null, meta_description: null, sponsor_id: null, sponsored_article_id: null, year: 2024, month: 2, edition_number: null, is_published: true, published_at: null, created_at: utc, updated_at: utc },
    edition_articles: { id, edition_id: id, article_id: id, position: 1, created_at: utc },
    related_articles: { article_id: id, related_article_id: id, relevance_score: 0.75, created_at: naive },
    redirects: { id, from_path: '/a', to_path: '/b', redirect_type: 301, hit_count: null, is_active: false, created_at: null },
    site_settings: { id: true, is_video_active: false, is_banner_active: true, featured_video_url: null, featured_video_title: null, featured_video_description: null, banner_image_url: null, banner_link_url: null, banner_alt_text: null, updated_at: utc, created_at: utc },
    tags: { id, name: 'T', slug: 't', created_at: naive },
  };
  for (const [table, row] of Object.entries(fixtures)) {
    const out = normalize(table, row);
    assert.deepEqual(Object.keys(out).sort(), Object.keys(row).sort());
    assert.throws(() => normalize(table, { ...row, extra: 'x' }));
    const missing = { ...row }; delete missing[Object.keys(row)[0]];
    assert.throws(() => normalize(table, missing));
  }
  assert.equal(normalize('site_settings', fixtures.site_settings).id, 1);
  assert.equal(normalize('sponsors', fixtures.sponsors).is_active, 0);
  assert.equal(normalize('related_articles', fixtures.related_articles).relevance_score, 0.75);
  assert.throws(() => normalize('related_articles', { ...fixtures.related_articles, relevance_score: Infinity }));
  assert.throws(() => normalize('editions', { ...fixtures.editions, created_at: '2024-02-29 03:04:05-06' }));
  assert.throws(() => normalize('tags', { ...fixtures.tags, name: null }));
  assert.throws(() => normalize('newsletter', {}));
});
