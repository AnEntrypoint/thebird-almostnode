import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { after, before, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { pageNetwork } from '../desktop/network/serve.js';
import { IMAGE, imageDir } from '../src/linux-image.js';
import { sdk } from '../src/unkernel.js';

const { createKernel, nodeFs } = await sdk();
const distro = join(imageDir(), IMAGE);
const skip = existsSync(distro) ? false : 'the image is not built';
const guest = { fs: nodeFs(join(import.meta.dirname, '..', 'guest')), readOnly: true };
const context = {};
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const MIB = 1024 ** 2;
const EVENTS = 5;

const answers = {
  '/echo': async (request, response) => response.end(`${request.method} ${sha256(await buffer(request))}`),
  '/large': (request, response) => response.end(context.large),
  '/events': async (request, response) => {
    for (let at = 0; at < EVENTS; at++) {
      response.write(`data: ${at}\n\n`);
      await wait(500);
    }
    response.end();
  },
  '/cut': (request, response) => {
    response.writeHead(200, { 'content-length': MIB }).write('begun');
    setTimeout(() => response.destroy(), 300);
  },
  '/late': async (request, response) => {
    await wait(2000);
    response.end('late');
  },
};

const start = (restore) => createKernel({ distro, restore, memoryMiB: 1024, commands: { 'page-network': pageNetwork(() => {}) }, mounts: { '/opt/thebird': guest } });
const begin = (vm) => vm.exec('bash', ['/opt/thebird/boot/boot.sh'], { user: 'root', env: { NETWORK: 'page', SANDBOX: 'box' } });
const boot = async (restore) => {
  const vm = await start(restore);
  const { exitCode, stderr } = await begin(vm);
  assert.equal(exitCode, 0, stderr);
  return vm;
};

const sh = async (command, user = 'user') => {
  const { exitCode, stdout, stderr } = await context.vm.exec('bash', ['-lc', command], { user });
  return exitCode === 0 ? stdout.trim() : `${exitCode} ${stderr.trim()}`;
};
const site = (path) => `http://host.internal:${context.server.address().port}${path}`;
const connected = () => sh(`curl -sS ${site('/large')} | wc -c`);

before(async () => {
  if (skip) return;
  context.large = randomBytes(8 * MIB);
  context.server = createServer((request, response) => (answers[request.url] ?? answers['/echo'])(request, response));
  await new Promise((done) => context.server.listen(0, '127.0.0.1', done));
  context.vm = await boot();
});

after(() => {
  context.vm?.stop();
  context.server?.closeAllConnections();
  context.server?.close();
});

test('the first shell stands in the workspace and the machine knows its sandbox', { skip }, async () => {
  assert.equal(await sh('pwd; stat -c %U .; cat /run/thebird/sandbox'), '/workspace\nuser\nbox');
});

test('a service is started once, and again after it died', { skip }, async () => {
  const start = '/opt/thebird/boot/start.sh /tmp/probe/serve';
  await sh(`mkdir -p /tmp/probe; printf '#!/bin/bash\\nid -un; pwd; echo $$ >> /tmp/probe/pids; sleep 1000 & exec sleep 1000' > /tmp/probe/serve; chmod +x /tmp/probe/serve`);
  const started = async (count) => {
    await sh(start, 'root');
    return sh(`timeout 20 bash -c 'until [ "$(cat /tmp/probe/pids 2> /dev/null | wc -l)" -ge ${count} ]; do sleep 0.2; done'; wc -l < /tmp/probe/pids`);
  };
  assert.equal(await started(1), '1');
  await sh(start, 'root');
  await wait(1000);
  assert.equal(await sh('cat /run/thebird/probe.log; wc -l < /tmp/probe/pids'), 'user\n/workspace\n1');
  await sh('kill $(tail -n 1 /tmp/probe/pids); sleep 1');
  assert.equal(await started(2), '2');
});

test('a program reaches any port of the computer of the user, with whole answers and whole uploads', { skip, timeout: 300_000 }, async () => {
  assert.equal(await connected(), String(context.large.length));
  assert.equal(await sh(`curl -sS ${site('/large')} | sha256sum`), `${sha256(context.large)}  -`);
  const [method, sent, had] = (await sh(`head -c 20000000 /dev/urandom > /tmp/up; curl -sS -T /tmp/up ${site('/echo')}; echo " $(sha256sum < /tmp/up)"`)).split(/\s+/);
  assert.deepEqual([method, sent], ['PUT', had]);
});

test('many answers at once, late ones and streamed ones arrive as they come', { skip, timeout: 300_000 }, async () => {
  assert.equal(await sh(`time -p (seq 30 | xargs -P 30 -I{} curl -sS ${site('/late')}) 2> /tmp/took; grep -c . /tmp/took`), `${'late'.repeat(30)}3`);
  const gaps = await sh(`curl -sSN ${site('/events')} | while read -r line; do [ -z "$line" ] || date +%s%3N; done`);
  const times = gaps.split('\n').map(Number);
  assert.equal(times.length, EVENTS);
  assert.ok(times.at(-1) - times[0] > 1000, gaps);
});

test('a cut answer and a site that does not answer are errors for the program', { skip }, async () => {
  assert.match(await sh(`curl -sS ${site('/cut')} -o /dev/null`), /^18 /);
  globalThis.location = new URL('https://thebird.example/');
  assert.match(await sh('curl -sSi http://host.internal:9/'), /502 thebird: no program on your computer answered at localhost:9/);
});

test('after a suspend the mount, the services and the page network work again', { skip, timeout: 300_000 }, async () => {
  const pids = await sh('wc -l < /tmp/probe/pids');
  const snapshot = await context.vm.snapshot({ stop: true });
  context.vm = await boot(snapshot);
  assert.equal(await sh('head -n 1 /opt/thebird/boot/boot.sh'), '#!/bin/bash');
  await sh('/opt/thebird/boot/start.sh /tmp/probe/serve', 'root');
  await wait(1000);
  assert.equal(await sh('wc -l < /tmp/probe/pids'), pids);
  assert.equal(await connected(), String(context.large.length));
  await sh('kill $(tail -n 1 /tmp/probe/pids); sleep 1');
  await sh('/opt/thebird/boot/start.sh /tmp/probe/serve', 'root');
  await wait(2000);
  assert.equal(await sh('wc -l < /tmp/probe/pids'), String(Number(pids) + 1));
});

test('a machine that is suspended in the middle of its start gets its network when it goes on', { skip, timeout: 300_000 }, async () => {
  context.vm.stop();
  const vm = await start();
  begin(vm).catch(() => {});
  await vm.exec('bash', ['-c', 'until [ -e /run/netns/page ]; do :; done'], { user: 'root' });
  const snapshot = await vm.snapshot({ stop: true });
  context.vm = await boot(snapshot);
  assert.equal(await connected(), String(context.large.length));
});
