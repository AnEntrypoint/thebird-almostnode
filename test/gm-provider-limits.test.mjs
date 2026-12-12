import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetOf, callModel, parseResetMs } from '../web/gm-provider.js';

const sse = (text) => new Response('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }) + '\n\ndata: ' + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
const limited = (retryAfter) => new Response('slow down', { status: 429, headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) } });
const provider = (model, fallbacks = []) => ({ name: 'custom', protocol: 'openai-chat-completions', endpoint: 'http://127.0.0.1:1/v1/chat/completions', model, fallbacks, models: {} });
const run = (p, transport, onEvent = () => {}) => callModel({ provider: p, apiKey: '', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [], effort: 'default', fetch: transport, onEvent });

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

test('auto resolves to the strongest model the gateway lists', async () => {
  const bodies = [];
  const transport = async (url, init) => {
    if (init.method === 'GET') return new Response(JSON.stringify({ data: [{ id: 'small-lite' }, { id: 'claude-opus-5-5' }] }), { status: 200 });
    bodies.push(JSON.parse(init.body).model);
    return sse('ok');
  };
  const events = [];
  await run(provider('auto'), transport, (e) => events.push(e));
  assert.equal(bodies[0], 'claude-opus-5-5');
  assert.ok(events.some((e) => e.type === 'model.selected' && e.model === 'claude-opus-5-5'));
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