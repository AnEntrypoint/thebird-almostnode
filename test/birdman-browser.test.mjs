import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

let current = null;
const win = {
  location: { origin: 'https://thebird.test' },
  listeners: [],
  addEventListener(type, fn) { if (type === 'message') this.listeners.push(fn); },
  removeEventListener(type, fn) { this.listeners = this.listeners.filter((item) => item !== fn); },
  open(url) { current.events.opened.push(url); return {}; },
  postMessage(data) { current.post(data); },
};
globalThis.window = win;
const { createBirdmanBrowser, createBirdmanTool, probeBirdman, INSTALL } = await import('../web/birdman-browser.js');

const saved = { document: globalThis.document, location: globalThis.location, Event: globalThis.Event };
class FakeEvent { constructor(type) { this.type = type; } }

const makeDocument = (elements) => {
  const element = (overrides = {}) => ({
    value: '', innerText: 'element text', clicks: 0,
    focus() { doc.activeElement = this; },
    click() { this.clicks += 1; },
    dispatchEvent() {},
    scrollIntoView() {},
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 40 }),
    ...overrides,
  });
  const doc = {
    title: 'Fake page', readyState: 'complete', activeElement: null,
    body: element({ innerText: 'Visible body text' }),
    querySelector: (selector) => (elements[selector] === undefined ? (selector === 'body' ? null : null) : elements[selector]),
  };
  return doc;
};

const fakeBrowser = ({ product = 'Chrome/156.0', granted = true, released = false, presence = true } = {}) => {
  win.listeners = [];
  const events = { mouse: [], text: [], activated: [], closed: [], opened: [], written: [] };
  const targets = [{ targetId: 'T1', type: 'page', title: 'Fake page', url: 'https://example.test/page' }];
  const elements = { '#go': null, '#name': null };
  const doc = makeDocument(elements);
  elements['#go'] = doc.body;
  elements['#name'] = doc.body;
  const location = { href: 'https://example.test/page' };
  globalThis.document = doc;
  globalThis.location = location;
  globalThis.Event = FakeEvent;
  const up = (kind, message) => win.listeners.forEach((fn) => fn({ source: win, data: { channel: 'birdman', direction: 'up', kind, message } }));
  const handle = ({ id, method, params = {}, sessionId }) => {
    const ok = (result) => ({ id, result });
    switch (method) {
      case 'Browser.getVersion': return ok({ product });
      case 'Target.getTargets': return ok({ targetInfos: targets });
      case 'Target.createTarget': targets.push({ targetId: 'T2', type: 'page', title: '', url: params.url }); events.opened.push(params.url); return ok({ targetId: 'T2' });
      case 'Target.attachToTarget': return ok({ sessionId: 'S:' + params.targetId });
      case 'Target.activateTarget': events.activated.push(params.targetId); return ok({});
      case 'Target.closeTarget': events.closed.push(params.targetId); return ok({ success: true });
      case 'Page.enable': return ok({});
      case 'Page.navigate': doc.readyState = 'loading'; setTimeout(() => { doc.readyState = 'complete'; location.href = params.url; doc.title = 'Went there'; }, 40); return ok({ frameId: 'F' });
      case 'Page.captureScreenshot': return ok({ data: Buffer.from('png-bytes').toString('base64') });
      case 'Input.dispatchMouseEvent': events.mouse.push(params.type); return ok({});
      case 'Input.insertText': events.text.push(params.text); return ok({});
      case 'Runtime.evaluate': {
        try {
          return ok({ result: { value: (0, eval)(params.expression) ?? null } });
        } catch (error) {
          return ok({ result: {}, exceptionDetails: { text: error.message } });
        }
      }
      default: return { id, error: { code: -32601, message: method + ' is not in the fake' } };
    }
  };
  current = { events, post: (data) => setTimeout(() => {
    if (data.kind === 'hello') {
      if (!presence) return;
      if (granted) return up('ready');
      if (released) return up('closed');
      return;
    }
    if (data.kind === 'message' && granted) return up('message', handle(data.message));
  }, 0), opened: events.opened };
  return { win, events, doc, elements, targets, fsWrites: [] };
};

const fsRecorder = (sink) => async (payload) => { sink.push(payload); return { path: payload.path }; };

afterEach(() => {
  globalThis.document = saved.document;
  globalThis.location = saved.location;
  globalThis.Event = saved.Event;
});

test('a granted tab answers the presence probe with ready', async () => {
  const fake = fakeBrowser();
  const { state, client } = await probeBirdman({ win: fake.win, presenceMs: 500 });
  assert.equal(state, 'ready');
  assert.equal(client.ready, true);
  client.dispose();
});

