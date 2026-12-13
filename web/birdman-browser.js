const RELEASES = 'https://github.com/AnEntrypoint/birdman/releases/latest';
const PRESENCE_MS = 3000;
const HELLO_MS = 200;
const POLL_MS = 250;
const TEXT_LIMIT = 16384;

export const INSTALL = {
  releases: RELEASES,
  chrome: {
    zip: RELEASES + '/download/birdman-chrome.zip',
    steps: ['Download birdman-chrome.zip and unzip it.', 'Open chrome://extensions and turn on Developer mode.', 'Click Load unpacked and choose the folder that contains manifest.json.'],
  },
  firefox: {
    zip: RELEASES + '/download/birdman-firefox.zip',
    steps: ['Download birdman-firefox.zip and unzip it.', 'Open about:debugging#/runtime/this-firefox.', 'Click Load Temporary Add-on and choose manifest.json; repeat after each Firefox start.'],
  },
  grant: 'Then click the Birdman toolbar button while this thebird tab is open. Its badge shows ON. Only one tab orchestrates the browser; clicking the button again releases it.',
};

const NEXT = {
  unreachable: 'Birdman does not answer on this tab: it is not installed, or it is installed but this tab has not been granted. Install it, then click its toolbar button on this tab.',
  released: 'The grant on this tab was released. Click the Birdman toolbar button on this tab again.',
};

export const unavailable = (state) => ({ error: 'birdman-unreachable', state, next: NEXT[state] ?? NEXT.unreachable, install: INSTALL });

export const probeBirdman = async ({ win = globalThis.window, presenceMs = PRESENCE_MS } = {}) => {
  const { Birdman } = await import('./vendor/birdman/client.js');
  return new Promise((resolve) => presence(win, Birdman, presenceMs, resolve));
};

const presence = (win, Birdman, presenceMs, resolve) => {
  const origin = win.location.origin === 'null' ? '*' : win.location.origin;
  const client = new Birdman();
  let settled = false;
  const finish = (state) => {
    if (settled) return;
    settled = true;
    clearInterval(hello);
    clearTimeout(bound);
    stopListening();
    if (state !== 'ready') client.dispose();
    resolve({ state, client: state === 'ready' ? client : null });
  };
  const stopListening = client.onStateChange((kind) => {
    if (kind === 'ready') finish('ready');
    else if (kind === 'closed') finish('released');
  });
  const say = () => win.postMessage({ channel: 'birdman', direction: 'down', kind: 'hello' }, origin);
  const hello = setInterval(say, HELLO_MS);
  const bound = setTimeout(() => finish('unreachable'), presenceMs);
  say();
};

const clip = (text) => {
  const value = typeof text === 'string' ? text : JSON.stringify(text ?? null);
  return value.length > TEXT_LIMIT ? { truncated: true, length: value.length, text: value.slice(0, TEXT_LIMIT) } : { truncated: false, length: value.length, text: value };
};

const inPage = (fn, args) => '(' + fn.toString() + ')(' + JSON.stringify(args) + ')';

const elementBox = ({ selector }) => {
  const element = document.querySelector(selector);
  if (!element) return { error: 'no element matches ' + selector };
  element.scrollIntoView({ block: 'center', inline: 'center' });
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width, height: box.height };
};

const focusElement = ({ selector }) => {
  const element = document.querySelector(selector);
  if (!element) return { error: 'no element matches ' + selector };
  element.focus();
  return { focused: document.activeElement === element };
};

const clickElement = ({ selector }) => {
  const element = document.querySelector(selector);
  if (!element) return { error: 'no element matches ' + selector };
  element.click();
  return { clicked: true };
};

const setValue = ({ selector, text, clear }) => {
  const element = document.querySelector(selector);
  if (!element) return { error: 'no element matches ' + selector };
  element.focus();
  element.value = clear ? text : (element.value ?? '') + text;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return { typed: true, value: element.value };
};

const readPage = ({ selector }) => {
  const element = selector ? document.querySelector(selector) : document.body;
  return { title: document.title, url: location.href, readyState: document.readyState, text: element ? element.innerText : null };
};

