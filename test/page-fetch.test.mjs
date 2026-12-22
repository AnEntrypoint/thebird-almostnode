import assert from 'node:assert/strict';
import test from 'node:test';
import { createPageFetch } from '../desktop/network/page-fetch.js';

const crossOrigin = (body, init) => Object.defineProperty(new Response(body, init), 'type', { value: 'cors' });

const ask = async (response, request = {}) => {
  const calls = [];
  const table = createPageFetch({ transport: async (url, options) => { calls.push({ url, ...options }); return response; } });
  const answer = await table.fetch.call({ signal: new AbortController().signal }, { url: 'https://pypi.org/simple/requests/', method: 'GET', headers: [], body: null, ...request });
  return { ...answer, headers: Object.fromEntries(answer.headers), call: calls[0] };
};

test('the length another site states for its answer is dropped, because the browser may have unpacked the body', async () => {
  const { headers } = await ask(crossOrigin('x'.repeat(500), { headers: { 'content-length': '40', 'content-type': 'text/html' } }));
  assert.equal(headers['content-length'], undefined);
  assert.equal(headers['content-type'], 'text/html');
});

test('a part of a file and the answer to HEAD keep their length', async () => {
  const part = await ask(crossOrigin('x'.repeat(40), { status: 206, headers: { 'content-length': '40' } }), { headers: [['range', 'bytes=0-39']] });
  assert.equal(part.headers['content-length'], '40');
  const head = await ask(crossOrigin('', { headers: { 'content-length': '900' } }), { method: 'HEAD' });
  assert.equal(head.headers['content-length'], '900');
});

test('an answer whose headers are all visible keeps its length unless it was compressed', async () => {
  assert.equal((await ask(new Response('abc', { headers: { 'content-length': '3' } }))).headers['content-length'], '3');
  const packed = await ask(new Response('abc', { headers: { 'content-length': '2', 'content-encoding': 'gzip' } }));
  assert.deepEqual([packed.headers['content-length'], packed.headers['content-encoding']], [undefined, undefined]);
});

test('a site that refuses pages is named, with the way out in the status line that apt prints', async () => {
  const table = createPageFetch({ transport: async () => { throw new TypeError('Failed to fetch'); } });
  const answer = await table.fetch.call({ signal: new AbortController().signal }, { url: 'http://deb.debian.org/debian/', method: 'GET', headers: [], body: null });
  assert.equal(answer.status, 502);
  assert.match(answer.statusText, /Wisp server/);
  assert.match(new TextDecoder().decode(await table.read(answer.stream)), /deb\.debian\.org/);
});

test('a program on the computer of the user that refuses the page is told which origin to allow', async () => {
  globalThis.location = new URL('https://thebird.example/page');
  const table = createPageFetch({ transport: async () => { throw new TypeError('Failed to fetch'); } });
  const answer = await table.fetch.call({ signal: new AbortController().signal }, { url: 'http://localhost:11434/api/chat', method: 'POST', headers: [], body: null });
  assert.equal(answer.status, 502);
  assert.match(answer.statusText, /at localhost:11434.*accept the origin https:\/\/thebird\.example /);
});

test('a request for a part stays out of the browser cache, which would answer later whole requests with 206', async () => {
  assert.equal((await ask(new Response('abc'), { headers: [['range', 'bytes=0-2']] })).call.cache, 'no-store');
  assert.equal((await ask(new Response('abc'))).call.cache, 'default');
});
