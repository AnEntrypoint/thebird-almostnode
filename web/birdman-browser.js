import { embeddedBirdman } from './birdman-frame.js';
import { adoptBirdmanSession, watchBirdman } from './birdman-events.js';

const RELEASES = 'https://github.com/AnEntrypoint/birdman/releases/latest';
const PRESENCE_MS = 3000;
const POLL_MS = 250;
const TEXT_LIMIT = 16384;
const OWNED_KEY = 'thebird.birdman.owned';
const UNBOUNDED = Number.MAX_SAFE_INTEGER;
const SETTLE_MS = 150;
const SHOT_EDGE = 1600;
const REPAIR_SETTLE_MS = 400;
const SHOT_ATTEMPTS = 3;
const SHOT_FORMATS = { png: 'png', jpeg: 'jpg' };
const SHOT_DIR = '/workspace/birdman';

const shotPath = (requested, targetId, count, extension) => {
  if (requested === undefined) return SHOT_DIR + '/' + String(targetId).replace(/[^\w.-]/g, '_') + '-' + count + '.' + extension;
  if (typeof requested !== 'string' || requested === '') throw new Error('screenshot path must be a non-empty string');
  if (requested.startsWith('/')) return requested;
  const parts = requested.split('/').filter((part) => part !== '' && part !== '.');
  if (parts.length === 0 || parts.includes('..')) throw new Error('a relative screenshot path stays inside ' + SHOT_DIR + ' and may not contain ..');
  return SHOT_DIR + '/' + parts.join('/');
};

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
  released: 'The grant on this tab was released, and the tabs the agent opened were closed. Click the Birdman toolbar button on this tab again.',
  embedded: 'This thebird window is embedded in another page and that page does not carry Birdman messages for it, so the extension cannot see this window. Open thebird in its own tab, or embed it in a desktop that relays Birdman (web-xfce does).',
};

const EMBEDDED_NEXT = {
  inactive: 'Birdman is installed but not active on the desktop tab that embeds this window: click its toolbar button on the desktop tab (not inside this window), or list the desktop site under Birdman options so it activates by itself.',
  unreachable: 'Birdman did not answer on the desktop tab that embeds this window: install or enable Birdman, then click its toolbar button on the desktop tab (not inside this window) and reload the desktop page.',
  released: 'The grant on the desktop tab that embeds this window was released, and the tabs the agent opened were closed. Click the Birdman toolbar button on the desktop tab again.',
};

const ERRORS = { inactive: 'birdman-inactive', embedded: 'birdman-embedded' };

export const unavailable = (state, reason = null) => ({ error: ERRORS[state] ?? 'birdman-unreachable', state, next: reason ?? NEXT[state] ?? NEXT.unreachable, install: INSTALL });

export const probeBirdman = async ({ win = globalThis.window, presenceMs = PRESENCE_MS } = {}) => {
  const { Birdman } = await import('./vendor/birdman/client.js');
  return new Promise((resolve) => presence(win, Birdman, presenceMs, resolve));
};

const NOT_ACTIVE = -32010;
const reasonOf = (client) => client.whenReady(0).then(() => ({ code: null, message: '' }), (error) => ({ code: error.code, message: error.message }));

const outcome = (state, reason, embed) => {
  if (reason?.code === NOT_ACTIVE) return embed.embedded ? { state: 'inactive', reason: EMBEDDED_NEXT.inactive } : { state: 'inactive', reason: reason.message };
  if (!embed.embedded) return { state };
  if (state === 'released') return { state, reason: EMBEDDED_NEXT.released };
  return { state: 'embedded', reason: embed.relayed ? EMBEDDED_NEXT.unreachable : NEXT.embedded };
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
    if (state === 'ready') return resolve({ state, client });
    if (state === 'released') {
      client.dispose();
      return resolve({ ...outcome(state, null, embeddedBirdman(win)), client: null });
    }
    reasonOf(client).then((reason) => {
      client.dispose();
      resolve({ ...outcome(state, reason, embeddedBirdman(win)), client: null });
    });
  };
  const stopListening = client.onStateChange((kind) => {
    if (kind === 'ready') finish('ready');
    else if (kind === 'closed') finish('released');
  });
  const say = () => win.postMessage({ channel: 'birdman', direction: 'down', kind: 'hello' }, origin);
  const hello = setInterval(say, 200);
  const bound = setTimeout(() => finish('unreachable'), presenceMs);
  say();
};

