import assert from 'node:assert/strict';
import test from 'node:test';
import { createPageFetch } from '../desktop/network/page-fetch.js';
import { pairedRelay, takeLink } from '../desktop/network/pairing.js';
import { WISP_PATH } from '../src/wisp.js';

const KEY = 'Bearer sk-real';
const AGENT = [['content-type', 'application/json'], ['authorization', KEY], ['traceparent', '00-a-b-01'], ['b3', 'a-b-1'], ['x-opencode-session', 's'], ['x-session-affinity', 's']];
const simple = ([name, value]) => ['accept', 'range'].includes(name) || (name === 'content-type' && value === 'text/plain');

const browser = ({ allowed = [], down = () => false } = {}) => {
  const calls = [];
  const table = createPageFetch({ transport: async (url, { method, headers }) => {
    calls.push({ url, method, headers: Object.fromEntries(headers) });
    if (down(method) || (!headers.every(simple) && headers.some(([name]) => !allowed.includes(name)))) throw new TypeError('Failed to fetch');
    return new Response('{}', { status: 401 });
  } });
  const ask = async (url, method = 'POST', headers = AGENT) => {
    const answer = await table.fetch.call({ signal: new AbortController().signal }, { url, method, headers, body: null });
    let body = '';
    if (answer.stream !== null) for (let part = await table.read(answer.stream); part; part = await table.read(answer.stream)) body += new TextDecoder().decode(part);
    return { ...answer, body, calls: calls.splice(0) };
  };
  return ask;
};

test('a header name that a site refuses is left out, after a request without the key showed that the names were the reason', async () => {
  const ask = browser({ allowed: ['content-type', 'authorization'] });
  const first = await ask('https://openrouter.ai/api/v1/chat/completions');
  assert.equal(first.status, 401);
  assert.deepEqual(first.calls.map(({ method }) => method), ['POST', 'GET', 'GET', 'POST']);
  assert.deepEqual(first.calls.slice(1, 3).map(({ headers }) => headers.authorization), ['probe', 'probe']);
  assert.deepEqual(first.calls[3].headers, { 'content-type': 'application/json', authorization: KEY });
  const next = await ask('https://openrouter.ai/api/v1/chat/completions');
  assert.deepEqual(next.calls.map(({ method, headers }) => [method, 'x-session-affinity' in headers]), [['POST', false]]);
});

test('a request that may have reached the site is not sent again', async () => {
  const ask = browser({ allowed: ['content-type', 'authorization', 'x-session-affinity'], down: (method) => method === 'POST' });
  const answer = await ask('https://api.example.com/v1/chat/completions');
  assert.equal(answer.status, 502);
  assert.deepEqual(answer.calls.map(({ method }) => method), ['POST', 'GET']);
});

test('tracing headers of an agent stay at home, and Anthropic gets the header without which it answers no page', async () => {
  const all = ['content-type', 'authorization', 'x-session-affinity', 'x-api-key', 'anthropic-dangerous-direct-browser-access'];
  const claude = await browser({ allowed: all })('https://api.anthropic.com/v1/messages');
  assert.deepEqual(Object.keys(claude.calls[0].headers), ['content-type', 'authorization', 'x-session-affinity', 'anthropic-dangerous-direct-browser-access']);
  assert.equal(claude.calls.length, 1);
  const other = await browser({ allowed: all })('https://api.openai.com/v1/responses');
  assert.equal('anthropic-dangerous-direct-browser-access' in other.calls[0].headers, false);
});

test('a model that no web page may call is refused at once, in the form that agents show, with the way out', async () => {
  const ask = browser();
  const zen = await ask('https://opencode.ai/zen/v1/chat/completions');
  assert.equal(zen.status, 403);
  assert.match(JSON.parse(zen.body).error.message, /opencode Zen and Go let no web page .*--pair/);
  const listed = await ask('https://opencode.ai/zen/v1/models', 'GET');
  assert.equal(listed.status, 502);
  assert.match((await ask('https://api.openai.com/v1/responses')).statusText, /wrong key.*--pair/);
});

test('the link that the relay prints is kept, taken out of the address, and only ever names this computer', () => {
  const kept = new Map();
  const store = { getItem: (name) => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, value), removeItem: (name) => kept.delete(name) };
  const shown = [];
  const history = { state: null, replaceState: (state, title, url) => shown.push(url) };
  const open = (hash) => takeLink({ hash, pathname: '/thebird-almostnode/', search: '?sandbox=a' }, store, history);
  const token = 'A-_9'.repeat(11);
  assert.equal(pairedRelay(store), undefined);
  assert.equal(open(`#relay=4173.${token}`), true);
  assert.deepEqual(shown, ['/thebird-almostnode/?sandbox=a']);
  assert.equal(pairedRelay(store), `ws://127.0.0.1:4173${WISP_PATH}?pair=${token}`);
  for (const hash of ['', '#top', `#relay=evil.example:4173.${token}`, '#relay=4173.short', `#relay=4173.${token}&x=1`]) assert.equal(open(hash), false, hash);
  open(`#relay=99999.${token}`);
  assert.equal(pairedRelay(store), undefined);
  assert.equal(open('#relay=off'), true);
  assert.equal(kept.size, 0);
});
