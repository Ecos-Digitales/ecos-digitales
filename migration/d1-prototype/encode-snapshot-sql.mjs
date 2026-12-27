// Experimental SQL encoder. Buffer before output; intended for isolated, synthetic tests only.
import { createInterface } from 'node:readline';
import { contentColumns, normalizeContentRow } from './normalize-content.mjs';
const tables=['authors','categories','articles','sponsors','editions','edition_articles','related_articles','redirects','site_settings','tags'];
const allowed=new Set(tables), seen=Object.fromEntries(tables.map(t=>[t,0])), expected={}, statements=['PRAGMA defer_foreign_keys=ON;'];
const q=s=>`"${s}"`;
function literal(v) {
  if (v===null) return 'NULL';
  if (typeof v==='string') return `CAST(X'${Buffer.from(v,'utf8').toString('hex')}' AS TEXT)`;
  if (typeof v==='number' && Number.isFinite(v)) return String(v);
  throw new Error('unsupported');
}
try {
  for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
    const r=JSON.parse(line), keys=Object.keys(r).sort().join(',');
    if (keys==='row,table' && allowed.has(r.table)) {
      const row=normalizeContentRow(r.table,r.row), cols=contentColumns(r.table);
      statements.push(`INSERT INTO ${q(r.table)} (${cols.map(q).join(',')}) VALUES (${cols.map(k=>literal(row[k])).join(',')});`);
      seen[r.table]++;
    } else if (keys==='count,n' && allowed.has(r.count) && Number.isSafeInteger(r.n) && r.n>=0 && !Object.hasOwn(expected,r.count)) expected[r.count]=r.n;
    else throw new Error('invalid input');
  }
  for (const t of tables) if (!Object.hasOwn(expected,t) || expected[t]!==seen[t]) throw new Error('counts');
  process.stdout.write(statements.join('\n')+'\n');
} catch { console.error('Snapshot encoding failed; no SQL emitted'); process.exitCode=1; }
