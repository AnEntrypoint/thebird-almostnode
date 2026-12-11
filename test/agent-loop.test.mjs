import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asyncFunctionSandbox, capResult, createFx, runCodeResult, runLoop } from '../web/agent/loop.js';
import { buildPrompt, runCodeTool } from '../web/agent/prompt.js';
import { compact, createSession, latestSessionId, loadSession } from '../web/agent/session.js';
import { createProvider } from '../web/agent/provider.js';
import { agentBuiltin, jzProgram, jzSandbox, runAgent } from '../web/agent/index.js';
import { createVerbs, hostCall, verbCatalog } from '../web/agent/verbs.js';

const runCode = (body, extra = {}) => ({ id: 'c1', name: 'run_code', arguments: JSON.stringify({ body, ...extra }) });

const scripted = (...replies) => {
  const seen = [];
  const toolSets = [];
  return {
    seen,
    toolSets,
    complete: async ({ messages, tools, signal, onDelta }) => {
      seen.push(messages);
      toolSets.push(tools);
      if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      const reply = replies.shift();
      if (reply === undefined) throw new Error('script exhausted');
      const value = typeof reply === 'function' ? await reply({ messages, signal }) : reply;
      const normal = typeof value === 'string' ? { text: value, toolCalls: [] } : value.name ? { text: 'Working on it.', toolCalls: [value] } : value;
      if (normal.text) onDelta?.(normal.text);
      return normal;
    },
  };
};

const fakeFs = (seed = {}) => {
  const files = new Map(Object.entries(seed));
  const dirs = new Set(['/', '/workspace']);
  return {
    files,
    existsSync: (path) => files.has(path) || dirs.has(path),
    readFileSync: (path) => files.get(path),
    writeFileSync: (path, text) => files.set(path, String(text)),
    mkdirSync: (path) => dirs.add(path),
    unlinkSync: (path) => files.delete(path),
    readdirSync: (path) => [...new Set([...files.keys(), ...dirs].filter((entry) => entry.startsWith(`${path}/`)).map((entry) => entry.slice(path.length + 1).split('/')[0]))],
    statSync: (path) => ({ isDirectory: () => dirs.has(path), size: files.get(path)?.length ?? 0 }),
  };
};

const loopOver = (fs, options) => ({ call: hostCall(createVerbs({ fs, cwd: '/workspace' })), ...options });

const toolMessage = (provider, index = 1) => JSON.parse(provider.seen[index].findLast((message) => message.role === 'tool').content);

test('the provider is offered exactly one tool, run_code, whose description lists the verbs', async () => {
  const provider = scripted('hi');
  await runLoop({ prompt: 'go', provider, call: hostCall({}) });
  assert.equal(provider.toolSets[0].length, 1);
  assert.equal(provider.toolSets[0][0].name, 'run_code');
  assert.deepEqual(provider.toolSets[0][0].parameters.required, ['body']);
  assert.match(provider.toolSets[0][0].description, /fx\.<verb>\(args\).*Verbs: read_file, write_file, edit_file, glob_files, grep_files, shell, fetch\./);
});

test('a run_code call runs the body with fx verbs and returns {ok, value, console} as the tool message', async () => {
  const fs = fakeFs();
  const provider = scripted(runCode('await fx.write_file({ path: "n.txt", content: "7" }); console.log(await fx.read_file({ path: "n.txt" })); return { n: 7 };'), 'finished');
  const result = await runLoop(loopOver(fs, { prompt: 'make n', provider }));
  assert.equal(result.status, 'done');
  assert.equal(result.text, 'finished');
  assert.equal(result.steps, 2);
  assert.equal(fs.files.get('/workspace/n.txt'), '7');
  assert.deepEqual(toolMessage(provider), { ok: true, value: { n: 7 }, console: ['7'], console_dropped: 0 });
  const assistant = provider.seen[1].find((message) => message.role === 'assistant');
  assert.deepEqual(assistant.tool_calls, [{ id: 'c1', type: 'function', function: { name: 'run_code', arguments: JSON.stringify({ body: 'await fx.write_file({ path: "n.txt", content: "7" }); console.log(await fx.read_file({ path: "n.txt" })); return { n: 7 };' }) } }]);
  assert.equal(provider.seen[1].findLast((message) => message.role === 'tool').tool_call_id, 'c1');
});

