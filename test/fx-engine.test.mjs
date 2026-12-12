import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFxEngine as buildEngine } from '../web/fx-engine.js';

const createFxEngine = (options = {}) => buildEngine({ model: 'test-model', provider: { name: 'test', baseUrl: 'https://llm.example.com/v1' }, ...options });

const sse = (frames) => new Response(new ReadableStream({
  start(controller) {
    const encoder = new TextEncoder();
    for (const frame of frames) controller.enqueue(encoder.encode(`data: ${typeof frame === 'string' ? frame : JSON.stringify(frame)}\n\n`));
    controller.close();
  },
}), { status: 200, headers: { 'content-type': 'text/event-stream' } });

const chunk = (delta, finish = null, usage) => ({ choices: [{ index: 0, delta, finish_reason: finish }], ...(usage ? { usage } : {}) });

const chatReply = (text) => sse([chunk({ role: 'assistant', content: text.slice(0, 3) }), chunk({ content: text.slice(3) }), chunk({}, 'stop'), { choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } }, '[DONE]']);

const chatTool = (name, args, id = 'call_1') => sse([
  chunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '' } }] }),
  chunk({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args).slice(0, 5) } }] }),
  chunk({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args).slice(5) } }] }),
  chunk({}, 'tool_calls'),
  '[DONE]',
]);

const scripted = (replies) => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const next = replies[Math.min(requests.length - 1, replies.length - 1)];
    return typeof next === 'function' ? next(init) : next;
  };
  return { fetch, requests };
};

