import { createServer } from 'node:http';
import { createServer as createSocketServer } from 'node:net';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startWebHost } from '../src/web-host.js';
import { startStubOpenAi } from '../test/support/stub-openai.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const mode = process.argv[2] ?? 'chrome';
const site = resolve(process.env.SITE ?? join(root, '_site'));
const birdmanDir = resolve(process.env.BIRDMAN_DIR ?? join(root, '..', 'birdman'));
const desktopDir = resolve(process.env.WEB_XFCE_DIR ?? join(root, '..', 'web-xfce'));
const firefoxPath = process.env.FIREFOX_PATH ?? join(homedir(), '.cache', 'birdman-firefox', 'firefox', 'firefox');
const squash = (text) => String(text).replace(/\s+/g, '');
const ENTER = '';

const EXTENSIONS = { chrome: 'chrome-mv3', embedded: 'chrome-mv3', firefox: 'firefox-mv2' };
if (!EXTENSIONS[mode]) {
  console.error(`mode is one of ${Object.keys(EXTENSIONS).join(', ')}`);
  process.exit(2);
}
const extension = join(birdmanDir, '.output', EXTENSIONS[mode]);
for (const [what, path] of [['the built site (node scripts/build-pages.mjs, or SITE)', join(site, 'index.html')], ['the Birdman extension (npm run build in the birdman repo)', join(extension, 'manifest.json')]]) {
  if (!existsSync(path)) {
    console.error(`missing ${what}: ${path}`);
    process.exit(2);
  }
}

const results = { mode };
const closers = [];
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

const freePort = async () => {
  const probe = createSocketServer();
  const port = await listen(probe);
  await new Promise((done) => probe.close(done));
  return port;
};

const startFixture = async () => {
  const titles = { '/a': 'Fixture A', '/b': 'Fixture B', '/c': 'Fixture C', '/form': 'Fixture form' };
  const form = '<input id="name"><button id="go" onclick="document.getElementById(\'out\').textContent = \'clicked\'">go</button><p id="out"></p><form action="/done" id="send"><input name="q" value="x"><button>send</button></form>';
  const server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><title>${titles[request.url.split('?')[0]] ?? 'Fixture done'}</title><body>fixture ${request.url}${request.url === '/form' ? form : ''}</body>`);
  });
  closers.push(() => server.close());
  return `http://127.0.0.1:${await listen(server)}`;
};

const startDesktop = async () => {
  const child = spawn(process.execPath, [join(desktopDir, 'server', 'main.mjs')], { cwd: desktopDir, env: { ...process.env, PORT: String(await freePort()) }, stdio: ['ignore', 'pipe', 'inherit'] });
  closers.push(() => child.kill('SIGTERM'));
  return new Promise((done, fail) => {
    let seen = '';
    child.stdout.on('data', (chunk) => {
      seen += chunk;
      const found = /web-xfce on (http:\/\/\S+)/.exec(seen);
      if (found) done(found[1]);
    });
    child.on('exit', () => fail(new Error(`the desktop exited: ${seen}`)));
  });
};

const frameOf = async (page, prefix) => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const frame = page.frames().find((candidate) => candidate !== page.mainFrame() && candidate.url().startsWith(prefix));
    if (frame) return frame;
    await sleep(100);
  }
  throw new Error(`no frame of ${prefix}`);
};

