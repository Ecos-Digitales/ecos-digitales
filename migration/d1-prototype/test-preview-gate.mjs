import assert from 'node:assert/strict';
import { loadConfigFromFile } from 'vite';
process.env.VITE_D1_LOCAL = '1';
for (const [command, mode, expected] of [
  ['serve', 'development', 'true'],
  ['build', 'development', 'false'],
  ['serve', 'production', 'false'],
]) {
  const { config } = await loadConfigFromFile({ command, mode });
  assert.equal(config.define.__D1_LOCAL_DEV__, expected);
}
delete process.env.VITE_D1_LOCAL;
const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development' });
assert.equal(config.define.__D1_LOCAL_DEV__, 'false');
console.log('Preview gate: synthetic serve only');