test('a thrown verb error and a syntax error come back as {ok:false, error}', async () => {
  const provider = scripted(runCode('return await fx.read_file({ path: "missing" });'), runCode('let = ;'), 'ok');
  await runLoop(loopOver(fakeFs(), { prompt: 'go', provider }));
  const first = JSON.parse(provider.seen[1].findLast((message) => message.role === 'tool').content);
  const second = JSON.parse(provider.seen[2].findLast((message) => message.role === 'tool').content);
  assert.equal(first.ok, false);
  assert.match(first.error, /missing: no such file/);
  assert.equal(second.ok, false);
  assert.match(second.error, /SyntaxError/);
});

test('fx.verbs lists names, describes one verb and fx.find aliases glob_files', async () => {
  const fs = fakeFs({ '/workspace/a.js': '' });
  const provider = scripted(runCode('return [fx.verbs({ names: true }), fx.verbs({ name: "edit_file" }).input_schema.required, await fx.find({ pattern: "*.js" })];'), 'x');
  await runLoop(loopOver(fs, { prompt: 'go', provider }));
  assert.deepEqual(toolMessage(provider).value, [['read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files', 'shell', 'fetch'], ['path', 'old_string', 'new_string'], 'a.js']);
});

test('console.error lines are kept in console and an unknown tool or bad arguments are reported', async () => {
  const provider = scripted(runCode('console.log("a"); console.error("b");'), { id: 'c2', name: 'other', arguments: '{}' }, { id: 'c3', name: 'run_code', arguments: '{not json' }, 'ok');
  await runLoop({ prompt: 'go', provider, call: hostCall({}) });
  assert.deepEqual(JSON.parse(provider.seen[1].findLast((message) => message.role === 'tool').content).console, ['a', 'b']);
  assert.match(JSON.parse(provider.seen[2].findLast((message) => message.role === 'tool').content).error, /unknown tool: other/);
  assert.match(JSON.parse(provider.seen[3].findLast((message) => message.role === 'tool').content).error, /not valid JSON/);
});

test('the loop stops at maxSteps and results are capped', async () => {
  const provider = scripted(...Array.from({ length: 5 }, () => runCode('return "x".repeat(500);')));
  const result = await runLoop({ prompt: 'go', provider, call: hostCall({}), maxSteps: 2, maxOutput: 100 });
  assert.equal(result.status, 'max_steps');
  assert.equal(result.steps, 2);
  const capped = JSON.parse(provider.seen[1].findLast((message) => message.role === 'tool').content);
  assert.equal(capped.truncated, true);
  assert.equal(capped.preview.length, 100);
});

test('deadline_ms ends a body that never settles', async () => {
  const provider = scripted(runCode('await new Promise(() => {});', { deadline_ms: 30 }), 'ok');
  await runLoop({ prompt: 'go', provider, call: hostCall({}) });
  assert.match(JSON.parse(provider.seen[1].findLast((message) => message.role === 'tool').content).error, /deadline of 30 ms/);
});

test('an aborted signal ends the run as aborted, before and during a body', async () => {
  const before = new AbortController();
  before.abort();
  const never = scripted('unused');
  assert.equal((await runLoop({ prompt: 'go', provider: never, call: hostCall({}), signal: before.signal })).status, 'aborted');
  assert.equal(never.seen.length, 0);
  const during = new AbortController();
  const provider = scripted(runCode('await new Promise(() => {});'));
  const running = runLoop({ prompt: 'go', provider, call: hostCall({}), signal: during.signal });
  setTimeout(() => during.abort(), 20);
  assert.equal((await running).status, 'aborted');
});

test('provider errors that are not aborts propagate and a sandbox failure is reported to the model', async () => {
  await assert.rejects(runLoop({ prompt: 'go', provider: scripted(() => { throw new Error('boom'); }), call: hostCall({}) }), /boom/);
  const provider = scripted(runCode('1'), 'ok');
  const sandbox = { run: async () => { throw new Error('jz: unsupported syntax'); } };
  await runLoop({ prompt: 'go', provider, call: hostCall({}), sandbox });
  assert.match(JSON.parse(provider.seen[1].findLast((message) => message.role === 'tool').content).error, /unsupported syntax/);
});

