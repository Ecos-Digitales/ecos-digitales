// Synthetic-only local D1 integration test. Never use a remote database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { mapListing, mapArticle } from './public-mapping.mjs';
import { handlePublicRequest } from './public-api.mjs';
const root = new URL('.', import.meta.url);
const state = process.env.TEST_D1_DIR;
if (!state || !state.includes('ecos-d1-test.')) throw new Error('Use a fresh synthetic test directory');
const mf = new Miniflare({
  ...convertV4MiniflareOptions({
    modules: true,
    script: "export default { fetch() { return new Response('test'); } }",
    compatibilityDate: '2025-01-01',
    d1Databases: { DB: '00000000-0000-0000-0000-000000000000' },
  }),
  resourcePersistencePath: join(state, 'v3'),
});
try {
  const db = await mf.getD1Database('DB');
  const sql = name => readFileSync(new URL(name, root), 'utf8');
  await db.batch([
    db.prepare("INSERT INTO authors(id,name,slug,email,auth_uid) VALUES(?,?,?,?,?)").bind('a','Autora','autora','private@example.test','private-id'),
    db.prepare("INSERT INTO categories(id,name,slug) VALUES(?,?,?)").bind('c','Cultura','cultura'),
  ]);
  const insert = db.prepare("INSERT INTO articles(id,slug,title,content,author_id,category_id,status,published_at,is_pinned,pinned_order) VALUES(?,?,?,?,?,?,?,?,?,?)");
  const rows = [
    ['n','null-pin','published','2026-01-01',null,null],
    ['p1','pin-1','published','2026-01-01',1,1],
    ['p2','pin-2','published','2026-01-02',1,2],
    ['pn','pin-null','published','2026-01-03',1,null],
    ['u','normal','published','2026-01-04',0,null],
    ['d','draft','draft','2026-01-05',1,0],
    ['s','scheduled','scheduled','2026-01-06',1,0],
    ['t','no-date','published',null,1,0],
  ];
  await db.batch(rows.map(([id,slug,status,date,pin,order]) => insert.bind(id,slug,'Titulo','Cuerpo','a','c',status,date,pin,order)));
  const list = (await db.prepare(sql('list-articles.sql')).all()).results;
  assert.deepEqual(list.map(r => r.id), ['n','p1','p2','pn','u']);
  assert.equal(list[0].author_name, 'Autora');
  assert.equal(list[0].category_name, 'Cultura');
  assert.ok(!('email' in list[0]) && !('auth_uid' in list[0]));
  const mapped = list.map(mapListing);
  assert.equal(mapped[0].is_pinned, null);
  assert.equal(mapped[1].is_pinned, true);
  assert.equal(mapped[4].is_pinned, false);
  assert.throws(() => mapListing({ ...list[0], is_pinned: 2 }));
  const detail = db.prepare(sql('article-by-slug.sql'));
  const article = mapArticle({ ...(await detail.bind('normal').first()), email: 'private', auth_uid: 'private' });
  assert.equal(article.title, 'Titulo');
  assert.equal(article.is_pinned, false);
  assert.equal(article.is_featured, false);
  assert.equal(article.is_trending, false);
  assert.ok(!('email' in article) && !('auth_uid' in article));
  assert.equal(await detail.bind('draft').first(), null);
  assert.equal(await detail.bind("' OR 1=1 --").first(), null);
  assert.notEqual(await detail.bind('no-date').first(), null);
  await db.prepare("INSERT INTO articles(id,slug,title,content,status,published_at) VALUES(?,?,?,?,?,?)").bind('orphan','orphan','x','x','published','2026-01-01').run();
  const fallback = await detail.bind('orphan').first();
  assert.equal(fallback.author_name, 'Redacción');
  assert.equal(fallback.category_name, 'General');
  await assert.rejects(db.prepare("INSERT INTO articles(id,slug,title,content,author_id) VALUES(?,?,?,?,?)").bind('bad','bad','x','x','missing').run());
  await db.batch(['p1a', 'p1b'].map(id => insert.bind(id,id,'Título','Cuerpo','a','c','published','2026-01-01',1,1)));
  await db.batch([
    insert.bind('n1','n1','x','x','a','c','published','2026-01-02',null,0),
    insert.bind('p1new','p1new','x','x','a','c','published','2026-01-02',1,1),
    insert.bind('p1old','p1old','x','x','a','c','published','2025-12-31',1,1),
    insert.bind('uminus','uminus','x','x','a','c','published','2026-01-03',0,-1),
  ]);
  // Category/related queries: synthetic fixtures only.
await db.prepare("INSERT INTO categories(id,name,slug) VALUES (?,?,?)").bind('hidden','Oculta','oculta').run();
await db.batch([
  insert.bind('hidden-draft','hidden-draft','x','x','a','hidden','draft','2026-01-01',0,0),
  insert.bind('hidden-undated','hidden-undated','x','x','a','hidden','published',null,0,0),
]);
const categories = await db.prepare(sql('list-categories.sql')).all();
assert.deepEqual(categories.results.map(r => r.name), ['Cultura','General']);
const related = db.prepare(sql('related-by-category.sql'));
const culture = await related.bind('Cultura','pin-1',3).all();
assert.deepEqual(culture.results.map(r => r.id), ['n1','n','p1new']);
assert.ok(culture.results.every(r => !('email' in r) && !('auth_uid' in r)));
const general = await related.bind('General','not-used',11).all();
assert.deepEqual(general.results.map(r => r.id), ['orphan']);
assert.deepEqual((await related.bind("Cultura' OR 1=1--",'not-used',11).all()).results, []);
const queries = { page: sql('list-articles-page.sql'), next: ['same','older','order','null','pin'].map(n => sql('list-next-' + n + '.sql')), detail: sql('article-by-slug.sql'), categories: sql('list-categories.sql'), related: sql('related-by-category.sql') };
  const request = (path, method = 'GET') => new Request('http://localhost' + path, { method });
  const catResponse = await handlePublicRequest(request('/api/categories'), db, queries);
assert.equal(catResponse.status, 200);
assert.deepEqual((await catResponse.json()).items, ['Cultura','General']);
assert.equal((await handlePublicRequest(request('/api/categories?x=1'), db, queries)).status, 400);
const relResponse = await handlePublicRequest(request('/api/related?category=Cultura&exclude=pin-1&limit=3'), db, queries);
assert.equal(relResponse.status, 200);
const relItems = (await relResponse.json()).items;
assert.deepEqual(relItems.map(r => r.id), ['n1','n','p1new']);
assert.ok(relItems.every(r => !('email' in r) && !('auth_uid' in r)));
for (const path of ['/api/related', '/api/related?category=Cultura&exclude=x&limit=0', '/api/related?category=Cultura&exclude=x&limit=21', '/api/related?category=Cultura&category=General&exclude=x', '/api/related?category=Cultura&exclude=x&extra=y']) {
  assert.equal((await handlePublicRequest(request(path), db, queries)).status, 400);
}
assert.equal((await handlePublicRequest(request('/api/related?category=Cultura&exclude=x','POST'), db, queries)).status, 405);
const hostile = await handlePublicRequest(request('/api/related?category=' + encodeURIComponent("Cultura' OR 1=1--") + '&exclude=x'), db, queries);
assert.deepEqual((await hostile.json()).items, []);
const plan = await db.prepare('EXPLAIN QUERY PLAN ' + queries.page).bind(1,1,0,1,'2026-01-01','id',3).all();
  assert.ok(plan.results.some(r => r.detail.includes('articles_page_order')));
  assert.ok(!plan.results.some(r => r.detail.includes('TEMP B-TREE FOR ORDER BY')));
  const ids = [];
  let cursor = null, pages = 0;
  do {
    const path = '/api/articles?limit=2' + (cursor ? '&cursor=' + cursor : '');
    const res = await handlePublicRequest(request(path), db, queries);
    assert.equal(res.status, 200);
    const result = await res.json();
    assert.ok(result.items.length <= 2);
    for (const item of result.items) {
      ids.push(item.id);
      assert.ok(!('email' in item) && !('auth_uid' in item));
    }
    cursor = result.nextCursor;
    assert.ok(++pages < 10);
  } while (cursor);
  assert.deepEqual(ids, ['n1','n','p1new','p1','p1a','p1b','p1old','p2','pn','uminus','orphan','u']);
  for (const q of ['limit=0','limit=101','limit=-1','limit=1.1','limit=1&limit=2','cursor=','cursor=invalid','other=x']) {
    assert.equal((await handlePublicRequest(request('/api/articles?' + q), db, queries)).status, 400);
  }
  assert.equal((await handlePublicRequest(request('/api/articles/normal'), db, queries)).status, 200);
  assert.equal((await handlePublicRequest(request('/api/articles/draft'), db, queries)).status, 404);
  assert.equal((await handlePublicRequest(request('/api/articles/' + encodeURIComponent("' OR 1=1 --")), db, queries)).status, 404);
  assert.equal((await handlePublicRequest(request('/api/articles/%ZZ'), db, queries)).status, 400);
  assert.equal((await handlePublicRequest(request('/api/articles', 'POST'), db, queries)).status, 405);
  const broken = { prepare() { throw new Error('secret'); } };
  const failure = await handlePublicRequest(request('/api/articles'), broken, queries);
  assert.equal(failure.status, 500);
  assert.ok(!(await failure.text()).includes('secret'));
  await db.prepare("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<3330) INSERT INTO articles(id,slug,title,content,status,published_at,is_pinned,pinned_order) SELECT printf('bulk%04d',x),printf('bulk%04d',x),'x','x','published','2026-01-01',0,NULL FROM n").run();
  const early = await db.prepare(queries.page).bind(0,0,0,0,'','',51).all();
  const filteredSql = queries.page.replace('ORDER BY', "AND COALESCE(c.name, 'General') = ?8\nORDER BY");
const none = await db.prepare(filteredSql).bind(0,0,0,0,'','',51,'No existe').all();
assert.equal(none.results.length, 0);
console.log('D1 local rows_read filtro ausente:', none.meta.rows_read);
await db.prepare("CREATE INDEX bench_category_order ON articles(category_id, status, (CASE WHEN is_pinned IS NULL THEN 0 WHEN is_pinned = 1 THEN 1 ELSE 2 END), (pinned_order IS NULL), COALESCE(pinned_order, 0), published_at DESC, id)").run();
await db.prepare("CREATE INDEX bench_category_name ON categories(name)").run();
const byId = queries.page.replace('ORDER BY', "AND a.category_id IN (SELECT id FROM categories WHERE name = ?8)\nORDER BY");
const missingById = await db.prepare(byId).bind(0,0,0,0,'','',51,'No existe').all();
assert.equal(missingById.results.length, 0);
console.log('D1 local rows_read por id ausente:', missingById.meta.rows_read);
const generalSql = queries.page.replace('ORDER BY', "AND (a.category_id IS NULL OR a.category_id IN (SELECT id FROM categories WHERE name = ?8))\nORDER BY");
const generalNew = await db.prepare(generalSql).bind(0,0,0,0,'','',51,'General').all();
const generalOld = await db.prepare(filteredSql).bind(0,0,0,0,'','',51,'General').all();
assert.deepEqual(generalNew.results.map(r=>r.id), generalOld.results.map(r=>r.id));
console.log('D1 local rows_read General actual/por id:', generalOld.meta.rows_read, generalNew.meta.rows_read);
const forced = byId.replace('FROM articles AS a', 'FROM articles AS a INDEXED BY bench_category_order');
const forcedMissing = await db.prepare(forced).bind(0,0,0,0,'','',51,'No existe').all();
assert.equal(forcedMissing.results.length, 0);
console.log('D1 local rows_read por id forzado:', forcedMissing.meta.rows_read);
const late = await db.prepare(queries.page).bind(1,2,1,0,'2026-01-01','bulk3000',51).all();
  assert.equal(late.results.length, 51);
  console.log('D1 local rows_read early/late:', early.meta.rows_read, late.meta.rows_read);
  const union = await db.prepare(sql('benchmark-union.sql')).bind(2,1,0,'2026-01-01','bulk3000',51).all();
  assert.deepEqual(union.results.map(r => r.id), late.results.map(r => r.id));
  console.log('D1 local rows_read union:', union.meta.rows_read);
  const parts = [], names = ['same','older','order','null','pin'];
  let reads = 0;
  for (const name of names) {
    const q = sql('list-next-' + name + '.sql');
    const args = [2,1,0,'2026-01-01','bulk3000',51-parts.length];
    const result = await db.prepare(q).bind(...args).all();
    parts.push(...result.results);
    reads += result.meta.rows_read;
    if (parts.length === 51) break;
  }
  assert.deepEqual(parts.map(r => r.id), late.results.map(r => r.id));
  console.log('D1 local rows_read split:', reads);
  const batched = await db.batch(queries.next.map(q => db.prepare(q).bind(2,1,0,'2026-01-01','bulk3000',51)));
  assert.deepEqual(batched.flatMap(r => r.results).slice(0,51).map(r => r.id), late.results.map(r => r.id));
  console.log('D1 local rows_read batch:', batched.reduce((sum,r) => sum + r.meta.rows_read, 0));



  // Synthetic sponsorship query only; never use production data here.
  await db.prepare('INSERT INTO sponsors(id,name,slug,logo_url) VALUES(?,?,?,?)').bind('s','Marca','marca','https://example.invalid/logo').run();
  const edition = db.prepare('INSERT INTO editions(id,slug,year,month,edition_number,title,hero_description,sponsor_id,sponsored_article_id,is_published) VALUES(?,?,?,?,?,?,?,?,?,?)');
  await db.batch([
    edition.bind('e0','old',2023,1,1,'Old','Synthetic',null,'u',1),
    edition.bind('e1','latest',2024,2,2,'Latest','Synthetic','s','u',1),
    edition.bind('e2','unpublished',2025,3,3,'Draft','Synthetic','s','u',0),
    edition.bind('e3','hidden-article',2026,4,4,'Hidden','Synthetic','s','d',1),
    edition.bind('e4','no-sponsor',2027,5,5,'No sponsor','Synthetic',null,'p1',1),
  ]);
  const sponsorQuery = sql('sponsorship-by-slug.sql');
  const sponsorship = await db.prepare(sponsorQuery).bind('normal').first();
  assert.deepEqual(sponsorship, { edition_slug:'latest', edition_year:2024, edition_month:2, edition_number:2, sponsor_name:'Marca', sponsor_logo:'https://example.invalid/logo' });
  const noSponsor = await db.prepare(sponsorQuery).bind('pin-1').first();
  assert.equal(noSponsor.sponsor_name, null);
  assert.equal(noSponsor.sponsor_logo, null);
  assert.equal(await db.prepare(sponsorQuery).bind('draft').first(), null);
  assert.equal(await db.prepare(sponsorQuery).bind("' OR 1=1 --").first(), null);
  assert.equal(await db.prepare(sponsorQuery).bind('missing').first(), null);
  await db.prepare('UPDATE sponsors SET is_active=0 WHERE id=?').bind('s').run();
  const inactiveSponsor = await db.prepare(sponsorQuery).bind('normal').first();
  assert.equal(inactiveSponsor.edition_slug, 'latest');
  assert.equal(inactiveSponsor.sponsor_name, null);
  assert.equal(inactiveSponsor.sponsor_logo, null);
  console.log('D1 local: synthetic sponsorship query passed');
  console.log('D1 local: synthetic list, detail, parameter binding and FK checks passed');
} finally {
  await mf.dispose();
}