const clip = (text) => {
  const value = typeof text === 'string' ? text : JSON.stringify(text ?? null);
  return value.length > TEXT_LIMIT ? { truncated: true, length: value.length, text: value.slice(0, TEXT_LIMIT) } : { truncated: false, length: value.length, text: value };
};

const readPage = ({ selector, source }) => {
  const element = selector ? document.querySelector(selector) : document.body;
  if (!element) return { title: document.title, url: location.href, readyState: document.readyState, text: null };
  const rendered = element.innerText;
  const markup = element.textContent;
  const base = { title: document.title, url: location.href, readyState: document.readyState, hidden: document.hidden };
  if (source === 'textContent') return { ...base, text: markup };
  const collapsed = markup.length > 2 * rendered.length + 200;
  return collapsed ? { ...base, text: rendered, collapsed: { innerText: rendered.length, textContent: markup.length, note: 'the page renders far less than it holds (a background tab or a collapsed panel); read again with source "textContent" for everything in the document, or activate the tab with switch' } } : { ...base, text: rendered };
};

const pageFieldText = (selector) => {
  const element = document.querySelector(selector);
  if (!element) return null;
  return element.isContentEditable ? { rich: true, text: element.innerText } : { rich: false, text: element.value };
};

const pageReplaceText = (selector, text) => {
  const element = document.querySelector(selector);
  if (!element) return false;
  element.focus();
  if (element.isContentEditable) {
    const lines = text.split('\n');
    element.replaceChildren(...lines.flatMap((line, index) => (index === 0 ? [line] : [document.createElement('br'), line])));
  } else {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, text);
  }
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
};

const pageViewport = () => ({ width: innerWidth, height: innerHeight });

const flatten = (text) => text.replace(/\s+/g, ' ').trim();
const fieldMatches = (read, text) => (read.rich ? flatten(read.text) === flatten(text) : read.text === text);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const base64Bytes = (base64) => base64.length * 3 / 4 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);

