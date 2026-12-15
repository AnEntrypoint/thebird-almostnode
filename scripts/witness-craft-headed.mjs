import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from './build-pages.mjs';
import { startWebHost } from '../src/web-host.js';

const apps = {
  gridcraft: { version: process.env.CRAFT_GRID_VERSION ?? '0.20.0', dir: process.env.CRAFT_GRID_DIR },
  wordcraft: { version: process.env.CRAFT_WORD_VERSION ?? '0.21.0', dir: process.env.CRAFT_WORD_DIR },
};
const MODES = (process.env.CRAFT_MODES ?? 'visible,tilehide,cssnone,bgtab').split(',');
const PLACE = process.env.CRAFT_PLACE?.split(',').map(Number);
const ROUNDS = Number(process.env.CRAFT_ROUNDS ?? 3);
const [VIEW_W, VIEW_H] = (process.env.CRAFT_VIEWPORT ?? '1400x900').split('x').map(Number);
const CHROME = process.env.CHROME_BIN ?? '/usr/bin/chromium';
const ARGS = (process.env.CHROME_ARGS ?? '--no-sandbox --enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist').split(' ');

if (!process.env.DISPLAY) throw new Error('headed run: start it under a display, for example xvfb-run -a node scripts/witness-craft-headed.mjs');
for (const [app, { dir }] of Object.entries(apps)) if (!dir) throw new Error('set CRAFT_GRID_DIR and CRAFT_WORD_DIR to the unpacked gridcraft and wordcraft web builds (missing for ' + app + ')');
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');

const mirror = (site) => {
  const index = { apps: {} };
  for (const [app, { version, dir }] of Object.entries(apps)) {
    const out = join(site, 'craft', app, version);
    const files = [];
    const walk = (rel) => {
      for (const name of readdirSync(join(dir, rel))) {
        const path = rel ? rel + '/' + name : name;
        if (statSync(join(dir, path)).isDirectory()) walk(path);
        else {
          const bytes = readFileSync(join(dir, path));
          mkdirSync(join(out, path, '..'), { recursive: true });
          copyFileSync(join(dir, path), join(out, path));
          files.push({ path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), stored: 'raw', storedPath: path });
        }
      }
    };
    walk('');
    writeFileSync(join(site, 'craft', app, 'manifest.json'), JSON.stringify({ app, version, files }));
    index.apps[app] = { latest: version, version };
  }
  writeFileSync(join(site, 'craft', 'index.json'), JSON.stringify(index));
};

const work = mkdtempSync(join(tmpdir(), 'thebird-craft-headed-'));
const site = await buildPages(join(work, 'site'));
mirror(site);
const host = await startWebHost({ root: site, port: 0 });
const browser = await chromium.launch({ executablePath: CHROME, headless: false, args: ARGS });
const rows = [];
try {
  for (const mode of MODES) {
    const context = await browser.newContext({ viewport: { width: VIEW_W, height: VIEW_H } });
    const page = await context.newPage();
    await page.goto(host.url);
    await page.waitForFunction(() => globalThis.THEBIRD_GM_TOOLS && globalThis.crossOriginIsolated, null, { timeout: 90000 });
    const call = (name, input) => page.evaluate(async ([tool, args]) => {
      const started = Date.now();
      const answer = JSON.parse(await globalThis.THEBIRD_GM_TOOLS.find((entry) => entry.name === tool).execute(args));
      return { ms: Date.now() - started, answer };
    }, [name, input]);
    const step = async (label, input) => {
      const { ms, answer } = await call('thebird_craft', input);
      const failed = answer.error ? 'ERROR ' + String(answer.error).slice(0, 120) : input.action === 'wait' && answer.control?.ready === false ? 'NOT READY ' + String(answer.control.error ?? '').slice(0, 120) : 'ok';
      rows.push({ mode, label, ms, result: failed });
      console.log(`[${mode}] ${label} ${ms} ms ${failed}`);
      return answer;
    };
    for (const app of Object.keys(apps)) await call('thebird_craft', { action: 'load', app });
    let other = null;
    const degrade = async () => {
      if (mode === 'tilehide') await call('thebird_layout', { action: 'hide', id: 'panel:craft' });
      if (mode === 'cssnone') await page.evaluate(() => { document.querySelector('.thebird-craft').parentElement.style.display = 'none'; });
      if (mode === 'bgtab') {
        other ??= await context.newPage();
        await other.goto('about:blank');
        await other.bringToFront();
      }
    };
    const sequence = Array.from({ length: ROUNDS }, (_, index) => [String(index + 1), index % 2 ? 'wordcraft' : 'gridcraft']);
    for (const [round, app] of sequence) {
      await step(`${round} ${app} open`, { action: 'open', app });
      if (PLACE) await call('thebird_layout', { action: 'place', id: 'panel:craft', x: PLACE[0], y: PLACE[1], w: PLACE[2], h: PLACE[3] });
      await degrade();
      const waited = await step(`${round} ${app} wait`, { action: 'wait', app, seconds: 30 });
      if (waited.control?.ready === false) console.log(`[${mode}] frame ${waited.control.frame ?? 'none'} console ${JSON.stringify(waited.control.frameConsole ?? [])}`);
      await step(`${round} ${app} commands`, { action: 'commands', app, filter: 'file', limit: 2, brief: true });
      await step(`${round} ${app} execute`, { action: 'execute', app, id: 'file.new', params: {} });
      await step(`${round} ${app} render`, { action: 'render', app });
      if (app === 'wordcraft' && round === '2') {
        await step('2 wordcraft text.insert', { action: 'execute', app, id: 'text.insert', params: { text: 'hello docx', paragraphs: true } });
        await step('2 wordcraft file.saveAs docx', { action: 'execute', app, id: 'file.saveAs', params: { path: '/workspace/witness.docx' } });
        await step('2 wordcraft document.text', { action: 'execute', app, id: 'document.text', params: {} });
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  await host.close();
  rmSync(work, { recursive: true, force: true });
}
const failures = rows.filter((row) => row.result !== 'ok' && !/cssnone/.test(row.mode));
console.log(JSON.stringify({ steps: rows.length, failures: failures.length }));
process.exitCode = failures.length ? 1 : 0;
