import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, rename, stat, utimes, writeFile } from './support/drive-disk.mjs';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openSandbox, until, wait } from './support/drive-sandbox.mjs';
import { createFakeDrive } from './support/fake-drive.mjs';

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const MiB = 1024 ** 2;

test('an upload that loses the network goes on where it stopped', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const bytes = randomBytes(30 * MiB);
  let chunks = 0;
  drive.intercept = (url, { method }) => {
    if (method !== 'PUT') return;
    chunks += 1;
    if (chunks === 3) drive.offline = true;
    if (drive.offline) throw new TypeError('Failed to fetch');
  };
  await writeFile(box.path('big.bin'), bytes);
  await until(() => drive.offline, box.describe);
  await wait(300);
  assert.equal(drive.find('thebird/box/big.bin'), undefined);
  assert.equal(box.engine.state.online, false);
  drive.offline = false;
  await until(() => drive.find('thebird/box/big.bin'), box.describe);
  assert.equal(md5(drive.find('thebird/box/big.bin').bytes), md5(bytes));
  const sent = drive.requests.filter(({ method }) => method === 'PUT').reduce((sum, request) => sum + request.bytes, 0);
  assert.ok(sent <= 38 * MiB, `${sent} bytes were sent for ${bytes.length}`);
});

test('a download that loses the network goes on where it stopped', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  const bytes = randomBytes(5 * MiB);
  let cut = 0;
  drive.intercept = async (url, { headers }) => {
    if (url.searchParams.get('alt') !== 'media' || cut++) return;
    assert.equal(headers.get('range'), null);
    return new Response(new ReadableStream({
      async start(controller) {
        controller.enqueue(bytes.subarray(0, 2 * MiB));
        await wait(50);
        controller.error(new TypeError('network error'));
      },
    }));
  };
  drive.write('thebird/box/big.bin', bytes);
  await until(() => stat(box.path('big.bin')).catch(() => false), box.describe);
  assert.equal(md5(await readFile(box.path('big.bin'))), md5(bytes));
  assert.equal(cut, 2);
});

test('an expired token is renewed without a word', async (t) => {
  const drive = createFakeDrive({ tokenSeconds: 301 });
  const box = await openSandbox(t, drive);
  await wait(1500);
  await writeFile(box.path('a.txt'), 'a');
  await until(() => box.remote()['a.txt'] === 'a', box.describe);
  assert.ok(drive.requests.some(({ url }) => url.endsWith('/token')));
  assert.equal(box.engine.state.blocked, null);
});

test('a withdrawn permission stops the sync, keeps every file and goes on after a new sign-in', async (t) => {
  const drive = createFakeDrive({ tokenSeconds: 301 });
  const box = await openSandbox(t, drive);
  await writeFile(box.path('a.txt'), 'a');
  await until(() => box.remote()['a.txt'] === 'a', box.describe);
  drive.revoked = true;
  await until(() => box.engine.state.blocked === 'signed-out', box.describe);
  await writeFile(box.path('b.txt'), 'b');
  drive.revoked = false;
  await box.engine.resume();
  await until(() => box.remote()['b.txt'] === 'b', box.describe);
});

test('a full Google Drive is said and tried again, small changes elsewhere still arrive', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  drive.limit = 1000;
  await writeFile(box.path('a.txt'), 'x'.repeat(2000));
  await until(() => box.engine.state.full, box.describe);
  drive.write('thebird/box/b.txt', 'b');
  await until(async () => (await box.local())['b.txt'] === 'b', box.describe);
  drive.limit = Infinity;
  await box.engine.resume();
  await until(() => box.remote()['a.txt'], box.describe);
});

test('too many requests are repeated until Google takes them', async (t) => {
  const drive = createFakeDrive();
  let refused = 0;
  drive.intercept = (url, { method }) => {
    if (method !== 'POST' || !url.pathname.startsWith('/upload/') || refused >= 4) return;
    refused += 1;
    return new Response(JSON.stringify({ error: { code: 403, message: 'Rate limit', errors: [{ reason: 'userRateLimitExceeded' }] } }), { status: 403 });
  };
  const box = await openSandbox(t, drive);
  await writeFile(box.path('a.txt'), 'a');
  await until(() => box.remote()['a.txt'], box.describe);
  assert.equal(refused, 4);
});

