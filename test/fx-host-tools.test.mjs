import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { register: async () => ({}), ready: Promise.resolve({}), controller: {} } } });

const { createFxHostTools, FX_TOOL_NAMES, applyEdit, globToRegExp, truncateHead, truncateTail } = await import('../web/fx-host-tools.js');

const pagesOrigin = () => {
  const calls = [];
  const fetchStub = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET' });
    if (init.method === 'POST') return new Response('Method Not Allowed', { status: 405 });
    return new Response('<!DOCTYPE html><title>404</title>', { status: 404, headers: { 'content-type': 'text/html' } });
  };
  return { calls, fetchStub };
};

const nodeOrigin = () => {
  const calls = [];
  const fetchStub = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET' });
    if (init.method === 'POST') {
      const body = JSON.parse(init.body);
      const text = JSON.stringify({ apps: [{ id: 'node-app', port: 4001, state: 'running' }], called: body.params.name });
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ name: 'thebird', transport: 'json-rpc-post' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchStub };
};

const withFetch = async (stub, run) => {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
};

const snapshot = () => ({
  pane: { cols: 80, rows: 24, cursor: { x: 1, y: 2 }, lines: ['one', 'two', 'three'] },
  run: { busy: true, command: 'fx', cwd: '/workspace', lastExitCode: 0, startedAt: 1, engine: { shell: 'ready' } },
  fx: { bottomLine: 'fx: running' },
});

const toolsFor = (host = {}) => Object.fromEntries(createFxHostTools({ localState: snapshot, ...host }).map((tool) => [tool.name, tool]));

const textOf = (result) => (typeof result === 'string' ? result : result.text);

test('the page advertises the gmfx file tools, Bash, ask_user_question, run_code and the thebird tools, each with an object schema and an execute function', () => {
  assert.deepEqual(FX_TOOL_NAMES, ['read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files', 'Bash', 'ask_user_question', 'thebird_pane', 'thebird_run', 'thebird_ports', 'thebird_register', 'thebird_unregister', 'run_code']);
  for (const tool of createFxHostTools()) {
    assert.equal(tool.inputSchema.type, 'object', tool.name);
    assert.equal(typeof tool.execute, 'function', tool.name);
    assert.equal(typeof tool.description, 'string', tool.name);
    assert.equal(typeof tool.idempotent, 'boolean', tool.name);
  }
});

test('a tool with no wired host rejects instead of running', async () => {
  const tools = toolsFor();
  const inputs = { Bash: { command: 'x' }, ask_user_question: { questions: [{ question: 'x', options: [{ label: 'a' }, { label: 'b' }] }] }, read_file: { path: 'x' }, write_file: { path: 'x', content: 'x' }, edit_file: { path: 'x', old_string: 'a', new_string: 'b' }, glob_files: { pattern: '*' }, grep_files: { pattern: 'x' } };
  for (const [name, input] of Object.entries(inputs)) await assert.rejects(() => tools[name].execute(input, {}), /not available on the thebird page yet/, name);
});

test('Bash runs through the page shell, truncates to the tail and fails with the exit status and output', async () => {
  const tools = toolsFor({ bash: async (command) => ({ exitCode: command === 'true' ? 0 : 7, output: command === 'true' ? 'ok\n' : 'bad\n' }) });
  assert.equal(textOf(await tools.Bash.execute({ command: 'true' })), 'ok\n');
  await assert.rejects(() => tools.Bash.execute({ command: 'false' }), /bad\n\nCommand exited with code 7/);
  const long = toolsFor({ bash: async () => ({ exitCode: 0, output: Array.from({ length: 3000 }, (_, i) => `line ${i}`).join('\n') }) });
  const text = textOf(await long.Bash.execute({ command: 'seq' }));
  assert.match(text, /^\[output truncated: showing the last 2000 of 3000 lines\]/);
  assert.match(text, /line 2999$/);
});

test('Bash abandons a command that outlives its timeout and cancels the shell run', async () => {
  let cancelled = 0;
  const tools = toolsFor({ bash: () => new Promise(() => {}), cancelBash: () => { cancelled += 1; } });
  await assert.rejects(() => tools.Bash.execute({ command: 'sleep 99', timeout: 0.05 }), /Bash was abandoned after 0.05 s: sleep 99/);
  assert.equal(cancelled, 1);
});

