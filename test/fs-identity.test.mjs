import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshShell } from './support/shell-engine.mjs';

test('cp and mv overwrite an existing file and still refuse to copy a file onto itself', async () => {
  const sh = await freshShell('overwrite');
  sh.put('a', 'new\n');
  sh.put('b', 'old\n');
  assert.equal((await sh.run('cp a b')).exitCode, 0);
  assert.equal(sh.read('b'), 'new\n');
  sh.put('c', 'moved\n');
  assert.equal((await sh.run('mv c b')).exitCode, 0);
  assert.equal(sh.read('b'), 'moved\n');
  assert.equal(sh.has('c'), false);
  await sh.run('ln a hard; ln -s a soft');
  for (const target of ['a', './a', 'hard', 'soft']) {
    const refused = await sh.run(`cp a ${target}`);
    assert.equal(refused.exitCode, 1, target);
    assert.match(refused.output, /are the same file/, target);
  }
  assert.equal(sh.read('a'), 'new\n');
  assert.equal((await sh.run('[ a -ef hard ] && ! [ a -ef b ]')).exitCode, 0);
});
