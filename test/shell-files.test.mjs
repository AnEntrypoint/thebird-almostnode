import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './support/fake-opfs.mjs';
import { freshShell, fs } from './support/shell-engine.mjs';

const opfs = fakeDirectory();
Object.defineProperty(globalThis.navigator, 'storage', { value: { getDirectory: async () => opfs }, configurable: true });
await fs.hydrate();
fs.mkdirSync('/workspace', { recursive: true });

const { downloadCommand, folderCommand, receiveFiles, sandboxCommand, uploadCommand } = await import('../web/shell-files.js');
const { exportSandbox, importSandbox, readSandbox } = await import('../web/sandbox-archive.js');
const { readZip } = await import('../web/shell-archive.js');

const fileOf = (text) => new Blob([text]);

const ui = (answers = {}) => {
  const saved = [];
  return { saved, saveFile: async (file) => saved.push(file), pickFiles: async () => answers.files ?? null, pickFolder: async () => answers.folder ?? null, askFolderPermission: async () => answers.permission ?? 'denied' };
};

test('upload puts chosen files and folders in the directory and reports what was replaced', async () => {
  const sh = await freshShell('upload');
  sh.put('keep.txt', 'old');
  const chosen = [{ path: 'keep.txt', file: fileOf('new') }, { path: 'dir', directory: true }, { path: 'dir/a.bin', file: fileOf(new Uint8Array([0, 255, 128])) }, { path: 'dir/empty', directory: true }, { path: '../escape', file: fileOf('x') }];
  const result = await uploadCommand([], { cwd: sh.home }, { ui: ui({ files: chosen }) });
  assert.equal(result.exitCode, 1);
  assert.equal(result.stdout, `uploaded 2 files (6 B) to ${sh.home}: keep.txt dir/ (1 replaced)\nupload: ../escape: not a usable name\n`);
  assert.equal(sh.read('keep.txt'), 'new');
  assert.deepEqual(sh.read('dir/a.bin', null), Buffer.from([0, 255, 128]));
  assert.equal(sh.has('dir/empty'), true);
  assert.equal(sh.has('../escape'), false);
  assert.equal((await uploadCommand([], { cwd: sh.home }, { ui: ui() })).stderr, 'upload: cancelled\n');
  assert.equal((await uploadCommand(['keep.txt'], { cwd: sh.home }, { ui: ui() })).exitCode, 1);
  assert.match((await receiveFiles(`${sh.home}/dir`, [{ path: 'x', file: fileOf('y') }])).text, /^uploaded 1 file /);
});

test('download saves one file as it is and a folder or several names as one zip', async () => {
  const sh = await freshShell('download');
  sh.put('a.txt', 'aaa');
  sh.put('tree/b.txt', 'bbb');
  sh.put('tree/deeper/c.txt', 'ccc');
  const one = ui();
  assert.equal((await downloadCommand(['a.txt'], { cwd: sh.home }, { ui: one })).stdout, 'downloading a.txt (3 B)\n');
  assert.equal(new TextDecoder().decode(one.saved[0].bytes), 'aaa');
  const many = ui();
  await downloadCommand(['tree'], { cwd: sh.home }, { ui: many });
  assert.equal(many.saved[0].name, 'tree.zip');
  assert.deepEqual(readZip(many.saved[0].bytes).map((entry) => entry.name), ['tree/', 'tree/b.txt', 'tree/deeper/', 'tree/deeper/c.txt']);
  const both = ui();
  const partial = await downloadCommand(['a.txt', 'tree', 'nothing', '-o', 'pack'], { cwd: sh.home }, { ui: both });
  assert.equal(partial.exitCode, 1);
  assert.match(partial.stderr, /nothing: No such file or directory/);
  assert.equal(both.saved[0].name, 'pack.zip');
  assert.equal((await downloadCommand([], { cwd: sh.home }, { ui: ui() })).exitCode, 2);
});

