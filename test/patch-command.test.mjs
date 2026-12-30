import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freshShell } from './support/shell-engine.mjs';

const numbered = (count) => Array.from({ length: count }, (_, at) => `line ${at + 1}\n`).join('');

test('a diff made by the shell applies back, checks first with --dry-run and reverses with -R', async () => {
  const sh = await freshShell('patch-basic');
  sh.put('a.txt', numbered(12));
  sh.put('b.txt', numbered(12).replace('line 3\n', 'three\n').replace('line 10\n', 'ten\nmore\n'));
  await sh.run('diff -u a.txt b.txt > change.patch');
  const checked = await sh.run('patch --dry-run a.txt < change.patch');
  assert.equal(checked.output, 'checking file a.txt\n');
  assert.equal(sh.read('a.txt'), numbered(12));
  assert.equal((await sh.run('patch a.txt < change.patch')).output, 'patching file a.txt\n');
  assert.equal(sh.read('a.txt'), sh.read('b.txt'));
  const again = await sh.run('patch a.txt -i change.patch');
  assert.equal(again.exitCode, 1);
  assert.match(again.output, /Reversed \(or previously applied\) patch detected/);
  assert.equal(sh.read('a.txt'), sh.read('b.txt'));
  assert.equal((await sh.run('patch -R a.txt change.patch')).exitCode, 0);
  assert.equal(sh.read('a.txt'), numbered(12));
});

test('hunks move with the text, use fuzz for changed context and leave rejects when they do not fit', async () => {
  const sh = await freshShell('patch-offset');
  sh.put('f', numbered(8).replace('line 5\n', 'five\n'));
  sh.put('old', numbered(8));
  await sh.run('diff -u old f > p; cp old f');
  sh.put('f', `top\ntop\n${numbered(8)}`);
  const moved = await sh.run('patch f p');
  assert.match(moved.output, /Hunk #1 succeeded at 4 \(offset 2 lines\)\./);
  assert.match(sh.read('f'), /line 4\nfive\nline 6/);
  sh.put('f', numbered(8).replace('line 2\n', 'changed\n'));
  const fuzzed = await sh.run('patch f p');
  assert.match(fuzzed.output, /Hunk #1 succeeded at 2 with fuzz 1\./);
  assert.match(sh.read('f'), /changed\nline 3\nline 4\nfive\n/);
  sh.put('f', 'nothing here\n');
  const failed = await sh.run('patch f p');
  assert.equal(failed.exitCode, 1);
  assert.match(failed.output, /Hunk #1 FAILED at 2\.\n1 out of 1 hunk FAILED -- saving rejects to file f\.rej/);
  assert.equal(sh.read('f'), 'nothing here\n');
  assert.match(sh.read('f.rej'), /@@ -2,7 \+2,7 @@\n line 2\n/);
});

test('a git diff with new, deleted, renamed and mode-changed files applies with -p1', async () => {
  const host = mkdtempSync(join(tmpdir(), 'patch-git-'));
  const git = (...args) => execFileSync('git', ['-C', host, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { encoding: 'latin1' });
  const write = (name, text) => writeFileSync(join(host, name), text);
  const before = { 'edit.txt': numbered(30), 'gone.txt': 'bye\n', 'old name.txt': numbered(6), 'tool.sh': '#!/bin/sh\necho tool\n', 'noeol.txt': 'one\ntwo', 'crlf.txt': 'a\r\nb\r\n', 'café.txt': 'kahve ☕\n' };
  git('init', '-q');
  for (const [name, text] of Object.entries(before)) write(name, text);
  git('add', '-A');
  git('commit', '-qm', 'one');
  write('edit.txt', numbered(30).replace('line 2\n', 'two\n').replace('line 28\n', ''));
  rmSync(join(host, 'gone.txt'));
  git('mv', 'old name.txt', 'new name.txt');
  execFileSync('chmod', ['+x', join(host, 'tool.sh')]);
  write('noeol.txt', 'one\nTWO\nthree\n');
  write('crlf.txt', 'a\r\nB\r\n');
  write('café.txt', 'çay 🍵\n');
  write('made.sh', '#!/bin/sh\necho made');
  execFileSync('chmod', ['+x', join(host, 'made.sh')]);
  write('empty.txt', '');
  git('add', '-A');
  const diff = git('diff', '--cached', '-M');

  const sh = await freshShell('patch-git');
  for (const [name, text] of Object.entries(before)) sh.put(name, text);
  sh.put('change.patch', Buffer.from(diff, 'latin1'));
  const result = await sh.run('patch -p1 < change.patch');
  assert.equal(result.exitCode, 0, result.output);
  for (const name of ['edit.txt', 'new name.txt', 'tool.sh', 'noeol.txt', 'crlf.txt', 'café.txt', 'made.sh', 'empty.txt']) assert.equal(sh.read(name), readFileSync(join(host, name), 'utf8'), name);
  assert.equal(sh.has('gone.txt'), false);
  assert.equal(sh.has('old name.txt'), false);
  assert.equal((await sh.run('./made.sh; ./tool.sh')).output, 'made\ntool\n');
  const back = await sh.run('patch -p1 -R < change.patch');
  assert.equal(back.exitCode, 0, back.output);
  for (const [name, text] of Object.entries(before)) assert.equal(sh.read(name), text, name);
  assert.equal(sh.has('made.sh'), false);
  assert.equal(sh.has('new name.txt'), false);
  rmSync(host, { recursive: true, force: true });
});

test('without -p the basename is patched, and a patch cannot write outside the directory', async () => {
  const sh = await freshShell('patch-strip');
  sh.put('src/x', 'a\n');
  sh.put('p', '--- orig/src/x\n+++ new/src/x\n@@ -1 +1 @@\n-a\n+b\n');
  const lost = await sh.run('patch < p');
  assert.equal(lost.exitCode, 1);
  assert.match(lost.output, /can't find file to patch/);
  assert.equal((await sh.run('patch -d src < p')).exitCode, 0);
  assert.equal(sh.read('src/x'), 'b\n');
  sh.put('out', '--- /dev/null\n+++ ../escape\n@@ -0,0 +1 @@\n+x\n');
  const escaped = await sh.run('patch -p0 < out');
  assert.equal(escaped.exitCode, 1);
  assert.equal(sh.has('../escape'), false);
  assert.equal((await sh.run('echo words | patch')).exitCode, 2);
});