const echo = { name: 'echo', description: 'echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } }, idempotent: true, execute: async (input) => `echo:${input.text}` };

const collect = async (turn) => {
  const events = [];
  for await (const event of turn) events.push(event);
  return events;
};

test('an engine needs a configured provider and a valid session id', () => {
  assert.throws(() => buildEngine({}), /not configured: open Settings and save the Base URL and model/);
  assert.throws(() => createFxEngine({ model: 'm', provider: { baseUrl: 'https://llm.example.com/v1' }, sessionId: 'bad id' }), /sessionId/);
  assert.throws(() => createFxEngine({ model: 'm', provider: { baseUrl: 'https://llm.example.com/v1' }, tools: [{ name: 'a b', execute() {} }] }), /tool name/);
  assert.throws(() => createFxEngine({ model: 'm', provider: { baseUrl: 'https://llm.example.com/v1' }, tools: [echo, echo] }), /twice/);
});

test('a turn streams text deltas, reports usage and ends end_turn', async () => {
  const { fetch, requests } = scripted([chatReply('hello world')]);
  const engine = createFxEngine({ apiKey: 'secret-key', model: 'anthropic/test', instructions: 'be brief', fetch });
  const turn = engine.prompt('hi');
  const events = await collect(turn);
  assert.equal(events.filter((event) => event.type === 'text_delta').map((event) => event.delta).join(''), 'hello world');
  assert.deepEqual(await turn.result, { stopReason: 'end_turn', usage: { inputTokens: 5, outputTokens: 2 } });
  assert.equal(requests[0].url, 'https://llm.example.com/v1/chat/completions');
  assert.equal(requests[0].headers.authorization, 'Bearer secret-key');
  assert.deepEqual(requests[0].body.messages, [{ role: 'system', content: 'be brief' }, { role: 'user', content: 'hi' }]);
  assert.equal(requests[0].body.model, 'anthropic/test');
});

test('a tool call runs the host tool and the result goes back to the model', async () => {
  const { fetch, requests } = scripted([chatTool('echo', { text: 'abc' }), chatReply('done')]);
  const engine = createFxEngine({ apiKey: 'k', tools: [echo], fetch });
  const turn = engine.prompt('go');
  const events = await collect(turn);
  assert.deepEqual(events.filter((event) => event.type.startsWith('tool')), [
    { type: 'tool_start', id: 'call_1', name: 'echo', input: { text: 'abc' } },
    { type: 'tool_end', id: 'call_1', name: 'echo', content: 'echo:abc', isError: false },
  ]);
  const last = requests[1].body.messages.at(-1);
  assert.deepEqual(last, { role: 'tool', tool_call_id: 'call_1', content: 'echo:abc' });
  assert.equal(requests[1].body.messages.at(-2).tool_calls[0].function.name, 'echo');
  assert.equal((await turn.result).stopReason, 'end_turn');
});

test('a failing tool and an unknown tool become error results, not a failed turn', async () => {
  const broken = { name: 'broken', description: 'x', inputSchema: { type: 'object' }, idempotent: true, execute: async () => { throw new Error('nope'); } };
  const { fetch } = scripted([chatTool('broken', {}, 'a'), chatTool('missing', {}, 'b'), chatReply('ok')]);
  const engine = createFxEngine({ apiKey: 'k', tools: [broken], fetch });
  const events = await collect(engine.prompt('go'));
  const ends = events.filter((event) => event.type === 'tool_end');
  assert.equal(ends[0].isError, true);
  assert.equal(ends[0].content, 'nope');
  assert.equal(ends[1].isError, true);
  assert.equal(ends[1].content, 'unknown tool: missing');
});

test('a tool called by its display spelling still reaches the tool', async () => {
  const read = { name: 'read_file', description: 'x', inputSchema: { type: 'object' }, idempotent: true, execute: async () => 'read it' };
  const { fetch } = scripted([chatTool('Read file', {}, 'a'), chatReply('ok')]);
  const events = await collect(createFxEngine({ apiKey: 'k', tools: [read], fetch }).prompt('go'));
  assert.equal(events.find((event) => event.type === 'tool_end').content, 'read it');
});

test('a custom provider speaks chat completions at baseUrl without an AI Gateway key', async () => {
  const { fetch, requests } = scripted([chatReply('local')]);
  const engine = createFxEngine({ model: 'local-model', provider: { name: 'lan', baseUrl: 'http://127.0.0.1:9/v1' }, fetch });
  await collect(engine.prompt('hi'));
  assert.equal(requests[0].url, 'http://127.0.0.1:9/v1/chat/completions');
  assert.equal(requests[0].headers.authorization, undefined);
});

test('an anthropic-messages provider sends x-api-key and reads tool_use blocks', async () => {
  const messages = (events) => sse(events);
  const first = messages([
    { type: 'message_start', message: { usage: { input_tokens: 9 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'thinking aloud' } },
    { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu_1', name: 'echo' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"text":' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '"z"}' } },
    { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 4 } },
    { type: 'message_stop' },
  ]);
  const second = messages([
    { type: 'content_block_start', index: 0, content_block: { type: 'text' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'finished' } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
  ]);
  const { fetch, requests } = scripted([first, second]);
  const engine = createFxEngine({ model: 'claude-x', provider: { name: 'anth', baseUrl: 'https://api.example.com/v1', protocol: 'anthropic-messages' }, credentials: () => ({ apiKey: 'ak' }), instructions: 'sys', tools: [echo], fetch });
  const events = await collect(engine.prompt('go'));
  assert.equal(requests[0].url, 'https://api.example.com/v1/messages');
  assert.equal(requests[0].headers['x-api-key'], 'ak');
  assert.equal(requests[0].body.system, 'sys');
  assert.equal(requests[0].body.tools[0].input_schema.type, 'object');
  assert.deepEqual(requests[1].body.messages.at(-1), { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: 'echo:z' }] });
  assert.equal(events.filter((event) => event.type === 'text_delta').map((event) => event.delta).join(''), 'thinking aloudfinished');
});

test('a steer enters the turn at the next model boundary', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const slow = { name: 'slow', description: 'x', inputSchema: { type: 'object' }, idempotent: true, execute: async () => { await gate; return 'late'; } };
  const { fetch, requests } = scripted([chatTool('slow', {}), () => chatReply('seen'), () => chatReply('after')]);
  const engine = createFxEngine({ apiKey: 'k', tools: [slow], fetch });
  const turn = engine.prompt('start');
  const steered = turn.steer('also do this');
  assert.equal(typeof steered.id, 'string');
  setTimeout(release, 20);
  const events = await collect(turn);
  assert.ok(events.some((event) => event.type === 'user_message' && event.text === 'also do this'));
  assert.equal(requests[1].body.messages.at(-1).content, 'also do this');
  const turn2 = engine.prompt('again');
  const withdrawn = turn2.steer('never');
  assert.equal(await turn2.withdraw(withdrawn.id), 'withdrawn');
  await collect(turn2);
});