const launchChrome = async ({ thebirdUrl, fixtureUrl }) => {
  const { chromium } = require('playwright-core');
  const embedded = mode === 'embedded';
  const desktopUrl = embedded ? await startDesktop() : null;
  const profile = mkdtempSync(join(tmpdir(), 'thebird-birdman-events-'));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME_BIN,
    headless: false,
    args: ['--headless=new', '--no-sandbox', '--disable-gpu', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--disable-features=DisableLoadExtensionCommandLineSwitch'],
  });
  closers.push(async () => {
    await context.close().catch(() => {});
    rmSync(profile, { recursive: true, force: true });
  });
  let worker;
  for (let attempt = 0; attempt < 100 && !worker; attempt += 1) {
    for (const candidate of context.serviceWorkers()) if ((await candidate.evaluate(() => chrome.runtime.getManifest().name).catch(() => null)) === 'Birdman') worker = candidate;
    if (!worker) await sleep(100);
  }
  await worker.evaluate((origin) => chrome.storage.local.set({ allowedOrigins: [origin] }), new URL(desktopUrl ?? thebirdUrl).origin);
  results.browser = `Chrome ${context.browser().version()}`;
  results.birdman = await worker.evaluate(() => chrome.runtime.getManifest().version);
  const watched = await context.newPage();
  await watched.goto(fixtureUrl);
  const desk = await context.newPage();
  let target = desk;
  if (embedded) {
    await desk.goto(`${desktopUrl}/?backend=${encodeURIComponent(thebirdUrl)}`, { waitUntil: 'load' });
    await desk.waitForFunction(() => Boolean(window.webxfce), null, { timeout: 30000 });
    await desk.evaluate((url) => window.webxfce.openUrl({ title: 'Thebird', url }), `${thebirdUrl}/`);
    target = await frameOf(desk, thebirdUrl);
  } else {
    await desk.goto(`${thebirdUrl}/`, { waitUntil: 'load' });
  }
  return {
    watched: { goto: (url) => watched.goto(url), title: () => watched.title(), close: () => watched.close() },
    thebird: {
      evaluate: (expression) => target.evaluate(expression),
      type: async (line) => {
        await target.locator('.xterm-helper-textarea').focus();
        await desk.keyboard.type(line);
        await desk.keyboard.press('Enter');
      },
    },
    grant: async () => {},
  };
};

const launchFirefox = async ({ thebirdUrl, fixtureUrl }) => {
  const { Bidi, waitFor } = await import(pathToFileURL(join(birdmanDir, 'probe', 'remote.mjs')).href);
  const profile = mkdtempSync(join(tmpdir(), 'thebird-birdman-firefox-'));
  const debugPort = await freePort();
  const firefox = spawn(firefoxPath, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(debugPort), 'about:blank'], { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });
  closers.push(async () => {
    firefox.kill();
    await sleep(500);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  const bidi = await waitFor('WebDriver BiDi', () => Bidi.open(`ws://127.0.0.1:${debugPort}/session`));
  const session = await bidi.send('session.new', { capabilities: {} });
  results.browser = `${session.capabilities.browserName} ${session.capabilities.browserVersion}`;
  await bidi.send('webExtension.install', { extensionData: { type: 'path', path: extension } });
  results.birdman = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8')).version;
  const open = async (url) => {
    const { context } = await bidi.send('browsingContext.create', { type: 'tab' });
    await bidi.send('browsingContext.navigate', { context, url, wait: 'complete' });
    return context;
  };
  const watched = await open(fixtureUrl);
  const page = await open(`${thebirdUrl}/`);
  const { contexts: windows } = await bidi.send('browsingContext.getTree', { 'moz:scope': 'chrome' });
  return {
    watched: {
      goto: (url) => bidi.send('browsingContext.navigate', { context: watched, url, wait: 'complete' }),
      title: () => bidi.evaluate(watched, 'document.title'),
      close: () => bidi.send('browsingContext.close', { context: watched }),
    },
    thebird: {
      evaluate: async (expression) => JSON.parse(await bidi.evaluate(page, `(async () => JSON.stringify(await (${expression})))()`) ?? 'null'),
      type: async (line) => {
        await bidi.evaluate(page, "document.querySelector('.xterm-helper-textarea').focus()");
        const keys = [...line, ENTER].flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }]);
        await bidi.send('input.performActions', { context: page, actions: [{ type: 'key', id: 'keyboard', actions: keys }] });
      },
    },
    grant: async () => {
      await bidi.send('browsingContext.activate', { context: page });
      await bidi.evaluate(windows[0].context, `(() => {
        const item = CustomizableUI.getWidget('birdman_lanmower-browser-action').forWindow(window).node;
        item.querySelector('.unified-extensions-item-action-button').dispatchEvent(new CustomEvent('command', { bubbles: true }));
        return item.id;
      })()`);
    },
  };
};

