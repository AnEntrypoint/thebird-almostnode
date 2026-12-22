import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './support/page-globals.mjs';

process.env.TZ = 'UTC';

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync } = await import('../web/shims/fs.js');

const { setup, cases } = JSON.parse(readFileSync(new URL('./fixtures/node-cli.json', import.meta.url), 'utf8'));
const settled = (text) => text.replace(/\(node:\d+\)/g, '(node:PID)');

test('modules, errors and options of the node command match Node 24', async (t) => {
  mkdirSync('/workspace', { recursive: true });
  const shell = await createShell({ lasting: true });
  await shell.run('cd /workspace');
  await shell.run(setup);
  for (const { title, script, output } of cases) {
    await t.test(title, async () => {
      assert.equal(settled((await shell.run(script)).output), output);
    });
  }
});
