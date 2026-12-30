import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

let current = null;
const win = {
  location: { origin: 'https://thebird.test' },
  listeners: [],
  addEventListener(type, fn) { if (type === 'message') this.listeners.push(fn); },
  removeEventListener(type, fn) { this.listeners = this.listeners.filter((item) => item !== fn); },
  postMessage(data) { current.post(data); },
};
globalThis.window = win;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.postMessage ??= () => {};

class HTMLInputElement { constructor() { this._value = ''; } }
Object.defineProperty(HTMLInputElement.prototype, 'value', { get() { return this._value; }, set(v) { this._value = String(v); }, configurable: true });
class HTMLTextAreaElement extends HTMLInputElement {}
class FakeEvent { constructor(type) { this.type = type; } }
globalThis.HTMLInputElement = HTMLInputElement;
globalThis.HTMLTextAreaElement = HTMLTextAreaElement;
globalThis.Event = FakeEvent;

const { createBirdmanBrowser, createBirdmanTool, probeBirdman, rearmBirdmanEvents, INSTALL } = await import('../web/birdman-browser.js');
const { agentEvents } = await import('../web/agent-events.js');

const saved = { document: globalThis.document, location: globalThis.location };
afterEach(() => {
  globalThis.document = saved.document;
  globalThis.location = saved.location;
});

const fsRecorder = (sink) => async (payload) => { sink.push(payload); return { path: payload.path }; };
const fastProbe = (options) => probeBirdman({ ...options, presenceMs: 500 });

const memoryStorage = () => {
  const data = new Map();
  return { getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, value) };
};

const pngOf = (width, height) => {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return head;
};

const jpegOf = (width, height) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x01, 0x01, 0x11, 0x00]);

