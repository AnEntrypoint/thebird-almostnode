import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startProviderServer } from 'gm-lib/testing';
import { readFileSync } from 'node:fs';
import { start } from '../web/vendor/freddie/host.js';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url, ...rest));

const { createShell } = await import('../web/bash-shell.js');
const { existsSync, mkdirSync, statSync } = await import('../web/shims/fs.js');
const { ThebirdTools } = await import('../web/freddie/plugins-tools.js');
const { SHELL_FACTS, STATE_NOTE } = await import('../web/freddie/shell-facts.js');

mkdirSync('/workspace/sub', { recursive: true });

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };

const scripted = (calls) => startProviderServer((_request, index) => (index < calls.length ? { usage, tools: [calls[index]] } : { usage, text: 'done' }));

const bootWith = async (stub, host) => start({ host: { fsOp: async () => ({}), ...host }, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });

const resultTexts = (turn) => turn.events.filter((event) => event.type === 'tool/result').map((event) => event.data.message.content.flatMap((block) => block.content).map((part) => part.text).join(''));

test('timeoutMs on a bash call cancels the page shell and reports the timeout instead of waiting for the command', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'sleep 30', description: 'sleep', timeoutMs: 200 } }]);
  let cancelled = 0;
  let release;
  const host = {
    bash: () => new Promise((resolve) => {
      release = () => resolve({ ok: false, exitCode: 130, output: 'cancelled\n' });
    }),
    cancelBash: () => {
      cancelled += 1;
      release();
    },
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
  const freddie = await bootWith(stub, { bash: async () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, exitCode: 0, output: 'ok\n' }), 300)), cancelBash: () => assert.fail('cancelled') });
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
  let release;
  const host = {
    bash: () => new Promise((resolve) => {
      release = () => resolve({ ok: false, exitCode: 130, output: 'BEFORE\ncancelled\n' });
    }),
    cancelBash: () => release(),
  };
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

const shellHost = async () => {
  const shell = await createShell();
  const jobs = new Map();
  return {
    bash: (command) => shell.run(command),
    cancelBash: () => shell.cancel(),
    bashStart: async (command) => {
      jobs.set(jobs.size + 1, shell.spawn(command));
      return jobs.size;
    },
    bashWait: async (id) => jobs.get(id).done,
    bashKill: async (id) => {
      const sent = jobs.get(id).kill();
      return { ...sent, ...(await jobs.get(id).settle()) };
    },
  };
};

test('on the page shell variables carry over between bash calls and the working directory resets to the workdir', async () => {
  const stub = await scripted([
    { name: 'bash', args: { command: 'export FOO=1; PLAIN=2; cd /workspace/sub; pwd', description: 'set' } },
    { name: 'bash', args: { command: 'echo "FOO=$FOO PLAIN=$PLAIN"; pwd', description: 'read' } },
  ]);
  const freddie = await bootWith(stub, await shellHost());
  try {
    assert.deepEqual(resultTexts(await freddie.prompt('go')), ['/workspace/sub\n', 'FOO=1 PLAIN=2\n/workspace\n']);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('job_kill on a background bash job stops its detached subshell, which never writes its file', async () => {
  const stub = await scripted([
    { name: 'bash', args: { command: '(sleep 2; echo SUBSURVIVED >sub4.txt) &\nsleep 60', description: 'detach', run_in_background: true } },
    { name: 'job_kill', args: { job_id: 'bash-1' } },
    { name: 'job_output', args: { job_id: 'bash-1', wait: true } },
  ]);
  const freddie = await bootWith(stub, await shellHost());
  try {
    const texts = resultTexts(await freddie.prompt('go'));
    assert.match(texts[2], /\[status: killed/);
    assert.match(texts[2], /\[killed: stopped 1 running command; nothing this job started is still running\]/);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    assert.equal(existsSync('/workspace/sub4.txt'), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a timed-out bash call stops the background subshell it started', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: '(sleep 2; echo SUBSURVIVED >timed.txt) &\nsleep 60', description: 'detach', timeoutMs: 400 } }]);
  const freddie = await bootWith(stub, await shellHost());
  try {
    assert.match(resultTexts(await freddie.prompt('go'))[0], /\[timed out after 400ms\]/);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    assert.equal(existsSync('/workspace/timed.txt'), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a timed-out foreground call ends with the killed note that counts the background subshells it started, with exit 124 and without waiting for them', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: '(sleep 2; echo SUBSURVIVED >timednote.txt) &\nsleep 60', description: 'detach', timeoutMs: 400 } }]);
  const freddie = await bootWith(stub, await shellHost());
  try {
    const started = Date.now();
    const [text] = resultTexts(await freddie.prompt('go'));
    assert.ok(Date.now() - started < 3000, `took ${Date.now() - started}ms`);
    assert.match(text, /\[timed out after 400ms\]/);
    assert.match(text, /\[exit code: 124\]/);
    assert.match(text, /cancelled\n/);
    assert.match(text, /\[killed: stopped 2 running commands; nothing this call started is still running\]/);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    assert.equal(existsSync('/workspace/timednote.txt'), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a foreground call interrupted through the abort signal ends with the same killed note and exit 130 from the shell', async () => {
  const shell = await createShell();
  const running = shell.run('sleep 60');
  setTimeout(() => shell.cancel(), 200);
  const result = await running;
  assert.equal(result.exitCode, 130);
  assert.match(result.output, /cancelled\n\[killed: stopped 1 running command; nothing this call started is still running\]\n$/);
});

test('ThebirdTools tells the model this host\'s shell semantics in the thebird:shell prompt section', () => {
  const sections = [];
  new ThebirdTools({ tools: { register: () => {} }, thebirdHost: { tools: [] }, systemPrompt: { section: (section) => sections.push(section) } });
  assert.equal(sections.length, 1);
  assert.equal(sections[0].name, 'thebird:shell');
  assert.equal(sections[0].text(), SHELL_FACTS);
  assert.match(SHELL_FACTS, /their output ends with a `\[killed: \.\.\.\]` line/);
  assert.doesNotMatch(SHELL_FACTS, /carry over|`cd`|variables/);
});

test('ThebirdShell supplies the provider state note the bash tool description carries, and the prompt section does not repeat it', () => {
  assert.equal(STATE_NOTE, 'Shell variables and exported env persist across calls for the life of the page load (a reload clears them); cwd resets to the session directory on every call: cd within a call or pass workdir. Functions, aliases and shell options last one call.');
  assert.doesNotMatch(SHELL_FACTS, /persist|resets|Functions/);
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

test('a bash call whose workdir does not exist fails without running the command', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'echo RAN > workdirran.txt', workdir: '/workspace/no-such-dir', description: 'bad workdir' } }]);
  const host = { ...await shellHost(), fsOp: async ({ path }) => { const info = statSync(path, { throwIfNoEntry: false }); return info ? { exists: true, type: info.isDirectory() ? 'directory' : 'file', size: 0, mtimeMs: 0 } : { exists: false }; } };
  const freddie = await bootWith(stub, host);
  try {
    const [text] = resultTexts(await freddie.prompt('go'));
    assert.match(text, /workdir \/workspace\/no-such-dir: no such directory/);
    assert.equal(existsSync('/workspace/workdirran.txt'), false);
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a bash result cut to its tail without a saved copy says so and starts on a whole line', async () => {
  const stub = await scripted([{ name: 'bash', args: { command: 'seq 1 40000', description: 'long output' } }]);
  const freddie = await bootWith(stub, await shellHost());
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
