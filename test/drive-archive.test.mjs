import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { appendFile, lstat, mkdir, readFile, readlink, rename, stat, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { test } from 'node:test';
import { createArchive } from '../desktop/drive/archive-fs.js';
import { driveHost } from '../desktop/drive/host.js';
import { archiveFolder } from './support/drive-archive.mjs';
import { openSandbox, until } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

const MiB = 1024 ** 2;
const DAY = 86_400_000;

const age = async (box, path, days) => {
  const at = new Date(Date.now() - days * DAY);
  await utimes(box.path(path), at, at);
};

const isLink = (box, path) => lstat(box.path(path)).then((info) => info.isSymbolicLink());

test('only old, large, saved files outside repositories leave the disk, and come back whole', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const old = randomBytes(3 * MiB);
  await mkdir(box.path('repo/.git/objects'), { recursive: true });
  await mkdir(box.path('repo/.git/refs'));
  await writeFile(box.path('repo/.git/HEAD'), 'ref: refs/heads/main\n');
  await writeFile(box.path('repo/asset.bin'), old);
  await writeFile(box.path('old.bin'), old);
  await writeFile(box.path('fresh.bin'), old);
  await writeFile(box.path('small.txt'), 'small');
  for (const path of ['repo/asset.bin', 'old.bin', 'small.txt']) await age(box, path, 90);
  await until(() => ['repo/asset.bin', 'old.bin', 'fresh.bin', 'small.txt'].every((path) => drive.find(`thebird/box/${path}`)), box.describe);
  await until(() => box.engine.busy.size === 0 && box.engine.state.waiting === 0, box.describe);
  const freed = await box.engine.tidy();
  assert.ok(freed >= 3 * MiB, String(freed));
  assert.deepEqual(await Promise.all(['repo/asset.bin', 'old.bin', 'fresh.bin', 'small.txt'].map((path) => isLink(box, path))), [false, true, false, false]);
  const target = await readlink(box.path('old.bin'));
  const { id } = drive.find('thebird/box/old.bin');
  assert.match(target, new RegExp(`^${archiveFolder}/${id}/${old.length}-\\d+/old\\.bin$`));
  assert.deepEqual(box.engine.archived().map(({ path }) => path), ['old.bin']);
  const requests = drive.requests.length;
  await rename(box.path('old.bin'), box.path('renamed.bin'));
  await until(() => drive.find('thebird/box/renamed.bin')?.id === id, box.describe);
  assert.equal(drive.requests.slice(requests).filter(({ method }) => method !== 'GET').length, 1);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, old);
  await box.engine.want(id);
  await box.engine.want(id);
  assert.equal(await isLink(box, 'renamed.bin'), false);
  assert.deepEqual(await readFile(box.path('renamed.bin')), old);
  assert.equal(drive.find('thebird/box/renamed.bin').bytes.equals(old), true);
});

test('a file whose copy on Google Drive is not the same is never replaced', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive, { pollMs: 60_000 });
  const mine = randomBytes(2 * MiB);
  await writeFile(box.path('a.bin'), mine);
  await age(box, 'a.bin', 90);
  await until(() => drive.find('thebird/box/a.bin') && box.engine.busy.size === 0, box.describe);
  drive.write('thebird/box/a.bin', randomBytes(2 * MiB));
  await box.engine.tidy();
  assert.equal(await isLink(box, 'a.bin'), false);
  await writeFile(box.path('b.bin'), mine);
  await age(box, 'b.bin', 90);
  drive.trash('thebird/box/a.bin');
  await box.engine.tidy();
  assert.equal(await isLink(box, 'b.bin'), false);
});

test('a nearly full disk archives the files that were used longest ago, whatever their age', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive, { room: () => ({ free: 1, size: 1e9 }) });
  for (const [name, hours] of [['a', 50], ['b', 30], ['c', 0]]) {
    await writeFile(box.path(name), randomBytes(MiB));
    await age(box, name, hours / 24);
  }
  await until(() => ['a', 'b', 'c'].every((name) => drive.find(`thebird/box/${name}`)) && box.engine.busy.size === 0, box.describe);
  await box.engine.tidy();
  assert.deepEqual(await Promise.all(['a', 'b', 'c'].map((name) => isLink(box, name))), [true, true, false]);
});

test('a new machine gets large old files as links, copies and deletions of them reach Google Drive', async (t) => {
  const drive = createFakeDrive();
  const bytes = randomBytes(2 * MiB);
  drive.write('thebird/box/old.bin', bytes, new Date(Date.now() - 90 * DAY));
  drive.write('thebird/box/new.bin', bytes);
  drive.write('thebird/box/project/.git/HEAD', 'ref: refs/heads/main\n');
  drive.write('thebird/box/project/old.bin', bytes, new Date(Date.now() - 90 * DAY));
  const box = await openSandbox(t, drive);
  await until(async () => await stat(box.path('new.bin')).catch(() => false) && await isLink(box, 'old.bin'), box.describe);
  await until(() => stat(box.path('project/old.bin')).catch(() => false), box.describe);
  assert.equal(await isLink(box, 'project/old.bin'), false);
  const { symlink } = await import('node:fs/promises');
  await symlink(await readlink(box.path('old.bin')), box.path('copy.bin'));
  await until(() => drive.find('thebird/box/copy.bin'), box.describe);
  assert.equal(drive.find('thebird/box/copy.bin').bytes.equals(bytes), true);
  drive.write('thebird/box/old.bin', randomBytes(MiB + 5));
  await until(async () => (await readlink(box.path('old.bin'))).includes(`/${MiB + 5}-`), box.describe);
  await unlink(box.path('old.bin'));
  await until(() => !drive.find('thebird/box/old.bin'), box.describe);
  assert.equal(drive.find('thebird/box/copy.bin').bytes.equals(bytes), true);
});