const fakeBrowser = ({ product = 'Chrome/156.0', granted = true, released = false, presence = true, inputs = true, idle = false, hidden = false, foregroundable = true, shotExtra = 0, keyboard = false } = {}) => {
  const events = { foregrounded: [], mouse: [], text: [], keys: [], activated: [], closed: [], created: [], navigated: [], shots: [] };
  const screen = { width: 1280, height: 800, dpr: 2 };
  globalThis.innerWidth = screen.width;
  globalThis.innerHeight = screen.height;
  const targets = [{ targetId: 'T1', type: 'page', title: 'Fake page', url: 'https://example.test/page' }];
  const forms = [];
  const elements = new Map();
  const input = (selector, overrides = {}) => {
    const element = Object.assign(new HTMLInputElement(), {
      clicks: 0, isContentEditable: false, selector,
      focus() { doc.activeElement = this; },
      select() {},
      click() { this.clicks += 1; },
      dispatchEvent() {},
      scrollIntoView() {},
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 40 }),
      closest: (sel) => (sel === 'form' ? element.form ?? null : null),
      form: null,
    }, overrides);
    elements.set(selector, element);
    return element;
  };
  const doc = {
    title: 'Fake page', readyState: 'complete', visibilityState: hidden ? 'hidden' : 'visible', activeElement: null,
    body: { innerText: 'Visible body text', textContent: 'Visible body text', scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) },
    querySelector: (selector) => (selector === 'body' ? null : elements.get(selector) ?? null),
  };
  const location = { href: 'https://example.test/page' };
  globalThis.document = doc;
  globalThis.location = location;
  const clickListeners = [];
  delete globalThis.birdmanClicks;
  globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
  globalThis.addEventListener = (type, fn) => { if (type === 'click') clickListeners.push(fn); };
  input('#go');
  input('#name');
  const form = { listeners: [], addEventListener(type, fn) { this.listeners.push(fn); }, requestSubmit() { for (const fn of this.listeners) fn(); if (form.navigates) setTimeout(() => { location.href = 'https://example.test/submitted'; }, 20); } };
  form.navigates = true;
  forms.push(form);
  elements.get('#name').form = form;
  const navigateTo = (url) => { doc.readyState = 'loading'; setTimeout(() => { doc.readyState = 'complete'; location.href = url; doc.title = 'Went there'; }, 30); };
  const mode = { granted, released, presence, idle, dead: new Set(), attaches: 0 };
  const post = (data) => setTimeout(() => {
    if (data.kind === 'hello') {
      if (!mode.presence) return;
      if (mode.granted) return up('ready');
      if (mode.released) return up('closed');
      if (mode.idle) return up('idle');
      return;
    }
    if (data.kind === 'message' && mode.granted) return up('message', handle(data.message));
  }, 0);
  const up = (kind, message) => win.listeners.forEach((fn) => fn({ source: win, data: { channel: 'birdman', direction: 'up', kind, message } }));
  const handle = ({ id, method, params = {}, sessionId }) => {
    const ok = (result) => ({ id, result });
    const fail = (code, message) => ({ id, error: { code, message } });
    if (sessionId !== undefined && mode.dead.has(sessionId)) return fail(-32001, 'Session with given id not found.');
    if (!inputs && method.startsWith('Input.')) return fail(-32601, method + ' is not available');
    switch (method) {
      case 'Browser.getVersion': return ok({ product });
      case 'Target.getTargets': return ok({ targetInfos: targets });
      case 'Target.createTarget': {
        const targetId = 'T' + (targets.length + 1);
        targets.push({ targetId, type: 'page', title: '', url: params.url });
        events.created.push(params.url);
        return ok({ targetId });
      }
      case 'Target.attachToTarget': return ok({ sessionId: 'S' + (++mode.attaches > 1 ? mode.attaches : '') + ':' + params.targetId });
      case 'Target.activateTarget': events.activated.push(params.targetId); return ok({});
      case 'Target.closeTarget': {
        events.closed.push(params.targetId);
        const at = targets.findIndex((target) => target.targetId === params.targetId);
        if (at >= 0) targets.splice(at, 1);
        return ok({ success: true });
      }
      case 'Page.enable': return ok({});
      case 'Page.navigate': events.navigated.push(params.url); navigateTo(params.url); return ok({ frameId: 'F' });
      case 'Page.captureScreenshot': {
        events.shots.push(params);
        const scale = params.clip ? params.clip.scale : screen.dpr;
        const width = Math.round(screen.width * scale);
        const height = Math.round(screen.height * scale);
        return ok({ data: Buffer.concat([params.format === 'jpeg' ? jpegOf(width, height) : pngOf(width, height), Buffer.alloc(shotExtra)]).toString('base64') });
      }
      case 'Page.bringToFront': events.foregrounded.push(sessionId); if (foregroundable) doc.visibilityState = 'visible'; return ok({});
      case 'Input.dispatchMouseEvent':
        if (doc.visibilityState === 'visible') {
          events.mouse.push(params.type);
          if (params.type === 'mouseReleased') for (const fn of clickListeners) fn({ isTrusted: true });
        }
        return ok({});
      case 'Input.insertText': events.text.push(params.text); if (doc.activeElement) { doc.activeElement.value = doc.activeElement.typing ? doc.activeElement.value + params.text : params.text; doc.activeElement.afterInsert?.(); } return ok({});
      case 'Input.dispatchKeyEvent':
        if (!keyboard) return fail(-32601, method + ' is not in the fake');
        events.keys.push({ type: params.type, key: params.key, modifiers: params.modifiers });
        if (params.type === 'keyDown') doc.activeElement?.onKey?.(params);
        return ok({});
      case 'Runtime.evaluate': {
        try {
          const value = (0, eval)(params.expression);
          return ok({ result: { value: value ?? null } });
        } catch (error) {
          return ok({ result: {}, exceptionDetails: { exception: { description: error.message } } });
        }
      }
      default: return fail(-32601, method + ' is not in the fake');
    }
  };
  current = { events, post, targets };
  for (const fn of win.listeners) fn({ source: win, data: { channel: 'birdman', direction: 'up', kind: 'closed' } });
  win.listeners = [];
  const push = (method, params, sessionId) => up('message', sessionId === undefined ? { method, params } : { method, params, sessionId });
  return { events, doc, elements, targets, forms, input, location, mode, push, screen };
};

test('a granted tab answers the presence probe with ready', async () => {
  fakeBrowser();
  const { state, client } = await probeBirdman({ win, presenceMs: 500 });
  assert.equal(state, 'ready');
  assert.equal(client.ready, true);
  client.dispose();
});

test('a tab with no grant is unreachable, with install guidance from the tool', async () => {
  fakeBrowser({ granted: false, presence: false });
  const { state, client } = await probeBirdman({ win, presenceMs: 60 });
  assert.equal(state, 'unreachable');
  assert.equal(client, null);
  const tool = createBirdmanTool({ fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 60 }), storage: memoryStorage(), openWindow: () => true });
  const read = JSON.parse(await tool.execute({ action: 'read', target: 'T1' }));
  assert.equal(read.error, 'birdman-unreachable');
  assert.equal(read.install.chrome.zip, 'https://github.com/AnEntrypoint/birdman/releases/latest/download/birdman-chrome.zip');
  assert.match(read.next, /click its toolbar button/i);
  const plain = JSON.parse(await tool.execute({ action: 'open', url: 'https://example.test/' }));
  assert.equal(plain.controllable, false);
});

