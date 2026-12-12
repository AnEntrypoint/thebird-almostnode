import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetOf, callModel, parseResetMs } from '../web/gm-provider.js';

const sse = (text) => new Response('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }) + '\n\ndata: ' + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
const limited = (retryAfter) => new Response('slow down', { status: 429, headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) } });
const provider = (model, fallbacks = []) => ({ name: 'custom', protocol: 'openai-chat-completions', endpoint: 'http://127.0.0.1:1/v1/chat/completions', model, fallbacks, models: {} });
const run = (p, transport, onEvent = () => {}, apiKey = '') => callModel({ provider: p, apiKey, system: '', messages: [{ role: 'user', content: 'hi' }], tools: [], effort: 'default', fetch: transport, onEvent });

test('reset durations and dates parse to milliseconds', () => {
  assert.equal(parseResetMs('1s'), 1000);
  assert.equal(parseResetMs('6m0s'), 360000);
  assert.equal(parseResetMs('250ms'), 250);
  assert.equal(parseResetMs(new Date(Date.now() + 5000).toISOString()) > 4000, true);
  assert.equal(parseResetMs(''), null);
});

test('budget headers become remaining requests and a reset time', () => {
  const headers = new Headers({ 'x-ratelimit-remaining-requests': '3', 'x-ratelimit-reset-requests': '2s' });
  assert.deepEqual(budgetOf(headers), { remaining: 3, resetMs: 2000 });
  assert.equal(budgetOf(new Headers()), null);
});

test('retry-after is honoured and the wait is reported, then the call succeeds', async () => {
  const events = [];
  let calls = 0;
  const transport = async () => (++calls < 3 ? limited(0) : sse('hi'));
  const result = await run(provider('m1'), transport, (e) => events.push(e));
  assert.equal(result.text, 'hi');
  assert.equal(events.filter((e) => e.type === 'transport.retry' && e.waitMs === 0).length, 2);
});

test('after the bounded tries on the primary model, the next fallback model is used', async () => {
  const events = [];
  const models = [];
  const transport = async (url, init) => {
    models.push(JSON.parse(init.body).model);
    return JSON.parse(init.body).model === 'm2' ? sse('from fallback') : limited(0);
  };
  await run(provider('m1', ['m2']), transport, (e) => events.push(e));
  assert.equal(models.filter((m) => m === 'm1').length, 3);
  assert.equal(models.at(-1), 'm2');
  assert.ok(events.some((e) => e.type === 'transport.fallback' && e.from === 'm1' && e.to === 'm2'));
});

const gateway = ({ key, models, answer }) => async (url, init) => {
  if (init.method === 'GET' && url.endsWith('/key')) return key ? new Response(JSON.stringify({ data: key }), { status: 200 }) : new Response('no', { status: 404 });
  if (init.method === 'GET') return new Response(JSON.stringify({ data: models }), { status: 200 });
  return answer(JSON.parse(init.body).model);
};
const MODELS = [
  { id: 'big/opus-5', pricing: { prompt: '0.00001', completion: '0.00005' }, supported_parameters: ['tools'] },
  { id: 'small/lite-1', pricing: { prompt: '0.000001', completion: '0.000002' }, supported_parameters: ['tools'] },
  { id: 'free/pro-2:free', pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools'] },
  { id: 'free/notools:free', pricing: { prompt: '0', completion: '0' }, supported_parameters: [] },
];

test('auto picks the strongest model when the key can pay', async () => {
  const seen = [];
  await run(provider('auto'), gateway({ key: { limit: null, limit_remaining: null, is_free_tier: false }, models: MODELS, answer: (m) => { seen.push(m); return sse('ok'); } }), () => {}, 'k-paid');
  assert.equal(seen[0], 'big/opus-5');
});

test('auto limits itself to free models that offer tools when the key has no credit', async () => {
  const seen = [];
  const events = [];
  await run(provider('auto'), gateway({ key: { limit: 0, limit_remaining: 0, is_free_tier: true }, models: MODELS, answer: (m) => { seen.push(m); return sse('ok'); } }), (e) => events.push(e), 'k-free');
  assert.deepEqual(seen, ['free/pro-2:free']);
  assert.match(events.find((e) => e.type === 'model.selected').reason, /no credit/);
});

test('a 403 key-limit refusal falls back to the next callable model and says so', async () => {
  const seen = [];
  const events = [];
  const answer = (m) => { seen.push(m); return m === 'big/opus-5' ? new Response('{"error":{"message":"Key limit exceeded (total limit)"}}', { status: 403 }) : sse('ok'); };
  const result = await run(provider('auto'), gateway({ key: { limit: null, limit_remaining: 5, is_free_tier: false }, models: MODELS, answer }), (e) => events.push(e), 'k-limited');
  assert.equal(result.text, 'ok');
  assert.equal(seen.filter((m) => m === 'big/opus-5').length, 1, 'a refused key is not retried');
  const fallback = events.find((e) => e.type === 'transport.fallback');
  assert.equal(fallback.from, 'big/opus-5');
  assert.match(fallback.reason, /Key limit exceeded/);
});

test('a 403 that is not about limits still fails', async () => {
  const answer = () => new Response('{"error":{"message":"forbidden"}}', { status: 403 });
  await assert.rejects(run(provider('big/opus-5', ['small/lite-1']), gateway({ key: null, models: MODELS, answer })), /403/);
});

test('a budget of zero requests makes the next call wait for the reset first', async () => {
  const events = [];
  const first = new Response('', { status: 200, headers: { 'content-type': 'text/event-stream', 'x-ratelimit-remaining-requests': '0', 'x-ratelimit-reset-requests': '1ms' } });
  const body = 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content: 'a' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n';
  let n = 0;
  const transport = async () => (++n === 1 ? new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream', 'x-ratelimit-remaining-requests': '0', 'x-ratelimit-reset-requests': '1ms' } }) : sse('b'));
  await run(provider('m1'), transport, (e) => events.push(e));
  await run(provider('m1'), transport, (e) => events.push(e));
  assert.ok(events.some((e) => e.type === 'transport.retry' && /budget is used up/.test(e.error)));
});