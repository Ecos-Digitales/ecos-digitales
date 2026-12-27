// Local validation only: in-memory SQLite. Never logs row values or exports data.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { contentColumns, normalizeContentRow } from './normalize-content.mjs';
const tables = ['authors','categories','articles','sponsors','editions','edition_articles','related_articles','redirects','site_settings','tags'];
const allowed = new Set(tables), counts = Object.fromEntries(tables.map(t => [t,0])), expected = {}, rows = [];
const q = s => `"${s}"`;
let stage = 'schema', current = '-', category = 'invalid input';
const db = new DatabaseSync(':memory:');
try {
  db.exec('PRAGMA temp_store=MEMORY; PRAGMA foreign_keys=ON;');
  db.exec(readFileSync(new URL('./content.sql', import.meta.url),'utf8'));
  db.exec('BEGIN; PRAGMA defer_foreign_keys=ON;');
  const inserts = {}, selects = {};
  for (const t of tables) {
    const cols = contentColumns(t), pk = t === 'related_articles' ? ['article_id','related_article_id'] : ['id'];
    inserts[t] = db.prepare(`INSERT INTO ${q(t)} (${cols.map(q).join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
    selects[t] = { pk, stmt: db.prepare(`SELECT ${cols.map(q).join(',')} FROM ${q(t)} WHERE ${pk.map(k => `${q(k)}=?`).join(' AND ')}`) };
  }
  stage = 'input';
  for await (const line of createInterface({input: process.stdin, crlfDelay: Infinity})) {
    const r = JSON.parse(line), keys = Object.keys(r).sort().join(',');
    if (keys === 'row,table' && allowed.has(r.table)) {
      current = r.table; stage = 'normalize';
      const row = normalizeContentRow(current, r.row), cols = contentColumns(current);
      stage = 'insert';
      inserts[current].run(...cols.map(k => row[k]));
      rows.push([current,row]); counts[current]++;
    } else if (keys === 'count,n' && allowed.has(r.count) && Number.isSafeInteger(r.n) && r.n >= 0 && !Object.hasOwn(expected,r.count)) {
      expected[r.count] = r.n;
    } else throw new Error('invalid record');
    stage = 'input'; current = '-';
  }
  stage = 'counts';
  for (const t of tables) if (!Object.hasOwn(expected,t) || counts[t] !== expected[t]) throw new Error('count mismatch');
  stage = 'commit';
  db.exec('COMMIT');
  stage = 'compare';
  for (const [t,row] of rows) {
    current = t;
    const {pk,stmt} = selects[t], result = stmt.get(...pk.map(k => row[k]));
    if (!result || contentColumns(t).some(k => result[k] !== row[k])) throw new Error('round-trip mismatch');
  }
  for (const t of tables) {
    current = t;
    if (db.prepare(`SELECT COUNT(*) AS n FROM ${q(t)}`).get().n !== counts[t]) throw new Error('database count mismatch');
  }
  console.log(JSON.stringify({ok:true, counts, compared:rows.length}));
} catch (e) {
  const m = String(e?.message || '');
  category = /FOREIGN KEY/.test(m) ? 'foreign key' : /UNIQUE/.test(m) ? 'unique' : /CHECK/.test(m) ? 'check' : /NOT NULL/.test(m) ? 'not null' : 'validation or other';
  console.error(JSON.stringify({ok:false,stage,table:current,category,counts}));
  process.exitCode = 1;
} finally { db.close(); }