test('the page serves an archived file piece by piece, brings it back after a full read and before a write', async () => {
  const drive = createFakeDrive();
  const bytes = randomBytes(9 * MiB + 77);
  const { id } = drive.write('x.bin', bytes);
  const { access_token: access } = JSON.parse(drive.token());
  const brought = [];
  const archive = createArchive({ token: () => access, bring: async (what) => { brought.push(what); }, fetch: drive.fetch });
  const path = `/${id}/${bytes.length}-1700000000000-x/x.bin`;
  assert.deepEqual(archive.getattr(path), { type: 'file', mode: 0o755, size: bytes.length, mtimeMs: 1700000000000, uid: 1000, gid: 1000 });
  assert.equal(archive.getattr(`/${id}`).type, 'dir');
  assert.throws(() => archive.getattr(`/${id}/x/y`), { code: 'ENOENT' });
  assert.equal(drive.requests.length, 0);
  const file = archive.open(path, { read: true });
  assert.deepEqual(Buffer.from(await file.read(5 * MiB - 10, 100)), bytes.subarray(5 * MiB - 10, 5 * MiB + 90));
  assert.equal(drive.requests.length, 1);
  const parts = [];
  for (let at = 0; at < bytes.length;) {
    const part = await file.read(at, 131072);
    parts.push(Buffer.from(part));
    at += part.length;
  }
  assert.ok(Buffer.concat(parts).equals(bytes));
  assert.equal((await file.read(bytes.length, 10)).length, 0);
  assert.equal(drive.requests.length, 5);
  assert.deepEqual(brought, [id]);
  await assert.rejects(archive.open(path, { write: true }), { code: 'ESTALE' });
  assert.deepEqual(brought, [id, id]);
  drive.offline = true;
  const other = createArchive({ token: () => access, bring: async () => { throw new Error('offline'); }, fetch: drive.fetch });
  await assert.rejects(other.open(path, { read: true }).read(0, 10), { code: 'EIO' });
  await assert.rejects(other.open(path, { write: true }), { code: 'EIO' });
});

test('the page watches Google Drive until its token or its place is refused, and an archived file waits for the next one', async (t) => {
  const drive = createFakeDrive();
  const network = globalThis.fetch;
  globalThis.fetch = drive.fetch;
  t.after(() => (globalThis.fetch = network));
  const { id } = drive.write('x.bin', 'content');
  const { commands, mounts } = driveHost({ service: async () => ({ ok: true }), facts: () => ({}) });
  const stop = new AbortController();
  t.after(() => stop.abort());
  const watch = (TOKEN, SINCE) => {
    const heard = [];
    const stdout = new WritableStream({ write: (line) => void heard.push(JSON.parse(new TextDecoder().decode(line))) });
    return { heard, ended: commands['page-watch']({ env: { TOKEN, SINCE }, stdout, signal: stop.signal }) };
  };
  const { access_token: access } = JSON.parse(drive.token());
  const file = mounts['/mnt/archive'].fs.open(`/${id}/7-1700000000000/x.bin`, { read: true });
  let content;
  const reading = file.read(0, 7).then((bytes) => (content = Buffer.from(bytes).toString()));
  const old = watch('expired', '0');
  await old.ended;
  assert.deepEqual(old.heard, [{ online: true, changed: true, hidden: false }]);
  assert.equal(content, undefined);
  const lost = watch(access, 'given-up');
  await Promise.all([lost.ended, reading]);
  assert.equal(content, 'content');
  assert.equal(lost.heard[0].changed, true);
  const good = watch(access, '0');
  await until(() => good.heard.length === 1, () => 'nothing heard');
  drive.write('x.bin', 'changed');
  await until(() => good.heard.length === 2, () => 'nothing heard');
});

test('links to files that were deleted on Google Drive for good leave the machine', async (t) => {
  const drive = createFakeDrive();
  const paths = ['old.bin', 'a/old.bin'];
  for (const path of paths) drive.write(`thebird/box/${path}`, randomBytes(2 * MiB), new Date(Date.now() - 90 * DAY));
  const box = await openSandbox(t, drive);
  const links = () => Promise.all(paths.map((path) => isLink(box, path).catch(() => false)));
  await until(async () => (await links()).every(Boolean), box.describe);
  drive.destroy('thebird/box/old.bin');
  drive.destroy('thebird/box/a');
  await until(async () => !(await links()).some(Boolean), box.describe);
  await until(() => box.engine.busy.size === 0 && box.engine.state.waiting === 0 && !box.engine.state.settling, box.describe);
  assert.deepEqual(box.engine.problems(), []);
});

test('a link to a file that this sync never held stays where it is', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await symlink(`${archiveFolder}/of-another-account/10-1/stray.bin`, box.path('stray.bin'));
  await until(() => box.engine.problems().some(({ path }) => path === 'stray.bin'), box.describe);
  assert.equal(await isLink(box, 'stray.bin'), true);
});

test('appending to a file while it is being archived keeps what was appended', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const bytes = randomBytes(8 * MiB);
  await writeFile(box.path('a.bin'), bytes);
  await age(box, 'a.bin', 90);
  await until(() => drive.find('thebird/box/a.bin') && box.engine.busy.size === 0, box.describe);
  const tidying = box.engine.tidy();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await appendFile(box.path('a.bin'), 'more');
  await tidying;
  assert.equal(await isLink(box, 'a.bin'), false);
  await until(() => drive.find('thebird/box/a.bin').bytes.length === bytes.length + 4, box.describe);
});
