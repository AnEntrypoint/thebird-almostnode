import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const rows = readFileSync(new URL('../docs/features-inventory.md', import.meta.url), 'utf8')
  .split('\n')
  .filter((line) => /^\| \d+ \|/.test(line))
  .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

test('the inventory has a row for each of the 14 features', () => {
  assert.deepEqual(rows.map(([n]) => Number(n)), Array.from({ length: 14 }, (_, i) => i + 1));
});

test('every row names a status, a location or gap, and a witness or gap', () => {
  for (const [n, , status, where, witness] of rows) {
    assert.match(status, /^(witnessed|has \(code\)|partial|gap)$/, `row ${n} status`);
    assert.ok(where.length > 0, `row ${n} location`);
    assert.ok(witness.length > 0, `row ${n} witness or gap`);
  }
});

test('every file a row names in its location exists, in this repo or in the pinned gm-lib', () => {
  for (const [n, , , where] of rows) {
    for (const [, gmLib, path] of where.matchAll(/(gm-lib )?\b((?:web|src|bin|scripts|sdk|test)\/[\w./-]+\.(?:js|mjs|html|json))/g)) {
      assert.ok(existsSync(new URL(`../${gmLib ? 'node_modules/gm-lib/' : ''}${path}`, import.meta.url)), `row ${n}: ${gmLib ?? ''}${path}`);
    }
  }
});
