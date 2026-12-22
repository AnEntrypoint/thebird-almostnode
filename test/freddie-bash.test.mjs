import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startProviderServer } from 'gm-lib/testing';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNodeHost } from 'gm-lib/node';
import { start } from '../web/vendor/freddie/host.js';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url))) : realFetch(url, ...rest));

const { ThebirdTools } = await import('../web/freddie/plugins-tools.js');
const { SHELL_FACTS, STATE_NOTE } = await import('../web/freddie/shell-facts.js');

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };

const scripted = (calls) => startProviderServer((_request, index) => (index < calls.length ? { usage, tools: [calls[index]] } : { usage, text: 'done' }));

const bootWith = async (stub, host) => start({ host: { fsOp: async () => ({}), ...host }, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });

const resultTexts = (turn) => turn.events.filter((event) => event.type === 'tool/result').map((event) => event.data.message.content.flatMap((block) => block.content).map((part) => part.text).join(''));

test('timeoutMs on a bash call cancels the page shell and reports the timeout instead of waiting for the command', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'sleep 30', description: 'sleep', timeoutMs: 200 } }]);
  let cancelled = 0;
  const host = {
    bash: (_command, { signal }) => new Promise((resolve) => signal.addEventListener('abort', () => {
      cancelled += 1;
      resolve({ exitCode: 143, output: '' });
    })),
  };
  const freddie = await bootWith(stub, host);
  try {
    const started = Date.now();
    const turn = await freddie.prompt('go');
    assert.ok(Date.now() - started < 5000);
    assert.equal(cancelled, 1);
    const [text] = resultTexts(turn);
    assert.match(text, /\[timed out after 200ms\]/);
    assert.match(text, /\[exit code: 124\]/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a bash call without timeoutMs is never cut short', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'echo ok', description: 'echo' } }]);
  const freddie = await bootWith(stub, { bash: (_command, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')));
    setTimeout(() => resolve({ exitCode: 0, output: 'ok\n' }), 300);
  }) });
  try {
    assert.deepEqual(resultTexts(await freddie.prompt('go')), ['ok\n']);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('run_in_background starts a job on the host, job_output collects it and job_kill stops another', async () => {
  const stub = await scripted([
    { name: 'bash', args: { command: 'echo bg', description: 'quick', run_in_background: true } },
    { name: 'bash', args: { command: 'sleep 30', description: 'slow', run_in_background: true } },
    { name: 'job_output', args: { job_id: 'bash-1', wait: true } },
    { name: 'job_kill', args: { job_id: 'bash-2' } },
    { name: 'job_output', args: { job_id: 'bash-2', wait: true } },
  ]);
  const started = [];
  const waiting = new Map();
  const killed = [];
  const host = {
    bash: async () => assert.fail('foreground'),
    bashStart: async (command) => {
      started.push(command);
      return started.length;
    },
    bashWait: (id) => new Promise((resolve) => {
      if (id === 1) resolve({ exitCode: 0, output: 'bg\n' });
      else waiting.set(id, resolve);
    }),
    bashKill: (id) => {
      killed.push(id);
      waiting.get(id)({ exitCode: 130, output: 'cancelled\n' });
    },
  };
  const freddie = await bootWith(stub, host);
  try {
    const texts = resultTexts(await freddie.prompt('go'));
    assert.deepEqual(texts.slice(0, 2), ['started background job bash-1', 'started background job bash-2']);
    assert.match(started[0], /echo bg$/);
    assert.match(texts[2], /^bg\n\[status: completed, exit code: 0\]$/);
    assert.match(texts[3], /requested cancellation of job bash-2/);
    assert.deepEqual(killed, [2]);
    assert.match(texts[4], /\[status: killed/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a host without a background shell refuses run_in_background with a message that names the missing method', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'echo bg', description: 'quick', run_in_background: true } }]);
  const freddie = await bootWith(stub, { bash: async () => ({ ok: true, exitCode: 0, output: '' }) });
  try {
    assert.match(resultTexts(await freddie.prompt('go'))[0], /no background shell \(it supplies no bashStart\)/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a timed-out bash call keeps the output the shell produced before it was cancelled', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'echo BEFORE; sleep 30', description: 'sleep', timeoutMs: 200 } }]);
  const host = { bash: (_command, { signal }) => new Promise((resolve) => signal.addEventListener('abort', () => resolve({ exitCode: 143, output: 'BEFORE\n' }))) };
  const freddie = await bootWith(stub, host);
  try {
    const turn = await freddie.prompt('go');
    const [text] = resultTexts(turn);
    assert.match(text, /BEFORE/);
    assert.match(text, /\[timed out after 200ms\]/);
    assert.match(text, /\[exit code: 124\]/);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

const shellHost = (t) => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-bash-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'sub'));
  const machine = createNodeHost({ root });
  const jobs = new Map();
  const host = {
    fsOp: (request) => machine.fsOp({ ...request, path: request.path.replace(/^\/workspace(?=\/|$)/, root) }),
    bash: machine.bash,
    bashStart: async (command) => {
      const stop = new AbortController();
      jobs.set(jobs.size + 1, { stop, done: machine.bash(command, { signal: stop.signal }) });
      return jobs.size;
    },
    bashWait: (id) => jobs.get(id).done,
    bashKill: (id) => {
      jobs.get(id).stop.abort();
      return jobs.get(id).done;
    },
  };
  return { root, host };
};

test('each bash call is a fresh shell in its workdir: neither variables nor the working directory carry over', async (t) => {
  const { root, host } = shellHost(t);
  const stub = await scripted([
    { name: 'bash', args: { command: 'export FOO=1; cd sub; pwd', workdir: root, description: 'set' } },
    { name: 'bash', args: { command: 'echo "FOO=$FOO"; pwd', workdir: root, description: 'read' } },
  ]);
  const freddie = await bootWith(stub, host);
  try {
    assert.deepEqual(resultTexts(await freddie.prompt('go')), [`${root}/sub\n`, `FOO=\n${root}\n`]);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('job_kill on a background bash job stops its detached subshell, which never writes its file', async (t) => {
  const { root, host } = shellHost(t);
  const stub = await scripted([
    { name: 'bash', args: { command: '(sleep 2; echo SUBSURVIVED >sub4.txt) &\nsleep 60', workdir: root, description: 'detach', run_in_background: true } },
    { name: 'job_kill', args: { job_id: 'bash-1' } },
    { name: 'job_output', args: { job_id: 'bash-1', wait: true } },
  ]);
  const freddie = await bootWith(stub, host);
  try {
    const texts = resultTexts(await freddie.prompt('go'));
    assert.match(texts[2], /\[status: killed/);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    assert.equal(existsSync(join(root, 'sub4.txt')), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a timed-out bash call stops the background subshell it started', async (t) => {
  const { root, host } = shellHost(t);
  const stub = await scripted([{ name: 'bash', args: { command: '(sleep 2; echo SUBSURVIVED >timed.txt) &\nsleep 60', workdir: root, description: 'detach', timeoutMs: 400 } }]);
  const freddie = await bootWith(stub, host);
  try {
    assert.match(resultTexts(await freddie.prompt('go'))[0], /\[timed out after 400ms\]/);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    assert.equal(existsSync(join(root, 'timed.txt')), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('ThebirdTools tells the model about the machine in the thebird:shell prompt section, and the bash tool about its state', () => {
  const sections = [];
  new ThebirdTools({ tools: { register: () => {} }, thebirdHost: { tools: [] }, systemPrompt: { section: (section) => sections.push(section) } });
  assert.equal(sections.length, 1);
  assert.equal(sections[0].name, 'thebird:shell');
  assert.equal(sections[0].text(), SHELL_FACTS);
  assert.match(SHELL_FACTS, /__thebird\/port\/<port>\//);
  assert.match(STATE_NOTE, /fresh bash/);
});

test('the bash tool definition the model receives carries the provider state note', async () => {
  const requests = [];
  const stub = await startProviderServer((request) => {
    requests.push(request);
    return { usage, text: 'done' };
  });
  const freddie = await bootWith(stub, {});
  try {
    await freddie.prompt('go');
  } finally {
    await freddie.dispose();
    await stub.close();
  }
  const tools = requests.flatMap((request) => request.tools ?? []);
  const bash = tools.map((tool) => tool.function ?? tool).find((tool) => tool.name === 'bash');
  assert.ok(bash, JSON.stringify(requests[0]).slice(0, 300));
  assert.ok(bash.description.includes(STATE_NOTE), bash.description);
  assert.doesNotMatch(bash.description, /depends on the host/);
});

test('a bash call whose workdir does not exist fails without running the command', async (t) => {
  const { root, host } = shellHost(t);
  const stub = await scripted([{ name: 'bash', args: { command: 'echo RAN > workdirran.txt', workdir: '/workspace/no-such-dir', description: 'bad workdir' } }]);
  const freddie = await bootWith(stub, host);
  try {
    const [text] = resultTexts(await freddie.prompt('go'));
    assert.match(text, /workdir \/workspace\/no-such-dir: no such directory/);
    assert.equal(existsSync(join(root, 'workdirran.txt')), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a bash result cut to its tail without a saved copy says so and starts on a whole line', async (t) => {
  const { root, host } = shellHost(t);
  const stub = await scripted([{ name: 'bash', args: { command: 'seq 1 40000', workdir: root, description: 'long output' } }]);
  const freddie = await bootWith(stub, host);
  try {
    const [text] = resultTexts(await freddie.prompt('go'));
    assert.match(text, /^\[earlier (?:output|stdout) was cut and is not saved; only (?:the|its) tail is shown/);
    assert.doesNotMatch(text, /\(unavailable\)/);
    const lines = text.split('\n').slice(1).filter((line) => /^\d+$/.test(line));
    assert.equal(lines.at(-1), '40000');
    assert.ok(Number(lines[0]) > 1 && Number(lines[0]) < 40000);
    assert.equal(lines.every((line, at) => at === 0 || Number(line) === Number(lines[at - 1]) + 1), true);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});
