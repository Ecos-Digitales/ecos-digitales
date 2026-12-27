// Offline prototype only: preserves a civil timestamp, not an instant.
export function canonicalNaiveTimestamp(value) {
  if (value === null) return null;
  if (typeof value !== 'string') throw new TypeError('timestamp must be a string or null');
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?$/.exec(value);
  if (!m) throw new RangeError('unsupported naive timestamp');
  const [, y, mo, d, h, mi, s, fraction = ''] = m;
  const year = Number(y), month = Number(mo), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1] ||
      Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) {
    throw new RangeError('invalid naive timestamp');
  }
  return `${y}-${mo}-${d}T${h}:${mi}:${s}.${fraction.padEnd(6, '0')}`;
}
