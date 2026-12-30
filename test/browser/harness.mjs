import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { contentType } from '../../src/web-host.js';

const playwright = createRequire(import.meta.url)('playwright');
const root = resolve(import.meta.dirname, '..', '..');
export const SITE = resolve(process.env.SITE_DIR ?? join(root, '_site'));
const RESULTS = resolve(process.env.TEST_RESULTS_DIR ?? join(root, 'test-results'));
export const BROWSER = process.env.BROWSER_UNDER_TEST ?? 'chromium';
const BASE = '/thebird/';
const BOOT_MS = 120000;
const STEP_MS = 90000;
const TEST_MS = 300000;

const listen = (server) => new Promise((ok, fail) => {
  server.once('error', fail);
  server.listen(0, '127.0.0.1', () => ok('http://127.0.0.1:' + server.address().port));
});
const close = (server) => new Promise((ok) => {
  server.closeAllConnections();
  server.close(ok);
});

const pagesServer = () => createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://site').pathname);
  const target = path.startsWith(BASE) ? resolve(SITE, '.' + sep + path.slice(BASE.length)) : null;
  const inside = target && (target === SITE || target.startsWith(SITE + sep));
  const file = inside && (path.endsWith('/') ? join(target, 'index.html') : target);
  const info = file && (await stat(file).catch(() => null));
  if (!info?.isFile()) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': contentType(file), 'content-length': info.size, 'cache-control': 'max-age=600' });
  createReadStream(file).pipe(res);
});

const noInternet = () => {
  const server = createServer((req, res) => res.writeHead(403).end('browser tests run without the internet'));
  server.on('connect', (req, socket) => {
    socket.on('error', (error) => {
      if (error.code !== 'ECONNRESET' && error.code !== 'EPIPE') throw error;
    });
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });
  return server;
};

const launch = async (proxy) => {
  const profile = await mkdtemp(join(tmpdir(), 'thebird-browser-'));
  const context = await playwright[BROWSER].launchPersistentContext(profile, {
    ...(BROWSER === 'chromium' ? { channel: 'chromium' } : {}),
    proxy: { server: proxy, bypass: '127.0.0.1' },
    viewport: { width: 1280, height: 800 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  const log = [];
  const uncaught = [];
  page.on('pageerror', (error) => uncaught.push(error.stack ?? error.message));
  page.on('console', (message) => log.push(message.type() + ': ' + message.text()));
  return {
    page,
    log,
    uncaught,
    close: async () => {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    },
  };
};

const terminal = (page) => {
  const screen = () => page.evaluate(() => globalThis.thebird?.text() ?? '');
  const until = (predicate, argument, timeout = STEP_MS) => page.waitForFunction(predicate, argument, { timeout, polling: 100 });
  return {
    page,
    screen,
    until,
    ready: async () => {
      await until(() => document.body?.dataset.shellMs || document.body?.dataset.engine === 'failed', null, BOOT_MS);
      assert.equal(await page.evaluate(() => document.body.dataset.engine), 'ready', await screen());
    },
    enter: async (line) => {
      await page.keyboard.type(line);
      await page.keyboard.press('Enter');
    },
    see: (text, timeout) => until((wanted) => globalThis.thebird.text().includes(wanted), text, timeout),
    prompt: () => until(() => !document.body.dataset.busy && !document.body.dataset.tui && /\/workspace>\s*$/.test(globalThis.thebird.text())),
    focus: () => page.locator('#terminal .xterm-screen').click(),
  };
};

const keep = async (name, browser) => {
  const directory = join(RESULTS, BROWSER);
  const file = join(directory, name.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
  await mkdir(directory, { recursive: true });
  await browser.page.screenshot({ path: file + '.png' }).catch((error) => browser.log.push('screenshot failed: ' + error.message));
  const text = await terminal(browser.page).screen().catch((error) => 'screen unreadable: ' + error.message);
  await writeFile(file + '.log', ['address: ' + browser.page.url(), '--- terminal', text, '--- uncaught', ...browser.uncaught, '--- console', ...browser.log, ''].join('\n'));
};

export const siteTest = (name, body) => test(BROWSER + ': ' + name, { timeout: TEST_MS }, async () => {
  assert.ok(await stat(join(SITE, 'thebird-package.json')).catch(() => null), 'no built site at ' + SITE + ': run node scripts/build-pages.mjs');
  const site = pagesServer();
  const proxy = noInternet();
  const url = (await listen(site)) + BASE;
  const browser = await launch(await listen(proxy));
  try {
    await browser.page.goto(url);
    const shell = terminal(browser.page);
    await shell.ready();
    await shell.focus();
    await body(shell);
    assert.deepEqual(browser.uncaught, [], 'the page threw');
  } catch (error) {
    await keep(name, browser);
    throw error;
  } finally {
    await browser.close();
    await Promise.all([close(site), close(proxy)]);
  }
});