test('an injected sandbox gets the body, the host call, the catalog and the cwd', async () => {
  const seen = [];
  const sandbox = { run: async (options) => { seen.push(options); return { stdout: 'x', stderr: '', exitCode: 0, result: 3 }; } };
  const provider = scripted(runCode('return 3;'), 'ok');
  await runLoop({ prompt: 'go', provider, call: hostCall({}), sandbox, cwd: '/w' });
  assert.equal(seen[0].body, 'return 3;');
  assert.equal(typeof seen[0].call, 'function');
  assert.equal(seen[0].catalog.length, 7);
  assert.equal(seen[0].cwd, '/w');
  assert.equal(seen[0].aliases.find, 'glob_files');
});

test('runCodeResult and capResult shape the tool message', () => {
  assert.deepEqual(runCodeResult({ stdout: 'a\nb', stderr: '', exitCode: 0, result: undefined }), { ok: true, value: null, console: ['a', 'b'], console_dropped: 0 });
  assert.deepEqual(runCodeResult({ stdout: '', stderr: 'Error: x', exitCode: 1 }), { ok: false, error: 'Error: x', console: [], console_dropped: 0 });
  assert.equal(capResult({ ok: true }, 100), '{"ok":true}');
});

test('createFx wraps the wire format: text on success, throws on ok:false', async () => {
  const fx = createFx(async (name) => (name === 'read_file' ? JSON.stringify({ ok: true, text: 'T' }) : JSON.stringify({ ok: false, error: 'bad' })));
  assert.equal(await fx.read_file({}), 'T');
  await assert.rejects(fx.shell({}), /bad/);
  assert.throws(() => fx.verbs({ name: 'zzz' }), /unknown verb/);
});

