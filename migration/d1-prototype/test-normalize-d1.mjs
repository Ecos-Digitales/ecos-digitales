import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { contentColumns, normalizeContentRow } from './normalize-content.mjs';
const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch() { return new Response("test"); } }', compatibilityDate: '2025-01-01', d1Databases: { DB: '00000000-0000-0000-0000-000000000000' } }));
const ids = Array.from({ length: 9 }, (_, i) => `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`);
const civil = '2024-02-29 03:04:05', utc = '2024-02-29 03:04:05+00';
const make = (table, fields) => normalizeContentRow(table, { ...Object.fromEntries(contentColumns(table).map(k => [k, null])), ...fields });
const rows = [
  ['authors', make('authors', { id: ids[0], name: 'Autor', slug: 'autor', is_active: true, created_at: civil })],
  ['categories', make('categories', { id: ids[1], name: 'Categoría', slug: 'categoria', is_active: false })],
  ['articles', make('articles', { id: ids[2], slug: 'uno', title: 'Uno', content: 'Texto', author_id: ids[0], category_id: ids[1], status: 'published', published_at: civil, is_featured: true })],
  ['articles', make('articles', { id: ids[3], slug: 'dos', title: 'Dos', content: 'Texto', status: 'published' })],
  ['sponsors', make('sponsors', { id: ids[4], name: 'S', slug: 's', logo_url: 'logo', is_active: true, created_at: utc, updated_at: utc })],
  ['editions', make('editions', { id: ids[5], slug: 'e', year: 2024, month: 2, hero_description: 'H', sponsor_id: ids[4], sponsored_article_id: ids[2], is_published: true, created_at: utc, updated_at: utc })],
  ['edition_articles', make('edition_articles', { id: ids[6], edition_id: ids[5], article_id: ids[2], position: 1, created_at: utc })],
  ['related_articles', make('related_articles', { article_id: ids[2], related_article_id: ids[3], relevance_score: 0.75, created_at: civil })],
  ['redirects', make('redirects', { id: ids[7], from_path: '/a', to_path: '/b', redirect_type: 301, is_active: true })],
  ['site_settings', make('site_settings', { id: true, is_video_active: false, is_banner_active: true, created_at: utc, updated_at: utc })],
  ['tags', make('tags', { id: ids[8], name: 'T', slug: 't', created_at: civil })],
];
const quote = k => `"${k}"`;
try {
  const db = await mf.getD1Database('DB');
  const sql = (await readFile(new URL('./content.sql', import.meta.url), 'utf8')).replace(/--.*$/gm, '');
  for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
  const insert = ([table, row]) => {
    const keys = Object.keys(row);
    return db.prepare(`INSERT INTO ${quote(table)} (${keys.map(quote).join(',')}) VALUES (${keys.map(() => '?').join(',')})`).bind(...keys.map(k => row[k]));
  };
  const invalid = db.prepare('INSERT INTO edition_articles (id,edition_id,article_id,position,created_at) VALUES (?,?,?,?,?)').bind(ids[8], ids[5], '00000000-0000-0000-0000-000000000099', 2, utc);
  await assert.rejects(db.batch([...rows.map(insert), invalid]));
  for (const table of new Set(rows.map(([table]) => table))) {
    const count = await db.prepare(`SELECT count(*) AS n FROM ${quote(table)}`).first();
    assert.equal(count.n, 0);
  }
  await db.batch(rows.map(insert));
  for (const [table, row] of rows) {
    const keys = Object.keys(row);
    const primary = table === 'related_articles' ? 'article_id' : 'id';
    const result = await db.prepare(`SELECT ${keys.map(quote).join(',')} FROM ${quote(table)} WHERE ${quote(primary)} = ?`).bind(row[primary]).first();
    assert.deepEqual(result, row);
  }
  console.log('Synthetic batch rollback, FK rejection and normalized round-trip: OK');
} finally { await mf.dispose(); }
