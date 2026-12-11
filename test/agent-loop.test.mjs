import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asyncFunctionSandbox, extractCode, runLoop } from '../web/agent/loop.js';
import { buildPrompt } from '../web/agent/prompt.js';
import { compact, createSession, latestSessionId, loadSession } from '../web/agent/session.js';
import { createProvider } from '../web/agent/provider.js';
import { agentBuiltin, jzProgram, jzSandbox, runAgent } from '../web/agent/index.js';
import { createTools } from '../web/agent/tools.js';

const fence = (code) => `Working on it.\n\`\`\`js\n${code}\n\`\`\``;

const scripted = (...replies) => {
  const seen = [];
  return {
    seen,
    complete: async ({ messages, signal, onDelta }) => {
      seen.push(messages);
      if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      const reply = replies.shift();
      if (reply === undefined) throw new Error('script exhausted');
      const text = typeof reply === 'function' ? await reply({ messages, signal }) : reply;
      onDelta?.(text);
      return text;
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
    readdirSync: (path) => [...files.keys(), ...dirs].filter((entry) => entry.startsWith(`${path}/`)).map((entry) => entry.slice(path.length + 1).split('/')[0]),
    statSync: (path) => ({ isDirectory: () => dirs.has(path), size: files.get(path)?.length ?? 0 }),
  };
};

const agentTools = (fs) => createTools({ fs, cwd: '/workspace' });

test('extractCode takes the first closed js block and reports an unclosed one', () => {
  assert.equal(extractCode('x\n```js\nconsole.log(1)\n```\ny\n```js\nno\n```').code, 'console.log(1)\n');
  assert.equal(extractCode('```javascript\nlet a\n```').code, 'let a\n');
  assert.deepEqual(extractCode('just text'), { code: null });
  assert.match(extractCode('```js\nconsole.log(1)').error, /never closed/);
  assert.equal(extractCode('```py\nprint(1)\n```').code, null);
});

test('the loop runs a program, feeds back its output, and ends on a reply without code', async () => {
  const fs = fakeFs({ '/workspace/a.txt': 'hello' });
  const provider = scripted(fence('console.log((await read("a.txt")).toUpperCase())'), 'The file says HELLO.');
  const events = [];
  const result = await runLoop({ prompt: 'read a.txt', provider, tools: agentTools(fs), onEvent: (event) => events.push(event) });
  assert.deepEqual({ status: result.status, text: result.text, steps: result.steps }, { status: 'done', text: 'The file says HELLO.', steps: 2 });
  const second = provider.seen[1];
  assert.equal(second[0].role, 'system');
  assert.equal(second.at(-1).content, 'HELLO');
  assert.deepEqual(events.map((event) => event.type).filter((type) => type !== 'text_delta'), ['step', 'assistant', 'code', 'observation', 'step', 'assistant']);
});

test('a syntax error and a runtime error come back to the model as observations', async () => {
  const provider = scripted(fence('let = ;'), fence('await read("missing.txt")'), fence('console.log("fixed")'), 'ok');
  const result = await runLoop({ prompt: 'go', provider, tools: agentTools(fakeFs()) });
  assert.equal(result.status, 'done');
  assert.match(provider.seen[1].at(-1).content, /SyntaxError/);
  assert.match(provider.seen[1].at(-1).content, /exit 1/);
  assert.match(provider.seen[2].at(-1).content, /Error: missing.txt: no such file/);
  assert.equal(provider.seen[3].at(-1).content, 'fixed');
});

test('the returned value is shown and console.error goes to stderr', async () => {
  const provider = scripted(fence('console.log("a"); console.error("b"); return { n: 1 }'), 'done');
  await runLoop({ prompt: 'go', provider, tools: agentTools(fakeFs()) });
  assert.equal(provider.seen[1].at(-1).content, 'a\nreturn: {\n  "n": 1\n}\nstderr:\nb');
});

test('done() ends the loop with its summary without another model call', async () => {
  const fs = fakeFs();
  const provider = scripted(fence('await write("out.txt", "x"); await done("wrote out.txt")'));
  const result = await runLoop({ prompt: 'go', provider, tools: agentTools(fs) });
  assert.deepEqual({ status: result.status, text: result.text, steps: result.steps }, { status: 'done', text: 'wrote out.txt', steps: 1 });
  assert.equal(fs.files.get('/workspace/out.txt'), 'x');
  assert.equal(provider.seen.length, 1);
});

test('the loop stops at maxSteps', async () => {
  const provider = scripted(...Array(5).fill(fence('console.log(1)')));
  const result = await runLoop({ prompt: 'go', provider, tools: {}, maxSteps: 3 });
  assert.equal(result.status, 'max_steps');
  assert.equal(result.steps, 3);
  assert.equal(provider.seen.length, 3);
});

test('observations are capped per step', async () => {
  const provider = scripted(fence('console.log("x".repeat(500))'), 'ok');
  await runLoop({ prompt: 'go', provider, tools: {}, maxOutput: 100 });
  const observation = provider.seen[1].at(-1).content;
  assert.equal(observation.startsWith('x'.repeat(100)), true);
  assert.match(observation, /\[output cut: 400 more chars\]$/);
});

test('an aborted signal during the model call ends the run as aborted', async () => {
  const controller = new AbortController();
  const provider = scripted(async () => { controller.abort(); throw Object.assign(new Error('x'), { name: 'AbortError' }); });
  const result = await runLoop({ prompt: 'go', provider, tools: {}, signal: controller.signal });
  assert.equal(result.status, 'aborted');
});

test('aborting while a program waits stops the program and the run', async () => {
  const controller = new AbortController();
  const tools = { wait: () => new Promise(() => {}) };
  const provider = scripted(fence('await wait()'), 'never');
  const pending = runLoop({ prompt: 'go', provider, tools, signal: controller.signal });
  setTimeout(() => controller.abort(), 20);
  assert.equal((await pending).status, 'aborted');
  assert.equal(provider.seen.length, 1);
});

test('an already aborted signal never reaches the model', async () => {
  const controller = new AbortController();
  controller.abort();
  const provider = scripted('x');
  assert.equal((await runLoop({ prompt: 'go', provider, tools: {}, signal: controller.signal })).status, 'aborted');
  assert.equal(provider.seen.length, 0);
});

test('provider errors that are not aborts propagate', async () => {
  const provider = { complete: async () => { throw new Error('provider 500: down'); } };
  await assert.rejects(runLoop({ prompt: 'go', provider, tools: {} }), /provider 500/);
});

test('an injected sandbox gets the source, the tools including done, and the cwd', async () => {
  const calls = [];
  const sandbox = { run: async (input) => { calls.push(input); return { stdout: 'from sandbox', stderr: '', exitCode: 0 }; } };
  const provider = scripted(fence('anything'), 'ok');
  await runLoop({ prompt: 'go', provider, tools: { read: async () => '' }, sandbox, cwd: '/workspace/p' });
  assert.equal(calls[0].source, 'anything\n');
  assert.equal(calls[0].cwd, '/workspace/p');
  assert.deepEqual(Object.keys(calls[0].tools), ['read', 'done']);
  assert.equal(provider.seen[1].at(-1).content, 'from sandbox');
});

test('a sandbox that throws is reported to the model instead of ending the run', async () => {
  const sandbox = { run: async () => { throw new Error('jz: unsupported syntax'); } };
  const provider = scripted(fence('x'), 'ok');
  await runLoop({ prompt: 'go', provider, tools: {}, sandbox });
  assert.match(provider.seen[1].at(-1).content, /sandbox: jz: unsupported syntax/);
});

test('jzSandbox wraps the program in an async main that imports the tools and passes them to runJz', async () => {
  const seen = [];
  const sandbox = jzSandbox(async (options) => { seen.push(options); return { stdout: 'x', stderr: '', exitCode: 0 }; });
  const tools = { read: async () => '' };
  await sandbox.run({ source: 's', tools, cwd: '/w', signal: undefined });
  assert.deepEqual(seen[0], { source: jzProgram('s', ['read']), argv: [], cwd: '/w', imports: { tools }, signal: undefined });
  assert.match(seen[0].source, /^import \{ read \} from 'tools';\nexport const main = async \(\) => \{\ns\n\};/);
});

test('the system prompt documents every tool and the working directory', () => {
  const prompt = buildPrompt({ cwd: '/workspace/app' });
  for (const name of ['read(', 'write(', 'edit(', 'ls(', 'grep(', 'bash(', 'done(']) assert.ok(prompt.includes(name), name);
  assert.ok(prompt.includes('/workspace/app'));
  assert.ok(prompt.length < 2000);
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
  await resumed.append({ role: 'user', content: 'again' });
  assert.equal(fs.files.get('/workspace/.thebird/agent/a1.jsonl').trim().split('\n').length, 3);
  await assert.rejects(loadSession({ fs, id: 'zz' }), /no such session/);
});

test('compaction truncates only old observations', () => {
  const messages = [
    { role: 'user', content: 'task' },
    { role: 'user', content: 'y'.repeat(1000), observation: true },
    { role: 'assistant', content: 'a'.repeat(1000) },
    { role: 'user', content: 'z'.repeat(1000), observation: true },
  ];
  const view = compact(messages, { keep: 2, limit: 100 });
  assert.match(view[1].content, /^y{100}\n\[900 chars of old output truncated\]$/);
  assert.equal(view[2].content.length, 1000);
  assert.equal(view[3].content.length, 1000);
  assert.deepEqual(Object.keys(view[1]), ['role', 'content']);
  assert.equal(messages[1].content.length, 1000);
});

test('a resumed session sends the earlier turns to the model', async () => {
  const fs = fakeFs();
  const session = createSession({ fs, id: 's1' });
  await runLoop({ prompt: 'first', provider: scripted('one'), tools: {}, session });
  const provider = scripted('two');
  await runLoop({ prompt: 'second', provider, tools: {}, session: await loadSession({ fs, id: 's1' }) });
  assert.deepEqual(provider.seen[0].map((message) => message.content).slice(1), ['first', 'one', 'second']);
});

const sseResponse = (chunks) => new Response(new ReadableStream({
  start(controller) {
    for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
    controller.close();
  },
}), { headers: { 'content-type': 'text/event-stream' } });

const delta = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

test('the provider streams SSE deltas split across chunks and sends the key', async () => {
  const requests = [];
  const line = delta('Hel');
  const fetch = async (url, init) => {
    requests.push({ url, init });
    return sseResponse([line.slice(0, 10), line.slice(10), delta('lo'), 'data: [DONE]\n\n']);
  };
  const provider = createProvider({ config: { apiKey: 'k', model: 'm', gatewayChatUrl: 'https://gw.example/v1/chat/completions' }, fetch });
  const deltas = [];
  const text = await provider.complete({ messages: [{ role: 'user', content: 'hi' }], onDelta: (piece) => deltas.push(piece) });
  assert.equal(text, 'Hello');
  assert.deepEqual(deltas, ['Hel', 'lo']);
  assert.equal(requests[0].url, 'https://gw.example/v1/chat/completions');
  assert.equal(requests[0].init.headers.authorization, 'Bearer k');
  assert.deepEqual(JSON.parse(requests[0].init.body), { model: 'm', messages: [{ role: 'user', content: 'hi' }], stream: true });
});

test('the provider uses a custom provider base url and falls back to non-streaming', async () => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, stream: JSON.parse(init.body).stream });
    if (requests.length === 1) return new Response('stream unsupported', { status: 400 });
    return Response.json({ choices: [{ message: { content: 'plain reply' } }] });
  };
  const provider = createProvider({ config: { apiKey: 'k', model: 'm', provider: { name: 'x', baseUrl: 'https://p.example/v1', models: { m: {} } } }, fetch });
  assert.equal(await provider.complete({ messages: [] }), 'plain reply');
  assert.deepEqual(requests, [{ url: 'https://p.example/v1/chat/completions', stream: true }, { url: 'https://p.example/v1/chat/completions', stream: false }]);
});

