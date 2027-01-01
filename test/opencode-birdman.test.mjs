import { test } from 'node:test';
import assert from 'node:assert/strict';

const bus = new EventTarget();
const sent = [];
let extension = () => {};

const up = (kind, message) => setImmediate(() => bus.dispatchEvent(new MessageEvent('message', { data: { channel: 'birdman', direction: 'up', kind, message } })));

globalThis.self = globalThis;
globalThis.location = new URL('http://page.test/');
globalThis.addEventListener = bus.addEventListener.bind(bus);
globalThis.removeEventListener = bus.removeEventListener.bind(bus);
globalThis.postMessage = (data) => {
  sent.push(data);
  extension(data);
};

const { createFetch } = await import('../web/opencode/worker/net.js');
const { relayBirdman } = await import('../web/opencode/birdman-relay.js');

const CHAT = 'https://opencode.ai/zen/v1/chat/completions';
const ask = (fetcher) => fetcher(CHAT, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'opencode/test', authorization: 'Bearer public' }, body: '{"model":"big-pickle"}' });
const refusalOf = async (response) => {
  assert.equal(response.status, 403);
  return (await response.json()).error.message;
};
const direct = [];
const fetcher = createFetch(async (input) => {
  direct.push(input.url ?? String(input));
  return Response.json({ data: [] });
});

test('a call to opencode.ai says how to get Birdman when no extension answers', async () => {
  assert.match(await refusalOf(await ask(fetcher)), /Birdman browser extension.*releases\/latest/);
  assert.deepEqual(direct, []);
});

test('an installed Birdman that is not active on the tab asks for the click', async () => {
  extension = (data) => data.kind === 'hello' && up('idle');
  assert.match(await refusalOf(await ask(fetcher)), /not active on this tab/);
});

test('a Birdman without fetch asks for the update', async () => {
  extension = (data) => {
    if (data.kind === 'hello') up('ready');
    if (data.kind === 'message') up('message', { id: data.message.id, error: { code: -32601, message: 'no such method' } });
  };
  assert.match(await refusalOf(await ask(fetcher)), /0\.5\.0 or later/);
});

test('a ready Birdman gets the request as opencode made it and its reply streams back', async () => {
  const calls = [];
  const parts = ['data: one\n\n', 'data: two\n\n'];
  extension = (data) => {
    if (data.kind === 'hello') return up('ready');
    const { id, method, params } = data.message;
    calls.push([method, params]);
    if (method === 'Birdman.fetch') return up('message', { id, result: { status: 200, statusText: 'OK', headers: [['content-type', 'text/event-stream']] } });
    if (method === 'Birdman.fetchRead') return up('message', { id, result: parts.length ? { done: false, data: Buffer.from(parts.shift()).toString('base64') } : { done: true } });
    return up('message', { id, result: {} });
  };
  const response = await ask(fetcher);
  assert.equal(response.headers.get('content-type'), 'text/event-stream');
  assert.equal(await response.text(), 'data: one\n\ndata: two\n\n');
  const [, request] = calls.find(([method]) => method === 'Birdman.fetch');
  const headers = Object.fromEntries(request.headers);
  assert.equal(request.url, CHAT);
  assert.equal(request.method, 'POST');
  assert.equal(headers['user-agent'], 'opencode/test');
  assert.equal(headers.authorization, 'Bearer public');
  assert.equal(Buffer.from(request.body, 'base64').toString(), '{"model":"big-pickle"}');
});

test('reading opencode.ai goes straight from the page', async () => {
  await fetcher('https://opencode.ai/zen/v1/models');
  assert.deepEqual(direct, ['https://opencode.ai/zen/v1/models']);
});

const port = () => {
  const events = new EventTarget();
  const got = [];
  return {
    got,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    postMessage: (data) => got.push(data),
    say: (data, source) => {
      const event = new MessageEvent('message', { data });
      Object.defineProperty(event, 'source', { value: source });
      events.dispatchEvent(event);
    },
  };
};

const down = { channel: 'birdman', direction: 'down', kind: 'hello' };
const reply = { channel: 'birdman', direction: 'up', kind: 'ready' };

test('the opencode worker reaches Birdman through the shell worker, and only birdman messages cross', () => {
  const worker = port();
  const shell = port();
  const stop = relayBirdman(worker, shell);
  worker.say(down);
  worker.say({ type: 'ready' });
  shell.say(reply);
  shell.say({ id: 1, method: 'run' });
  assert.deepEqual(shell.got, [down]);
  assert.deepEqual(worker.got, [reply]);
  stop();
  worker.say(down);
  shell.say(reply);
  assert.equal(shell.got.length + worker.got.length, 2);
});

test('in a window only the window itself may answer', () => {
  const worker = port();
  const page = Object.assign(port(), { location: new URL('http://page.test/') });
  page.window = page;
  relayBirdman(worker, page);
  page.say(reply, {});
  page.say(reply, page);
  assert.deepEqual(worker.got, [reply]);
});
