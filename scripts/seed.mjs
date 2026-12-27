import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { parseArgs, promisify } from 'node:util';
import { constants, zstdCompress } from 'node:zlib';
import { chromium } from 'playwright-core';
import sirv from 'sirv';
import { CHUNK, piecesOf } from '../desktop/image-pieces.js';
import { serveWisp } from '../src/wisp.js';

const MEMORY = 2048;
const START_MS = 900_000;
const WINDOW_MS = 180_000;
const SETTLED_MS = 3000;
const LEVEL = 19;
const SEED_PARTS = 4;
const WINDOW_LOG = 24;
const FRAME = 2 ** WINDOW_LOG;
const OPENED = [['foot', 'foot'], ['xfce4-terminal --disable-server', 'xfce4-terminal'], ['thunar /workspace', 'thunar'], ['mousepad /etc/os-release', 'mousepad']];
const RUN = ['git --version', 'python3 -c 0', 'node -e 0', 'npm --version'];
const HEADERS = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };

const { values: { base, site, cpus } } = parseArgs({ options: {
  base: { type: 'string', default: '/' },
  site: { type: 'string', default: join(import.meta.dirname, '..', '_site') },
  cpus: { type: 'string', multiple: true, default: ['4', '2'] },
} });
const folder = join(resolve(site), 'seed');
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });

const images = join(resolve(site), 'distros');
const image = readdirSync(images).find((name) => name.endsWith('.erofs'));
const size = readdirSync(join(images, image)).reduce((sum, name) => sum + statSync(join(images, image, name)).size, 0);
const PIECE = piecesOf(size)[0][1];

const compress = promisify(zstdCompress);
const split = (bytes, length) => Array.from({ length: Math.ceil(bytes.length / length) }, (_, number) => bytes.subarray(number * length, (number + 1) * length));

const stored = async (bytes) => {
  const frames = await Promise.all(split(bytes, FRAME).map((frame) => compress(frame, { params: { [constants.ZSTD_c_compressionLevel]: LEVEL, [constants.ZSTD_c_enableLongDistanceMatching]: 1, [constants.ZSTD_c_windowLog]: WINDOW_LOG } })));
  const packed = Buffer.concat(frames);
  const file = `${createHash('sha256').update(packed).digest('hex').slice(0, 16)}.zst`;
  writeFileSync(join(folder, file), packed);
  return { file, size: bytes.length, packed: packed.length, frame: FRAME, frames: frames.map((frame) => frame.length) };
};

const reads = [];
const chunksRead = () => new Set(reads.splice(0).flatMap(([piece, from, to]) => {
  const first = Math.floor((piece * PIECE + from) / CHUNK);
  return Array.from({ length: Math.floor((piece * PIECE + to) / CHUNK) - first + 1 }, (_, at) => first + at);
}));