test('a released grant forgets the tabs the agent opened, and the next probe says released', async () => {
  const fake = fakeBrowser();
  const storage = memoryStorage();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage });
  await browser.run({ action: 'open', url: 'https://example.test/two' });
  assert.equal(browser.owned().length, 1);
  fake.mode.granted = false;
  fake.mode.released = true;
  current.post({ kind: 'hello' });
  await new Promise((done) => setTimeout(done, 20));
  const answer = await browser.run({ action: 'read', target: 'T1' });
  assert.equal(answer.error, 'birdman-unreachable');
  assert.equal(answer.state, 'released');
  assert.deepEqual(browser.owned(), []);
  assert.equal(storage.getItem('thebird.birdman.owned'), '[]');
});

test('every Chrome operation runs as Birdman CDP calls and writes the screenshot to the workspace', async () => {
  const fake = fakeBrowser({ product: 'Chrome/156.0' });
  const writes = [];
  const browser = createBirdmanBrowser({ fsOp: fsRecorder(writes), probe: fastProbe, storage: memoryStorage() });
  assert.deepEqual(await browser.run({ action: 'status' }).then((s) => [s.connected, s.backend]), [true, 'chrome-debugger']);
  assert.deepEqual((await browser.run({ action: 'tabs' })).tabs, [{ targetId: 'T1', title: 'Fake page', url: 'https://example.test/page', owned: false }]);
  const two = await browser.run({ action: 'open', url: 'https://example.test/two' });
  assert.equal(two.reused, false);
  assert.equal((await browser.run({ action: 'read', target: 'T1' })).text, 'Visible body text');
  assert.equal((await browser.run({ action: 'evaluate', target: 'T1', expression: '1 + 2' })).value.text, '3');
  assert.deepEqual(await browser.run({ action: 'click', target: 'T1', selector: '#go' }), { method: 'input', activated: false });
  assert.deepEqual(fake.events.mouse, ['mouseMoved', 'mousePressed', 'mouseReleased']);
  assert.deepEqual(fake.events.foregrounded, []);
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#name', text: 'hi' }), { method: 'input', value: 'hi' });
  assert.deepEqual(fake.events.text, ['hi']);
  const shot = await browser.run({ action: 'screenshot', target: 'T1' });
  assert.equal(shot.path, '/workspace/birdman/T1-1.png');
  assert.equal(Buffer.from(writes[0].base64, 'base64').length, shot.bytes);
  assert.deepEqual(await browser.run({ action: 'switch', target: two.targetId }), { active: two.targetId });
  assert.deepEqual(fake.events.activated, [two.targetId]);
});

test('a relative screenshot path is written under /workspace/birdman and an absolute one where it says', async () => {
  fakeBrowser();
  const writes = [];
  const browser = createBirdmanBrowser({ fsOp: fsRecorder(writes), probe: fastProbe, storage: memoryStorage() });
  const relative = await browser.run({ action: 'screenshot', target: 'T1', path: 'audit-shot.png' });
  assert.equal(relative.path, '/workspace/birdman/audit-shot.png');
  assert.equal(writes.at(-1).path, '/workspace/birdman/audit-shot.png');
  const nested = await browser.run({ action: 'screenshot', target: 'T1', path: './runs/one.png' });
  assert.equal(nested.path, '/workspace/birdman/runs/one.png');
  const absolute = await browser.run({ action: 'screenshot', target: 'T1', path: '/workspace/elsewhere/shot.png' });
  assert.equal(absolute.path, '/workspace/elsewhere/shot.png');
  assert.equal(writes.at(-1).path, '/workspace/elsewhere/shot.png');
  await assert.rejects(browser.run({ action: 'screenshot', target: 'T1', path: '../escape.png' }), /stays inside \/workspace\/birdman/);
});

test('a page that renders far less than it holds says so, and source textContent reads all of it', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  fake.doc.body.textContent = 'x'.repeat(2000);
  const rendered = await browser.run({ action: 'read', target: 'T1' });
  assert.equal(rendered.text, 'Visible body text');
  assert.deepEqual(rendered.collapsed && [rendered.collapsed.innerText, rendered.collapsed.textContent], [17, 2000]);
  const whole = await browser.run({ action: 'read', target: 'T1', source: 'textContent' });
  assert.equal(whole.length, 2000);
  assert.equal(whole.collapsed, undefined);
});

