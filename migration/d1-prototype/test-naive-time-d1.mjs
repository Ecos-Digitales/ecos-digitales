// Synthetic in-memory D1 only; no credentials, network or real data.
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { canonicalNaiveTimestamp as canonical } from './naive-time.mjs';
const mf = new Miniflare({ ...convertV4MiniflareOptions({
  modules: true,
  script: "export default { fetch() { return new Response('test'); } }",
  compatibilityDate: '2025-01-01',
  d1Databases: { DB: '00000000-0000-0000-0000-000000000000' },
}) });
try {
  const db = await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE t (id TEXT PRIMARY KEY, published TEXT NOT NULL)').run();
  const rows = [
    ['a', '2024-01-01 00:00:00.1'], ['b', '2024-01-01 00:00:00'],
    ['c', '2023-12-31 23:59:59.999999'], ['d', '2024-01-01 00:00:00.000001'],
    ['e', '2024-01-01 00:00:01'], ['f', '2024-01-01T00:00:00.100000'],
  ];
  await db.batch(rows.map(([id, stamp]) => db.prepare('INSERT INTO t VALUES (?, ?)').bind(id, canonical(stamp))));
  const ordered = (await db.prepare('SELECT id, published FROM t ORDER BY published DESC, id ASC').all()).results;
  assert.deepEqual(ordered.map(r => r.id), ['e', 'a', 'f', 'd', 'b', 'c']);
  const page = await db.prepare('SELECT id FROM t WHERE published < ? OR (published = ? AND id > ?) ORDER BY published DESC, id ASC').bind(ordered[1].published, ordered[1].published, ordered[1].id).all();
  assert.deepEqual(page.results.map(r => r.id), ['f', 'd', 'b', 'c']);
  console.log('D1 local: synthetic canonical timestamp ordering and continuation passed');
} finally {
  await mf.dispose();
}