test('jzProgram imports the host call, defines fx over the catalog and wraps the body in main', () => {
  const program = jzProgram('return await fx.read_file({ path: "a" });');
  assert.match(program, /^import \{ call \} from 'fx_host';/);
  assert.match(program, /read_file: \(args\) => __invoke\('read_file', args\),/);
  assert.match(program, /find: \(args\) => __invoke\('glob_files', args\),/);
  assert.match(program, /export const main = async \(\) => \{\n  const __value = await \(async \(\) => \{\nreturn await fx\.read_file/);
  assert.equal(jzProgram('x', verbCatalog().slice(0, 1)).includes('glob_files'), false);
});

test('jzSandbox passes the host call as an import and parses the JSON result of main', async () => {
  const seen = [];
  const sandbox = jzSandbox(async (options) => { seen.push(options); return { stdout: 'x', stderr: '', exitCode: 0, result: '{"n":1}' }; });
  const call = async () => '{}';
  const reply = await sandbox.run({ body: 'return 1', call, catalog: verbCatalog(), aliases: {}, cwd: '/w', signal: undefined });
  assert.deepEqual(reply.result, { n: 1 });
  assert.equal(seen[0].imports.fx_host.call, call);
  assert.deepEqual([seen[0].argv, seen[0].cwd], [[], '/w']);
});

test('the system prompt names run_code and the verbs and the working directory', () => {
  const prompt = buildPrompt({ cwd: '/workspace/app' });
  for (const name of ['run_code', 'read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files', 'shell', 'fetch']) assert.ok(prompt.includes(name), name);
  assert.ok(prompt.includes('/workspace/app'));
  assert.ok(prompt.length < 2000);
  assert.equal(runCodeTool(verbCatalog()).name, 'run_code');
});

test('sessions append JSONL, resume from disk and find the latest', async () => {
  const fs = fakeFs();
  const first = createSession({ fs, dir: '/workspace/.thebird/agent', id: 'a1' });
  await first.append({ role: 'user', content: 'hi' });
  await first.append({ role: 'assistant', content: 'yo' });
  const second = createSession({ fs, dir: '/workspace/.thebird/agent', id: 'b2' });
  await second.append({ role: 'user', content: 'other' });
  const lines = fs.files.get('/workspace/.thebird/agent/a1.jsonl').trim().split('\n');
  assert.deepEqual(lines.map((line) => JSON.parse(line).content), ['hi', 'yo']);
  assert.equal(await latestSessionId(fs, '/workspace/.thebird/agent'), 'b2');
  const resumed = await loadSession({ fs, id: 'a1', dir: '/workspace/.thebird/agent' });
  assert.deepEqual(resumed.messages.map((message) => message.content), ['hi', 'yo']);
  await assert.rejects(loadSession({ fs, id: 'zz' }), /no such session/);
});

test('compaction truncates only old observations and keeps tool fields', () => {
  const messages = [
    { role: 'user', content: 'task' },
    { role: 'tool', tool_call_id: 'c1', content: 'y'.repeat(1000), observation: true },
    { role: 'assistant', content: 'a'.repeat(1000) },
    { role: 'tool', tool_call_id: 'c2', content: 'z'.repeat(1000), observation: true },
  ];
  const view = compact(messages, { keep: 2, limit: 100 });
  assert.match(view[1].content, /^y{100}\n\[900 chars of old output truncated\]$/);
  assert.equal(view[1].tool_call_id, 'c1');
  assert.equal(view[3].content.length, 1000);
  assert.deepEqual(Object.keys(view[1]), ['role', 'tool_call_id', 'content']);
  assert.equal(messages[1].content.length, 1000);
});

test('a resumed session sends the earlier turns to the model', async () => {
  const fs = fakeFs();
  const session = createSession({ fs, id: 's1' });
  await runLoop({ prompt: 'first', provider: scripted('one'), call: hostCall({}), session });
  const provider = scripted('two');
  await runLoop({ prompt: 'second', provider, call: hostCall({}), session: await loadSession({ fs, id: 's1' }) });
  assert.deepEqual(provider.seen[0].map((message) => message.content).slice(1), ['first', 'one', 'second']);
});

const sseResponse = (chunks) => new Response(new ReadableStream({
  start(controller) {
    for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
    controller.close();
  },
}), { headers: { 'content-type': 'text/event-stream' } });

const delta = (value) => `data: ${JSON.stringify({ choices: [{ delta: value }] })}\n\n`;

test('the provider streams text and assembles streamed tool calls, sending tools and the key', async () => {
  const requests = [];
  const line = delta({ content: 'Hel' });
  const fetch = async (url, init) => {
    requests.push({ url, init });
    return sseResponse([
      line.slice(0, 10), line.slice(10), delta({ content: 'lo' }),
      delta({ tool_calls: [{ index: 0, id: 'call_9', function: { name: 'run_code', arguments: '{"bo' } }] }),
      delta({ tool_calls: [{ index: 0, function: { arguments: 'dy":"1"}' } }] }),
      'data: [DONE]\n\n',
    ]);
  };
  const provider = createProvider({ config: { apiKey: 'k', model: 'm', gatewayChatUrl: 'https://gw.example/v1/chat/completions' }, fetch });
  const deltas = [];
  const tools = [runCodeTool(verbCatalog())];
  const reply = await provider.complete({ messages: [{ role: 'user', content: 'hi' }], tools, onDelta: (piece) => deltas.push(piece) });
  assert.deepEqual(reply, { text: 'Hello', toolCalls: [{ id: 'call_9', name: 'run_code', arguments: '{"body":"1"}' }] });
  assert.deepEqual(deltas, ['Hel', 'lo']);
  assert.equal(requests[0].init.headers.authorization, 'Bearer k');
  const body = JSON.parse(requests[0].init.body);
  assert.equal(body.stream, true);
  assert.equal(body.tool_choice, 'auto');
  assert.deepEqual(body.tools, [{ type: 'function', function: tools[0] }]);
});

test('the provider uses a custom base url, falls back to non-streaming and reads tool calls from a JSON reply', async () => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, stream: JSON.parse(init.body).stream });
    if (requests.length === 1) return new Response('stream unsupported', { status: 400 });
    return Response.json({ choices: [{ message: { content: 'plain reply', tool_calls: [{ id: 't1', function: { name: 'run_code', arguments: '{}' } }] } }] });
  };
  const provider = createProvider({ config: { apiKey: 'k', model: 'm', provider: { name: 'x', baseUrl: 'https://p.example/v1', models: { m: {} } } }, fetch });
  assert.deepEqual(await provider.complete({ messages: [] }), { text: 'plain reply', toolCalls: [{ id: 't1', name: 'run_code', arguments: '{}' }] });
  assert.deepEqual(requests, [{ url: 'https://p.example/v1/chat/completions', stream: true }, { url: 'https://p.example/v1/chat/completions', stream: false }]);
});

