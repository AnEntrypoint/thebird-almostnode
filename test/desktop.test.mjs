import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { buildPage } from '../desktop/page.mjs';
import { prepare } from '../scripts/prepare.mjs';
import { servePages } from './support/pages-site.mjs';

const BASE = '/thebird-almostnode/';
const OTHER_SITE = 'https://other.example';
const work = mkdtempSync(join(tmpdir(), 'thebird-desktop-'));
const site = join(work, 'site');
const context = {};

before(async () => {
  await buildPage({ ...await prepare(), base: BASE, out: site });
  context.pages = await servePages(site, BASE);
  context.browser = await chromium.launchPersistentContext(join(work, 'profile'), { channel: 'chrome', viewport: { width: 1280, height: 800 } });
  context.browser.setDefaultTimeout(300_000);
});

after(async () => {
  await context.browser?.close();
  await context.pages?.close();
  rmSync(work, { recursive: true });
});

const screen = (page, text) => page.waitForFunction((wanted) => globalThis.KW?.screenText?.().includes(wanted), text);
const booted = async (page) => {
  await screen(page, 'Welcome to Debian');
  await page.waitForFunction(() => KW.vm);
  await run(page, 'until [ -e /run/thebird/booted ]; do sleep 0.2; done');
};
const visit = async (page, address = '') => {
  await page.goto(new URL(address, context.pages.url).href);
  await booted(page);
};
const run = async (page, command) => {
  const { exitCode, stdout, stderr } = await page.evaluate((line) => KW.vm.exec('bash', ['-lc', line]), command);
  assert.equal(exitCode, 0, `${command}: ${stderr}`);
  return stdout.trim();
};
const launch = async (page, title) => {
  await page.bringToFront();
  await page.keyboard.press('Control+Shift+O');
  await page.locator('#launcher input').fill(title);
  await page.locator('#launcher').getByRole('option', { name: title }).first().click();
};

test('the old address boots the desktop to a shell on a server that sends no headers, and the old caches go', async () => {
  const page = context.page = await context.browser.newPage();
  await page.goto(`${context.pages.url}licenses.md`);
  await page.evaluate(() => caches.open('thebird-site-precache'));
  await visit(page, 'terminal.html');
  assert.equal(page.url(), context.pages.url);
  assert.equal(await page.evaluate(() => crossOriginIsolated), true);
  assert.ok(!(await page.evaluate(() => caches.keys())).includes('thebird-site-precache'));
  await page.keyboard.type('echo $((6 * 7)) from $(uname -s) | tee /workspace/kept\n');
  await screen(page, '42 from Linux');
});

test('a file is still there after a reload', async () => {
  const { page } = context;
  await run(page, 'sync');
  await visit(page);
  assert.equal(await run(page, 'cat /workspace/kept'), '42 from Linux');
});

test('a program in the machine reaches another site through the page', async () => {
  const { browser, page } = context;
  await browser.route(`${OTHER_SITE}/**`, (route) => route.fulfill({ body: `${route.request().method()} answered`, headers: { 'access-control-allow-origin': '*' } }));
  assert.equal(await run(page, `curl -sS --retry 30 --retry-delay 1 --retry-all-errors ${OTHER_SITE}/a`), 'GET answered');
});

test('the launcher starts a service and shows its page in a window', async () => {
  const { page } = context;
  await launch(page, 'Freddie');
  await page.frameLocator('iframe[title="Freddie"]').getByRole('textbox').first().waitFor();
  assert.match(await run(page, 'curl -sS http://127.0.0.1:7272/'), /<title>/);
});

test('a named sandbox has files of its own until it is deleted', async () => {
  const { browser, page } = context;
  await launch(page, 'Sandboxes');
  await page.locator('#sandboxes').getByRole('textbox').fill('work-a1b2');
  const [other] = await Promise.all([browser.waitForEvent('page'), page.locator('#sandboxes').getByRole('button', { name: 'Create' }).click()]);
  await booted(other);
  assert.equal(new URL(other.url()).search, '?sandbox=work-a1b2');
  assert.equal(await run(other, 'ls /workspace'), '');
  await run(other, 'echo other > /workspace/other');
  assert.ok(!(await run(page, 'ls /workspace')).includes('other'));

  const row = page.locator('#sandboxes li', { hasText: 'work-a1b2' });
  await row.getByText('open in another tab').waitFor();
  await other.close();
  await row.getByRole('button', { name: 'Delete' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click();
  await row.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(async () => Array.fromAsync((await (await navigator.storage.getDirectory()).getDirectoryHandle('kwdisk')).keys())), ['thebird-default-v1']);
});