const memoryFs = (initial) => {
  const files = new Map(Object.entries(initial));
  const fsOp = async ({ op, path, content, includeIgnored }) => {
    if (op === 'read') {
      if (!files.has(path)) throw new Error('ENOENT');
      return { path, text: files.get(path) };
    }
    if (op === 'write') {
      const created = !files.has(path);
      files.set(path, content);
      return { path, created, bytes: content.length };
    }
    if (op === 'stat') return { path, exists: files.has(path) };
    if (op === 'walk') {
      const prefix = path === '.' ? '/workspace' : path;
      const names = [...files.keys()].filter((name) => name.startsWith(`${prefix}/`) && (includeIgnored || !name.includes('/node_modules/'))).map((name) => name.slice(prefix.length + 1));
      return { path: prefix, base: prefix, files: names };
    }
    if (op === 'list') return { path, entries: ['a.txt'], total: 1 };
    throw new Error(op);
  };
  return { files, fsOp };
};

test('read_file numbers lines and pages with start_line and line_count, write_file and edit_file go through the file operation hook', async () => {
  const { files, fsOp } = memoryFs({ '/workspace/a.txt': 'one\ntwo\nthree\nfour\n' });
  const tools = toolsFor({ fsOp });
  const slice = textOf(await tools.read_file.execute({ path: '/workspace/a.txt', start_line: 2, line_count: 2 }));
  assert.match(slice, /^ +2\ttwo\n +3\tthree/);
  assert.match(slice, /continue with start_line=4/);
  assert.match(textOf(await tools.read_file.execute({ path: '/workspace/a.txt', line_offset: -2 })), /^ +3\tthree\n +4\tfour$/);
  assert.match(textOf(await tools.write_file.execute({ path: '/workspace/b.txt', content: 'hi' })), /Created \/workspace\/b.txt \(2 bytes\)/);
  await tools.write_file.execute({ path: '/workspace/b.txt', content: '!', mode: 'append' });
  assert.equal(files.get('/workspace/b.txt'), 'hi!');
  assert.match(textOf(await tools.edit_file.execute({ path: '/workspace/a.txt', old_string: 'two', new_string: '2' })), /Edited \/workspace\/a.txt/);
  assert.equal(files.get('/workspace/a.txt'), 'one\n2\nthree\nfour\n');
  await assert.rejects(() => tools.edit_file.execute({ path: '/workspace/a.txt', old_string: 'zzz', new_string: 'y' }), /was not found/);
});

test('glob_files and grep_files search the walked files', async () => {
  const { fsOp } = memoryFs({ '/workspace/src/a.js': 'let needle = 1;\nlet other = 2;\n', '/workspace/src/b.txt': 'NEEDLE here\n', '/workspace/src/node_modules/x.js': 'needle\n' });
  const tools = toolsFor({ fsOp });
  assert.equal(textOf(await tools.glob_files.execute({ pattern: '**/*.js', path: '/workspace/src' })), 'a.js');
  assert.equal(textOf(await tools.glob_files.execute({ pattern: '*.*', path: '/workspace/src', mode: 'count' })), '2');
  assert.equal(textOf(await tools.grep_files.execute({ pattern: 'needle', path: '/workspace/src' })), 'a.js');
  assert.equal(textOf(await tools.grep_files.execute({ pattern: 'needle', path: '/workspace/src', '-i': true, output_mode: 'count_matches' })), 'total: 2\na.js:1\nb.txt:1');
  assert.equal(textOf(await tools.grep_files.execute({ pattern: 'let \\w+ = 2', regex: true, path: '/workspace/src', output_mode: 'content' })), 'a.js:2:let other = 2;');
  assert.equal(textOf(await tools.grep_files.execute({ pattern: 'absent', path: '/workspace/src' })), 'no matches');
});

test('run_code calls the other tools as fx verbs and reports console output and failures', async () => {
  const { fsOp } = memoryFs({ '/workspace/a.txt': 'one\n' });
  const tools = toolsFor({ fsOp, bash: async () => ({ exitCode: 0, output: 'shell\n' }) });
  const ok = JSON.parse(textOf(await tools.run_code.execute({ body: 'console.log("hi"); const text = await fx.read_file({ path: "/workspace/a.txt" }); const out = await fx.run_shell({ command: "x" }); return { text, out, count: fx.verbs({ names: true }).includes("grep_files") };' }, {})));
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.console, ['hi']);
  assert.equal(ok.value.out, 'shell\n');
  assert.equal(ok.value.count, true);
  const failed = JSON.parse(textOf(await tools.run_code.execute({ body: 'throw new Error("boom")' }, {})));
  assert.equal(failed.ok, false);
  assert.match(failed.error, /boom/);
});

