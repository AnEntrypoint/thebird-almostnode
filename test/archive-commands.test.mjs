import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freshShell } from './support/shell-engine.mjs';

const binary = Buffer.from(Array.from({ length: 700 }, (_, at) => at % 256));

const seed = async (name) => {
  const sh = await freshShell(name);
  sh.put('p/a.txt', 'hello\n');
  sh.put('p/src/run.sh', '#!/bin/sh\necho ran\n');
  sh.put('p/bin', binary);
  await sh.run('chmod +x p/src/run.sh; ln -s a.txt p/link; mkdir p/empty');
  return sh;
};

const same = async (sh, root) => {
  assert.deepEqual(sh.read(`${root}/p/bin`, null), binary);
  assert.equal((await sh.run(`${root}/p/src/run.sh; cat ${root}/p/link; readlink ${root}/p/link; test -d ${root}/p/empty && echo dir`)).output, 'ran\nhello\na.txt\ndir\n');
};

test('tar creates, lists and extracts trees with modes, links and binary content', async () => {
  const sh = await seed('tar');
  assert.equal((await sh.run('tar czf p.tgz p && mkdir out && tar -xf p.tgz -C out')).exitCode, 0);
  await same(sh, 'out');
  assert.deepEqual((await sh.run('tar -tzf p.tgz')).output.split('\n').filter(Boolean), ['p/', 'p/a.txt', 'p/bin', 'p/empty/', 'p/link', 'p/src/', 'p/src/run.sh']);
  assert.match((await sh.run('tar -tvf p.tgz p/src/run.sh')).output, /^-rwxr-xr-x .* p\/src\/run\.sh\n$/);
  assert.equal((await sh.run('mkdir piped && tar -cf - -C p . | tar -xf - -C piped && cat piped/a.txt')).output, 'hello\n');
  assert.equal((await sh.run('tar -xOzf p.tgz p/a.txt')).output, 'hello\n');
  assert.equal((await sh.run('mkdir bare && tar -xf p.tgz --strip-components=2 -C bare p/src && ls bare')).output, 'run.sh\n');
  assert.equal((await sh.run('tar --exclude=src -cf - p | tar -t')).output.includes('src'), false);
  const missing = await sh.run('tar -cf m.tar nothing p/a.txt; echo $?; tar -tf m.tar');
  assert.match(missing.output, /2\np\/a\.txt\n/);
  assert.match(missing.output, /nothing: Cannot stat/);
  assert.equal((await sh.run('tar -xf p.tgz nope')).exitCode, 2);
  assert.equal((await sh.run('tar -cf e.tar')).exitCode, 2);
  assert.equal((await sh.run('tar -xjf p.tgz')).exitCode, 2);
});

test('zip and unzip keep the tree, ask before overwriting and update an archive', async () => {
  const sh = await seed('zip');
  assert.equal((await sh.run('zip -qry p p && unzip -q p.zip -d out')).exitCode, 0);
  await same(sh, 'out');
  assert.match((await sh.run('unzip -l p.zip')).output, / 700 .*p\/bin\n/);
  const kept = await sh.run('echo mine > out/p/a.txt; unzip -q p.zip -d out p/a.txt');
  assert.equal(kept.exitCode, 1);
  assert.match(kept.output, /already exists/);
  assert.equal(sh.read('out/p/a.txt'), 'mine\n');
  assert.equal((await sh.run('unzip -nq p.zip -d out')).exitCode, 0);
  assert.equal((await sh.run('unzip -oq p.zip -d out && cat out/p/a.txt')).output, 'hello\n');
  assert.equal((await sh.run('echo two > p/b && zip -q p.zip p/b && unzip -p p.zip p/b p/a.txt')).output, 'hello\ntwo\n');
  assert.equal((await sh.run('zip -qd p.zip p/b && unzip -p p.zip p/b')).exitCode, 11);
  assert.equal((await sh.run('zip -q none nothing')).exitCode, 12);
  assert.equal((await sh.run('unzip none')).exitCode, 9);
  assert.equal((await sh.run('zip -q - p/bin | cat > s.zip && unzip -p s.zip > back')).exitCode, 0);
  assert.deepEqual(sh.read('back', null), binary);
});

test('archives pass between the shell and the system tar and zip', async () => {
  const host = mkdtempSync(join(tmpdir(), 'archive-host-'));
  const long = `deep/${'n'.repeat(80)}/${'m'.repeat(80)}.txt`;
  mkdirSync(join(host, 'in', 'deep', 'n'.repeat(80)), { recursive: true });
  writeFileSync(join(host, 'in', long), 'long\n');
  writeFileSync(join(host, 'in', 'tool'), '#!/bin/sh\n', { mode: 0o755 });
  linkSync(join(host, 'in', 'tool'), join(host, 'in', 'tool2'));
  symlinkSync('tool', join(host, 'in', 'soft'));
  execFileSync('tar', ['-czf', join(host, 'host.tgz'), '-C', join(host, 'in'), '.']);

  const sh = await freshShell('interop');
  sh.put('host.tgz', readFileSync(join(host, 'host.tgz')));
  const extracted = await sh.run(`mkdir x && tar -xzf host.tgz -C x && cat x/${long} && readlink x/soft && cat x/tool2`);
  assert.equal(extracted.output, 'long\ntool\n#!/bin/sh\n');
  assert.equal((await sh.run('tar -czf mine.tgz -C x . && zip -qry mine.zip x')).exitCode, 0);
  writeFileSync(join(host, 'mine.tgz'), sh.read('mine.tgz', null));
  writeFileSync(join(host, 'mine.zip'), sh.read('mine.zip', null));
  mkdirSync(join(host, 'back'));
  execFileSync('tar', ['-xzf', join(host, 'mine.tgz'), '-C', join(host, 'back')]);
  assert.equal(readFileSync(join(host, 'back', long), 'utf8'), 'long\n');
  assert.equal(readlinkSync(join(host, 'back', 'soft')), 'tool');
  assert.equal(statSync(join(host, 'back', 'tool')).mode & 0o777, 0o755);
  mkdirSync(join(host, 'unzipped'));
  execFileSync('unzip', ['-q', join(host, 'mine.zip'), '-d', join(host, 'unzipped')]);
  assert.equal(readFileSync(join(host, 'unzipped', 'x', long), 'utf8'), 'long\n');
  assert.equal(lstatSync(join(host, 'unzipped', 'x', 'soft')).isSymbolicLink(), true);
  execFileSync('zip', ['-qry', join(host, 'host.zip'), '.'], { cwd: join(host, 'in') });
  sh.put('host.zip', readFileSync(join(host, 'host.zip')));
  assert.equal((await sh.run('unzip -q host.zip -d z && readlink z/soft && cat z/tool')).output, 'tool\n#!/bin/sh\n');
  rmSync(host, { recursive: true, force: true });
});
