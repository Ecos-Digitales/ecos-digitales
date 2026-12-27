import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { canonicalUtcTimestamp as canonical } from './utc-time.mjs';
const mf = new Miniflare({ ...convertV4MiniflareOptions({
  modules: true,
  script: "export default { fetch() { return new Response('test'); } }",
  compatibilityDate: '2025-01-01',
  d1Databases: { DB: '00000000-0000-0000-0000-000000000000' },
}) });
try {
  const db = await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE t (id TEXT PRIMARY KEY, instant TEXT NOT NULL)').run();
  const rows = [['a', '2024-03-10 09:59:59.123456+00'], ['b', '2024-03-10 10:00:00+00'], ['c', '2023-12-31 10:00:00.000001+00'], ['d', '2024-03-10 10:00:00.000001+00']];
  await db.batch(rows.map(([id, instant]) => db.prepare('INSERT INTO t VALUES (?, ?)').bind(id, canonical(instant))));
  const result = await db.prepare('SELECT id FROM t ORDER BY instant ASC, id ASC').all();
  assert.deepEqual(result.results.map(row => row.id), ['c', 'a', 'b', 'd']);
  console.log('D1 local: UTC ordering OK');
} finally {
  await mf.dispose();
}
