import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalUtcTimestamp as canonical } from './utc-time.mjs';
test('preserves UTC instants and microseconds rendered by the exporter', () => {
  assert.equal(canonical(null), null);
  assert.equal(canonical('2024-02-29 03:04:05+00'), '2024-02-29T03:04:05.000000Z');
  assert.equal(canonical('2024-02-29T03:04:05.12Z'), '2024-02-29T03:04:05.120000Z');
  assert.equal(canonical('2024-02-29 03:04:05.123456+00:00'), '2024-02-29T03:04:05.123456Z');
});
test('fixed width UTC values order by instant', () => {
  const input = ['2023-12-31 23:59:59.999999+00', '2024-01-01 00:00:00+00', '2024-01-01 00:00:00.000001+00', '2024-01-01 00:00:00.1+00'];
  assert.deepEqual([...input].reverse().map(canonical).sort(), input.map(canonical));
});
test('rejects non-UTC, missing zones, invalid and unsupported values', () => {
  for (const value of [undefined, '', 'infinity', '2024-01-01 00:00:00', '2024-01-01 00:00:00-06', '2024-01-01 00:00:00+01:00', '2024-02-30 00:00:00+00', '0000-01-01 00:00:00+00', '2024-01-01 00:00:00.1234567+00']) {
    assert.throws(() => canonical(value));
  }
});
test('accepts observed PostgreSQL ISO UTC text for synthetic offset inputs', () => {
  const output = ['2024-03-10 09:59:59.123456+00', '2024-03-10 10:00:00+00', '2023-12-31 10:00:00.000001+00', '2024-02-29 00:00:00+00'];
  assert.deepEqual(output.map(canonical), ['2024-03-10T09:59:59.123456Z', '2024-03-10T10:00:00.000000Z', '2023-12-31T10:00:00.000001Z', '2024-02-29T00:00:00.000000Z']);
});
