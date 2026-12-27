import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { buildPage } from '../desktop/page.mjs';
import { prepare } from '../scripts/prepare.mjs';
import { servePages } from './support/pages-site.mjs';
import { standInModel } from './support/stand-in-model.mjs';

const BASE = '/thebird-almostnode/';
const SCREEN_BUILT = join(import.meta.dirname, '..', '.thebird', 'guest', 'opencode-tui', 'tui.json');
const ONLY_HERE = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-proxy-server'];
const work = mkdtempSync(join(tmpdir(), 'thebird-opencode-'));
const site = join(work, 'site');
const context = {};

before(async () => {
  await buildPage({ ...await prepare(), base: BASE, out: site });
  context.pages = await servePages(site, BASE);
  context.model = await standInModel();
  context.browser = await chromium.launchPersistentContext(join(work, 'profile'), { channel: 'chrome', viewport: { width: 1280, height: 800 }, args: ONLY_HERE });
  context.browser.setDefaultTimeout(300_000);
  context.page = await context.browser.newPage();
});

after(async () => {
  await context.browser?.close();
  await context.model?.close();
  await context.pages?.close();
  rmSync(work, { recursive: true });
});

const visit = async (address = 'terminal.html') => {
  const { page, pages } = context;
  await page.goto(new URL(address, pages.url).href);
  await page.waitForFunction(() => globalThis.KW?.screenText?.().includes('Welcome to Debian') && KW.vm);
  await run('until [ -e /run/thebird/booted ]; do sleep 0.2; done');
};
const run = (line) => context.page.evaluate((command) => KW.vm.exec('bash', ['-lc', command]), line);
const succeeded = async (line) => {
  const { exitCode, stdout, stderr } = await run(line);
  assert.equal(exitCode, 0, `${line}: ${stderr}${stdout}`);
  return { stdout, stderr };
};
const project = (command) => `cd /workspace/project && STAND_KEY=key-from-the-shell ${command}`;
const screen = (text) => context.page.waitForFunction((wanted) => KW.screenText().includes(wanted), text, { timeout: 60_000 })
  .catch(async () => assert.fail(`the terminal never showed ${text}: ${(await context.page.evaluate(() => KW.screenText())).trim().slice(-600)}`));

test('a turn runs in the page, with the key from the environment, and the answer is printed', async () => {
  await visit();
  const config = JSON.stringify({ model: 'stand/m1', providers: { stand: { name: 'Stand-in', package: '@opencode/ai/providers/openai/chat', settings: { baseURL: context.model.url, apiKey: '{env:STAND_KEY}' }, models: { m1: {} } } } });
  await succeeded(`mkdir -p /workspace/project && cd /workspace/project && echo from-the-disk-of-the-machine > hello.txt && cat > opencode.json <<'CONFIG'\n${config}\nCONFIG`);
  const { stdout } = await succeeded(project('opencode run "say hello"'));
  assert.match(stdout, /You said: say hello \(turn 1\)/);
  assert.equal(context.model.requests.at(-1).authorization, 'Bearer key-from-the-shell');
});

test('commands run in the machine and files are those of the machine', async () => {
  const shell = await succeeded(project('opencode run --auto "RUN<uname -sm; cat hello.txt>"'));
  assert.match(shell.stderr, /shell/);
  assert.match(shell.stdout, /Linux aarch64[\s\S]*from-the-disk-of-the-machine/);
  await succeeded(project('opencode run --auto "WRITE</workspace/project/made.txt|written by a tool>"'));
  assert.equal((await succeeded('cat /workspace/project/made.txt')).stdout, 'written by a tool');
  const read = await succeeded(project('opencode run --auto "READ</workspace/project/made.txt>"'));
  assert.match(read.stdout, /written by a tool/);
  await succeeded(project('opencode run --auto "EDIT</workspace/project/made.txt|written|edited>"'));
  assert.equal((await succeeded('cat /workspace/project/made.txt')).stdout, 'edited by a tool');
  assert.match((await succeeded(project('opencode run --auto "GREP<edited by>"'))).stdout, /made\.txt/);
  assert.match((await succeeded(project('opencode run --auto "GLOB<*.txt>"'))).stdout, /made\.txt/);
});

test('stopping opencode stops the command it was running', async () => {
  const steps = [
    'opencode run --auto "RUN<sleep 31; echo woke>" >/dev/null 2>&1 & run=$!',
    'until pgrep -xf "sleep 31" >/dev/null; do sleep 0.2; done',
    'kill $run',
    'for _ in $(seq 50); do pgrep -xf "sleep 31" >/dev/null || break; sleep 0.2; done',
    'pgrep -xf "sleep 31" || echo gone',
  ].join('; ');
  const { stdout } = await succeeded(project(`timeout 90 bash -c '${steps}'`));
  assert.equal(stdout.trim(), 'gone');
});