test('the provider reports http errors and a missing configuration', async () => {
  const provider = createProvider({ config: { apiKey: 'k', gatewayChatUrl: 'https://gw.example/chat/completions' }, fetch: async () => new Response('nope', { status: 401 }) });
  await assert.rejects(provider.complete({ messages: [] }), /provider 401: nope/);
  assert.throws(() => createProvider({ config: {} }), /THEBIRD_FX/);
});

test('runAgent wires default tools and session over an injected fs', async () => {
  const fs = fakeFs();
  const provider = scripted(fence('await write("n.txt", "7"); console.log(await ls("."))'), 'finished');
  const result = await runAgent({ prompt: 'make n', provider, fs, cwd: '/workspace' });
  assert.equal(result.text, 'finished');
  assert.equal(fs.files.get('/workspace/n.txt'), '7');
  assert.ok(fs.files.has(`/workspace/.thebird/agent/${result.sessionId}.jsonl`));
});

test('agentBuiltin handles version, help and usage', async () => {
  assert.match(await agentBuiltin(['--version']), /^agent \d/);
  assert.match(await agentBuiltin(['--help']), /usage: agent/);
  await assert.rejects(agentBuiltin([], { fs: fakeFs() }), /usage: agent/);
  await assert.rejects(agentBuiltin(['hi']), /file system or a shell/);
});

