import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diskDirectory } from './support/disk-directory.mjs';

let windows = 0;
const openWindow = async (opfs) => {
  windows += 1;
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
  const shim = await import(`../web/shims/fs.js?posix=${windows}`);
  await shim.hydrate();
  return shim;
};

const emptyDisk = (context) => {
  const folder = mkdtempSync(join(tmpdir(), 'thebird-posix-'));
  context.after(() => rmSync(folder, { recursive: true, force: true }));
  return diskDirectory(folder);
};

test('a rename is refused where Linux refuses it, and changes nothing', async (context) => {
  const fs = await openWindow(emptyDisk(context));
  fs.mkdirSync('/workspace/empty', { recursive: true });
  fs.mkdirSync('/workspace/full/inner', { recursive: true });
  fs.writeFileSync('/workspace/full/inner/kept', 'kept');
  fs.mkdirSync('/workspace/other', { recursive: true });
  fs.writeFileSync('/workspace/other/own', 'own');
  fs.writeFileSync('/workspace/file', 'file');
  const refused = (from, to, code) => assert.throws(() => fs.renameSync(`/workspace/${from}`, `/workspace/${to}`), { code }, `${from} -> ${to}`);
  refused('file', 'empty', 'EISDIR');
  refused('full', 'file', 'ENOTDIR');
  refused('full', 'other', 'ENOTEMPTY');
  refused('full', 'full/inner/sub', 'EINVAL');
  refused('gone', 'file', 'ENOENT');
  assert.throws(() => fs.appendFileSync('/workspace/empty', 'x'), { code: 'EISDIR' });
  assert.throws(() => fs.openSync('/workspace/empty', 'w'), { code: 'EISDIR' });
  fs.renameSync('/workspace/full', '/workspace/full');
  assert.equal(fs.readFileSync('/workspace/full/inner/kept', 'utf8'), 'kept');
  assert.equal(fs.readFileSync('/workspace/other/own', 'utf8'), 'own');
  fs.renameSync('/workspace/full', '/workspace/empty');
  assert.deepEqual(fs.readdirSync('/workspace').sort(), ['empty', 'file', 'other']);
});

test('renaming a directory leaves the change times of what is in it', async (context) => {
  const fs = await openWindow(emptyDisk(context));
  fs.mkdirSync('/workspace/old/sub', { recursive: true });
  fs.writeFileSync('/workspace/old/sub/a', 'a');
  const before = fs.statSync('/workspace/old/sub/a').ctimeMs;
  await new Promise((resolve) => setTimeout(resolve, 15));
  fs.renameSync('/workspace/old', '/workspace/new');
  assert.equal(fs.statSync('/workspace/new/sub/a').ctimeMs, before);
  assert.ok(fs.statSync('/workspace/new').ctimeMs > before);
});

test('a file that became a directory, and the reverse, is saved to disk', async (context) => {
  const disk = emptyDisk(context);
  const fs = await openWindow(disk);
  fs.mkdirSync('/workspace/folder', { recursive: true });
  fs.writeFileSync('/workspace/folder/in', 'in');
  fs.writeFileSync('/workspace/file', 'file');
  await fs.flushFs();
  fs.rmSync('/workspace/file');
  fs.mkdirSync('/workspace/file');
  fs.writeFileSync('/workspace/file/now', 'now');
  fs.rmSync('/workspace/folder', { recursive: true });
  fs.writeFileSync('/workspace/folder', 'flat');
  await fs.flushFs();
  const again = await openWindow(disk);
  assert.equal(again.readFileSync('/workspace/file/now', 'utf8'), 'now');
  assert.equal(again.readFileSync('/workspace/folder', 'utf8'), 'flat');
});

test('a file removed while it is being saved does not fail the save', async (context) => {
  const disk = emptyDisk(context);
  let fs = null;
  const removing = (folder) => ({
    ...folder,
    getDirectoryHandle: async (...args) => removing(await folder.getDirectoryHandle(...args)),
    getFileHandle: async (name, options) => {
      if (name === 'brief' && fs.existsSync('/workspace/deep/er/brief')) fs.rmSync('/workspace/deep/er/brief');
      return folder.getFileHandle(name, options);
    },
  });
  fs = await openWindow(removing(disk));
  fs.mkdirSync('/workspace/deep/er', { recursive: true });
  fs.writeFileSync('/workspace/deep/er/brief', 'brief');
  await fs.flushFs();
  await fs.flushFs();
  assert.deepEqual((await openWindow(disk)).readdirSync('/workspace/deep/er'), []);
});

test('a write that fails stays pending while the other writes and the deletions go through', async (context) => {
  const disk = emptyDisk(context);
  let full = false;
  const limited = (folder) => ({
    ...folder,
    getDirectoryHandle: async (...args) => limited(await folder.getDirectoryHandle(...args)),
    getFileHandle: async (name, options) => {
      if (full && name === 'big') throw Object.assign(new Error('no room'), { name: 'QuotaExceededError' });
      return folder.getFileHandle(name, options);
    },
  });
  const fs = await openWindow(limited(disk));
  fs.mkdirSync('/workspace', { recursive: true });
  fs.writeFileSync('/workspace/old', 'old');
  await fs.flushFs();
  full = true;
  fs.writeFileSync('/workspace/big', 'big');
  fs.renameSync('/workspace/old', '/workspace/moved');
  await assert.rejects(fs.flushFs(), { name: 'QuotaExceededError' });
  assert.equal(fs.pendingWrites(), true);
  assert.deepEqual((await openWindow(disk)).readdirSync('/workspace'), ['moved']);
  Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => disk }, configurable: true });
  full = false;
  await fs.flushFs();
  assert.equal((await openWindow(disk)).readFileSync('/workspace/big', 'utf8'), 'big');
});
