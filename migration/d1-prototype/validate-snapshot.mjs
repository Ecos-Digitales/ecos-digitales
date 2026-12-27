// Local-only aggregate validation; never prints row values.
import { createInterface } from 'node:readline';
import { normalizeContentRow } from './normalize-content.mjs';
const tables = ['authors', 'categories', 'articles', 'sponsors', 'editions', 'edition_articles', 'related_articles', 'redirects', 'site_settings', 'tags'];
const allowed = new Set(tables), seen = Object.fromEntries(tables.map(t => [t, 0])), valid = { ...seen }, expected = {};
let errors = 0;
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  try {
    const record = JSON.parse(line);
    if (!record || typeof record !== 'object' || Array.isArray(record)) { errors++; continue; }
    const keys = Object.keys(record).sort().join(',');
    if (keys === 'row,table' && allowed.has(record.table)) {
      seen[record.table]++;
      try { normalizeContentRow(record.table, record.row); valid[record.table]++; } catch { errors++; }
    } else if (keys === 'count,n' && allowed.has(record.count) && Number.isSafeInteger(record.n) && record.n >= 0 && !Object.hasOwn(expected, record.count)) {
      expected[record.count] = record.n;
    } else { errors++; }
  } catch { errors++; }
}
for (const t of tables) if (!Object.hasOwn(expected, t) || expected[t] !== seen[t] || seen[t] !== valid[t]) errors++;
console.log(JSON.stringify({ seen, valid, expected, errors }));
if (errors) process.exitCode = 1;
