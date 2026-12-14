import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startProviderServer } from 'gm-lib/testing';
import { start } from '../web/vendor/freddie/host.js';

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