test('folder says so where the browser has no File System Access API, and connects, lists and closes a folder where it has', async () => {
  const unsupported = await folderCommand(['open'], {}, { ui: ui({ folder: { unsupported: true } }) });
  assert.equal(unsupported.exitCode, 1);
  assert.match(unsupported.stderr, /File System Access API, which Chrome and Edge have/);
  assert.equal((await folderCommand(['open'], {}, { ui: ui() })).stderr, 'folder: cancelled\n');
  const disk = fakeDirectory();
  const writable = await (await disk.getFileHandle('note', { create: true })).createWritable();
  await writable.write('hi');
  await writable.close();
  const opened = await folderCommand(['open', 'mine'], {}, { ui: ui({ folder: { handle: disk, name: 'mine' } }) });
  assert.equal(opened.stdout, 'connected "mine" at /workspace/mine: 1 file; changes there are written to your computer\n');
  const second = await folderCommand(['open'], {}, { ui: ui({ folder: { handle: fakeDirectory(), name: 'mine' } }) });
  assert.match(second.stdout, /at \/workspace\/mine-2: 0 files/);
  assert.equal((await folderCommand([], {})).stdout, '/workspace/mine  connected\n/workspace/mine-2  connected\n');
  assert.match((await folderCommand(['close', 'mine-2'], { cwd: '/workspace' })).stdout, /disconnected \/workspace\/mine-2/);
  assert.match((await folderCommand(['reconnect', 'mine'], {}, { ui: ui() })).stdout, /already connected/);
  assert.equal((await folderCommand(['close', 'nothing'], {})).exitCode, 1);
  await folderCommand(['close', 'mine'], {});
});

test('a sandbox export restores files, modes, times and links, and leaves connected folders alone', async () => {
  const sh = await freshShell('sandbox');
  sh.put('bin/tool', '#!/bin/sh\necho tool\n');
  sh.put('data', Buffer.from([1, 2, 3, 0, 255]));
  await sh.run('chmod 750 bin/tool; ln -s bin/tool soft; ln data hard; mkdir empty');
  fs.setAttrSync(`${sh.home}/data`, true, 'mtime', Date.parse('2001-02-03T04:05:06Z'));
  const freddie = await (await opfs.getDirectoryHandle('thebird-freddie', { create: true })).getDirectoryHandle('sessions', { create: true });
  const kept = await (await freddie.getFileHandle('one.json', { create: true })).createWritable();
  await kept.write('{"a":1}');
  await kept.close();
  const disk = fakeDirectory();
  const writable = await (await disk.getFileHandle('outside', { create: true })).createWritable();
  await writable.write('on the computer');
  await writable.close();
  await fs.attachFolder('/workspace/disk', disk);

  const exported = await exportSandbox();
  assert.match(exported.name, /^thebird-sandbox-\d{8}-\d{4}\.tar\.gz$/);
  assert.deepEqual(exported.parts, ['files', 'freddie']);
  assert.deepEqual(exported.skipped, ['/workspace/disk']);
  const { members } = await readSandbox(exported.bytes);
  assert.equal(members.some((member) => member.path.includes('disk/') || member.path.startsWith('.thebird')), false);

  await sh.run('rm -r bin soft hard data empty; echo later > later.txt');
  await freddie.removeEntry('one.json');
  const result = await importSandbox(exported.bytes);
  assert.deepEqual(result.kept, ['/workspace/disk']);
  assert.equal(fs.statSync(`${sh.home}/data`).mtimeMs, Date.parse('2001-02-03T04:05:06Z'));
  assert.equal(sh.has('later.txt'), false);
  assert.equal((await sh.run('./soft; stat -c %a bin/tool; readlink soft; echo x >> hard; wc -c < data; test -d empty && echo dir')).output, 'tool\n750\nbin/tool\n7\ndir\n');
  const restored = await (await opfs.getDirectoryHandle('thebird-freddie')).getDirectoryHandle('sessions');
  assert.equal(await (await (await restored.getFileHandle('one.json')).getFile()).text(), '{"a":1}');
  assert.equal(await (await (await disk.getFileHandle('outside')).getFile()).text(), 'on the computer');
  assert.equal(fs.readFileSync('/workspace/disk/outside', 'utf8'), 'on the computer');
  await fs.detachFolder('/workspace/disk');
});

test('the sandbox command asks before replacing and refuses a file that is not an export', async () => {
  const sh = await freshShell('sandbox-command');
  sh.put('x.tar.gz', 'not an archive');
  assert.match((await sandboxCommand(['import', 'x.tar.gz'], { cwd: sh.home })).stderr, /replaces every file/);
  await assert.rejects(sandboxCommand(['import', '--yes', 'x.tar.gz'], { cwd: sh.home }), /not a sandbox export/);
  const saved = await sandboxCommand(['export', 'all.tar.gz'], { cwd: sh.home });
  assert.match(saved.stdout, /^exported \d+ files? \(.*\) to all\.tar\.gz/);
  assert.equal((await sandboxCommand(['import', '--yes', 'all.tar.gz'], { cwd: sh.home })).exitCode, 0);
  assert.equal(sh.read('x.tar.gz'), 'not an archive');
  const out = ui();
  await sandboxCommand(['export'], {}, { ui: out });
  assert.match(out.saved[0].name, /\.tar\.gz$/);
  assert.equal((await sandboxCommand(['wipe'], {})).exitCode, 2);
});