const files = sirv(resolve(site), { dev: true, setHeaders: (response) => Object.entries(HEADERS).forEach(([name, value]) => response.setHeader(name, value)) });
const answer = async (request, response) => {
  const url = new URL(request.url.slice(base.length - 1), 'http://site');
  request.url = url.pathname + url.search;
  const piece = /^\/distros\/[^/]+\.erofs\/(\d+)$/.exec(url.pathname);
  const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '');
  if (piece && range) reads.push([Number(piece[1]), Number(range[1]), Number(range[2])]);
  if (request.method === 'PUT') {
    const body = await buffer(request);
    const head = Number(url.searchParams.get('head'));
    const rest = body.subarray(head);
    return response.end(JSON.stringify(await Promise.all([body.subarray(0, head), ...split(rest, Math.ceil(rest.length / SEED_PARTS))].map(stored))));
  }
  return files(request, response, () => response.writeHead(404).end());
};
const [server, relaying] = [createServer(answer), createServer(answer)];
serveWisp(relaying);
const addressOf = async (served) => {
  await new Promise((ok) => served.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${served.address().port}${base}`;
};
const [address, relayAddress] = await Promise.all([server, relaying].map(addressOf));
const browser = await chromium.launch({ channel: 'chrome' });

const inMachine = async (page, command, user = 'root') => {
  const { exitCode, stdout, stderr } = await page.evaluate(([line, as]) => KW.vm.exec('bash', [as === 'root' ? '-c' : '-lc', line], { user: as }), [command, user]);
  if (exitCode !== 0) throw new Error(`${command}: ${stderr || stdout}`);
};

const BOOTED = 'until [ -e /run/thebird/booted ]; do sleep 0.2; done; date -s yesterday';
const PAGE_NETWORK = 'NETWORK=page /opt/thebird/boot/boot.sh; until [ "$(ip netns exec page ss -Hltn "sport = :443 or sport = :80" | wc -l)" = 2 ]; do sleep 0.2; done';
const AT_REST = 'until /opt/thebird/boot/rest; do :; done; sync';

const sessionOf = async () => {
  const done = (request) => new Promise((ok, fail) => Object.assign(request, { onsuccess: () => ok(request.result), onerror: () => fail(request.error) }));
  const store = async (database, name) => (await done(indexedDB.open(database))).transaction(name).objectStore(name);
  const session = await store('kwsnap:session-v2-default', 'session');
  const [meta, bytes] = await Promise.all([done(session.get('meta')), done(session.get('bytes'))]);
  const disk = await store('kwdisk:thebird-default-v1', 'blocks');
  const [blocks, contents] = await Promise.all([done(disk.getAllKeys()), done(disk.getAll())]);
  const answer = await fetch(`seed/draft?head=${blocks.length * 4096}`, { method: 'PUT', body: new Blob([...contents, bytes]) });
  return { parts: await answer.json(), blocks, meta: { ...meta, devices: { ...meta.devices, net: true } } };
};

const visit = async (query, work, at = address) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(START_MS);
  page.on('console', (message) => message.type() === 'error' && console.error(message.text()));
  page.on('pageerror', (error) => console.error(error));
  try {
    await page.goto(`${at}?mem=${MEMORY}&${query}`);
    await page.waitForFunction(() => globalThis.KW?.vm);
    return await work(page);
  } finally {
    await context.close();
  }
};

const useFreddie = async (page) => {
  await page.evaluate(() => KW.openApp('freddie'));
  await page.frameLocator('iframe[title="Freddie"]').locator('textarea:not([readonly])').waitFor();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
};

const seedOf = (count, relay) => visit(`${relay ? '' : 'net=0&'}datastore=idb&cpus=${count}`, async (page) => {
  await inMachine(page, relay ? BOOTED : `${BOOTED}; ${PAGE_NETWORK}`);
  await useFreddie(page);
  await inMachine(page, AT_REST);
  await page.evaluate(() => KW.suspend());
  const session = await page.evaluate(sessionOf);
  writeFileSync(join(folder, `${count}${relay ? '-net' : ''}.json`), JSON.stringify(session));
  console.log(`a started machine with ${count} processors${relay ? ' and a relay' : ''}: ${session.parts.reduce((sum, part) => sum + part.packed, 0)} bytes`);
}, relay ? relayAddress : address);

const firstRead = (count) => visit(`cpus=${count}`, async (page) => {
  const read = [];
  const note = (step) => {
    const more = [...chunksRead()].filter((chunk) => !read.includes(chunk));
    read.push(...more);
    console.log(`${step} reads ${more.length} more chunks of the image`);
  };
  await inMachine(page, 'until [ -e /run/thebird/booted ]; do sleep 0.2; done; pgrep -f freddie/freddie[.]cjs');
  note('the started machine');
  await useFreddie(page);
  note('Freddie');
  for (const [command, name] of OPENED) {
    const had = await page.evaluate(() => KW.wm.list().map((window) => window.id));
    await inMachine(page, `(setsid ${command} >/dev/null 2>&1 &)`, 'user');
    await page.waitForFunction((known) => KW.wm.list().some((window) => !known.includes(window.id)), had, { timeout: WINDOW_MS });
    await page.waitForTimeout(SETTLED_MS);
    await inMachine(page, `pkill -x ${name}`, 'user');
    note(command);
  }
  for (const command of RUN) {
    await inMachine(page, command, 'user');
    note(command);
  }
  return read;
});

const bootRead = (count) => visit(`net=0&datastore=idb&cpus=${count}`, async (page) => {
  await inMachine(page, `${BOOTED}; ${PAGE_NETWORK}`);
  return [...chunksRead()];
});

try {
  for (const count of cpus) await seedOf(count, false);
  await seedOf(cpus[0], true);
  chunksRead();
  const first = await firstRead(cpus.at(-1));
  chunksRead();
  const chunks = [...new Set([...first, ...await bootRead(cpus.at(-1))])];
  writeFileSync(join(folder, 'warm.json'), JSON.stringify({ image, size, chunks }));
  console.log(`what a first and a second visit read: ${chunks.length} chunks of ${CHUNK} bytes`);
} finally {
  await browser.close();
  for (const served of [server, relaying]) {
    served.closeAllConnections();
    served.close();
  }
}