test('applyEdit needs a unique match unless replace_all is set', () => {
  assert.equal(applyEdit('a b a', { oldString: 'b', newString: 'c' }, 'f'), 'a c a');
  assert.throws(() => applyEdit('a b a', { oldString: 'a', newString: 'z' }, 'f'), /occurs 2 times/);
  assert.equal(applyEdit('a b a', { oldString: 'a', newString: 'z', replaceAll: true }, 'f'), 'z b z');
  assert.equal(applyEdit('x', { oldString: 'x', newString: '$&$&' }, 'f'), '$&$&');
});

test('globToRegExp understands ** and braces', () => {
  assert.equal(globToRegExp('**/*.{js,ts}').test('a/b/c.ts'), true);
  assert.equal(globToRegExp('**/*.{js,ts}').test('c.js'), true);
  assert.equal(globToRegExp('*.js').test('a/b.js'), false);
});

test('truncateHead and truncateTail keep the requested end and report what was cut', () => {
  const text = Array.from({ length: 10 }, (_, i) => `l${i}`).join('\n');
  assert.deepEqual(truncateHead(text, { maxLines: 3 }), { text: 'l0\nl1\nl2', truncated: true, totalLines: 10, shownLines: 3 });
  assert.deepEqual(truncateTail(text, { maxLines: 2 }), { text: 'l8\nl9', truncated: true, totalLines: 10, shownLines: 2 });
  assert.equal(truncateHead('short').truncated, false);
});

test('a static origin answers 405 to POST and 404 to GET: thebird_run and thebird_pane read the page itself, with no POST', async () => {
  const { calls, fetchStub } = pagesOrigin();
  const tools = toolsFor();
  await withFetch(fetchStub, async () => {
    const run = JSON.parse(textOf(await tools.thebird_run.execute({})));
    assert.equal(run.command, 'fx');
    assert.equal(run.busy, true);
    assert.equal(run.current, true);
    assert.equal(run.stale, false);
    assert.deepEqual(JSON.parse(textOf(await tools.thebird_pane.execute({ lines: 2 }))).lines, ['two', 'three']);
  });
  assert.deepEqual(calls.filter((call) => call.method === 'POST'), []);
});

test('a static origin fails thebird_ports, thebird_register and thebird_unregister by name and never says npm run host', async () => {
  const { calls, fetchStub } = pagesOrigin();
  let published = false;
  const tools = toolsFor({ publish: async () => { published = true; } });
  await withFetch(fetchStub, async () => {
    for (const [name, input] of [['thebird_ports', {}], ['thebird_register', { id: 'ha' }], ['thebird_unregister', { id: 'ha' }]]) {
      await assert.rejects(() => tools[name].execute(input, {}), (error) => {
        assert.match(error.message, new RegExp(`^${name} is unavailable on this static page: `), name);
        assert.doesNotMatch(error.message, /npm run host|HTTP 405/, name);
        return true;
      });
    }
  });
  assert.equal(published, false);
  assert.deepEqual(calls.filter((call) => call.method === 'POST'), []);
});

test('thebird_register with a dir publishes through the page when no Node host answers', async () => {
  const published = [];
  const tools = toolsFor({ publish: async (payload) => { published.push(payload); return { id: payload.id, url: `sites/${payload.id}/` }; } });
  await withFetch(async () => { throw new TypeError('no node host in this test'); }, async () => {
    const result = await tools.thebird_register.execute({ id: 'portfolio', title: 'Portfolio', description: 'd', dir: '/workspace/portfolio' });
    assert.deepEqual(published, [{ id: 'portfolio', title: 'Portfolio', description: 'd', dir: '/workspace/portfolio' }]);
    assert.match(textOf(result), /sites\/portfolio\//);
  });
});

test('a Node host at the origin answers the probe, so the thebird tools go to it over POST', async () => {
  const { calls, fetchStub } = nodeOrigin();
  const tools = toolsFor();
  await withFetch(fetchStub, async () => {
    assert.equal(JSON.parse(textOf(await tools.thebird_ports.execute({}))).called, 'thebird_ports');
  });
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
});

test('thebird_register without a dir posts to the registry endpoint and thebird_unregister deletes', async () => {
  const calls = [];
  const stub = async (url, init) => {
    if (init === undefined) return { ok: true, json: async () => ({ name: 'thebird' }) };
    calls.push({ url, method: init.method, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ ok: true, entry: { id: 'witness-app' } }) };
  };
  const tools = toolsFor();
  await withFetch(stub, async () => {
    assert.match(textOf(await tools.thebird_register.execute({ id: 'witness-app' })), /witness-app/);
    await tools.thebird_unregister.execute({ id: 'witness-app' });
  });
  assert.deepEqual(calls.map(({ method, body }) => ({ method, body })), [{ method: 'POST', body: { id: 'witness-app' } }, { method: 'DELETE', body: { id: 'witness-app' } }]);
});
