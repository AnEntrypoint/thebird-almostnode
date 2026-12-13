import { test } from 'node:test';
import assert from 'node:assert/strict';
class FakeMessageEvent {
  constructor(type, init) { Object.assign(this, { type }, init); }
}

const fakeWindow = ({ origin, parent = null, ancestor = null, referrer = '' }) => {
  const win = {
    location: { origin, ancestorOrigins: ancestor ? [ancestor] : undefined },
    document: { referrer },
    MessageEvent: FakeMessageEvent,
    listeners: [],
    sent: [],
    addEventListener(type, fn) { if (type === 'message') this.listeners.push(fn); },
    removeEventListener(type, fn) { const at = this.listeners.indexOf(fn); if (at >= 0) this.listeners.splice(at, 1); },
    dispatchEvent(event) { for (const fn of [...this.listeners]) fn(event); },
    postMessage(data, targetOrigin) { this.sent.push({ data, targetOrigin }); },
    deliver(data, source, from) { this.dispatchEvent(new FakeMessageEvent('message', { data, source, origin: from })); },
  };
  win.parent = parent ?? win;
  return win;
};

const desktop = fakeWindow({ origin: 'https://desk.test' });
const page = fakeWindow({ origin: 'https://thebird.test', parent: desktop, ancestor: 'https://desk.test' });
globalThis.window = page;
const { embeddedBirdman, installEmbeddedBirdman } = await import('../web/birdman-frame.js');
const { createBirdmanBrowser, createBirdmanTool, probeBirdman } = await import('../web/birdman-browser.js');
const { agentEvents } = await import('../web/agent-events.js');
const embed = (options = {}) => fakeWindow({ origin: 'https://thebird.test', parent: desktop, ancestor: 'https://desk.test', ...options });
const hello = { channel: 'birdman', direction: 'down', kind: 'hello' };

test('a top-level page is not embedded and installs nothing', () => {
  const top = fakeWindow({ origin: 'https://thebird.test' });
  assert.equal(installEmbeddedBirdman(top), null);
  assert.deepEqual(embeddedBirdman(top), { embedded: false, relayed: false, parentOrigin: null });
  assert.equal(top.listeners.length, 0);
});

test('an embedded page carries its own Birdman messages up to the parent at the parent origin', () => {
  const frame = embed();
  installEmbeddedBirdman(frame);
  frame.deliver(hello, frame, frame.location.origin);
  assert.deepEqual(desktop.sent.splice(0), [{ data: hello, targetOrigin: 'https://desk.test' }]);
  frame.deliver({ channel: 'other', direction: 'down' }, frame, frame.location.origin);
  assert.deepEqual(desktop.sent, []);
});

test('the parent origin falls back to the referrer, and without one nothing is carried up', () => {
  const viaReferrer = embed({ ancestor: null, referrer: 'https://desk.test/some/page' });
  installEmbeddedBirdman(viaReferrer);
  viaReferrer.deliver(hello, viaReferrer, viaReferrer.location.origin);
  assert.deepEqual(desktop.sent.splice(0), [{ data: hello, targetOrigin: 'https://desk.test' }]);
  const unknown = embed({ ancestor: null });
  installEmbeddedBirdman(unknown);
  unknown.deliver(hello, unknown, unknown.location.origin);
  assert.deepEqual(desktop.sent, []);
});

test('a reply from the parent is re-dispatched with this window as the source; other senders are ignored', () => {
  const frame = embed();
  installEmbeddedBirdman(frame);
  const seen = [];
  frame.addEventListener('message', (event) => seen.push(event));
  const reply = { channel: 'birdman', direction: 'up', kind: 'ready' };
  frame.deliver(reply, desktop, 'https://desk.test');
  frame.deliver(reply, desktop, 'https://evil.test');
  frame.deliver(reply, fakeWindow({ origin: 'https://desk.test' }), 'https://desk.test');
  const redispatched = seen.filter((event) => event.source === frame && event.origin === 'https://thebird.test');
  assert.equal(redispatched.length, 1);
  assert.deepEqual(redispatched[0].data, reply);
  assert.equal(seen.length, 4);
});

test('the relay announcement marks the embedding page as relaying, only from the parent', () => {
  const frame = embed();
  const state = installEmbeddedBirdman(frame);
  frame.deliver({ channel: 'birdman-relay', kind: 'ready' }, desktop, 'https://evil.test');
  assert.equal(state.relayed, false);
  frame.deliver({ channel: 'birdman-relay', kind: 'ready' }, desktop, 'https://desk.test');
  assert.equal(state.relayed, true);
  assert.equal(embeddedBirdman(frame).relayed, true);
});