test('a tab is attached by title or url, and a match with no tab says so', async () => {
  fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  assert.equal((await browser.run({ action: 'attach', match: { title: 'Fake' } })).targetId, 'T1');
  assert.equal((await browser.run({ action: 'attach', match: { url: 'example.test/page' } })).targetId, 'T1');
  assert.equal((await browser.run({ action: 'read', match: { title: 'Fake' } })).title, 'Fake page');
  const missing = await browser.run({ action: 'attach', match: { title: 'Nothing like this' } }).catch((error) => error.message);
  assert.match(missing, /no tab matches/);
});

test('open reuses a tab the agent already opened at the same url, so repeated checks leak nothing', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const first = await browser.run({ action: 'open', url: 'https://example.test/once' });
  const again = await browser.run({ action: 'open', url: 'https://example.test/once' });
  assert.equal(again.targetId, first.targetId);
  assert.equal(again.reused, true);
  assert.equal(fake.events.created.length, 1);
  const tabs = await browser.run({ action: 'tabs' });
  assert.equal(tabs.tabs.filter((tab) => tab.owned).length, 1);
});

test('open answers once the new tab has loaded, with where it ended up', async () => {
  const fake = fakeBrowser();
  fake.location.href = 'about:blank';
  fake.doc.title = '';
  setTimeout(() => {
    fake.location.href = 'https://example.test/landed';
    fake.doc.title = 'Landed';
  }, 60);
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const opened = await browser.run({ action: 'open', url: 'https://example.test/start' });
  assert.deepEqual([opened.url, opened.title, opened.reused], ['https://example.test/landed', 'Landed', false]);
});

test('close owned closes exactly the tabs the agent opened and leaves the others', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const a = await browser.run({ action: 'open', url: 'https://example.test/a' });
  const b = await browser.run({ action: 'open', url: 'https://example.test/b' });
  const closed = await browser.run({ action: 'close', target: 'owned' });
  assert.deepEqual(closed.closed.sort(), [a.targetId, b.targetId].sort());
  assert.deepEqual(fake.events.closed.sort(), [a.targetId, b.targetId].sort());
  assert.deepEqual((await browser.run({ action: 'tabs' })).tabs.map((tab) => tab.targetId), ['T1']);
  assert.deepEqual(browser.owned(), []);
});

test('a tab the agent did not open is left alone by close owned, and close by target works on one owned tab', async () => {
  fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await browser.run({ action: 'close', target: 'owned' });
  assert.deepEqual((await browser.run({ action: 'tabs' })).tabs.map((tab) => tab.targetId), ['T1']);
  const made = await browser.run({ action: 'open', url: 'https://example.test/c' });
  assert.deepEqual(await browser.run({ action: 'close', target: made.targetId }), { closed: [made.targetId] });
});

test('navigate waits until the new page reports complete', async () => {
  fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const moved = await browser.run({ action: 'navigate', target: 'T1', url: 'https://example.test/next' });
  assert.equal(moved.url, 'https://example.test/next');
  assert.equal(moved.title, 'Went there');
});

test('submit confirms by navigation, and by a confirm expression when the page stays', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const navigated = await browser.run({ action: 'submit', target: 'T1', selector: '#name' });
  assert.deepEqual(navigated, { navigated: true, confirmed: true });
  fake.forms[0].navigates = false;
  fake.doc.title = 'Ready';
  const confirmed = await browser.run({ action: 'submit', target: 'T1', selector: '#name', confirm: 'document.title === "Ready"' });
  assert.deepEqual(confirmed, { navigated: false, confirmed: true });
});

test('on Firefox, where Input is missing, click and type use the page script and still check their effect', async () => {
  const fake = fakeBrowser({ product: 'Firefox/132.0', inputs: false });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  assert.equal((await browser.run({ action: 'status' })).backend, 'firefox-emulated');
  assert.deepEqual(await browser.run({ action: 'click', target: 'T1', selector: '#go' }), { method: 'script', activated: false });
  assert.equal(fake.elements.get('#go').clicks, 1);
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#name', text: 'typed' }), { method: 'script', value: 'typed' });
  assert.equal(fake.elements.get('#name').value, 'typed');
});

const driftingField = (fake, { afterInsert, onInput }) => {
  const field = fake.input('#auto', { afterInsert, dispatchEvent(event) { if (event.type === 'input') onInput?.call(this); } });
  return field;
};

test('a field that appends characters after the insertion is caught on the settled read and repaired through the page', async () => {
  const fake = fakeBrowser();
  const field = driftingField(fake, { afterInsert() { setTimeout(() => { this.value += 'ip '; }, 40); } });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage(), settleMs: 120 });
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed6-ok' }), { method: 'script', repaired: true, drift: 'typed6-okip ', value: 'typed6-ok' });
  assert.equal(field.value, 'typed6-ok');
  await new Promise((done) => setTimeout(done, 100));
  assert.equal(field.value, 'typed6-ok');
});

