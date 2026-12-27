import { canonicalNaiveTimestamp } from './naive-time.mjs';
// Experimental: input must already be rendered by PostgreSQL in UTC.
export function canonicalUtcTimestamp(value) {
  if (value === null) return null;
  if (typeof value !== 'string') throw new TypeError('timestamp must be a string or null');
  const m = /^(.*?)(?:Z|\+00(?::00)?)$/.exec(value);
  if (!m) throw new RangeError('expected explicit UTC');
  return canonicalNaiveTimestamp(m[1]) + 'Z';
}
