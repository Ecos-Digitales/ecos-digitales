import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalNaiveTimestamp as canonical } from './naive-time.mjs';
test('preserves civil components and microseconds without assigning a zone', () => {
  assert.equal(canonical(null), null);
  assert.equal(canonical('2024-02-29 03:04:05'), '2024-02-29T03:04:05.000000');
  assert.equal(canonical('2024-02-29T03:04:05.12'), '2024-02-29T03:04:05.120000');
  assert.equal(canonical('2024-02-29 03:04:05.123456'), '2024-02-29T03:04:05.123456');
});
test('canonical strings order civil times at microsecond precision', () => {
  const ordered = ['2023-12-31 23:59:59.999999', '2024-01-01 00:00:00', '2024-01-01 00:00:00.000001', '2024-01-01 00:00:00.1', '2024-01-01 00:00:01'];
  assert.deepEqual([...ordered].reverse().map(canonical).sort(), ordered.map(canonical));
  assert.equal(canonical('2024-01-01 00:00:00.1'), canonical('2024-01-01T00:00:00.100000'));
});
test('rejects ambiguous, invalid or unsupported values rather than coercing them', () => {
  for (const value of [undefined, 0, '', 'infinity', '0000-01-01 00:00:00', '1900-02-29 00:00:00', '2024-04-31 00:00:00', '2024-01-01 24:00:00', '2024-01-01 12:60:00', '2024-01-01 12:00:60', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00+00:00', '2024-01-01 00:00:00.1234567']) {
    assert.throws(() => canonical(value));
  }
  assert.equal(canonical('2000-02-29 00:00:00'), '2000-02-29T00:00:00.000000');
});
test('canonical form retains JS Date display for synthetic civil times', () => {
  for (const input of ['2026-01-01T00:00:00', '2024-03-10T02:30:00', '2024-11-03T01:30:00', '2024-02-29T23:59:59.123456']) {
    const before = new Date(input);
    const after = new Date(canonical(input));
    assert.equal(after.getTime(), before.getTime());
    assert.equal(after.toLocaleDateString('es-MX'), before.toLocaleDateString('es-MX'));
  }
});