test('a field that keeps rewriting what is typed fails the type, naming the typed and the actual text', async () => {
  const fake = fakeBrowser();
  const field = driftingField(fake, { afterInsert() { this.value += 'ip '; }, onInput() { this._value += 'ip '; } });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage(), settleMs: 20 });
  await assert.rejects(browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed6-ok' }), (error) => /"typed6-okip "/.test(error.message) && /typed text is "typed6-ok"/.test(error.message));
  assert.equal(field.value, 'typed6-okip ');
});

test('a clean type reports no drift, and a missing field is reported', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage(), settleMs: 20 });
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#name', text: 'clean' }), { method: 'input', value: 'clean' });
  assert.equal(fake.elements.get('#name').value, 'clean');
  await assert.rejects(browser.run({ action: 'type', target: 'T1', selector: '#nope', text: 'x' }), /#nope/);
});

test('on Firefox a field that appends after the script write is repaired the same way', async () => {
  const fake = fakeBrowser({ product: 'Firefox/132.0', inputs: false });
  let appended = false;
  const field = driftingField(fake, { onInput() { if (!appended) { appended = true; setTimeout(() => { this._value += 'ip '; }, 30); } } });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage(), settleMs: 100 });
  const result = await browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed6-ok' });
  assert.equal(result.repaired, true);
  assert.equal(result.drift, 'typed6-okip ');
  assert.equal(field.value, 'typed6-ok');
});

const laterField = (fake, { after, again = false }) => driftingField(fake, {
  afterInsert() { setTimeout(() => { this._value += 'ip '; }, after); },
  onInput: again ? function () { setTimeout(() => { this._value += 'ip '; }, after); } : undefined,
});

test('a field that appends 100 ms after the insertion is caught on the 150 ms read, repaired, and the answer carries the value read back', async () => {
  const fake = fakeBrowser();
  const field = laterField(fake, { after: 100 });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const result = await browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed7-ok' });
  assert.deepEqual(result, { method: 'script', repaired: true, drift: 'typed7-okip ', value: 'typed7-ok' });
  assert.equal(result.value, field.value);
  await new Promise((done) => setTimeout(done, 600));
  assert.equal(field.value, 'typed7-ok');
});

test('a field that appends again 300 ms after the repair is caught by the longer re-read and fails the type with both texts', async () => {
  const fake = fakeBrowser();
  const field = laterField(fake, { after: 300, again: true });
  fake.elements.get('#auto').afterInsert = function () { setTimeout(() => { this._value += 'ip '; }, 100); };
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const started = Date.now();
  await assert.rejects(browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed7-ok' }), (error) => /holds "typed7-okip "/.test(error.message) && /typed text is "typed7-ok"/.test(error.message) && /first read back "typed7-okip "/.test(error.message));
  assert.ok(Date.now() - started >= 540);
  assert.equal(field.value, 'typed7-okip ');
});

for (const after of [300, 500]) {
  test(`a field that appends ${after} ms after the insertion is past the settle read: the answer reports the value it read, not a verified final value`, async () => {
    const fake = fakeBrowser();
    const field = laterField(fake, { after });
    const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
    const result = await browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed7-ok' });
    assert.deepEqual(result, { method: 'input', value: 'typed7-ok' });
    await new Promise((done) => setTimeout(done, after));
    assert.equal(field.value, 'typed7-okip ');
  });
}

test('a trailing-only difference left after the insertion is a drift: the comparison is strict on plain fields', async () => {
  const fake = fakeBrowser();
  const field = driftingField(fake, { afterInsert() { this._value += ' '; } });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage(), settleMs: 20 });
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#auto', text: 'typed7-ok' }), { method: 'script', repaired: true, drift: 'typed7-ok ', value: 'typed7-ok' });
  assert.equal(field.value, 'typed7-ok');
});

test('a field that sends on a bare Enter receives a multi-line text through Shift+Enter only, and reads back exactly', async () => {
  const fake = fakeBrowser({ keyboard: true });
  const field = fake.input('#chat', { typing: true, onKey(params) { this._value += params.modifiers & 8 ? '\n' : 'SENT'; } });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage(), settleMs: 20 });
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#chat', text: 'one\ntwo\nthree' }), { method: 'input', value: 'one\ntwo\nthree' });
  assert.deepEqual(fake.events.keys.map((key) => [key.type, key.key, key.modifiers]), [['keyDown', 'Enter', 8], ['keyUp', 'Enter', 8], ['keyDown', 'Enter', 8], ['keyUp', 'Enter', 8]]);
  assert.equal(field.value, 'one\ntwo\nthree');
});

