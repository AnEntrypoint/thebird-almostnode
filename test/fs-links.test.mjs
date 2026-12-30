import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshShell } from './support/shell-engine.mjs';

test('removing a symbolic link, alone or inside a tree, leaves what it points at', async () => {
  const sh = await freshShell('rm-links');
  sh.put('src/f', 'keep\n');
  await sh.run('ln -s src lnk; mkdir nm; ln -s ../src nm/pkg; ln -s nowhere dangling');
  const removed = await sh.run('rm -rf lnk nm && rm dangling');
  assert.equal(removed.exitCode, 0, removed.output);
  assert.equal(sh.read('src/f'), 'keep\n');
  assert.equal((await sh.run('ls -A')).output, 'src\n');
});
