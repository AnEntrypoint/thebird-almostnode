import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './support/fake-opfs.mjs';

let windows = 0;
const openWindow = async (opfs) => {
  windows += 1;
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  const shim = await import(`../web/shims/fs.js?dir-times=${windows}`);
  await shim.hydrate();
  return shim;
};

const later = () => new Promise((resolve) => setTimeout(resolve, 15));
const mtime = (shim, path) => shim.statSync(path).mtimeMs;
const settled = async (check) => {
  for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  return check();
};

test('a directory carries the time it was made and moves forward only when an entry is added, removed or renamed in it', async () => {
  const fs = await openWindow(fakeDirectory());
  const before = Date.now();
  fs.mkdirSync('/workspace/d/sub', { recursive: true });
  const made = mtime(fs, '/workspace/d');
  assert.ok(made >= before && made <= Date.now(), `made at ${made}`);
  await later();
  fs.writeFileSync('/workspace/d/a.txt', 'one');
  const added = mtime(fs, '/workspace/d');
  assert.ok(added > made);
  await later();
  fs.writeFileSync('/workspace/d/a.txt', 'two');
  assert.equal(mtime(fs, '/workspace/d'), added);
  const sub = mtime(fs, '/workspace/d/sub');
  await later();
  fs.renameSync('/workspace/d/a.txt', '/workspace/d/sub/a.txt');
  assert.ok(mtime(fs, '/workspace/d') > added);
  assert.ok(mtime(fs, '/workspace/d/sub') > sub);
  const moved = mtime(fs, '/workspace/d/sub');
  await later();
  fs.unlinkSync('/workspace/d/sub/a.txt');
  assert.ok(mtime(fs, '/workspace/d/sub') > moved);
  const kept = mtime(fs, '/workspace/d');
  await later();
  fs.rmSync('/workspace/d/sub', { recursive: true });
  assert.ok(mtime(fs, '/workspace/d') > kept);
});

test('touch -d on a directory holds until an entry changes in it', async () => {
  const fs = await openWindow(fakeDirectory());
  fs.mkdirSync('/workspace/held', { recursive: true });
  assert.equal(fs.setAttrSync('/workspace/held', true, 'mtime', 86400000), 0);
  assert.equal(mtime(fs, '/workspace/held'), 86400000);
  fs.writeFileSync('/workspace/held/x', '');
  assert.ok(mtime(fs, '/workspace/held') > 86400000);
});

test('a reload derives each directory from the newest entry below it, and an empty one from its parent', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  first.mkdirSync('/workspace/tree/empty', { recursive: true });
  first.writeFileSync('/workspace/tree/a.txt', 'a');
  first.mkdirSync('/workspace/tree/deep/er', { recursive: true });
  first.writeFileSync('/workspace/tree/deep/er/b.txt', 'b');
  await first.flushFs();
  const second = await openWindow(opfs);
  const newest = Math.max(mtime(second, '/workspace/tree/a.txt'), mtime(second, '/workspace/tree/deep/er/b.txt'));
  assert.equal(mtime(second, '/workspace/tree'), newest);
  assert.equal(mtime(second, '/workspace/tree/deep/er'), mtime(second, '/workspace/tree/deep/er/b.txt'));
  assert.equal(mtime(second, '/workspace/tree/empty'), mtime(second, '/workspace/tree'));
});

test('another window on the sandbox takes the directory times the writing window flushed', async () => {
  const opfs = fakeDirectory();
  const first = await openWindow(opfs);
  const second = await openWindow(opfs);
  first.mkdirSync('/workspace/shared', { recursive: true });
  await first.flushFs();
  assert.ok(mtime(first, '/workspace/shared') > 0);
  assert.equal(await settled(() => second.existsSync('/workspace/shared') && mtime(second, '/workspace/shared') === mtime(first, '/workspace/shared')), true);
  await later();
  first.writeFileSync('/workspace/shared/new.txt', 'x');
  await first.flushFs();
  assert.equal(await settled(() => second.existsSync('/workspace/shared/new.txt') && mtime(second, '/workspace/shared') === mtime(first, '/workspace/shared')), true);
  await later();
  first.unlinkSync('/workspace/shared/new.txt');
  await first.flushFs();
  assert.equal(await settled(() => !second.existsSync('/workspace/shared/new.txt') && mtime(second, '/workspace/shared') === mtime(first, '/workspace/shared')), true);
});

test('removing a tree that was never written to disk flushes without touching a missing directory', async () => {
  const fs = await openWindow(fakeDirectory());
  fs.mkdirSync('/workspace/never/a/b', { recursive: true });
  fs.writeFileSync('/workspace/never/a/b/c.txt', 'c');
  fs.rmSync('/workspace/never/a', { recursive: true });
  await fs.flushFs();
  assert.equal(fs.existsSync('/workspace/never/a'), false);
  assert.equal(fs.existsSync('/workspace/never'), true);
});
