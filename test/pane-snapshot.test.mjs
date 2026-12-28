import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thebirdHub } from '../web/mcp-core.js';

const rows = (count, written) => Array.from({ length: count }, (_, row) => written[row] ?? '');

test('thebird_pane gives the last written lines of a screen whose rows below the prompt are blank, not its blank bottom rows', () => {
  const hub = thebirdHub();
  hub.store({ pane: { cols: 79, rows: 50, cursor: { x: 20, y: 2 }, lines: rows(50, ['$ ls', 'a b', 'thebird /workspace> ']) } });
  const pane = hub.tools.thebird_pane.run({ lines: 6 });
  assert.deepEqual(pane.lines, ['$ ls', 'a b', 'thebird /workspace> ']);
  assert.equal(pane.rows, 50);
  assert.deepEqual(hub.tools.thebird_pane.run({ lines: 2 }).lines, ['a b', 'thebird /workspace> ']);
});

test('thebird_pane keeps blank rows down to the cursor, so an empty prompt line after output is still shown', () => {
  const hub = thebirdHub();
  hub.store({ pane: { cols: 79, rows: 10, cursor: { x: 0, y: 3 }, lines: rows(10, ['out', '', '']) } });
  assert.deepEqual(hub.tools.thebird_pane.run({}).lines, ['out', '', '', '']);
});