const imageSize = (format, base64) => {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  if (format === 'png') {
    if (bytes.length < 24) return null;
    const view = new DataView(bytes.buffer);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return null;
};

const STALE_SESSION = /Session with given id not found|No session with given id|session (?:was )?(?:closed|detached)|Target closed/i;
const OWNED = new Map();
const ownedRegistry = (storage) => {
  const key = storage ?? OWNED;
  if (!OWNED.has(key)) OWNED.set(key, new Set(JSON.parse(storage?.getItem(OWNED_KEY) ?? '[]')));
  return OWNED.get(key);
};

export const createBirdmanBrowser = ({ win = globalThis.window, fsOp = null, probe = probeBirdman, storage = globalThis.localStorage ?? null, settleMs = SETTLE_MS, openWindow = (url) => win.open(url, '_blank', 'noopener') } = {}) => {
  let link = null;
  const sessions = new Map();
  let shots = 0;
  const owned = ownedRegistry(storage);
  const saveOwned = () => storage?.setItem(OWNED_KEY, JSON.stringify([...owned]));
  const forgetOwned = () => {
    owned.clear();
    saveOwned();
  };

  const connect = async () => {
    if (link?.client.ready) return link;
    link = null;
    sessions.clear();
    const { state, client, reason } = await probe({ win });
    if (state === 'released') forgetOwned();
    if (state !== 'ready') return { state, client: null, reason };
    const version = await client.send('Browser.getVersion');
    const live = new Set((await client.targets()).map((target) => target.targetId));
    for (const id of [...owned]) if (!live.has(id)) owned.delete(id);
    saveOwned();
    link = { client, state, firefox: /Firefox/.test(version.product ?? ''), product: version.product };
    watchBirdman(client);
    return link;
  };

  const resolve = async (l, input) => {
    if (typeof input.target === 'string' && input.target !== '') return input.target;
    if (input.match && typeof input.match === 'object') {
      const found = await l.client.find(input.match);
      if (found.length === 0) throw new Error('no tab matches ' + JSON.stringify(input.match) + '; list the tabs with action tabs');
      return found[0].targetId;
    }
    throw new Error('this action needs target (a targetId from tabs or open) or match ({ title } or { url })');
  };

  const sessionOf = async (l, targetId) => {
    if (!sessions.has(targetId)) {
      const session = await l.client.attach(targetId);
      adoptBirdmanSession(session.sessionId, targetId);
      await session.send('Page.enable');
      sessions.set(targetId, session);
    }
    return sessions.get(targetId);
  };

  const reattach = async (l, targetId) => {
    const old = sessions.get(targetId);
    sessions.delete(targetId);
    if (old) await old.detach().catch(() => {});
    return sessionOf(l, targetId);
  };

  const withTarget = async (l, input, run) => {
    const targetId = await resolve(l, input);
    const session = await sessionOf(l, targetId);
    try {
      return await run(session, targetId);
    } catch (error) {
      if (!STALE_SESSION.test(error.message)) throw error;
    }
    return run(await reattach(l, targetId).catch((error) => { throw new Error('tab ' + targetId + ' is listed but cannot be attached: ' + error.message); }), targetId);
  };

  const evaluate = async (session, fn, args) => {
    const value = await session.evaluate(fn, ...args);
    if (value?.error) throw new Error(value.error);
    return value;
  };

  const waitNavigated = async (session, before, url) => {
    for (;;) {
      const href = await session.evaluate('location.href');
      if ((href !== before || href === url) && (await session.evaluate('document.readyState')) === 'complete') return;
      await new Promise((done) => setTimeout(done, POLL_MS));
    }
  };

  const typeInto = async (session, selector, text) => {
    let result = { method: 'input' };
    try {
      result = await session.type(selector, text);
    } catch (error) {
      if (!/reads back/.test(error.message)) throw error;
    }
    await pause(settleMs);
    let read = await session.evaluate(pageFieldText, selector);
    if (!read) throw new Error('no element matches ' + selector);
    if (fieldMatches(read, text)) return { ...result, value: read.text };
    const drift = read.text;
    await session.evaluate(pageReplaceText, selector, text);
    await pause(REPAIR_SETTLE_MS);
    read = await session.evaluate(pageFieldText, selector);
    if (!read || !fieldMatches(read, text)) throw new Error(selector + ' holds ' + JSON.stringify(read?.text) + ' but the typed text is ' + JSON.stringify(text) + '; it first read back ' + JSON.stringify(drift) + ' and replacing the text through the page did not fix it');
    return { method: 'script', repaired: true, drift, value: read.text };
  };

  const actions = {
    status: async (input, l) => ({ connected: true, product: l.product, backend: l.firefox ? 'firefox-emulated' : 'chrome-debugger', owned: [...owned] }),

    tabs: async (input, l) => {
      const targets = (await l.client.targets()).filter((target) => target.type === 'page');
      const actionable = async (targetId) => {
        try {
          await withTarget(l, { target: targetId }, (session) => session.evaluate('1'));
          return {};
        } catch (error) {
          return { actionable: false, error: error.message };
        }
      };
      const checked = input.probe ? await Promise.all(targets.map((target) => actionable(target.targetId))) : [];
      return { tabs: targets.map(({ targetId, title, url }, index) => ({ targetId, title, url, owned: owned.has(targetId), ...(input.probe ? { actionable: true, ...checked[index] } : {}) })) };
    },

    find: async (input, l) => ({ tabs: (await l.client.find(input.match ?? {})).map(({ targetId, title, url }) => ({ targetId, title, url })) }),

    attach: async (input, l) => {
      const targetId = await resolve(l, input);
      await reattach(l, targetId).catch((error) => { throw new Error('tab ' + targetId + ' is listed but cannot be attached: ' + error.message); });
      const target = (await l.client.targets()).find((item) => item.targetId === targetId);
      return { targetId, title: target?.title ?? '', url: target?.url ?? '', owned: owned.has(targetId) };
    },

    open: async (input, l) => {
      const url = input.url ?? 'about:blank';
      if (input.reuse !== false) {
        const existing = (await l.client.targets()).find((target) => owned.has(target.targetId) && target.url === url);
        if (existing) return { targetId: existing.targetId, url, reused: true };
      }
      const targetId = await l.client.open(url, { background: true });
      owned.add(targetId);
      saveOwned();
      const loaded = await withTarget(l, { target: targetId }, async (session) => {
        await waitNavigated(session, 'about:blank', url);
        return { url: await session.evaluate('location.href'), title: await session.evaluate('document.title') };
      }).catch((error) => ({ url, note: 'opened, but its load could not be followed: ' + error.message }));
      return { targetId, ...loaded, reused: false };
    },

    navigate: async (input, l) => withTarget(l, input, async (session) => {
      const before = await session.evaluate('location.href');
      await session.send('Page.navigate', { url: input.url });
      await waitNavigated(session, before, input.url);
      return { url: await session.evaluate('location.href'), title: await session.evaluate('document.title') };
    }),

    read: async (input, l) => withTarget(l, input, async (session) => {
      const page = await evaluate(session, readPage, [{ selector: input.selector ?? null, source: input.source ?? null }]);
      return { title: page.title, url: page.url, readyState: page.readyState, hidden: page.hidden, ...(page.collapsed ? { collapsed: page.collapsed } : {}), ...clip(page.text) };
    }),

    evaluate: async (input, l) => withTarget(l, input, async (session) => ({ value: clip(await session.evaluate(input.expression)) })),

    click: async (input, l) => withTarget(l, input, async (session) => session.click(input.selector)),

    type: async (input, l) => withTarget(l, input, async (session) => typeInto(session, input.selector, String(input.text ?? ''))),

    submit: async (input, l) => withTarget(l, input, async (session) => session.submit(input.selector, { confirm: input.confirm, timeoutMs: UNBOUNDED })),

    screenshot: async (input, l) => withTarget(l, input, async (session, targetId) => {
      const format = input.format ?? 'png';
      if (!SHOT_FORMATS[format]) throw new Error('screenshot format must be png or jpeg, got ' + JSON.stringify(format));
      if (input.quality !== undefined && (format !== 'jpeg' || !Number.isInteger(input.quality) || input.quality < 0 || input.quality > 100)) throw new Error('screenshot quality is an integer 0-100 and applies to format jpeg only');
      const viewport = await session.evaluate(pageViewport);
      const params = { format, captureBeyondViewport: false, ...(input.quality === undefined ? {} : { quality: input.quality }) };
      let shot = await session.send('Page.captureScreenshot', params);
      let size = imageSize(format, shot.data);
      let scale = 1;
      for (let attempt = 1; size && viewport.width >= 1 && viewport.height >= 1 && attempt < SHOT_ATTEMPTS && Math.max(size.width, size.height) > SHOT_EDGE; attempt += 1) {
        scale = attempt === 1 ? SHOT_EDGE / Math.max(viewport.width, viewport.height) : scale * SHOT_EDGE / Math.max(size.width, size.height);
        shot = await session.send('Page.captureScreenshot', { ...params, clip: { x: 0, y: 0, width: viewport.width, height: viewport.height, scale } });
        size = imageSize(format, shot.data);
      }
      shots += 1;
      const path = shotPath(input.path, targetId, shots, SHOT_FORMATS[format]);
      await fsOp({ op: 'write', path, base64: shot.data });
      return { path, bytes: base64Bytes(shot.data), width: size?.width ?? null, height: size?.height ?? null, format };
    }),

    switch: async (input, l) => withTarget(l, input, async (session, targetId) => {
      await l.client.send('Target.activateTarget', { targetId });
      return { active: targetId };
    }),

    close: async (input, l) => {
      if (input.target === 'owned') {
        const closed = [...owned];
        for (const targetId of closed) {
          await l.client.close(targetId).catch(() => {});
          sessions.delete(targetId);
        }
        forgetOwned();
        return { closed };
      }
      const targetId = await resolve(l, input);
      await l.client.close(targetId);
      sessions.delete(targetId);
      owned.delete(targetId);
      saveOwned();
      return { closed: [targetId] };
    },
  };

  const run = async (input) => {
    if (!actions[input.action]) return { error: 'unknown action ' + input.action, actions: Object.keys(actions) };
    const l = await connect();
    if (!l.client) {
      if (input.action === 'open') return { controllable: false, opened: Boolean(openWindow(input.url ?? 'about:blank')), note: 'Birdman is not connected, so the page was opened in a plain window the agent cannot drive.' };
      return unavailable(l.state, l.reason);
    }
    return actions[input.action](input, l);
  };

  return { run, connect, actions: Object.keys(actions), owned: () => [...owned] };
};

export const rearmBirdmanEvents = async (hub, options) => {
  if (!(await hub.bus.list()).some((sub) => sub.source === 'birdman')) return false;
  await createBirdmanBrowser(options).connect();
  return true;
};

export const createBirdmanTool = (options) => {
  const browser = createBirdmanBrowser(options);
  return {
    name: 'thebird_browser',
    description: 'Birdman is the browser tooling: this tool (thebird_browser) is how you use it, so a request to use Birdman, the browser or a tab means this tool. It drives the other tabs of the user\'s browser through the Birdman extension. Address a tab by target (a targetId from tabs or open) or by match ({ title } or { url }, a substring), and every action takes one of them. Actions: status; tabs {probe?} (lists tabs, owned marks the ones this agent opened; probe attaches each and adds actionable, with the error for a tab that cannot be driven); find {match}; attach {match or target} (resolves a tab, returns its targetId and attaches it afresh, replacing a session that went stale, so thebird hears its title, address and close events); open {url, reuse?} (opens a background tab, waits for it to load and returns its targetId, final url and title; an open tab the agent already opened at the same url is reused unless reuse is false); navigate {target, url}; read {target, selector?, source?} (title, url, visible text; hidden is true for a background tab; when the page renders far less than it holds, collapsed says so and source \"textContent\" reads everything in the document); evaluate {target, expression}; click {target, selector} (a background tab is brought to the front first, and the result says activated: true; it fails when the tab cannot be shown); type {target, selector, text} (replaces the field text, checks it reads back after a short settle, so a field that appends characters shortly after the insertion (an autocomplete, a rich editor) is caught, and answers {method, value} with the text actually read back (plus repaired and drift when it had to be replaced); text a page appends later than the settle is not seen, so read the field when it matters; a drifted field is replaced once through the page and read again after a longer settle, and when it still differs the error names the expected and the actual text; a multi-line text goes in line by line with Shift+Enter between lines, so a chat editor where a bare Enter sends receives the whole text); submit {target, selector, confirm?} (confirms by navigation, or by the confirm expression becoming true; without confirm a submit that stays on the page waits until the run is interrupted, so pass confirm for in-page forms); screenshot {target, path?, format?, quality?} (the visible viewport only, scaled so its longest edge is at most 1600 px; format png (default) or jpeg, quality 0-100 for jpeg; written under /workspace/birdman (a relative path is taken inside it; an absolute path is used as given) and answers {path, bytes, width, height, format}); switch {target}; close {target} or close {target: "owned"} (closes every tab the agent opened). Without Birdman the tool answers birdman-unreachable with install steps; an installed Birdman that is not active on the tab answers birdman-inactive with how to activate it; a window embedded in a page that does not carry Birdman messages answers birdman-embedded with the fix. open then opens a plain window the agent cannot drive.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: browser.actions },
        target: { type: 'string' },
        match: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' } }, additionalProperties: false },
        url: { type: 'string' },
        reuse: { type: 'boolean' },
        probe: { type: 'boolean' },
        selector: { type: 'string' },
        expression: { type: 'string' },
        text: { type: 'string' },
        confirm: { type: 'string' },
        path: { type: 'string' },
        format: { type: 'string', enum: Object.keys(SHOT_FORMATS) },
        quality: { type: 'integer', minimum: 0, maximum: 100 },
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