test('a file with a wrong clock is still sent when its content changes', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await writeFile(box.path('a.txt'), 'new');
  await utimes(box.path('a.txt'), new Date('2040-01-01'), new Date('2040-01-01'));
  await until(() => box.remote()['a.txt'], box.describe);
  await writeFile(box.path('a.txt.new'), 'old clock');
  await utimes(box.path('a.txt.new'), new Date('1999-01-01'), new Date('1999-01-01'));
  await rename(box.path('a.txt.new'), box.path('a.txt'));
  await until(() => box.remote()['a.txt'] === 'old clock', box.describe);
  drive.write('thebird/box/a.txt', 'from a slow clock', new Date('1985-01-01'));
  await until(async () => (await box.local())['a.txt'] === 'from a slow clock', box.describe);
  await box.same();
});

test('a file that is written all the time is sent whole, never torn', async (t) => {
  const drive = createFakeDrive({ latency: 20 });
  const box = await openSandbox(t, drive);
  for (let i = 0; i < 60; i += 1) {
    await writeFile(box.path('log.txt'), String(i % 10).repeat(200_000));
    await wait(25);
    const there = box.remote()['log.txt'];
    if (there) assert.equal(new Set(there).size, 1);
  }
  await until(() => box.remote()['log.txt']?.[0] === '9', box.describe);
});

test('a tab closed at any moment continues without loss or duplicates', async (t) => {
  const drive = createFakeDrive();
  const { createServer } = await import('node:http');
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const part of request) parts.push(part);
    const url = request.headers['x-real-url'];
    const reply = await drive.fetch(url, { method: request.method, headers: Object.fromEntries(Object.entries(request.headers).filter(([name]) => !['host', 'connection', 'x-real-url', 'transfer-encoding'].includes(name))), body: parts.length ? Buffer.concat(parts) : undefined }).catch(() => null);
    if (!reply) return request.destroy();
    response.writeHead(reply.status, Object.fromEntries(reply.headers));
    response.end(Buffer.from(await reply.arrayBuffer()));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const disk = mkdtempSync(join(tmpdir(), 'thebird-drive-'));
  t.after(() => {
    server.close();
    rmSync(disk, { recursive: true, force: true });
  });
  const folder = drive.folder('thebird/box');
  const wanted = {};
  for (let i = 0; i < 40; i += 1) wanted[`file ${i}.txt`] = `content ${i} `.repeat(500);
  const daemon = (mode, files) => {
    const given = join(disk, `${mode}.json`);
    writeFileSync(given, JSON.stringify({ token: drive.token(), files }));
    return spawn(process.execPath, [new URL('./support/drive-daemon.mjs', import.meta.url).pathname, mode, `http://127.0.0.1:${server.address().port}/`, folder, given], { env: { ...process.env, THEBIRD_DRIVE_DISK: disk }, stdio: ['ignore', 'pipe', 'inherit'] });
  };
  const [prepared] = await once(daemon('prepare', wanted), 'exit');
  assert.equal(prepared, 0);
  for (let i = 0; i < 20; i += 1) drive.write(`thebird/box/remote ${i}.txt`, wanted[`remote ${i}.txt`] = `remote ${i}`);
  drive.latency = 15;
  let runs = 0;
  for (let round = 0; round < 8; round += 1) {
    const child = daemon('run', {});
    await once(child.stdout, 'data');
    await wait(20 + round * 35);
    child.kill('SIGKILL');
    await once(child, 'exit');
    runs += 1;
  }
  assert.equal(runs, 8);
  const last = daemon('finish', wanted);
  let said = '';
  last.stdout.on('data', (more) => (said += more));
  const [finished] = await once(last, 'close');
  assert.equal(finished, 0);
  const sorted = (tree) => Object.fromEntries(Object.entries(tree).sort());
  assert.deepEqual(sorted(JSON.parse(said)), sorted(wanted));
  assert.deepEqual(sorted(drive.tree('thebird/box')), sorted(wanted));
});

test('a place in the list of changes that Google has given up is replaced by a full look', async (t) => {
  const drive = createFakeDrive();
  const box = await openSandbox(t, drive);
  await writeFile(box.path('a.txt'), 'a');
  await box.same();
  drive.offline = true;
  await until(() => box.engine.state.online === false, box.describe);
  drive.giveUp();
  drive.write('thebird/box/c.txt', 'c');
  drive.write('thebird/box/a.txt', 'changed there');
  await writeFile(box.path('d.txt'), 'd');
  drive.offline = false;
  await until(async () => (await box.local())['c.txt'], box.describe);
  await box.same();
  assert.deepEqual(await box.local(), { 'a.txt': 'changed there', 'c.txt': 'c', 'd.txt': 'd' });
});
