import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rows = readFileSync(new URL('../docs/features-inventory.md', import.meta.url), 'utf8')
  .split('\n')
  .filter((line) => /^\| \d+ \|/.test(line))
  .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

test('the inventory has a row for each of the 13 features', () => {
  assert.deepEqual(rows.map(([n]) => Number(n)), Array.from({ length: 13 }, (_, i) => i + 1));
});

test('every row names a status, a location or gap, and a witness or gap', () => {
  for (const [n, , status, where, witness] of rows) {
    assert.match(status, /^(witnessed|has \(code\)|partial|gap)$/, `row ${n} status`);
    assert.ok(where.length > 0, `row ${n} location`);
    assert.ok(witness.length > 0, `row ${n} witness or gap`);
  }
});
