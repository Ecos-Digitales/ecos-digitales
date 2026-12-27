// Synthetic D1 in memory; this characterizes LIKE, not production search.
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
const mf = new Miniflare({ ...convertV4MiniflareOptions({
  modules: true,
  script: 'export default { fetch() { return new Response("test"); } }',
  compatibilityDate: '2025-01-01',
  d1Databases: { DB: '00000000-0000-0000-0000-000000000000' },
}) });
try {
  const db = await mf.getD1Database('DB');
  const cases = [
    ['M\u00c9XICO', '%\u00e9x%'],
    ['NI\u00d1O', '%\u00f1o%'],
    ['\u0130', '%i%'],
    ['Stra\u00dfe', '%STRASSE%'],
  ];
  const like = async (a, b) => (await db.prepare('SELECT ? LIKE ? AS matched').bind(a, b).first()).matched;
  const native = [];
  const lower = [];
  for (const [a, b] of cases) {
    native.push(await like(a, b));
    lower.push(await like(a.toLowerCase(), b.toLowerCase()));
  }
  assert.deepEqual(native, [0, 0, 0, 0]);
  assert.deepEqual(lower, [1, 1, 1, 0]);
  assert.equal(await like('\u0130'.toLowerCase(), '_'), 0);
  console.log('D1 local LIKE characterization passed');
} finally {
  await mf.dispose();
}