for (const extra of [0, 1, 2]) {
  test(`a screenshot's bytes is exactly the length of what was written, for ${extra} byte${extra === 1 ? '' : 's'} beyond a multiple of three`, async () => {
    fakeBrowser({ shotExtra: extra });
    const writes = [];
    const browser = createBirdmanBrowser({ fsOp: fsRecorder(writes), probe: fastProbe, storage: memoryStorage() });
    const shot = await browser.run({ action: 'screenshot', target: 'T1' });
    assert.equal(shot.bytes, Buffer.from(writes[0].base64, 'base64').length);
    assert.equal(shot.bytes, 33 + extra);
  });
}

test('a screenshot is the viewport scaled so its longest edge is at most 1600 px, and reports its size', async () => {
  const fake = fakeBrowser();
  const writes = [];
  const browser = createBirdmanBrowser({ fsOp: fsRecorder(writes), probe: fastProbe, storage: memoryStorage() });
  const shot = await browser.run({ action: 'screenshot', target: 'T1' });
  assert.deepEqual([shot.width, shot.height, shot.format], [1600, 1000, 'png']);
  assert.equal(shot.bytes, Buffer.from(writes[0].base64, 'base64').length);
  assert.equal(fake.events.shots[0].captureBeyondViewport, false);
  assert.equal(fake.events.shots[0].clip, undefined);
  assert.deepEqual(fake.events.shots[1].clip, { x: 0, y: 0, width: 1280, height: 800, scale: 1.25 });
  assert.equal(fake.events.shots.length, 2);
});

test('a viewport already within the bound is captured once, unscaled', async () => {
  const fake = fakeBrowser();
  fake.screen.width = 800;
  fake.screen.height = 600;
  fake.screen.dpr = 1;
  globalThis.innerWidth = 800;
  globalThis.innerHeight = 600;
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const shot = await browser.run({ action: 'screenshot', target: 'T1' });
  assert.deepEqual([shot.width, shot.height], [800, 600]);
  assert.equal(fake.events.shots.length, 1);
});

test('jpeg screenshots carry the quality and take the jpg extension, and a bad format or quality is refused', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const shot = await browser.run({ action: 'screenshot', target: 'T1', format: 'jpeg', quality: 60 });
  assert.equal(shot.path, '/workspace/birdman/T1-1.jpg');
  assert.deepEqual([shot.width, shot.height, shot.format], [1600, 1000, 'jpeg']);
  assert.ok(fake.events.shots.every((params) => params.format === 'jpeg' && params.quality === 60));
  await assert.rejects(browser.run({ action: 'screenshot', target: 'T1', format: 'gif' }), /png or jpeg/);
  await assert.rejects(browser.run({ action: 'screenshot', target: 'T1', quality: 50 }), /jpeg only/);
  await assert.rejects(browser.run({ action: 'screenshot', target: 'T1', format: 'jpeg', quality: 101 }), /0-100/);
});

test('a click on a background tab brings it to the front first, so the page receives the mouse input', async () => {
  const fake = fakeBrowser({ hidden: true });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  assert.deepEqual(await browser.run({ action: 'click', target: 'T1', selector: '#go' }), { method: 'input', activated: true });
  assert.deepEqual(fake.events.foregrounded, ['S:T1']);
  assert.deepEqual(fake.events.mouse, ['mouseMoved', 'mousePressed', 'mouseReleased']);
});

test('a click on a background tab that cannot be shown fails instead of reporting an input the page never got', async () => {
  const fake = fakeBrowser({ hidden: true, foregroundable: false });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await assert.rejects(browser.run({ action: 'click', target: 'T1', selector: '#go' }), /could not be brought to the front/);
  assert.deepEqual(fake.events.mouse, []);
});

test('an element that is missing is reported, not clicked', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await assert.rejects(browser.run({ action: 'click', target: 'T1', selector: '#nothing' }), /No element matches #nothing/);
  assert.deepEqual(fake.events.mouse, []);
});