test('agentBuiltin runs a prompt, then continues and resumes by id', async () => {
  const fs = fakeFs();
  const first = scripted('first answer');
  const out = await agentBuiltin(['say', 'hi'], { fs, provider: first });
  const id = /\[session (\S+),/.exec(out)[1];
  assert.match(out, /^first answer\n\[session .*, 1 steps\]$/);
  const second = scripted('second answer');
  await agentBuiltin(['--continue', 'and', 'more'], { fs, provider: second });
  assert.deepEqual(second.seen[0].map((message) => message.content).slice(1), ['say hi', 'first answer', 'and more']);
  const third = scripted('third');
  await agentBuiltin(['--session', id], { fs, provider: third });
  assert.equal(third.seen[0].at(-1).content, 'Continue.');
  await assert.rejects(agentBuiltin(['--session', 'nope', 'x'], { fs, provider: scripted('x') }), /no such session/);
});

test('agentBuiltin throws cancelled when aborted and names the session when out of steps', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(agentBuiltin(['x'], { fs: fakeFs(), provider: scripted('x'), signal: controller.signal }), /cancelled/);
  const out = await agentBuiltin(['--max-steps', '1', 'x'], { fs: fakeFs(), provider: scripted(fence('console.log(1)')) });
  assert.match(out, /stopped after 1 steps; resume with agent --session \S+/);
});

test('agentBuiltin runs bash through the shell exec', async () => {
  const commands = [];
  const exec = async (command) => { commands.push(command); return { stdout: 'shell says hi\n', stderr: '', exitCode: 0 }; };
  const provider = scripted(fence('console.log(await bash("echo hi"))'), 'ok');
  await agentBuiltin(['go'], { fs: fakeFs(), exec, provider });
  assert.deepEqual(commands, ["cd '/workspace' && echo hi"]);
  assert.equal(provider.seen[1].at(-1).content, 'shell says hi');
});

test('the fallback sandbox is the default and isolates console output per run', async () => {
  const one = await asyncFunctionSandbox.run({ source: 'console.log(1); return 2', tools: {} });
  const two = await asyncFunctionSandbox.run({ source: 'console.log(3)', tools: {} });
  assert.deepEqual([one.stdout, one.result, two.stdout], ['1', 2, '3']);
});
