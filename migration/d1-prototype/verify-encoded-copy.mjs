// Local-only encoder round-trip in memory; never prints source values or SQL.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { contentColumns, normalizeContentRow } from './normalize-content.mjs';
import { sameSourceValue } from './source-equivalence.mjs';
const tables = ['authors','categories','articles','sponsors','editions','edition_articles','related_articles','redirects','site_settings','tags'];
const q = s => `"${s}"`;
let stage = 'input';
const db = new DatabaseSync(':memory:');
try {
  const input = readFileSync(0, 'utf8');
  const rows = [], counts = Object.fromEntries(tables.map(t => [t, 0]));
  for (const line of input.split('\n').filter(Boolean)) {
    const r = JSON.parse(line);
    if (Object.hasOwn(r, 'row')) {
      if (!tables.includes(r.table)) throw new Error('table');
      rows.push([r.table, normalizeContentRow(r.table, r.row), r.row]);
      counts[r.table]++;
    }
  }
  stage = 'encode';
  const result = spawnSync(process.execPath, [new URL('./encode-snapshot-sql.mjs', import.meta.url).pathname], {input, encoding:'utf8', maxBuffer:128*1024*1024});
  if (result.status !== 0 || result.error) throw new Error('encoder');
  stage = 'load';
  db.exec('PRAGMA temp_store=MEMORY; PRAGMA foreign_keys=ON;');
  db.exec(readFileSync(new URL('./content.sql', import.meta.url),'utf8'));
  db.exec('BEGIN;');
  db.exec(result.stdout);
  db.exec('COMMIT;');
  stage = 'compare';
  const selects = {};
  for (const t of tables) {
    const pk = t === 'related_articles' ? ['article_id','related_article_id'] : ['id'];
    selects[t] = [pk, db.prepare(`SELECT ${contentColumns(t).map(q).join(',')} FROM ${q(t)} WHERE ${pk.map(k => q(k)+'=?').join(' AND ')}`)];
    if (db.prepare(`SELECT COUNT(*) AS n FROM ${q(t)}`).get().n !== counts[t]) throw new Error('count');
  }
  for (const [t,row,raw] of rows) {
    const [pk,stmt] = selects[t], actual = stmt.get(...pk.map(k => row[k]));
    if (!actual || contentColumns(t).some(k => actual[k] !== row[k] || !sameSourceValue(t, k, raw[k], actual[k]))) throw new Error('mismatch');
  }
  console.log(JSON.stringify({ok:true, counts, compared:rows.length}));
} catch (_) {
  console.error(JSON.stringify({ok:false, stage}));
  process.exitCode = 1;
} finally { db.close(); }

