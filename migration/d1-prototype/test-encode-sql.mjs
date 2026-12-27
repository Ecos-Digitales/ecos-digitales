import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { contentColumns } from './normalize-content.mjs';
const ts=['authors','categories','articles','sponsors','editions','edition_articles','related_articles','redirects','site_settings','tags'];
const id='00000000-0000-0000-0000-000000000001', name="Ñ '); DROP TABLE articles;--\n🌱";
const row=Object.fromEntries(contentColumns('categories').map(k=>[k,null]));
Object.assign(row,{id,name,slug:'synthetic',is_active:true,parent_id:id});
const input=[{table:'categories',row},...ts.map(t=>({count:t,n:t==='categories'?1:0}))].map(JSON.stringify).join('\n')+'\n';
const encode=s=>spawnSync(process.execPath,['migration/d1-prototype/encode-snapshot-sql.mjs'],{input:s,encoding:'utf8'});
const sql=encode(input); assert.equal(sql.status,0); assert.ok(!sql.stdout.includes(name));
const bad=encode(input+'{bad\n'); assert.equal(bad.status,1); assert.equal(bad.stdout,'');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default { fetch(){ return new Response("ok") } }',compatibilityDate:'2025-01-01',d1Databases:{DB:'00000000-0000-0000-0000-000000000000'}}));
try {
  const db=await mf.getD1Database('DB'), schema=(await readFile(new URL('./content.sql',import.meta.url),'utf8')).replace(/--.*$/gm,'');
  for(const s of schema.split(';').map(x=>x.trim()).filter(Boolean)) await db.prepare(s).run();
  await db.batch(sql.stdout.split(';').map(x=>x.trim()).filter(Boolean).map(s=>db.prepare(s)));
  const result=await db.prepare('SELECT name, parent_id, is_active FROM categories WHERE id=?').bind(id).first();
  assert.deepEqual(result,{name,parent_id:id,is_active:1});
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM articles').first()).n,0);
  console.log('Synthetic SQL encoding and D1 local round-trip OK');
} finally { await mf.dispose(); }
