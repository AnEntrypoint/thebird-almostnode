import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { driveHost, PORT } from '../desktop/drive/host.js';
import { IMAGE, imageDir } from '../src/linux-image.js';
import { sdk } from '../src/unkernel.js';
import { createFakeDrive } from './support/fake-drive.mjs';

const { createKernel, nodeFs } = await sdk();
const MiB = 1024 ** 2;
const image = join(imageDir(), IMAGE);
const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');

const until = async (holds, what, ms = 60_000) => {
  const start = performance.now();
  for (;;) {
    const value = await holds();
    if (value) return Math.round(performance.now() - start);
    if (performance.now() - start > ms) throw new Error(`it did not happen in ${ms} ms: ${await what()}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

test('in the machine: a file is saved, changed on Google Drive, archived, read and written again', { skip: existsSync(image) ? false : 'the image is not built', timeout: 400_000 }, async (t) => {
  const drive = createFakeDrive({ latency: 60 });
  const network = globalThis.fetch;
  globalThis.fetch = drive.fetch;
  t.after(() => (globalThis.fetch = network));
  let vm;
  const service = (path, options) => vm.fetch(`http://127.0.0.1:${PORT}${path}`, options);
  const start = (restore) => {
    const { commands, mounts } = driveHost({ service, facts: () => ({ sandbox: 'default' }) });
    return createKernel({ distro: image, restore, worker: true, cpus: 2, memory: 1536, commands, mounts: { ...mounts, '/opt/thebird': { fs: nodeFs(join(import.meta.dirname, '..', 'guest')), readOnly: true } } });
  };
  vm = await start();
  t.after(() => vm.close?.() ?? vm.stop?.());
  const root = await vm.exec('bash', ['/opt/thebird/boot/boot.sh'], { user: 'root', env: { NETWORK: 'kernel' } });
  assert.equal(root.exitCode, 0, root.stderr);
  await vm.exec('mount', ['-t', 'tmpfs', '-o', 'size=48m,uid=1000,gid=1000,mode=755', 'tmpfs', '/workspace'], { user: 'root' });

  const sh = async (command) => {
    const { exitCode, stdout, stderr } = await vm.exec('bash', ['-lc', `cd /workspace; ${command}`], { user: 'user' });
    assert.equal(exitCode, 0, `${command}: ${stderr}`);
    return stdout.trim();
  };
  const status = async () => (await service('/status.json')).json();
  const act = async (name, options) => (await service('/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, ...options }) })).json();
  const log = () => sh(`tail -n 20 /run/thebird/drive.log; curl -s http://127.0.0.1:${PORT}/status.json`);
  const measured = (what, value) => t.diagnostic(`${what}: ${value}`);

  await vm.exec('flock', ['/run/thebird/drive.lock', 'true'], { user: 'root' });
  assert.equal(await sh("pgrep -f '^node /opt/thebird/drive' || echo none"), 'none');
  const started = await vm.exec('bash', ['/opt/thebird/boot/start.sh', '/opt/thebird/drive/serve'], { user: 'root' });
  assert.equal(started.exitCode, 0, started.stderr);
  measured('its page answers, ms after its start', await until(() => service('/').then(({ ok }) => ok, () => false), log));
  measured('the status answers, ms later', await until(() => status().catch(() => false), log));
  assert.equal((await status()).phase, 'no-client');
  assert.equal((await act('client', { id: 'test.apps.googleusercontent.com', secret: 'x' })).ok, true);
  await sh('echo first > a.txt');
  assert.equal((await act('connect')).ok, true);
  drive.allowed = true;
  measured('allowed to everything saved, ms', await until(async () => (await status()).line === 'Everything is saved to Google Drive.', log));
  assert.equal(drive.tree('thebird/default')['a.txt'], 'first\n');

  await sh('echo second > a.txt');
  measured('save to uploaded, ms', await until(() => drive.tree('thebird/default')['a.txt'] === 'second\n', log));
  drive.write('thebird/default/a.txt', 'from Drive\n');
  measured('change on Drive to the local file, ms', await until(async () => await sh('cat a.txt') === 'from Drive', log));

  const big = randomBytes(24 * MiB);
  drive.write('thebird/default/film.bin', big, new Date('2020-01-01'));
  await until(async () => await sh('readlink film.bin || true') !== '', log);
  measured('first byte of an archived file', await sh('S=$(date +%s%N); head -c 1 film.bin > /dev/null; E=$(date +%s%N); echo $(((E-S)/1000000)) ms'));
  measured('24 MB of an archived file', await sh('S=$(date +%s%N); md5sum < film.bin | cut -c1-32 > /tmp/sum; E=$(date +%s%N); echo $(((E-S)/1000000)) ms'));
  assert.equal(await sh('cat /tmp/sum'), md5(big));
  measured('read to the end to back on the disk, ms', await until(async () => await sh('test -L film.bin || echo back') === 'back', log));
  assert.equal(await sh('md5sum < film.bin | cut -c1-32'), md5(big));

  const log2 = randomBytes(2 * MiB);
  drive.write('thebird/default/old.log', log2, new Date('2020-01-01'));
  await until(async () => await sh('readlink old.log || true') !== '', log);
  await sh('echo more >> old.log');
  assert.equal(await sh('test -L old.log || tail -c 5 old.log'), 'more');
  await until(() => drive.find('thebird/default/old.log').bytes.length === log2.length + 5, log);
  assert.equal(md5(drive.find('thebird/default/old.log').bytes.subarray(0, log2.length)), md5(log2));

  await sh('mkdir many; for i in $(seq 200); do echo $i > many/$i.txt; done');
  measured('200 small files saved, ms', await until(() => Object.keys(drive.tree('thebird/default/many')).length === 200, log));
  await sh('git init -q project; cd project; git -c user.name=a -c user.email=a@b.c commit -q --allow-empty -m first');
  measured('commit to saved history, ms', await until(() => drive.find('thebird/default/project/.git/state.tgz'), log));
  await until(async () => (await status()).line === 'Everything is saved to Google Drive.', log);

  drive.write('thebird/default/huge.bin', randomBytes(40 * MiB));
  await until(async () => await sh('readlink huge.bin || true') !== '', log);
  const refused = await vm.exec('bash', ['-c', 'echo more >> /workspace/huge.bin'], { user: 'user' });
  assert.match(refused.stderr, /No space left on device/);
  for (let i = 0; i < 25; i += 1) drive.write(`thebird/default/photos/${i}.jpg`, randomBytes(1e6));
  await until(async () => /^The disk of this machine is full: \d+ files? could not be fetched from Google Drive\.$/.test((await status()).line), log);
  assert.equal(await sh('cat a.txt'), 'from Drive');
  await sh('rm film.bin old.log');
  await act('resume');
  await until(async () => await sh('ls photos | wc -l') === '25' && (await status()).line === 'Everything is saved to Google Drive.', log);

  const pid = await sh("pgrep -f '^node /opt/thebird/drive'");
  const ticks = async () => (await sh(`cut -d' ' -f14-17 /proc/${pid}/stat`)).split(' ').reduce((sum, value) => sum + Number(value), 0);
  const before = await ticks();
  await new Promise((resolve) => setTimeout(resolve, 20_000));
  measured('processor time when idle, % of one', ((await ticks()) - before) / 20);
  measured('memory', await sh(`grep -E 'VmRSS|RssAnon' /proc/${pid}/status | tr -s '\\t\\n ' ' '`));

  await vm.exec('bash', ['-c', "kill $(pgrep -f '[/]opt/thebird/drive/')"], { user: 'root' });
  await until(async () => !await status().catch(() => false), log);
  await vm.exec('bash', ['/opt/thebird/boot/start.sh', '/opt/thebird/drive/run'], { user: 'root' });
  measured('after a restart of the machine to everything looked at, ms', await until(async () => (await status().catch(() => ({}))).line === 'Everything is saved to Google Drive.', log));
  assert.equal((await sh('cat /run/thebird/drive.log')).split('\n').filter((line) => /Error/.test(line)).join('\n'), '');

  const rests = async () => (await vm.exec('bash', ['/opt/thebird/boot/rest'], { user: 'root' })).exitCode === 0;
  await until(rests, log);
  drive.intercept = (url, { method }) => (method === 'GET' || url.pathname === '/token' ? null : new Response('{}', { status: 400 }));
  await sh('echo late > late.txt');
  await until(async () => (await status()).problems.length > 0, log);
  assert.equal(await sh('ls /run/thebird/drive-working'), '/run/thebird/drive-working');
  assert.equal(await rests(), false);
  drive.intercept = null;
  await until(() => drive.tree('thebird/default')['late.txt'], log);
  await until(rests, log);

  const held = await vm.snapshot({ stop: true });
  drive.giveUp();
  drive.write('thebird/default/a.txt', 'while it was held\n');
  vm = await start(held);
  measured('after a restored machine, a change made on Drive meanwhile to the local file, ms', await until(async () => await sh('cat a.txt') === 'while it was held', log));
  await sh('echo after > after.txt');
  measured('after a restored machine, save to uploaded, ms', await until(() => drive.tree('thebird/default')['after.txt'], log));
  await until(async () => (await status()).line === 'Everything is saved to Google Drive.', log);
});
