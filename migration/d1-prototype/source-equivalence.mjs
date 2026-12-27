// Independent, limited round-trip oracle for the restored PostgreSQL JSON snapshot.
const times = {
  authors: { naive: ['created_at','updated_at'], utc: [] },
  categories: { naive: ['created_at','updated_at'], utc: [] },
  articles: { naive: ['created_at','updated_at','published_at'], utc: ['socials_published_at'] },
  sponsors: { naive: [], utc: ['created_at','updated_at'] },
  editions: { naive: [], utc: ['created_at','updated_at','published_at'] },
  edition_articles: { naive: [], utc: ['created_at'] },
  related_articles: { naive: ['created_at'], utc: [] },
  redirects: { naive: ['created_at'], utc: [] },
  site_settings: { naive: [], utc: ['updated_at','created_at'] },
  tags: { naive: ['created_at'], utc: [] }
};
function timestampParts(value, utc) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|\+00(?::00)?)?$/.exec(value);
  if (!match || !!match[4] !== utc) return null;
  return [match[1], match[2], (match[3] || '').padEnd(6, '0')].join('|');
}
export function sameSourceValue(table, key, raw, loaded) {
  if (!Object.hasOwn(times, table)) return false;
  if (raw === null || loaded === null) return raw === loaded;
  const utc = times[table].utc.includes(key), naive = times[table].naive.includes(key);
  if (utc || naive) {
    const a = timestampParts(raw, utc), b = timestampParts(loaded, utc);
    return a !== null && b !== null && a === b;
  }
  if (typeof raw === 'boolean') return loaded === (raw ? 1 : 0);
  return raw === loaded;
}