test('with no key it says which keys a page can use, and never picks a model that needs a relay', async () => {
  const before = context.model.requests.length;
  const bare = await run('mkdir -p /workspace/bare && cd /workspace/bare && opencode run "hi" 2>&1');
  assert.notEqual(bare.exitCode, 0);
  assert.match(`${bare.stdout}${bare.stderr}`, /no model can answer yet[\s\S]*OPENROUTER_API_KEY[\s\S]*opencode auth login/);
  assert.doesNotMatch(`${bare.stdout}${bare.stderr}`, /--pair/);
  const zen = await run('cd /workspace/bare && opencode run -m opencode/big-pickle "hi" 2>&1');
  assert.notEqual(zen.exitCode, 0);
  assert.match(`${zen.stdout}${zen.stderr}`, /Zen and Go models refuse web pages[\s\S]*--pair[\s\S]*OpenRouter/);
  assert.doesNotMatch((await succeeded('cd /workspace/bare && opencode models 2>&1 || true')).stdout, /^opencode\//m);
  assert.equal(context.model.requests.length, before);
});

test('sessions are still there after a reload, and the prompt loop answers in a terminal', async () => {
  await succeeded('sync');
  await visit();
  const { stdout } = await succeeded(project('opencode session list'));
  assert.match(stdout, /ses_\w+ .*A stand-in title/);
  const { page } = context;
  await page.keyboard.type('cd /workspace/project && STAND_KEY=key-from-the-shell opencode chat -c\n');
  await screen('continuing ses_');
  await page.keyboard.type('are you there\n');
  await screen('You said: are you there');
  await page.keyboard.type('/exit\n');
  await page.waitForFunction(() => /› \/exit\s[\s\S]*⇒/.test(KW.screenText()), null, { timeout: 60_000 });
  await page.keyboard.type('echo left-$((40 + 2))\n');
  await screen('left-42');
});

const vsock = (request) => `python3 -c 'import socket; s = socket.socket(socket.AF_VSOCK); s.connect((2, 7274)); s.sendall(b"${request}"); print(s.recv(200).split()[1].decode())'`;

test('the server answers only who has its password', async () => {
  await visit();
  const refused = await succeeded(vsock('GET /api/server HTTP/1.1\\r\\n\\r\\n'));
  assert.equal(refused.stdout.trim(), '401');
  const guessed = await succeeded(vsock('GET /api/server HTTP/1.1\\r\\nauthorization: Basic b3BlbmNvZGU6b3BlbmNvZGU=\\r\\n\\r\\n'));
  assert.equal(guessed.stdout.trim(), '401');
});

const fromNpm = async (route) => {
  const answer = await fetch(route.request().url());
  const body = Buffer.from(await answer.arrayBuffer());
  await route.fulfill({ status: answer.status, headers: { 'access-control-allow-origin': '*', 'content-type': answer.headers.get('content-type'), 'content-length': `${body.length}` }, body });
};

test('opencode is the full-screen terminal interface, attached to the server in the page', { skip: !existsSync(SCREEN_BUILT) && 'the terminal interface is not built or released' }, async (t) => {
  const { page, model, browser } = context;
  await browser.route('https://registry.npmjs.org/**', fromNpm);
  t.diagnostic(`the first run downloads ${Math.round(JSON.parse(readFileSync(SCREEN_BUILT)).download / 2 ** 20)} MB`);
  await page.keyboard.type('clear; cd /workspace/project && STAND_KEY=key-from-the-shell opencode\n');
  let started = performance.now();
  await screen('Ask anything');
  t.diagnostic(`first run, with the download: ${Math.round(performance.now() - started)} ms to the first draw`);
  const before = model.requests.length;
  await page.keyboard.type('drawn and typed at onc');
  await screen('drawn and typed at onc');
  started = performance.now();
  await page.keyboard.press('e');
  await screen('drawn and typed at once');
  t.diagnostic(`a key is on the screen after ${Math.round(performance.now() - started)} ms`);
  await page.keyboard.press('Enter');
  started = performance.now();
  await screen('You said: drawn and typed at once');
  t.diagnostic(`a reply is on the screen ${Math.round(performance.now() - started)} ms after Enter`);
  assert.deepEqual(model.requests.slice(before).map((each) => each.model), model.requests.slice(before).map(() => 'm1'), 'every request went to the configured model');
  assert.equal(model.requests.at(-1).authorization, 'Bearer key-from-the-shell');

  const open = await succeeded(`ss -Htlnp | grep -F '"tui.py"' | awk '{ print $4 }'`);
  assert.match(open.stdout, /^127\.0\.0\.1:\d+$/m);
  assert.equal((await succeeded(`curl -s -o /dev/null -w '%{http_code}' http://${open.stdout.trim()}/api/server`)).stdout, '401');

  await page.keyboard.type('WRITE</workspace/project/from-the-screen.txt|typed into the interface>');
  await page.keyboard.press('Enter');
  started = performance.now();
  await screen('The tool answered:');
  t.diagnostic(`a turn with a tool is answered ${Math.round(performance.now() - started)} ms after Enter`);
  assert.equal((await succeeded('cat /workspace/project/from-the-screen.txt')).stdout, 'typed into the interface');

  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+c');
  await screen('Continue  opencode -s ses_');
  assert.doesNotMatch(await page.evaluate(() => KW.screenText()), /q4d73/, 'the interface printed no query into the scrollback');
  await page.keyboard.type('echo left-the-screen-$((40 + 2))\n');
  await screen('left-the-screen-42');
  assert.equal((await succeeded('pgrep -f "[o]pencode-page __attach" || echo gone')).stdout.trim(), 'gone');

  await page.keyboard.type('clear; STAND_KEY=key-from-the-shell opencode -c\n');
  started = performance.now();
  await screen('typed into the interface');
  t.diagnostic(`a later run: ${Math.round(performance.now() - started)} ms until the last session is on the screen`);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+c');
  await screen('Continue  opencode -s ses_');
});

test('a hidden tab is not suspended while a reply is streaming', async () => {
  await visit('terminal.html?autosuspend=1');
  const { page } = context;
  const hide = (hidden) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await page.keyboard.type('clear; cd /workspace/project && STAND_KEY=key-from-the-shell opencode run "SLOW<2500> while hidden"\n');
  await screen('You sa');
  await hide(true);
  await screen('while hidden (turn 1)');
  assert.deepEqual(await page.evaluate(() => KW.ui.logView.lines.filter((each) => /saved in the background/.test(each.line))), []);
  await hide(false);
});