test('the provider reports http errors and a missing configuration', async () => {
  const provider = createProvider({ config: { apiKey: 'k', gatewayChatUrl: 'https://gw.example/chat/completions' }, fetch: async () => new Response('nope', { status: 401 }) });
  await assert.rejects(provider.complete({ messages: [] }), /provider 401: nope/);
  assert.throws(() => createProvider({ config: {} }), /THEBIRD_FX/);
});

test('runAgent builds the verbs and the session over an injected fs', async () => {
  const fs = fakeFs();
  const provider = scripted(runCode('await fx.write_file({ path: "n.txt", content: "7" });'), 'finished');
  const result = await runAgent({ prompt: 'make n', provider, fs, cwd: '/workspace' });
  assert.equal(result.text, 'finished');
  assert.equal(fs.files.get('/workspace/n.txt'), '7');
  assert.ok(fs.files.has(`/workspace/.thebird/agent/${result.sessionId}.jsonl`));
});

test('agentBuiltin handles version, help and usage', async () => {
  assert.match(await agentBuiltin(['--version']), /^agent \d/);
  assert.match(await agentBuiltin(['--help']), /run_code/);
  await assert.rejects(agentBuiltin([], { fs: fakeFs() }), /usage: agent/);
  await assert.rejects(agentBuiltin(['hi']), /file system or a shell/);
});

test('agentBuiltin runs a prompt, then continues and resumes by id', async () => {
  const fs = fakeFs();
  const first = await agentBuiltin(['make', 'it'], { fs, provider: scripted('made it') });
  assert.match(first, /^made it\n\[session \S+, 1 steps\]$/);
  const id = /session (\S+),/.exec(first)[1];
  const provider = scripted('continued');
  assert.match(await agentBuiltin(['--continue'], { fs, provider }), /^continued/);
  assert.equal(provider.seen[0].at(-1).content, 'Continue.');
  const again = scripted('by id');
  assert.match(await agentBuiltin(['--session', id, 'more'], { fs, provider: again }), /^by id/);
  assert.ok(again.seen[0].some((message) => message.content === 'made it'));
});

test('agentBuiltin throws cancelled when aborted and names the session when out of steps', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(agentBuiltin(['x'], { fs: fakeFs(), provider: scripted('no'), signal: controller.signal }), /cancelled/);
  const out = await agentBuiltin(['--max-steps', '1', 'x'], { fs: fakeFs(), provider: scripted(runCode('1')) });
  assert.match(out, /stopped after 1 steps; resume with agent --session \S+/);
});

test('agentBuiltin runs shell through the shell exec', async () => {
  const commands = [];
  const exec = async (command) => {
    commands.push(command);
    return { stdout: 'hi\n', stderr: '', exitCode: 0 };
  };
  const provider = scripted(runCode('return await fx.shell({ action: "run", command: "echo hi" });'), 'done');
  await agentBuiltin(['go'], { exec, provider, fs: fakeFs() });
  assert.ok(commands.includes("cd '/workspace' && echo hi"));
  assert.equal(JSON.parse(provider.seen[1].findLast((message) => message.role === 'tool').content).value, 'hi');
});

test('the fallback sandbox is the default and isolates console output per run', async () => {
  const run = (body) => asyncFunctionSandbox.run({ body, call: hostCall({}), catalog: [], aliases: {} });
  assert.equal((await run('console.log(1)')).stdout, '1');
  assert.equal((await run('console.log(2)')).stdout, '2');
});