test('a tab with no grant is unreachable after the presence bound, with install guidance from the tool', async () => {
  const fake = fakeBrowser({ granted: false, presence: false });
  const { state, client } = await probeBirdman({ win: fake.win, presenceMs: 60 });
  assert.equal(state, 'unreachable');
  assert.equal(client, null);
  const writes = [];
  const opened = [];
  const tool = createBirdmanTool({ win: fake.win, fsOp: fsRecorder(writes), probe: (options) => probeBirdman({ ...options, presenceMs: 60 }), openWindow: (url) => opened.push(url) && true });
  const read = JSON.parse(await tool.execute({ action: 'read', target: 'T1' }));
  assert.equal(read.error, 'birdman-unreachable');
  assert.equal(read.state, 'unreachable');
  assert.equal(read.install.chrome.zip, 'https://github.com/AnEntrypoint/birdman/releases/latest/download/birdman-chrome.zip');
  assert.match(read.next, /click its toolbar button/i);
  const plain = JSON.parse(await tool.execute({ action: 'open', url: 'https://example.test/' }));
  assert.equal(plain.controllable, false);
  assert.deepEqual(opened, ['https://example.test/']);
});

test('a released grant says so instead of waiting', async () => {
  const fake = fakeBrowser({ granted: false, released: true });
  const { state } = await probeBirdman({ win: fake.win, presenceMs: 500 });
  assert.equal(state, 'released');
  const tool = createBirdmanTool({ win: fake.win, fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }) });
  assert.match(JSON.parse(await tool.execute({ action: 'tabs' })).next, /released/);
});

test('every Chrome operation runs as Birdman CDP calls and writes the screenshot to the workspace', async () => {
  const fake = fakeBrowser({ product: 'Chrome/156.0' });
  const writes = [];
  const browser = createBirdmanBrowser({ win: fake.win, fsOp: fsRecorder(writes), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }) });
  assert.deepEqual(await browser.run({ action: 'status' }), { connected: true, product: 'Chrome/156.0', backend: 'chrome-debugger' });
  assert.deepEqual((await browser.run({ action: 'tabs' })).tabs, [{ targetId: 'T1', title: 'Fake page', url: 'https://example.test/page' }]);
  assert.equal((await browser.run({ action: 'open', url: 'https://example.test/two' })).targetId, 'T2');
  assert.equal((await browser.run({ action: 'read', target: 'T1' })).text, 'Visible body text');
  assert.equal((await browser.run({ action: 'evaluate', target: 'T1', expression: '1 + 2' })).value.text, '3');
  assert.deepEqual(await browser.run({ action: 'click', target: 'T1', selector: '#go' }), { method: 'input' });
  assert.deepEqual(fake.events.mouse, ['mouseMoved', 'mousePressed', 'mouseReleased']);
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#name', text: 'hi', clear: false }), { method: 'input' });
  assert.deepEqual(fake.events.text, ['hi']);
  const shot = await browser.run({ action: 'screenshot', target: 'T1' });
  assert.equal(shot.path, '/workspace/birdman/T1-1.png');
  assert.equal(writes[0].op, 'write');
  assert.equal(Buffer.from(writes[0].base64, 'base64').toString(), 'png-bytes');
  assert.deepEqual(await browser.run({ action: 'switch', target: 'T2' }), { active: 'T2' });
  assert.deepEqual(fake.events.activated, ['T2']);
  assert.deepEqual(await browser.run({ action: 'close', target: 'T2' }), { closed: 'T2' });
  assert.deepEqual(fake.events.closed, ['T2']);
});

test('navigate waits until the new page reports complete', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ win: fake.win, fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }) });
  const moved = await browser.run({ action: 'navigate', target: 'T1', url: 'https://example.test/next' });
  assert.equal(moved.url, 'https://example.test/next');
  assert.equal(moved.title, 'Went there');
});

test('on Firefox the click and typing fall back to DOM events, since there is no trusted input', async () => {
  const fake = fakeBrowser({ product: 'Firefox/132.0' });
  const browser = createBirdmanBrowser({ win: fake.win, fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }) });
  assert.equal((await browser.run({ action: 'status' })).backend, 'firefox-emulated');
  assert.deepEqual(await browser.run({ action: 'click', target: 'T1', selector: '#go' }), { method: 'dom' });
  assert.deepEqual(await browser.run({ action: 'type', target: 'T1', selector: '#name', text: 'typed' }), { method: 'dom' });
  assert.deepEqual(fake.events.mouse, []);
  assert.deepEqual(fake.events.text, []);
  assert.equal(fake.doc.body.clicks, 1);
});

test('an element that is missing is reported, not clicked', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ win: fake.win, fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }) });
  await assert.rejects(browser.run({ action: 'click', target: 'T1', selector: '#nothing' }), /no element matches #nothing/);
  assert.deepEqual(fake.events.mouse, []);
});

test('an unknown action names the actions that exist', async () => {
  const fake = fakeBrowser();
  const browser = createBirdmanBrowser({ win: fake.win, fsOp: fsRecorder([]), probe: (options) => probeBirdman({ ...options, presenceMs: 500 }) });
  const answer = await browser.run({ action: 'fly' });
  assert.match(answer.error, /unknown action fly/);
  assert.ok(answer.actions.includes('screenshot'));
  assert.equal(INSTALL.firefox.zip.endsWith('birdman-firefox.zip'), true);
});