test('an unknown action names the actions that exist; the install record names both zips', async () => {
  fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const answer = await browser.run({ action: 'fly' });
  assert.match(answer.error, /unknown action fly/);
  assert.ok(answer.actions.includes('submit') && answer.actions.includes('close'));
  assert.equal(INSTALL.firefox.zip.endsWith('birdman-firefox.zip'), true);
});
test('every browser instance on the same storage shares what the agent opened, so close owned sees it', async () => {
  fakeBrowser();
  const storage = memoryStorage();
  const first = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage });
  const second = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage });
  const made = await first.run({ action: 'open', url: 'https://example.test/shared' });
  assert.deepEqual(second.owned(), [made.targetId]);
  assert.equal((await second.run({ action: 'tabs' })).tabs.find((tab) => tab.targetId === made.targetId).owned, true);
  assert.deepEqual(await second.run({ action: 'close', target: 'owned' }), { closed: [made.targetId] });
  assert.deepEqual(first.owned(), []);
});
test('an installed extension that is not active on this tab says so, with its activation message', async () => {
  fakeBrowser({ granted: false, idle: true });
  const { state, reason, client } = await probeBirdman({ win, presenceMs: 500 });
  assert.equal(state, 'inactive');
  assert.equal(client, null);
  assert.match(reason, /installed but not active on this tab/);
  assert.match(reason, /toolbar button/);
  const tool = createBirdmanTool({ fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }), storage: memoryStorage() });
  const answer = JSON.parse(await tool.execute({ action: 'tabs' }));
  assert.equal(answer.error, 'birdman-inactive');
  assert.equal(answer.state, 'inactive');
  assert.match(answer.next, /installed but not active on this tab/);
});

const recorded = () => {
  const fired = [];
  agentEvents.bind({ emit: async (source, event) => fired.push([source, event]) });
  return fired;
};
const info = (overrides = {}) => ({ targetId: 'T1', type: 'page', title: 'Fake page', url: 'https://example.test/page', ...overrides });
const settle = () => new Promise((done) => setTimeout(done, 20));

test('an attached tab fires birdman events for its title, address, load and close, each with the tab fields', async () => {
  const fired = recorded();
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const attached = await browser.run({ action: 'attach', target: 'T1' });
  assert.equal(attached.targetId, 'T1');
  fake.push('Target.targetInfoChanged', { targetInfo: info({ title: 'New title' }) });
  fake.push('Target.targetInfoChanged', { targetInfo: info({ title: 'New title', url: 'https://example.test/two' }) });
  fake.push('Page.frameNavigated', { frame: { id: 'F', url: 'https://example.test/two' }, type: 'Navigation' }, 'S:T1');
  fake.push('Page.frameNavigated', { frame: { id: 'child', parentId: 'F', url: 'https://ads.test/' }, type: 'Navigation' }, 'S:T1');
  fake.push('Page.loadEventFired', { timestamp: 1 }, 'S:T1');
  fake.push('Target.targetDestroyed', { targetId: 'T1' });
  await settle();
  assert.deepEqual(fired, [
    ['birdman', { type: 'title', value: 'New title', targetId: 'T1', title: 'New title', url: 'https://example.test/page' }],
    ['birdman', { type: 'url', value: 'https://example.test/two', targetId: 'T1', title: 'New title', url: 'https://example.test/two' }],
    ['birdman', { type: 'load', value: 'https://example.test/two', targetId: 'T1', title: 'New title', url: 'https://example.test/two' }],
    ['birdman', { type: 'closed', value: 'T1', targetId: 'T1', title: 'New title', url: 'https://example.test/two' }],
  ]);
});

test('an unchanged target info, a page event from an unknown session and a close of an unknown tab fire nothing', async () => {
  const fired = recorded();
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await browser.run({ action: 'status' });
  await settle();
  fake.push('Target.targetInfoChanged', { targetInfo: info() });
  fake.push('Page.loadEventFired', { timestamp: 1 }, 'S:nobody');
  fake.push('Target.targetDestroyed', { targetId: 'T404' });
  fake.push('Target.targetInfoChanged', { targetInfo: info({ targetId: 'W1', type: 'worker', title: 'w', url: 'https://example.test/w.js' }) });
  await settle();
  assert.deepEqual(fired, []);
});

test('two tool instances on one page fire each Birdman event once, and a tab attached by one is heard by the page', async () => {
  const fired = recorded();
  const fake = fakeBrowser();
  const first = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const second = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await first.run({ action: 'status' });
  await second.run({ action: 'attach', target: 'T1' });
  fake.push('Target.targetInfoChanged', { targetInfo: info({ title: 'Once' }) });
  fake.push('Page.loadEventFired', { timestamp: 1 }, 'S:T1');
  await settle();
  assert.deepEqual(fired.map(([, event]) => [event.type, event.value]), [['title', 'Once'], ['load', 'https://example.test/page']]);
});

test('without Birdman, or with it inactive, nothing is listened to and nothing fires', async () => {
  const fired = recorded();
  fakeBrowser({ granted: false, presence: false });
  const silent = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 60 }), storage: memoryStorage() });
  assert.equal((await silent.run({ action: 'tabs' })).error, 'birdman-unreachable');
  fakeBrowser({ granted: false, idle: true });
  const idle = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 60 }), storage: memoryStorage() });
  assert.equal((await idle.run({ action: 'tabs' })).error, 'birdman-inactive');
  assert.deepEqual(win.listeners, []);
  assert.deepEqual(fired, []);
});