export const createBirdmanBrowser = ({ win = globalThis.window, fsOp = null, probe = probeBirdman, openWindow = (url) => win.open(url, '_blank', 'noopener') } = {}) => {
  let link = null;
  const sessions = new Map();
  let shots = 0;

  const connect = async () => {
    if (link?.client.ready) return link;
    link = null;
    sessions.clear();
    const { state, client } = await probe({ win });
    if (state !== 'ready') return { state, client: null };
    const version = await client.send('Browser.getVersion');
    link = { client, state, firefox: /Firefox/.test(version.product ?? ''), product: version.product };
    return link;
  };

  const sessionOf = async (l, target) => {
    if (!target) throw new Error('this action needs target: a targetId from tabs or open');
    if (!sessions.has(target)) {
      const session = await l.client.attach(target);
      await session.send('Page.enable');
      sessions.set(target, session);
    }
    return sessions.get(target);
  };

  const evaluate = async (session, expression, awaitPromise = true) => {
    const answer = await session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.text ?? 'evaluation failed');
    return answer.result?.value ?? null;
  };

  const pageCall = async (session, fn, args) => {
    const value = await evaluate(session, inPage(fn, args));
    if (value?.error) throw new Error(value.error);
    return value;
  };

  const waitNavigated = async (session, before, url) => {
    for (;;) {
      const href = await evaluate(session, 'location.href');
      if ((href !== before || href === url) && (await evaluate(session, 'document.readyState')) === 'complete') return;
      await new Promise((done) => setTimeout(done, POLL_MS));
    }
  };

  const clickAt = async (l, session, selector) => {
    const box = await pageCall(session, elementBox, { selector });
    if (l.firefox) {
      await pageCall(session, clickElement, { selector });
      return 'dom';
    }
    const at = { x: box.x, y: box.y, button: 'left', clickCount: 1 };
    await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
    await session.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
    await session.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
    return 'input';
  };

  const typeInto = async (l, session, { selector, text, clear }) => {
    if (l.firefox) {
      await pageCall(session, setValue, { selector, text, clear });
      return 'dom';
    }
    await pageCall(session, focusElement, { selector });
    if (clear) await pageCall(session, setValue, { selector, text: '', clear: true });
    await session.send('Input.insertText', { text });
    return 'input';
  };

  const actions = {
    status: async (input, l) => ({ connected: true, product: l.product, backend: l.firefox ? 'firefox-emulated' : 'chrome-debugger' }),
    tabs: async (input, l) => ({ tabs: (await l.client.targets()).filter((tab) => tab.type === 'page').map(({ targetId, title, url }) => ({ targetId, title, url })) }),
    open: async (input, l) => {
      const targetId = await l.client.open(input.url ?? 'about:blank', { background: true });
      return { targetId, url: input.url ?? 'about:blank' };
    },
    navigate: async (input, l) => {
      const session = await sessionOf(l, input.target);
      const before = await evaluate(session, 'location.href');
      await session.send('Page.navigate', { url: input.url });
      await waitNavigated(session, before, input.url);
      return { url: await evaluate(session, 'location.href'), title: await evaluate(session, 'document.title') };
    },
    read: async (input, l) => {
      const session = await sessionOf(l, input.target);
      const page = await pageCall(session, readPage, { selector: input.selector ?? null });
      return { title: page.title, url: page.url, readyState: page.readyState, ...clip(page.text) };
    },
    evaluate: async (input, l) => {
      const session = await sessionOf(l, input.target);
      return { value: clip(await evaluate(session, input.expression)) };
    },
    click: async (input, l) => {
      const session = await sessionOf(l, input.target);
      return { method: await clickAt(l, session, input.selector) };
    },
    type: async (input, l) => {
      const session = await sessionOf(l, input.target);
      return { method: await typeInto(l, session, { selector: input.selector, text: String(input.text ?? ''), clear: input.clear === true }) };
    },
    screenshot: async (input, l) => {
      const session = await sessionOf(l, input.target);
      const shot = await session.send('Page.captureScreenshot', { format: 'png' });
      shots += 1;
      const path = input.path ?? '/workspace/birdman/' + String(input.target).replace(/[^\w.-]/g, '_') + '-' + shots + '.png';
      await fsOp({ op: 'write', path, base64: shot.data });
      return { path, bytes: Math.floor(shot.data.length * 3 / 4) };
    },
    switch: async (input, l) => {
      await l.client.send('Target.activateTarget', { targetId: input.target });
      return { active: input.target };
    },
    close: async (input, l) => {
      await l.client.close(input.target);
      sessions.delete(input.target);
      return { closed: input.target };
    },
  };

  const run = async (input) => {
    if (!actions[input.action]) return { error: 'unknown action ' + input.action, actions: Object.keys(actions) };
    const l = await connect();
    if (!l.client) {
      if (input.action === 'open') return { controllable: false, opened: Boolean(openWindow(input.url ?? 'about:blank')), note: 'Birdman is not connected, so the page was opened in a plain window the agent cannot drive.' };
      return unavailable(l.state);
    }
    return actions[input.action](input, l);
  };

  return { run, connect, actions: Object.keys(actions) };
};

export const createBirdmanTool = (options) => {
  const browser = createBirdmanBrowser(options);
  return {
    name: 'thebird_browser',
    description: 'Drive the browser through Birdman, the extension that controls the other tabs of this browser. Actions: status; tabs (list targetIds); open {url} (new background tab, returns targetId); navigate {target, url} (waits for the page to load); read {target, selector?} (title, url and visible text); evaluate {target, expression} (JavaScript value); click {target, selector}; type {target, selector, text, clear?}; screenshot {target, path?} (PNG written under /workspace/birdman); switch {target} (bring the tab to front); close {target}. target is a targetId from tabs or open. Without Birdman the tool answers birdman-unreachable with install steps; open then opens a plain window the agent cannot drive.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: browser.actions },
        target: { type: 'string' },
        url: { type: 'string' },
        selector: { type: 'string' },
        expression: { type: 'string' },
        text: { type: 'string' },
        clear: { type: 'boolean' },
        path: { type: 'string' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    idempotent: false,
    execute: async (input = {}) => {
      try {
        return JSON.stringify(await browser.run(input));
      } catch (error) {
        return JSON.stringify({ error: String(error.message ?? error), action: input.action });
      }
    },
  };
};