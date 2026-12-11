import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { register: async () => ({}), ready: Promise.resolve({}), controller: {} } } });

const { createFxHostTools, FX_TOOL_NAMES, applyEdit } = await import('../web/fx-host-tools.js');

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

test('the page advertises the gmfx tools in gmfx order, then the thebird tools and run_code, each with an object schema and an execute function', () => {
  assert.deepEqual(FX_TOOL_NAMES, ['read_file', 'glob_files', 'grep_files', 'edit_file', 'write_file', 'Bash', 'AskUserQuestion', 'thebird_pane', 'thebird_run', 'thebird_ports', 'thebird_register', 'thebird_unregister', 'run_code']);
  for (const tool of createFxHostTools()) {
    assert.equal(tool.inputSchema.type, 'object', tool.name);
    assert.equal(typeof tool.execute, 'function', tool.name);
    assert.equal(typeof tool.description, 'string', tool.name);
    assert.equal(typeof tool.idempotent, 'boolean', tool.name);
  }
});

test('tool descriptions are the gmfx descriptions', () => {
  const tools = toolsFor();
  assert.equal(tools.glob_files.description, 'Find files whose paths match a glob pattern. mode=count returns only the number of matches.');
  assert.equal(tools.write_file.description, 'Create a file, or overwrite one, with the complete content given. mode=append adds content to the end of the file instead.');
  assert.equal(tools.edit_file.description, 'Replace old_string with new_string in an existing file. old_string must match the file exactly, including whitespace, and appear exactly once unless replace_all is true, which replaces every occurrence.');
  assert.equal(tools.read_file.description, 'Read a text file as numbered lines, or view an image file (PNG, JPEG, GIF, WebP). For part of a large file, pass start_line (or line_offset, negative to read from the end) and line_count (or n_lines).');
  assert.equal(tools.AskUserQuestion.description, 'Ask the user 1-4 multiple-choice questions when a decision blocks you, such as a preference the workspace cannot answer.');
  assert.match(tools.Bash.description, /^Run a shell command in the workspace\. Each call starts a new shell with the user's startup files, so cd and export do not carry over\./);
  assert.match(tools.Bash.description, /To list, find, or read files, use glob_files, grep_files, and read_file, not ls, find, grep, or cat\.$/);
  assert.match(tools.grep_files.description, /^Search file contents for literal text, or with regex=true for a regular expression \(ripgrep-like syntax without inline flags such as \(\?i\), \\p classes, or lookaround\)\. A literal miss whose pattern has regex characters is retried as a regular expression, and the result says so\.$/);
  assert.deepEqual(tools.glob_files.inputSchema.required, ['pattern']);
  assert.deepEqual(tools.write_file.inputSchema.properties.mode.enum, ['overwrite', 'append']);
  assert.equal(tools.edit_file.inputSchema.properties.replace_all.description, 'Set true only when every occurrence of old_string should be replaced. Defaults to false.');
});

test('a tool with no wired host rejects instead of running', async () => {
  const tools = toolsFor();
  const inputs = { Bash: { command: 'x' }, read_file: { path: 'x' }, write_file: { path: 'x', content: 'x' }, edit_file: { path: 'x', old_string: 'a', new_string: 'b' }, glob_files: { pattern: '*' }, grep_files: { pattern: 'x' } };
  for (const [name, input] of Object.entries(inputs)) await assert.rejects(() => tools[name].execute(input, {}), /not available on the thebird page yet/, name);
  assert.equal(textOf(await tools.AskUserQuestion.execute({ questions: [{ question: 'x', options: [{ label: 'a' }, { label: 'b' }] }] }, {})), '(AskUserQuestion is only available in the interactive shell; ask the user freeform instead)');
});

test('applyEdit needs a unique match unless replace_all is set and names the gmfx failures', () => {
  assert.equal(applyEdit('a b a', { oldString: 'b', newString: 'c' }), 'a c a');
  assert.throws(() => applyEdit('a b a', { oldString: 'a', newString: 'z' }), /^Error: edit_file failed: old_string is not unique \(found 2 occurrences\), provide more context$/);
  assert.equal(applyEdit('a b a', { oldString: 'a', newString: 'z', replaceAll: true }), 'z b z');
  assert.equal(applyEdit('x', { oldString: 'x', newString: '$&$&' }), '$&$&');
  assert.throws(() => applyEdit('x', { oldString: 'q', newString: 'z' }), /old_string not found in file\. Re-read the file to see its current contents; if the change is already applied, do not retry this edit\./);
  assert.throws(() => applyEdit('x', { oldString: 'x', newString: 'x' }), /old_string and new_string are identical/);
  assert.equal(applyEdit('see <scoped-rules from="a">', { oldString: 'see &lt;scoped-rules', newString: 'saw &lt;scoped-rules' }), 'saw <scoped-rules from="a">');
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