test('cancel ends the turn cancelled and a second prompt waits for the first', async () => {
  const hang = (init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  const { fetch } = scripted([hang]);
  const engine = createFxEngine({ apiKey: 'k', fetch });
  const turn = engine.prompt('stuck');
  assert.throws(() => engine.prompt('second'), /already running/);
  setTimeout(() => turn.cancel(), 10);
  await collect(turn);
  assert.equal((await turn.result).stopReason, 'cancelled');
});

test('an HTTP 503 is retried and a 401 fails with the status and no key in the message', async () => {
  let calls = 0;
  const retrying = async () => (++calls === 1 ? new Response('busy', { status: 503 }) : chatReply('ok'));
  const events = [];
  const engine = createFxEngine({ apiKey: 'sk-secret', fetch: retrying, onEvent: (event) => events.push(event.type) });
  await collect(engine.prompt('x'));
  assert.equal(calls, 2);
  assert.ok(events.includes('transport.retry'));
  const denied = createFxEngine({ apiKey: 'sk-secret', fetch: async () => new Response('bad key sk-secret', { status: 401 }) });
  const turn = denied.prompt('x');
  await assert.rejects(() => collect(turn), (error) => /HTTP 401/.test(error.message) && !error.message.includes('sk-secret'));
  await assert.rejects(() => turn.result, /HTTP 401/);
});

test('a checkpoint restores the conversation in a new engine', async () => {
  const { fetch } = scripted([chatReply('first')]);
  const engine = createFxEngine({ apiKey: 'k', fetch });
  await collect(engine.prompt('remember me'));
  const checkpoint = await engine.checkpoint();
  const next = scripted([chatReply('second')]);
  const restored = createFxEngine({ apiKey: 'k', fetch: next.fetch, checkpoint });
  await collect(restored.prompt('and then'));
  assert.deepEqual(next.requests[0].body.messages.map((message) => message.content), ['remember me', 'first', 'and then']);
});

test('a network failure names the host and the likely cause without the key', async () => {
  const engine = createFxEngine({ apiKey: 'sk-secret', fetch: async () => { throw new TypeError('Failed to fetch sk-secret'); } });
  const turn = engine.prompt('x');
  await assert.rejects(() => collect(turn), (error) => /llm\.example\.com/.test(error.message) && /API key/.test(error.message) && !error.message.includes('sk-secret'));
});

test('an invalid JSON argument string and an empty tool failure use gmfx wording', async () => {
  const silent = { name: 'silent', description: 'x', inputSchema: { type: 'object' }, idempotent: true, execute: async () => { throw new Error(''); } };
  const badArgs = sse([
    chunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'echo', arguments: '{"text":' } }] }),
    chunk({}, 'tool_calls'),
    '[DONE]',
  ]);
  const { fetch } = scripted([badArgs, chatTool('silent', {}, 'b'), chatReply('ok')]);
  const events = await collect(createFxEngine({ apiKey: 'k', tools: [echo, silent], fetch }).prompt('go'));
  const ends = events.filter((event) => event.type === 'tool_end');
  assert.equal(ends[0].content, 'echo arguments must be valid JSON');
  assert.equal(ends[0].isError, true);
  assert.equal(ends[1].content, 'Tool silent failed without a message');
});

test('tool results escape the tags the runtime carries, as gmfx does', async () => {
  const leaky = { name: 'leaky', description: 'x', inputSchema: { type: 'object' }, idempotent: true, execute: async () => 'a <scoped-rules from="x"> b </fx-context-update> <fx-skill-used> c' };
  const { fetch, requests } = scripted([chatTool('leaky', {}), chatReply('ok')]);
  await collect(createFxEngine({ apiKey: 'k', tools: [leaky], fetch }).prompt('go'));
  assert.equal(requests[1].body.messages.at(-1).content, 'a &lt;scoped-rules from="x"> b &lt;/fx-context-update> &lt;fx-skill-used> c');
});

test('tools see a session-wide model step number in their context', async () => {
  const seen = [];
  const spy = { name: 'spy', description: 'x', inputSchema: { type: 'object' }, idempotent: true, execute: async (input, context) => { seen.push(context.step); return 'ok'; } };
  const { fetch } = scripted([chatTool('spy', {}, 'a'), chatTool('spy', {}, 'b'), chatReply('done')]);
  await collect(createFxEngine({ apiKey: 'k', tools: [spy], fetch }).prompt('go'));
  assert.deepEqual(seen, [1, 2]);
});