test('a page with no hub (an embedded term window) does not listen', async () => {
  const fake = fakeBrowser();
  const events = (await import('../web/agent-events.js')).createAgentEvents();
  const { watchBirdman } = await import('../web/birdman-events.js');
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const link = await browser.connect();
  assert.equal(watchBirdman(link.client, events), false);
  fake.push('Target.targetInfoChanged', { targetInfo: info({ title: 'Nobody hears' }) });
  await settle();
  assert.equal(events.bound, false);
});

test('rearming probes Birdman only when a birdman subscription exists, and then listens', async () => {
  const fired = recorded();
  const fake = fakeBrowser();
  const subs = [{ source: 'files' }];
  const hub = { bus: { list: async () => subs } };
  const sent = [];
  const post = current.post;
  current.post = (data) => { sent.push(data.kind); post(data); };
  assert.equal(await rearmBirdmanEvents(hub, { probe: fastProbe, storage: memoryStorage() }), false);
  assert.deepEqual(sent, []);
  subs.push({ source: 'birdman' });
  assert.equal(await rearmBirdmanEvents(hub, { probe: fastProbe, storage: memoryStorage() }), true);
  assert.ok(sent.includes('hello'));
  await settle();
  fake.push('Target.targetInfoChanged', { targetInfo: info({ url: 'https://example.test/after-reload' }) });
  await settle();
  assert.deepEqual(fired.map(([, event]) => [event.type, event.value]), [['url', 'https://example.test/after-reload']]);
});

test('a load that arrives before the tab info catches up reports the loaded address and no stale title', async () => {
  const fired = recorded();
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await browser.run({ action: 'attach', target: 'T1' });
  await settle();
  fake.push('Page.frameNavigated', { frame: { id: 'F', url: 'https://example.test/next' }, type: 'Navigation' }, 'S:T1');
  fake.push('Page.loadEventFired', { timestamp: 1 }, 'S:T1');
  await settle();
  assert.deepEqual(fired, [['birdman', { type: 'load', value: 'https://example.test/next', targetId: 'T1', url: 'https://example.test/next' }]]);
});

test('a tab Birdman already holds attached from before the page loaded reports its load without being attached again by the agent', async () => {
  const fired = recorded();
  const fake = fakeBrowser();
  fake.targets[0].attached = true;
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await browser.run({ action: 'status' });
  await settle();
  fake.push('Page.frameNavigated', { frame: { id: 'F', url: 'https://example.test/after' }, type: 'Navigation' }, 'S:T1');
  fake.push('Page.loadEventFired', { timestamp: 1 }, 'S:T1');
  await settle();
  assert.deepEqual(fired.map(([, event]) => [event.type, event.value]), [['load', 'https://example.test/after']]);
});

test('an action on a tab whose session went stale attaches again and runs, and attach replaces a stale session', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  await browser.run({ action: 'attach', target: 'T1' });
  assert.equal(fake.mode.attaches, 1);
  fake.mode.dead.add('S:T1');
  assert.equal((await browser.run({ action: 'read', target: 'T1' })).title, 'Fake page');
  assert.equal(fake.mode.attaches, 2);
  fake.mode.dead.add('S2:T1');
  await browser.run({ action: 'attach', target: 'T1' });
  assert.equal(fake.mode.attaches, 3);
  assert.equal((await browser.run({ action: 'evaluate', target: 'T1', expression: '1 + 1' })).value.text, '2');
});

test('tabs with probe marks a tab that cannot be attached as not actionable, with the reason', async () => {
  const fake = fakeBrowser();
  fake.targets.push({ targetId: 'T9', type: 'page', title: 'Claude Code', url: 'https://claude.ai/code' });
  const browser = createBirdmanBrowser({ fsOp: fsRecorder([]), probe: fastProbe, storage: memoryStorage() });
  const plain = await browser.run({ action: 'tabs' });
  assert.equal(plain.tabs[0].actionable, undefined);
  fake.mode.dead = { has: (id) => /:T9$/.test(id) };
  const probed = await browser.run({ action: 'tabs', probe: true });
  assert.equal(probed.tabs.find((tab) => tab.targetId === 'T1').actionable, true);
  const dead = probed.tabs.find((tab) => tab.targetId === 'T9');
  assert.equal(dead.actionable, false);
  assert.match(dead.error, /Session with given id not found/);
});
