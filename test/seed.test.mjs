import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { buildPage } from '../desktop/page.mjs';
import { prepare } from '../scripts/prepare.mjs';
import { servePages } from './support/pages-site.mjs';

const BASE = '/thebird-almostnode/';
const work = mkdtempSync(join(tmpdir(), 'thebird-seed-'));
const site = join(work, 'site');
const context = {};

const FREDDIE = 'pgrep -f freddie/freddie[.]cjs';
const ASK = `curl -fsS http://127.0.0.1:7272/api/session.list -H 'content-type: application/json' -d '{"type":"client-request","rpcId":"test","method":"session.list","payload":{}}'`;
const INSIDE = `
  const [, pid, expression] = process.argv;
  process.kill(pid, 'SIGUSR1');
  const target = async () => {
    try {
      return (await (await fetch('http://127.0.0.1:9229/json')).json())[0];
    } catch {
      return new Promise((ok) => setTimeout(ok, 200)).then(target);
    }
  };
  const socket = new WebSocket((await target()).webSocketDebuggerUrl);
  socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true } }));
  socket.onmessage = ({ data }) => { console.log(JSON.parse(data).result.result.value); process.exit(); };`;

before(async () => {
  await buildPage({ ...await prepare(), base: BASE, out: site });
  execFileSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'seed.mjs'), '--base', BASE, '--site', site, '--cpus', '2'], { stdio: 'inherit' });
  context.pages = await servePages(site, BASE);
});

after(async () => {
  await Promise.all([context.one?.close(), context.two?.close()]);
  await context.pages?.close();
  rmSync(work, { recursive: true });
});

const open = async (visitor) => {
  const page = await visitor.newPage();
  page.setDefaultTimeout(300_000);
  await page.goto(new URL('?cpus=2&autosuspend=1', context.pages.url).href);
  await page.waitForFunction(() => globalThis.KW?.vm);
  return page;
};
const run = async (page, command) => {
  const { exitCode, stdout, stderr } = await page.evaluate((line) => KW.vm.exec('bash', ['-c', line], { user: 'root' }), command);
  assert.equal(exitCode, 0, `${command}: ${stderr}`);
  return stdout.trim();
};
const inFreddie = async (page, expression) => {
  const { exitCode, stdout, stderr } = await page.evaluate(([program, pid, code]) => KW.vm.exec('bash', ['-c', `node --input-type=module -e "$0" $(${pid}) "$1"`, program, code], { user: 'root' }), [INSIDE, FREDDIE, expression]);
  assert.equal(exitCode, 0, stderr);
  return stdout.trim();
};

test('a first visit gets a started machine, and two visitors share no key and no random numbers', async () => {
  const seen = [];
  for (const name of ['one', 'two']) {
    const visitor = context[name] = await chromium.launchPersistentContext(join(work, name), { channel: 'chrome', viewport: { width: 1280, height: 800 } });
    const page = await open(visitor);
    assert.match(await run(page, FREDDIE), /^\d+$/);
    assert.equal(JSON.parse(await run(page, ASK)).result.ok, true);
    assert.equal(await run(page, 'date -u +%F'), new Date().toISOString().slice(0, 10));
    assert.ok(!(await page.locator('body').innerText()).includes('Resumed'));
    const certificate = await run(page, 'until [ -s /var/lib/thebird/ca.crt ]; do sleep 0.2; done; cat /var/lib/thebird/ca.crt');
    const random = await inFreddie(page, "const c = process.getBuiltinModule('node:crypto'); [c.randomBytes(16).toString('hex'), c.randomUUID(), crypto.randomUUID()].join()");
    assert.match(random, /^[\da-f]{32},[\da-f-]{36},[\da-f-]{36}$/);
    seen.push(certificate, ...random.split(','));
    await visitor.route('https://other.example/**', (route) => route.fulfill({ body: 'answered', headers: { 'access-control-allow-origin': '*' } }));
    await run(page, 'curl -sS --retry 30 --retry-delay 1 --retry-all-errors https://other.example/');
    assert.equal(await inFreddie(page, "fetch('https://other.example/').then((answer) => answer.text(), (error) => String(error.cause))"), 'answered');
    context.page = page;
  }
  assert.equal(new Set(seen).size, seen.length);
});

test('a page in the background keeps the machine once it is at rest, and the next visit goes on', async () => {
  const { page, two } = context;
  await run(page, 'setsid sleep 100000 > /dev/null 2>&1 < /dev/null & echo $! > /tmp/sleeper');
  await page.evaluate(() => {
    Object.defineProperties(document, { hidden: { value: true }, visibilityState: { value: 'hidden' } });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => sessionStorage.getItem('kw-resume') === 'auto');
  await page.close();
  assert.equal(await run(await open(two), 'ps -o comm= -p $(cat /tmp/sleeper)'), 'sleep');
});
