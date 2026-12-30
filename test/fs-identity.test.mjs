import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './support/fake-opfs.mjs';
import { freshShell } from './support/shell-engine.mjs';

let windows = 0;
const openWindow = async (opfs) => {
  windows += 1;
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  const shim = await import(`../web/shims/fs.js?identity=${windows}`);
  await shim.hydrate();
  return shim;
};

const later = () => new Promise((resolve) => setTimeout(resolve, 15));
const settled = async (check) => {
  for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  return check();
};

test('a renamed file or directory keeps its identity and its mtime, and the old place does not come back after a reload', async () => {
  const opfs = fakeDirectory();
  const fs = await openWindow(opfs);
  fs.mkdirSync('/workspace/old/sub', { recursive: true });
  fs.writeFileSync('/workspace/old/sub/a.txt', 'a');
  fs.writeFileSync('/workspace/one', '1');
  await fs.flushFs();
  const before = ['/workspace/old', '/workspace/old/sub/a.txt', '/workspace/one'].map((path) => fs.statSync(path));
  await later();
  fs.renameSync('/workspace/old', '/workspace/new');
  fs.renameSync('/workspace/one', '/workspace/two');
  const after = ['/workspace/new', '/workspace/new/sub/a.txt', '/workspace/two'].map((path) => fs.statSync(path));
  assert.deepEqual(after.map(({ ino }) => ino), before.map(({ ino }) => ino));
  assert.deepEqual(after.slice(1).map(({ mtimeMs }) => mtimeMs), before.slice(1).map(({ mtimeMs }) => mtimeMs));
  assert.ok(after[2].ctimeMs > before[2].ctimeMs);
  await fs.flushFs();
  const again = await openWindow(opfs);
  assert.deepEqual(again.readdirSync('/workspace'), ['new', 'two']);
});

test('a rename over a file or over a link leaves one thing at that place, also after a reload', async () => {
  const opfs = fakeDirectory();
  const fs = await openWindow(opfs);
  fs.mkdirSync('/workspace', { recursive: true });
  fs.writeFileSync('/workspace/file', 'kept');
  fs.writeFileSync('/workspace/other', 'other');
  fs.symlinkSync('other', '/workspace/link');
  fs.symlinkSync('nowhere', '/workspace/made');
  await fs.flushFs();
  fs.renameSync('/workspace/made', '/workspace/file');
  fs.writeFileSync('/workspace/part', 'whole');
  fs.renameSync('/workspace/part', '/workspace/link');
  await fs.flushFs();
  const again = await openWindow(opfs);
  assert.equal(again.lstatSync('/workspace/file').isSymbolicLink(), true);
  assert.equal(again.lstatSync('/workspace/link').isSymbolicLink(), false);
  assert.equal(again.readFileSync('/workspace/link', 'utf8'), 'whole');
  assert.equal(again.readFileSync('/workspace/other', 'utf8'), 'other');
});

test('every change moves the change time on, also a write that restores size and mtime, and is told to listeners', async () => {
  const fs = await openWindow(fakeDirectory());
  fs.mkdirSync('/workspace', { recursive: true });
  const heard = [];
  const off = fs.onChange((path) => heard.push(path));
  fs.writeFileSync('/workspace/a', 'one');
  const { ino, mtimeMs, ctimeMs } = fs.statSync('/workspace/a');
  fs.writeFileSync('/workspace/a', 'two');
  fs.setAttrSync('/workspace/a', true, 'mtime', mtimeMs);
  const now = fs.statSync('/workspace/a');
  assert.equal(now.ino, ino);
  assert.equal(now.mtimeMs, mtimeMs);
  assert.ok(now.ctimeMs > ctimeMs);
  assert.ok(heard.includes('/workspace/a'));
  heard.length = 0;
  fs.symlinkSync('a', '/workspace/link');
  fs.unlinkSync('/workspace/link');
  assert.equal(heard.filter((path) => path === '/workspace/link').length >= 2, true);
  off();
  fs.unlinkSync('/workspace/a');
  fs.writeFileSync('/workspace/a', 'three');
  assert.notEqual(fs.statSync('/workspace/a').ino, ino);
});

test('flushes run one after another, so the last content wins, and pending writes are visible', async () => {
  const opfs = fakeDirectory();
  const fs = await openWindow(opfs);
  fs.mkdirSync('/workspace', { recursive: true });
  fs.writeFileSync('/workspace/a', 'first');
  assert.equal(fs.pendingWrites(), true);
  const first = fs.flushFs();
  fs.writeFileSync('/workspace/a', 'second');
  const second = fs.flushFs();
  assert.equal(fs.pendingWrites(), true);
  await Promise.all([first, second]);
  await later();
  assert.equal(fs.pendingWrites(), false);
  const again = await openWindow(opfs);
  assert.equal(again.readFileSync('/workspace/a', 'utf8'), 'second');
});

test('another window learns that a file was renamed and keeps its identity', async () => {
  const opfs = fakeDirectory();
  const writer = await openWindow(opfs);
  writer.mkdirSync('/workspace', { recursive: true });
  writer.writeFileSync('/workspace/a', 'a');
  await writer.flushFs();
  const reader = await openWindow(opfs);
  const { ino } = reader.statSync('/workspace/a');
  writer.renameSync('/workspace/a', '/workspace/b');
  await writer.flushFs();
  assert.equal(await settled(() => reader.existsSync('/workspace/b') && !reader.existsSync('/workspace/a')), true);
  assert.equal(reader.statSync('/workspace/b').ino, ino);
});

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