test('contextMessages join the system prompt and the update note joins the user message', async () => {
  const { fetch, requests } = scripted([chatReply('ok')]);
  const engine = createFxEngine({ apiKey: 'k', instructions: 'base', fetch, contextMessages: async () => ({ system: ['<fx-turn-context>one</fx-turn-context>', ''], note: '<fx-context-update>changed</fx-context-update>' }) });
  await collect(engine.prompt('hi'));
  assert.deepEqual(requests[0].body.messages, [
    { role: 'system', content: 'base\n\n<fx-turn-context>one</fx-turn-context>' },
    { role: 'user', content: 'hi\n\n<fx-context-update>changed</fx-context-update>' },
  ]);
});

test('contextMessages accepts a plain array', async () => {
  const { fetch, requests } = scripted([chatReply('ok')]);
  await collect(createFxEngine({ apiKey: 'k', instructions: 'base', contextMessages: ['extra'], fetch }).prompt('hi'));
  assert.equal(requests[0].body.messages[0].content, 'base\n\nextra');
});

test('afterTools text is appended to the last tool result of the step', async () => {
  const { fetch, requests } = scripted([chatTool('echo', { text: 'abc' }), chatReply('done')]);
  const seen = [];
  const engine = createFxEngine({ apiKey: 'k', tools: [echo], fetch, afterTools: async (calls, outcomes) => { seen.push([calls.length, outcomes.length]); return '<scoped-rules from="AGENTS.md" scope="src">rules</scoped-rules>'; } });
  await collect(engine.prompt('go'));
  assert.deepEqual(seen, [[1, 1]]);
  assert.equal(requests[1].body.messages.at(-1).content, 'echo:abc\n\n<scoped-rules from="AGENTS.md" scope="src">rules</scoped-rules>');
});

test('statuses 429 and 500 to 599 retry except 501 and 505, with Retry-After digits honoured', async () => {
  for (const [status, retried] of [[429, true], [500, true], [502, true], [599, true], [501, false], [505, false], [400, false], [404, false]]) {
    let calls = 0;
    const fetch = async () => (++calls === 1 ? new Response('x', { status, headers: { 'retry-after': '0' } }) : chatReply('ok'));
    const turn = createFxEngine({ apiKey: 'k', fetch }).prompt('x');
    if (retried) {
      await collect(turn);
      assert.equal(calls, 2, `status ${status}`);
    } else {
      await assert.rejects(() => collect(turn), new RegExp(`HTTP ${status}`));
      assert.equal(calls, 1, `status ${status}`);
    }
  }
});

test('a request makes at most three attempts', async () => {
  let calls = 0;
  const fetch = async () => { calls += 1; return new Response('down', { status: 503 }); };
  const turn = createFxEngine({ apiKey: 'k', fetch }).prompt('x');
  await assert.rejects(() => collect(turn), /HTTP 503/);
  assert.equal(calls, 3);
});

test('the chat protocol sends no max_tokens unless the model declares maxOutputTokens', async () => {
  const plain = scripted([chatReply('ok')]);
  await collect(createFxEngine({ apiKey: 'k', fetch: plain.fetch }).prompt('x'));
  assert.equal('max_tokens' in plain.requests[0].body, false);
  const declared = scripted([chatReply('ok')]);
  const provider = { name: 'lan', baseUrl: 'http://127.0.0.1:9/v1', models: { m: { maxOutputTokens: 777 } } };
  await collect(createFxEngine({ model: 'm', provider, fetch: declared.fetch }).prompt('x'));
  assert.equal(declared.requests[0].body.max_tokens, 777);
});

test('tool call ids are projected to the portable character set and length', async () => {
  const odd = 'call.with:odd/chars|' + 'x'.repeat(100);
  const { fetch, requests } = scripted([chatTool('echo', { text: 'a' }, odd), chatReply('done')]);
  await collect(createFxEngine({ apiKey: 'k', tools: [echo], fetch }).prompt('go'));
  const sent = requests[1].body.messages;
  const id = sent.at(-2).tool_calls[0].id;
  assert.match(id, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(sent.at(-1).tool_call_id, id);
});

test('cancel before the first request ends the turn cancelled', async () => {
  const { fetch } = scripted([chatReply('never')]);
  const turn = createFxEngine({ apiKey: 'k', fetch }).prompt('x');
  turn.cancel();
  await collect(turn);
  assert.equal((await turn.result).stopReason, 'cancelled');
});