try {
  const host = await startWebHost({ root: site, port: 0, host: '127.0.0.1' });
  closers.push(() => host.close());
  const thebirdUrl = host.url.replace(/\/$/, '');
  const fixture = await startFixture();
  const stub = await startStubOpenAi({
    respond: (record) => {
      const lastUser = [...record.messages].reverse().find((message) => message.role === 'user')?.text ?? '';
      const afterTool = record.messages.at(-1).role === 'tool';
      if (lastUser.includes('reason="event:birdman"')) {
        if (afterTool) return { text: `tab event handled: ${record.messages.at(-1).text.match(/Fixture [A-Z]/)?.[0] ?? 'no title seen'}` };
        return { toolCalls: [{ name: 'thebird_browser', args: { action: 'tabs' } }] };
      }
      if (afterTool) return { text: 'watching the fixture tab' };
      return {
        toolCalls: [
          { name: 'thebird_browser', args: { action: 'attach', match: { url: `${fixture}/a` } } },
          { name: 'events_on', args: { source: 'birdman', filter: { type: 'title' }, action: { type: 'prompt', prompt: 'the watched tab changed title; list the tabs with thebird_browser and say what the title is now' } } },
        ],
      };
    },
  });
  closers.push(() => stub.close());

  const driver = await (mode === 'firefox' ? launchFirefox : launchChrome)({ thebirdUrl, fixtureUrl: `${fixture}/a` });
  const { watched, thebird } = driver;
  results.vendoredClient = JSON.parse(readFileSync(join(root, 'web', 'vendor', 'birdman', 'manifest.json'), 'utf8')).release;
  results.thebirdIsEmbedded = mode === 'embedded';

  const waitFor = async (what, check, ms = 90000) => {
    const deadline = Date.now() + ms;
    for (;;) {
      const value = await Promise.resolve().then(check).catch(() => null);
      if (value) return value;
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await sleep(300);
    }
  };
  const booted = (after = 0) => waitFor('the page to boot', () => thebird.evaluate(`document.body.dataset.engine === 'ready' && performance.timeOrigin > ${after}`), 120000);
  const screen = () => thebird.evaluate("document.querySelector('.xterm-rows')?.innerText ?? ''");
  const typeAndWait = async (line, expected) => {
    await thebird.type(line);
    return waitFor(`"${expected}" on screen`, async () => squash(await screen()).includes(squash(expected)));
  };
  const hook = () => thebird.evaluate(`(() => {
    const hub = globalThis.THEBIRD_EVENT_HUB;
    const emit = hub.emit.bind(hub);
    globalThis.THEBIRD_SEEN = [];
    hub.emit = (source, event) => {
      if (source === 'birdman') globalThis.THEBIRD_SEEN.push(event);
      return emit(source, event);
    };
    return true;
  })()`);
  const followUps = () => stub.requests.filter((request) => request.messages.at(-1).role === 'user' && request.messages.at(-1).text.includes('reason="event:birdman"')).length;

  await booted();
  results.page = await thebird.evaluate(`({
    crossOriginIsolated: globalThis.crossOriginIsolated,
    sharedArrayBuffer: typeof SharedArrayBuffer,
    opfs: typeof navigator.storage?.getDirectory,
    webLocks: typeof navigator.locks,
    serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
    engine: document.body.dataset.engine,
    gmTools: document.body.dataset.gmTools,
  })`);

  const config = { apiKey: 'stub-key', model: 'stub-model', provider: 'openai', baseUrl: `http://127.0.0.1:${stub.port}/v1` };
  await thebird.evaluate(`(localStorage.setItem('thebird.gm', ${JSON.stringify(JSON.stringify(config))}), globalThis.THEBIRD_GM = ${JSON.stringify(config)}, true)`);
  await typeAndWait('echo shell-worker-ok > /workspace/witness.txt && cat /workspace/witness.txt', 'shell-worker-ok');
  results.shellWorkerRanACommand = true;

  await driver.grant();
  await typeAndWait('gm -p "Watch the fixture tab and tell me when its title changes."', 'watching the fixture tab');
  results.subscription = (await thebird.evaluate('globalThis.THEBIRD_EVENT_HUB.bus.list()')).map(({ id, source, filter, action }) => ({ id, source, filter, action: action.type }));

  await hook();
  const before = stub.requests.length;
  await watched.goto(`${fixture}/b`);
  results.watchedTabNowTitled = await watched.title();
  await waitFor('the woken turn', () => followUps() >= 1 && stub.requests.length >= before + 2);
  results.birdmanEventsTheHubReceived = await thebird.evaluate('globalThis.THEBIRD_SEEN');
  const final = stub.requests.filter((request) => request.messages.at(-1).role === 'tool').at(-1);
  results.followUpTheModelSaw = stub.requests.find((request) => request.messages.at(-1).text?.includes('reason="event:birdman"')).messages.at(-1).text;
  results.tabsToolResultInTheTurn = final.messages.at(-1).text.slice(0, 400);
  results.turnRanFromTheBirdmanEvent = /Fixture B/.test(final.messages.at(-1).text) && followUps() >= 1;
  await sleep(1000);
  results.log = (await thebird.evaluate(`(async () => {
    const info = await globalThis.THEBIRD_GM_HOST.fsOp({ op: 'exists', path: '/workspace/.gm/sessions/events.json.log' });
    return info.exists ? (await globalThis.THEBIRD_GM_HOST.fsOp({ op: 'read', path: '/workspace/.gm/sessions/events.json.log' })).text : '';
  })()`)).trim().split('\n').slice(-3);

  const loadedAt = await thebird.evaluate('performance.timeOrigin');
  await thebird.evaluate('setTimeout(() => location.reload(), 0)');
  await booted(loadedAt);
  await sleep(6000);
  await hook();
  const reloaded = followUps();
  await watched.goto(`${fixture}/c`);
  await waitFor('the turn after the reload', () => followUps() >= reloaded + 1 && stub.requests.at(-1).messages.at(-1).role === 'tool');
  results.afterReloadEventsTheHubReceived = await thebird.evaluate('globalThis.THEBIRD_SEEN');
  results.afterReloadTabsToolResult = stub.requests.at(-1).messages.at(-1).text.slice(0, 400);
  results.eventsAfterReloadFromRearming = /Fixture C/.test(results.afterReloadTabsToolResult) && results.afterReloadEventsTheHubReceived.some((event) => event.type === 'title' && event.value === 'Fixture C');
  await thebird.evaluate(`globalThis.THEBIRD_EVENT_HUB.bus.off(${JSON.stringify(results.subscription[0].id)})`);
  results.toolActions = await thebird.evaluate(`(async () => {
    const { createBirdmanTool } = await import('/web/birdman-browser.js');
    const tool = createBirdmanTool({ fsOp: globalThis.THEBIRD_GM_HOST.fsOp });
    const run = async (input) => JSON.parse(await tool.execute(input));
    const opened = await run({ action: 'open', url: ${JSON.stringify(`${fixture}/form`)} });
    const target = opened.targetId;
    await new Promise((done) => setTimeout(done, 2000));
    const read = await run({ action: 'read', target, selector: 'body' });
    const typed = await run({ action: 'type', target, selector: '#name', text: 'typed by thebird' });
    const clicked = await run({ action: 'click', target, selector: '#go' });
    const evaluated = await run({ action: 'evaluate', target, expression: "document.getElementById('name').value + ' / ' + document.getElementById('out').textContent" });
    const shot = await run({ action: 'screenshot', target, path: '/workspace/birdman/form.png' });
    const submitted = await run({ action: 'submit', target, selector: '#send' });
    const after = await run({ action: 'read', target });
    const closed = await run({ action: 'close', target: 'owned' });
    return { opened, read: read.text ?? read, typed, clicked, evaluated: evaluated.value?.text ?? evaluated, screenshot: shot, submitted, after: after.title ?? after, closed };
  })()`);
  await watched.close();
  results.closedEvent = await waitFor('the closed event', async () => (await thebird.evaluate('globalThis.THEBIRD_SEEN')).find((event) => event.type === 'closed' && event.url.endsWith('/c')));
  results.workspaceFileSurvivedReload = (await thebird.evaluate("globalThis.THEBIRD_GM_HOST.fsOp({ op: 'read', path: '/workspace/witness.txt' }).then((read) => read.text)")).trim() === 'shell-worker-ok';
} catch (error) {
  results.error = String(error.stack ?? error).slice(0, 800);
} finally {
  for (const close of closers.reverse()) await Promise.resolve(close()).catch(() => {});
}

console.log(JSON.stringify(results, null, 1));
process.exit(results.error || results.turnRanFromTheBirdmanEvent !== true || results.eventsAfterReloadFromRearming !== true || !results.closedEvent ? 1 : 0);
