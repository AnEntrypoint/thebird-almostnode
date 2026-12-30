import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeDirectory } from './support/fake-opfs.mjs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const opfs = fakeDirectory();
Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });

const fs = await import('../web/shims/fs.js');
const { createShell } = await import('../web/bash-shell.js');

const { saveFolder } = await import('../web/shims/folder-store.js');
const asleep = fakeDirectory();
let permission = 'prompt';
asleep.queryPermission = async () => permission;
await saveFolder(fs.MOUNT, '/workspace/asleep', asleep);
await fs.hydrate();
fs.mkdirSync('/workspace', { recursive: true });

const put = async (dir, path, text) => {
  const parts = path.split('/');
  const leaf = parts.pop();
  let at = dir;
  for (const part of parts) at = await at.getDirectoryHandle(part, { create: true });
  const writable = await (await at.getFileHandle(leaf, { create: true })).createWritable();
  await writable.write(text);
  await writable.close();
};

const read = async (dir, path) => {
  const parts = path.split('/');
  const leaf = parts.pop();
  let at = dir;
  for (const part of parts) at = await at.getDirectoryHandle(part);
  return (await (await at.getFileHandle(leaf)).getFile()).text();
};

const names = async (dir) => {
  const found = [];
  for await (const name of dir.keys()) found.push(name);
  return found.sort();
};

const disk = fakeDirectory();
await put(disk, 'readme.txt', 'from disk\n');
await put(disk, 'src/run.sh', '#!/bin/sh\necho ran\n');

test('a folder that needs permission again after a reload is held until folder reconnect is allowed', async () => {
  const { folderCommand } = await import('../web/shell-files.js');
  await put(asleep, 'waiting.txt', 'still here\n');
  assert.deepEqual(fs.listFolders(), [{ path: '/workspace/asleep', connected: false, reason: 'needs permission' }]);
  assert.match((await folderCommand([], {})).stdout, /not connected: needs permission \(folder reconnect asleep\)/);
  const refused = await folderCommand(['reconnect', 'asleep'], {}, { ui: { askFolderPermission: async () => 'denied' } });
  assert.equal(refused.exitCode, 1);
  permission = 'granted';
  const allowed = await folderCommand(['reconnect', 'asleep'], {}, { ui: { askFolderPermission: async () => 'granted' } });
  assert.equal(allowed.exitCode, 0, allowed.stderr);
  assert.equal(fs.readFileSync('/workspace/asleep/waiting.txt', 'utf8'), 'still here\n');
  await fs.detachFolder('/workspace/asleep');
});

test('a connected folder is read in, its changes are written back and outside changes are picked up', async () => {
  const connected = await fs.attachFolder('/workspace/site', disk);
  assert.deepEqual(connected, { path: '/workspace/site', files: 2, skipped: [] });
  const shell = await createShell();
  assert.equal((await shell.run('cat site/readme.txt; site/src/run.sh')).output, 'from disk\nran\n');
  await shell.run('echo changed > site/readme.txt; mkdir -p site/out; echo built > site/out/a.txt; mv site/src/run.sh site/src/go.sh');
  await fs.flushFs();
  assert.equal(await read(disk, 'readme.txt'), 'changed\n');
  assert.equal(await read(disk, 'out/a.txt'), 'built\n');
  assert.deepEqual(await names(await disk.getDirectoryHandle('src')), ['go.sh']);
  assert.deepEqual(await names(await opfs.getDirectoryHandle(fs.MOUNT)), ['workspace']);
  assert.deepEqual(await names(await (await opfs.getDirectoryHandle(fs.MOUNT)).getDirectoryHandle('workspace')), []);

  await put(disk, 'readme.txt', 'edited outside\n');
  await put(disk, 'new.txt', 'new outside\n');
  await (await disk.getDirectoryHandle('out')).removeEntry('a.txt');
  await fs.syncFolders();
  assert.equal((await shell.run('cat site/readme.txt site/new.txt; ls site/out')).output, 'edited outside\nnew outside\n');
});

