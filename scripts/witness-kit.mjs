import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createSocketServer } from 'node:net';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export const squash = (text) => String(text).replace(/\s+/g, '');
export const redact = (text, secrets) => secrets.filter(Boolean).reduce((clean, secret) => clean.split(secret).join('[redacted]'), String(text));
const ENTER = '\uE007';

export async function waitUntil(what, check, { ms = 90000, every = 300 } = {}) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await Promise.resolve().then(check).catch(() => null);
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(every);
  }
}

export const createScope = () => {
  const closers = [];
  return {
    defer: (close) => closers.push(close),
    close: async () => {
      for (const close of closers.reverse()) await Promise.resolve(close()).catch(() => {});
    },
  };
};

export const requireFiles = (rows) => {
  for (const [what, path] of rows) {
    if (existsSync(path)) continue;
    console.error(`missing ${what}: ${path}`);
    process.exit(2);
  }
};

export const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

export const serveOn = async (scope, server) => {
  scope.defer(() => server.close());
  return `http://127.0.0.1:${await listen(server)}`;
};

export const freePort = async () => {
  const reservation = createSocketServer();
  const port = await listen(reservation);
  await new Promise((done) => reservation.close(done));
  return port;
};

export const makeProfile = (scope, prefix, afterKill = async () => {}) => {
  const profile = mkdtempSync(join(tmpdir(), prefix));
  scope.defer(async () => {
    await afterKill();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  return profile;
};

export const runNode = (script, args, env = process.env) =>
  new Promise((done) => {
    const child = spawn(process.execPath, [join(root, script), ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
    child.on('exit', (code) => done({ code, output: output.trim() }));
    child.on('error', (error) => done({ code: 1, output: error.message }));
  });

export const startSite = async (scope, site) => {
  const { startWebHost } = await import('../src/web-host.js');
  const host = await startWebHost({ root: site, port: 0, host: '127.0.0.1' });
  scope.defer(() => host.close());
  return host.url.replace(/\/$/, '');
};

export const startProvider = async (scope, respond) => {
  const { requestView, startProviderServer } = await import('gm-lib/testing');
  const stub = await startProviderServer((body, index) => respond(requestView({ body }), index));
  scope.defer(() => stub.close());
  return { stub, config: { apiKey: 'stub-key', model: 'stub-model', provider: 'openai', baseUrl: stub.url } };
};

export const setProvider = (thebird, config) =>
  thebird.evaluate(`(localStorage.setItem('thebird.gm', ${JSON.stringify(JSON.stringify(config))}), globalThis.THEBIRD_GM = ${JSON.stringify(config)}, true)`);

export const shellOf = (thebird) => {
  const screen = () => thebird.evaluate("document.querySelector('.xterm-rows')?.innerText ?? ''");
  return {
    screen,
    booted: (after = 0) => waitUntil('the page to boot', () => thebird.evaluate(`document.body.dataset.engine === 'ready' && performance.timeOrigin > ${after}`), { ms: 120000 }),
    typeAndWait: async (line, expected) => {
      await thebird.type(line);
      return waitUntil(`"${expected}" on screen`, async () => squash(await screen()).includes(squash(expected)));
    },
  };
};

export const pageModule = async (entry) => {
  const { build } = await import('esbuild');
  const { outputFiles } = await build({ entryPoints: [join(root, entry)], bundle: true, format: 'esm', target: 'es2022', write: false, nodePaths: [join(root, 'node_modules')] });
  return `await import(URL.createObjectURL(new Blob([${JSON.stringify(outputFiles[0].text)}], { type: 'text/javascript' })))`;
};

export const fsText = async (thebird, path) =>
  (
    await thebird.evaluate(`(async () => {
    const info = await globalThis.THEBIRD_GM_HOST.fsOp({ op: 'exists', path: ${JSON.stringify(path)} });
    return info.exists ? (await globalThis.THEBIRD_GM_HOST.fsOp({ op: 'read', path: ${JSON.stringify(path)} })).text : '';
  })()`)
  ).trim();

const startDesktop = async (scope, desktopDir) => {
  const child = spawn(process.execPath, [join(desktopDir, 'server', 'main.mjs')], { cwd: desktopDir, env: { ...process.env, PORT: String(await freePort()) }, stdio: ['ignore', 'pipe', 'inherit'] });
  scope.defer(() => child.kill('SIGTERM'));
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

const launchChrome = async ({ scope, extension, thebirdUrl, fixtureUrl, desktopDir, embedded }) => {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const desktopUrl = embedded ? await startDesktop(scope, desktopDir) : null;
  const profile = makeProfile(scope, 'thebird-birdman-events-');
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME_BIN,
    headless: false,
    args: ['--headless=new', '--no-sandbox', '--disable-gpu', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--disable-features=DisableLoadExtensionCommandLineSwitch'],
  });
  scope.defer(() => context.close());
  const worker = await waitUntil(
    'the Birdman service worker',
    async () => {
      for (const candidate of context.serviceWorkers()) if ((await candidate.evaluate(() => chrome.runtime.getManifest().name).catch(() => null)) === 'Birdman') return candidate;
      return null;
    },
    { ms: 10000, every: 100 },
  );
  await worker.evaluate((origin) => chrome.storage.local.set({ allowedOrigins: [origin] }), new URL(desktopUrl ?? thebirdUrl).origin);
  const info = { browser: `Chrome ${context.browser().version()}`, birdman: await worker.evaluate(() => chrome.runtime.getManifest().version) };
  const watched = await context.newPage();
  await watched.goto(fixtureUrl);
  const desk = await context.newPage();
  let target = desk;
  if (embedded) {
    await desk.goto(`${desktopUrl}/?sandbox=default&backend=${encodeURIComponent(thebirdUrl)}`, { waitUntil: 'load' });
    await desk.waitForFunction(() => Boolean(window.webxfce), null, { timeout: 30000 });
    await desk.evaluate((url) => window.webxfce.openUrl({ title: 'Thebird', url }), `${thebirdUrl}/`);
    target = await waitUntil(
      `a frame of ${thebirdUrl}`,
      () => desk.frames().find((candidate) => candidate !== desk.mainFrame() && candidate.url().startsWith(thebirdUrl)),
      { ms: 20000, every: 100 },
    );
  } else {
    await desk.goto(`${thebirdUrl}/`, { waitUntil: 'load' });
  }
  return {
    info,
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

const launchFirefox = async ({ scope, extension, thebirdUrl, fixtureUrl, birdmanDir }) => {
  const { Bidi } = await import(pathToFileURL(join(birdmanDir, 'probe', 'remote.mjs')).href);
  const debugPort = await freePort();
  let firefox;
  const profile = makeProfile(scope, 'thebird-birdman-firefox-', async () => {
    firefox.kill();
    await sleep(500);
  });
  firefox = spawn(
    process.env.FIREFOX_PATH ?? join(homedir(), '.cache', 'birdman-firefox', 'firefox', 'firefox'),
    ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(debugPort), 'about:blank'],
    { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } },
  );
  const bidi = await waitUntil('WebDriver BiDi', () => Bidi.open(`ws://127.0.0.1:${debugPort}/session`), { ms: 20000, every: 100 });
  const { capabilities } = await bidi.send('session.new', { capabilities: {} });
  await bidi.send('webExtension.install', { extensionData: { type: 'path', path: extension } });
  const info = { browser: `${capabilities.browserName} ${capabilities.browserVersion}`, birdman: JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8')).version };
  const open = async (url) => {
    const { context } = await bidi.send('browsingContext.create', { type: 'tab' });
    await bidi.send('browsingContext.navigate', { context, url, wait: 'complete' });
    return context;
  };
  const watched = await open(fixtureUrl);
  const page = await open(`${thebirdUrl}/`);
  const { contexts: windows } = await bidi.send('browsingContext.getTree', { 'moz:scope': 'chrome' });
  return {
    info,
    watched: {
      goto: (url) => bidi.send('browsingContext.navigate', { context: watched, url, wait: 'complete' }),
      title: () => bidi.evaluate(watched, 'document.title'),
      close: () => bidi.send('browsingContext.close', { context: watched }),
    },
    thebird: {
      evaluate: async (expression) => JSON.parse((await bidi.evaluate(page, `(async () => JSON.stringify(await (${expression})))()`)) ?? 'null'),
      type: async (line) => {
        await bidi.evaluate(page, "document.querySelector('.xterm-helper-textarea').focus()");
        const keys = [...line, ENTER].flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }]);
        await bidi.send('input.performActions', { context: page, actions: [{ type: 'key', id: 'keyboard', actions: keys }] });
      },
    },
    grant: async () => {
      await bidi.send('browsingContext.activate', { context: page });
      await bidi.evaluate(
        windows[0].context,
        `(() => {
        const item = CustomizableUI.getWidget('birdman_lanmower-browser-action').forWindow(window).node;
        item.querySelector('.unified-extensions-item-action-button').dispatchEvent(new CustomEvent('command', { bubbles: true }));
        return item.id;
      })()`,
      );
    },
  };
};

export const MODES = {
  chrome: { extension: 'chrome-mv3', launch: launchChrome },
  embedded: { extension: 'chrome-mv3', launch: (options) => launchChrome({ ...options, embedded: true }) },
  firefox: { extension: 'firefox-mv2', launch: launchFirefox },
};