let generation = 0;
const relayingParent = ({ relay, answer }) => {
  const mineGeneration = ++generation;
  page.listeners = [];
  page.sent = [];
  installEmbeddedBirdman(page);
  const say = (data) => setTimeout(() => mineGeneration === generation && [...page.listeners].forEach((fn) => fn(new FakeMessageEvent('message', { data, source: desktop, origin: 'https://desk.test' }))), 0);
  page.postMessage = (data, targetOrigin) => {
    page.sent.push({ data, targetOrigin });
    if (!relay || data.channel !== 'birdman' || data.kind !== 'hello') return;
    say({ channel: 'birdman-relay', kind: 'ready' });
    if (answer !== 'none') say({ channel: 'birdman', direction: 'up', kind: answer });
  };
  return page;
};

const probe = (frame) => probeBirdman({ win: frame, presenceMs: 400 });

test('an embedded page whose parent answers ready is connected through it', async () => {
  const frame = relayingParent({ relay: true, answer: 'ready' });
  const { state, client } = await probe(frame);
  assert.equal(state, 'ready');
  client.dispose();
});

test('an embedded page whose parent says idle is inactive, and told to activate Birdman on the desktop tab', async () => {
  const frame = relayingParent({ relay: true, answer: 'idle' });
  const { state, reason, client } = await probe(frame);
  assert.equal(state, 'inactive');
  assert.equal(client, null);
  assert.match(reason, /desktop tab that embeds this window/);
  assert.match(reason, /toolbar button/);
});

test('an embedded page whose parent relays but gets no answer is embedded, with install and activation steps for the desktop tab', async () => {
  const frame = relayingParent({ relay: true, answer: 'none' });
  const { state, reason } = await probe(frame);
  assert.equal(state, 'embedded');
  assert.match(reason, /desktop tab that embeds this window/);
  assert.match(reason, /install or enable Birdman/);
});

test('an embedded page whose parent does not relay is embedded, with the fix', async () => {
  const frame = relayingParent({ relay: false, answer: 'none' });
  const { state, reason } = await probe(frame);
  assert.equal(state, 'embedded');
  assert.match(reason, /does not carry Birdman messages/);
  assert.match(reason, /own tab/);
});

test('the tool answers birdman-embedded and birdman-inactive for an embedded window, and never birdman-unreachable', async () => {
  const run = async (frame) => JSON.parse(await createBirdmanTool({ win: frame, probe: (options) => probeBirdman({ ...options, presenceMs: 400 }), storage: null, fsOp: null }).execute({ action: 'tabs' }));
  const silent = await run(relayingParent({ relay: false, answer: 'none' }));
  assert.equal(silent.error, 'birdman-embedded');
  assert.equal(silent.state, 'embedded');
  assert.match(silent.next, /own tab/);
  const idle = await run(relayingParent({ relay: true, answer: 'idle' }));
  assert.equal(idle.error, 'birdman-inactive');
  assert.match(idle.next, /desktop tab/);
});

test('an embedded page hears the tab events the desktop relays, and fires them on its own hub', async () => {
  const fired = [];
  agentEvents.bind({ emit: async (source, event) => fired.push([source, event]) });
  const frame = relayingParent({ relay: true, answer: 'ready' });
  const tab = { targetId: 'T9', type: 'page', title: 'Desktop neighbour', url: 'https://other.test/' };
  const sendUp = (message) => setTimeout(() => [...frame.listeners].forEach((fn) => fn(new FakeMessageEvent('message', { data: { channel: 'birdman', direction: 'up', kind: 'message', message }, source: desktop, origin: 'https://desk.test' }))), 0);
  const post = frame.postMessage;
  frame.postMessage = (data, targetOrigin) => {
    post(data, targetOrigin);
    if (data.kind !== 'message') return;
    const { id, method } = data.message;
    if (method === 'Browser.getVersion') sendUp({ id, result: { product: 'Chrome/158.0' } });
    if (method === 'Target.getTargets') sendUp({ id, result: { targetInfos: [tab] } });
  };
  const browser = createBirdmanBrowser({ win: frame, probe: (options) => probeBirdman({ ...options, presenceMs: 400 }), storage: null, fsOp: null });
  const link = await browser.connect();
  assert.equal(link.state, 'ready');
  await new Promise((done) => setTimeout(done, 30));
  sendUp({ method: 'Target.targetInfoChanged', params: { targetInfo: { ...tab, url: 'https://other.test/next' } } });
  sendUp({ method: 'Target.targetDestroyed', params: { targetId: 'T9' } });
  await new Promise((done) => setTimeout(done, 30));
  assert.deepEqual(fired, [
    ['birdman', { type: 'url', value: 'https://other.test/next', targetId: 'T9', title: 'Desktop neighbour', url: 'https://other.test/next' }],
    ['birdman', { type: 'closed', value: 'T9', targetId: 'T9', title: 'Desktop neighbour', url: 'https://other.test/next' }],
  ]);
  link.client.dispose();
});