test('an agent read sees what changed on the computer without a shell command running first', async () => {
  const { withFolderReads } = await import('../web/fresh-fs-op.js');
  const fsOp = withFolderReads(async ({ op, path }) => (op === 'list' ? fs.readdirSync(path) : fs.readFileSync(path, 'utf8')), fs.refreshFolderPath);
  await put(disk, 'readme.txt', 'saved by an editor\n');
  await put(disk, 'src/added.txt', 'added\n');
  assert.equal(await fsOp({ op: 'read', path: '/workspace/site/readme.txt' }), 'saved by an editor\n');
  assert.deepEqual(await fsOp({ op: 'list', path: '/workspace/site/src' }), ['added.txt', 'go.sh']);
  await (await disk.getDirectoryHandle('src')).removeEntry('added.txt');
  assert.deepEqual(await fsOp({ op: 'list', path: '/workspace/site/src' }), ['go.sh']);
  await disk.removeEntry('new.txt');
  await assert.rejects(fsOp({ op: 'read', path: '/workspace/site/new.txt' }), /ENOENT/);
  await put(disk, 'new.txt', 'new outside\n');
  await put(disk, 'readme.txt', 'edited outside\n');
  await fs.syncFolders();
});

test('opencode reads see what changed on the computer without a shell command running first', async () => {
  const { createFiles } = await import('../web/opencode/files.js');
  const files = createFiles();
  await put(disk, 'readme.txt', 'changed for opencode\n');
  const got = await files('readfile', { path: '/workspace/site/readme.txt' });
  assert.equal(new TextDecoder().decode(got.body), 'changed for opencode\n');
  await put(disk, 'readme.txt', 'edited outside\n');
  await fs.syncFolders();
});

test('the connected folder itself cannot be removed or renamed, and nothing in it is touched by trying', async () => {
  const shell = await createShell();
  for (const command of ['rm -rf /workspace/site', 'rm -rf /workspace/*', 'mv site elsewhere', 'rmdir site', 'rm -rf /workspace']) {
    const result = await shell.run(command);
    assert.notEqual(result.exitCode, 0, command);
    assert.match(result.output, /EBUSY|busy|not empty/, command);
  }
  await fs.flushFs();
  assert.equal(await read(disk, 'readme.txt'), 'edited outside\n');
  assert.equal((await shell.run('ls site')).output, 'new.txt\nout\nreadme.txt\nsrc\n');
});

test('closing a folder leaves the files on the computer and takes them out of the sandbox', async () => {
  await fs.detachFolder('/workspace/site');
  assert.equal(fs.existsSync('/workspace/site'), false);
  assert.equal(await read(disk, 'readme.txt'), 'edited outside\n');
  assert.deepEqual(fs.listFolders(), []);
  await assert.rejects(fs.detachFolder('/workspace/site'), /no folder is connected/);
});

test('a folder is refused where the sandbox already has files', async () => {
  fs.mkdirSync('/workspace/taken');
  fs.writeFileSync('/workspace/taken/x', 'x');
  await assert.rejects(fs.attachFolder('/workspace/taken', disk), /already there/);
});

test('a change of case alone keeps the file on a computer whose disk ignores case', async () => {
  const caseless = (dir) => ({
    ...dir,
    getDirectoryHandle: async (name, options) => caseless(await dir.getDirectoryHandle(name.toLowerCase(), options)),
    getFileHandle: (name, options) => dir.getFileHandle(name.toLowerCase(), options),
    removeEntry: (name, options) => dir.removeEntry(name.toLowerCase(), options),
  });
  const mac = fakeDirectory();
  await put(mac, 'notes.txt', 'kept\n');
  await fs.attachFolder('/workspace/mac', caseless(mac));
  fs.renameSync('/workspace/mac/notes.txt', '/workspace/mac/Notes.txt');
  await fs.flushFs();
  assert.equal(await read(mac, 'notes.txt'), 'kept\n');
  await fs.detachFolder('/workspace/mac');
});

test('a directory made on the computer is not replaced by a file the sandbox writes at its name', async () => {
  const { diskDirectory } = await import('./support/disk-directory.mjs');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const folder = mkdtempSync(`${tmpdir()}/thebird-folder-`);
  const theirs = diskDirectory(folder);
  await fs.attachFolder('/workspace/pc', theirs);
  await put(theirs, 'thing/inside.txt', 'theirs\n');
  fs.writeFileSync('/workspace/pc/thing', 'ours\n');
  await fs.flushFs();
  assert.equal(await read(theirs, 'thing/inside.txt'), 'theirs\n');
  assert.match(fs.takeWriteFailures().join(), /\/workspace\/pc\/thing:/);
  fs.unlinkSync('/workspace/pc/thing');
  await fs.detachFolder('/workspace/pc');
  rmSync(folder, { recursive: true });
});
