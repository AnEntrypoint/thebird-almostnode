import { createHash } from 'node:crypto';
import { createWriteStream, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { createGzip } from 'node:zlib';
import { chromium } from 'playwright-core';
import sirv from 'sirv';

const MEMORY = 2048;
const START_MS = 900_000;
const HEADERS = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };

const { values: { base, site, cpus } } = parseArgs({ options: {
  base: { type: 'string', default: '/' },
  site: { type: 'string', default: join(import.meta.dirname, '..', '_site') },
  cpus: { type: 'string', multiple: true, default: ['4', '2'] },
} });
const folder = join(resolve(site), 'seed');
mkdirSync(folder, { recursive: true });

const packed = async (request) => {
  const draft = join(folder, 'draft');
  const hash = createHash('sha256');
  await pipeline(request, createGzip({ level: 9 }), async function* (parts) {
    for await (const part of parts) {
      hash.update(part);
      yield part;
    }
  }, createWriteStream(draft));
  const name = `${hash.digest('hex').slice(0, 16)}.bin`;
  renameSync(draft, join(folder, name));
  return name;
};

const files = sirv(resolve(site), { dev: true, setHeaders: (response) => Object.entries(HEADERS).forEach(([name, value]) => response.setHeader(name, value)) });
const server = createServer(async (request, response) => {
  request.url = request.url.slice(base.length - 1);
  if (request.method === 'PUT') return response.end(await packed(request));
  return files(request, response, () => response.writeHead(404).end());
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const address = `http://127.0.0.1:${server.address().port}${base}`;
const browser = await chromium.launch({ channel: 'chrome' });

const inMachine = async (page, command) => {
  const { exitCode, stdout, stderr } = await page.evaluate((line) => KW.vm.exec('bash', ['-c', line], { user: 'root' }), command);
  if (exitCode !== 0) throw new Error(`${command}: ${stderr || stdout}`);
};

const BOOTED = 'until [ -e /run/thebird/booted ]; do sleep 0.2; done; date -s yesterday; NETWORK=page /opt/thebird/boot/boot.sh; until [ "$(ip netns exec page ss -Hltn "sport = :443 or sport = :80" | wc -l)" = 2 ]; do sleep 0.2; done';
const AT_REST = 'until /opt/thebird/boot/rest; do :; done; sync';

const sessionOf = async () => {
  const done = (request) => new Promise((ok, fail) => Object.assign(request, { onsuccess: () => ok(request.result), onerror: () => fail(request.error) }));
  const store = async (database, name) => (await done(indexedDB.open(database))).transaction(name).objectStore(name);
  const session = await store('kwsnap:session-v2-default', 'session');
  const [meta, bytes] = await Promise.all([done(session.get('meta')), done(session.get('bytes'))]);
  const disk = await store('kwdisk:thebird-default-v1', 'blocks');
  const [blocks, contents] = await Promise.all([done(disk.getAllKeys()), done(disk.getAll())]);
  const answer = await fetch('seed/draft', { method: 'PUT', body: new Blob([...contents, bytes]) });
  return { file: await answer.text(), blocks, meta: { ...meta, devices: { ...meta.devices, net: true } } };
};

try {
  for (const count of cpus) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(START_MS);
    page.on('console', (message) => message.type() === 'error' && console.error(message.text()));
    page.on('pageerror', (error) => console.error(error));
    await page.goto(`${address}?net=0&datastore=idb&mem=${MEMORY}&cpus=${count}`);
    await page.waitForFunction(() => globalThis.KW?.vm);
    await inMachine(page, BOOTED);
    await page.evaluate(() => KW.openApp('freddie'));
    await page.frameLocator('iframe[title="Freddie"]').locator('textarea:not([readonly])').waitFor();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await inMachine(page, AT_REST);
    await page.evaluate(() => KW.suspend());
    const session = await page.evaluate(sessionOf);
    writeFileSync(join(folder, `${count}.json`), JSON.stringify(session));
    console.log(`a started machine with ${count} processors: ${statSync(join(folder, session.file)).size} bytes`);
    await context.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
