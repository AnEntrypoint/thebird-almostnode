import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { register: async () => ({}), ready: Promise.resolve({}), controller: {} } } });

const { createPiHostTools, PI_TOOL_NAMES, applyEdits, truncateHead, truncateTail } = await import('../web/pi-host-tools.js');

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
  run: { busy: true, command: 'pi', cwd: '/workspace', lastExitCode: 0, startedAt: 1, engine: { shell: 'ready' } },
  pi: { bottomLine: 'pi: running' },
});

const toolsFor = (host = {}) => Object.fromEntries(createPiHostTools({ localState: snapshot, ...host }).map((tool) => [tool.name, tool]));

const textOf = (result) => result.content.map((part) => part.text).join('');

test('the page advertises the file tools, bash, ask and the thebird tools, each with an object schema and an execute function', () => {
  assert.deepEqual(PI_TOOL_NAMES, ['read', 'write', 'edit', 'ls', 'bash', 'ask', 'thebird_pane', 'thebird_run', 'thebird_ports', 'thebird_register', 'thebird_unregister']);
  for (const tool of createPiHostTools()) {
    assert.equal(tool.parameters.type, 'object', tool.name);
    assert.equal(typeof tool.execute, 'function', tool.name);
    assert.equal(typeof tool.label, 'string', tool.name);
  }
});

test('a tool with no wired host rejects instead of running', async () => {
  const tools = toolsFor();
  for (const name of ['bash', 'ask', 'read', 'write', 'edit', 'ls']) await assert.rejects(() => tools[name].execute('id', { command: 'x', question: 'x', path: 'x', content: 'x', oldText: 'a', newText: 'b' }), /not available on the thebird page yet/, name);
});

test('bash runs through the page shell, truncates to the tail and fails with the exit status and output', async () => {
  const tools = toolsFor({ bash: async (command) => ({ exitCode: command === 'true' ? 0 : 7, output: command === 'true' ? 'ok\n' : 'bad\n' }) });
  assert.equal(textOf(await tools.bash.execute('id', { command: 'true' })), 'ok\n');
  await assert.rejects(() => tools.bash.execute('id', { command: 'false' }), /bad\n\nCommand exited with code 7/);
  const long = toolsFor({ bash: async () => ({ exitCode: 0, output: Array.from({ length: 3000 }, (_, i) => `line ${i}`).join('\n') }) });
  const text = textOf(await long.bash.execute('id', { command: 'seq' }));
  assert.match(text, /^\[output truncated: showing the last 2000 of 3000 lines\]/);
  assert.match(text, /line 2999$/);
});

test('bash abandons a command that outlives its timeout and cancels the shell run', async () => {
  let cancelled = 0;
  const tools = toolsFor({ bash: () => new Promise(() => {}), cancelBash: () => { cancelled += 1; } });
  await assert.rejects(() => tools.bash.execute('id', { command: 'sleep 99', timeout: 0.05 }), /bash was abandoned after 0.05 s: sleep 99/);
  assert.equal(cancelled, 1);
});

test('read pages through a file with offset and limit, write and edit go through the file operation hook', async () => {
  const files = new Map([['/workspace/a.txt', 'one\ntwo\nthree\nfour\n']]);
  const fsOp = async ({ op, path, content }) => {
    if (op === 'read') {
      if (!files.has(path)) throw new Error('ENOENT');
      return { path, text: files.get(path) };
    }
    if (op === 'write') {
      const created = !files.has(path);
      files.set(path, content);
      return { path, created, bytes: content.length };
    }
    if (op === 'list') return { path, entries: ['a.txt'], total: 1 };
    throw new Error(op);
  };
  const tools = toolsFor({ fsOp });
  assert.equal(textOf(await tools.read.execute('id', { path: '/workspace/a.txt', offset: 2, limit: 2 })), 'two\nthree');
  assert.match(textOf(await tools.write.execute('id', { path: '/workspace/b.txt', content: 'hi' })), /Created \/workspace\/b.txt \(2 bytes\)/);
  assert.match(textOf(await tools.edit.execute('id', { path: '/workspace/a.txt', oldText: 'two', newText: '2' })), /Applied 1 edit/);
  assert.equal(files.get('/workspace/a.txt'), 'one\n2\nthree\nfour\n');
  await assert.rejects(() => tools.edit.execute('id', { path: '/workspace/a.txt', oldText: 'zzz', newText: 'y' }), /was not found/);
  assert.equal(textOf(await tools.ls.execute('id', {})), 'a.txt');
});

test('applyEdits needs a unique match and applies several edits in order', () => {
  assert.equal(applyEdits('a b a', [{ oldText: 'b', newText: 'c' }], 'f'), 'a c a');
  assert.throws(() => applyEdits('a b a', [{ oldText: 'a', newText: 'z' }], 'f'), /occurs 2 times/);
  assert.equal(applyEdits('one two', [{ oldText: 'one', newText: '1' }, { oldText: 'two', newText: '2' }], 'f'), '1 2');
  assert.equal(applyEdits('x', [{ oldText: 'x', newText: '$&$&' }], 'f'), '$&$&');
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
    const run = JSON.parse(textOf(await tools.thebird_run.execute('id', {})));
    assert.equal(run.command, 'pi');
    assert.equal(run.busy, true);
    assert.equal(run.current, true);
    assert.equal(run.stale, false);
    assert.deepEqual(JSON.parse(textOf(await tools.thebird_pane.execute('id', { lines: 2 }))).lines, ['two', 'three']);
  });
  assert.deepEqual(calls.filter((call) => call.method === 'POST'), []);
});

test('a static origin fails thebird_ports, thebird_register and thebird_unregister by name and never says npm run host', async () => {
  const { calls, fetchStub } = pagesOrigin();
  let published = false;
  const tools = toolsFor({ publish: async () => { published = true; } });
  await withFetch(fetchStub, async () => {
    for (const [name, input] of [['thebird_ports', {}], ['thebird_register', { id: 'ha' }], ['thebird_unregister', { id: 'ha' }]]) {
      await assert.rejects(() => tools[name].execute('id', input), (error) => {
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
    const result = await tools.thebird_register.execute('id', { id: 'portfolio', title: 'Portfolio', description: 'd', dir: '/workspace/portfolio' });
    assert.deepEqual(published, [{ id: 'portfolio', title: 'Portfolio', description: 'd', dir: '/workspace/portfolio' }]);
    assert.match(textOf(result), /sites\/portfolio\//);
  });
});

test('a Node host at the origin answers the probe, so the thebird tools go to it over POST', async () => {
  const { calls, fetchStub } = nodeOrigin();
  const tools = toolsFor();
  await withFetch(fetchStub, async () => {
    assert.equal(JSON.parse(textOf(await tools.thebird_ports.execute('id', {}))).called, 'thebird_ports');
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
    assert.match(textOf(await tools.thebird_register.execute('id', { id: 'witness-app' })), /witness-app/);
    await tools.thebird_unregister.execute('id', { id: 'witness-app' });
  });
  assert.deepEqual(calls.map(({ method, body }) => ({ method, body })), [{ method: 'POST', body: { id: 'witness-app' } }, { method: 'DELETE', body: { id: 'witness-app' } }]);
});
