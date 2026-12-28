import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startProviderServer } from 'gm-lib/testing';
import { start } from '../web/vendor/freddie/host.js';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url, ...rest));

const { createShell } = await import('../web/bash-shell.js');
const { abortGate, createRun } = await import('../web/shell-wrap.js');
const { existsSync, mkdirSync, readFileSync: readShimFile, readdirSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });

const ITER = Number(process.env.STRESS_ITER ?? 10);
const DELAYS = [0, 0, 50, 200, 500, 900];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const filesOf = (tag) => new Set(readdirSync('/workspace').filter((name) => name.startsWith(`${tag}-`)));
const lateOf = (tag, atKill) => [...filesOf(tag)].filter((name) => !atKill.has(name));

const ticksOf = (tag) => (existsSync(`/workspace/${tag}-tick.txt`) ? readShimFile(`/workspace/${tag}-tick.txt`, 'utf8').length : 0);

const detached = (tag, job, count) => `${Array.from({ length: count }, (_, k) => `( sleep 1; echo X > /workspace/${tag}-j${job}-${k + 1}.txt ) &`).join('\n')}\nsleep 30`;

test('a job killed at any moment leaves none of its detached subshells able to write, across 2 jobs of 3 and 2 subshells', async () => {
  const shell = await createShell();
  const late = [];
  const reports = [];
  for (let i = 0; i < ITER; i++) {
    const tag = `audit${i}`;
    const jobs = [shell.spawn(detached(tag, 1, 3)), shell.spawn(detached(tag, 2, 2))];
    await wait(DELAYS[i % DELAYS.length]);
    const sent = jobs.map((job) => job.kill());
    const atKill = filesOf(tag);
    const results = await Promise.all(jobs.map((job) => job.done));
    reports.push(...sent.map((report, at) => ({ report, result: results[at] })));
    late.push({ tag, atKill });
  }
  await wait(1500);
  assert.deepEqual(late.flatMap(({ tag, atKill }) => lateOf(tag, atKill)), []);
  for (const { report, result } of reports) {
    assert.equal(report.killed, true);
    assert.equal(result.exitCode, 130);
    assert.match(result.output, /\[killed: (nothing was running|stopped \d+ running commands?); nothing this job started is still running\]\n$/);
  }
});

test('job.kill reports the commands it cancelled, settle confirms them, and a second kill or a kill after the job ended reports nothing new', async () => {
  const shell = await createShell();
  const job = shell.spawn('sleep 30');
  await wait(100);
  assert.deepEqual(job.kill(), { killed: true, children: 1 });
  assert.deepEqual(job.kill(), { killed: false, children: 1 });
  assert.deepEqual(await job.settle(), { settled: true, children: 1, unconfirmed: [] });
  assert.match((await job.done).output, /stopped 1 running command;/);
  const quick = shell.spawn('echo hi');
  await quick.done;
  assert.deepEqual(quick.kill(), { killed: false, children: 0 });
});

test('a command that does not stop is named as unconfirmed instead of reported as stopped', async () => {
  const abort = new AbortController();
  const run = createRun(abort.signal);
  const gate = abortGate(run)('stuck', () => new Promise(() => {}));
  const running = gate([], {});
  abort.abort();
  assert.equal(run.cancelled, 1);
  assert.equal((await running).exitCode, 124);
  assert.deepEqual(await run.settle(30), { settled: false, running: ['stuck'] });
  const calm = createRun(abort.signal);
  assert.deepEqual(await calm.settle(30), { settled: true, running: [] });
});

test('a node program started by a job loses its timers and intervals with the job, so it writes nothing after the kill', async () => {
  const shell = await createShell();
  const program = (tag) => `node -e "const fs = require('fs'); setTimeout(() => fs.writeFileSync('/workspace/${tag}-timer.txt', 'x'), 700); setInterval(() => fs.appendFileSync('/workspace/${tag}-tick.txt', 'x'), 40)"`;
  const killed = [];
  for (let i = 0; i < Math.max(3, ITER / 2); i++) {
    const tag = `nodekill${i}`;
    const job = shell.spawn(program(tag));
    await wait(150 + i * 20);
    job.kill();
    killed.push({ tag, timer: existsSync(`/workspace/${tag}-timer.txt`), ticks: ticksOf(tag) });
    await job.done;
  }
  await wait(1000);
  for (const { tag, timer, ticks } of killed) {
    assert.equal(existsSync(`/workspace/${tag}-timer.txt`), timer, `${tag} timer`);
    assert.equal(ticksOf(tag), ticks, `${tag} interval`);
  }
});

test('a cancelled call starts no background job after the cancel, whichever part of the line it was in', async () => {
  const shell = await createShell();
  const shapes = {
    'after-sleep': 'sleep 3; (sleep 1; echo X > /workspace/cancel-after.txt) & echo hi',
    'in-list': 'sleep 3; (sleep 1; echo X > /workspace/cancel-list.txt) & (sleep 1; echo X > /workspace/cancel-list2.txt) & sleep 30',
    'and-list': 'sleep 3 && (sleep 1; echo X > /workspace/cancel-and.txt) & wait',
  };
  for (const command of Object.values(shapes)) {
    const running = shell.run(command);
    await wait(250);
    await shell.cancel();
    assert.equal((await running).exitCode, 130, command);
  }
  const atCancel = readdirSync('/workspace').filter((name) => name.startsWith('cancel-'));
  await wait(1600);
  assert.deepEqual(readdirSync('/workspace').filter((name) => name.startsWith('cancel-')), atCancel);
  assert.deepEqual(atCancel, []);
  assert.equal((await shell.run('jobs')).output, '');
});

test('a cancelled call stops its remaining lines, even when the lines run one by one', async () => {
  const shell = await createShell();
  const running = shell.run('sleep 3\necho <(true)\necho X > /workspace/lines-late.txt\n(sleep 1; echo X > /workspace/lines-sub.txt) &\necho done');
  await wait(250);
  await shell.cancel();
  const result = await running;
  assert.equal(result.exitCode, 130);
  await wait(1400);
  assert.equal(existsSync('/workspace/lines-late.txt'), false);
  assert.equal(existsSync('/workspace/lines-sub.txt'), false);
  assert.doesNotMatch(result.output, /done/);
});

test('a call that follows a cancelled one is not affected by what the cancelled call left behind', async () => {
  const shell = await createShell();
  const first = shell.run('sleep 30');
  await wait(100);
  await shell.cancel();
  await first;
  assert.equal((await shell.run('echo X > /workspace/after-cancel.txt; cat /workspace/after-cancel.txt')).output, 'X\n');
});

const STOPPED_NOTE = /\[killed: stopped (\d+) running commands?; nothing this call started is still running\]\n$/;

test('a cancelled foreground call ends with the same killed note a killed job carries, counting its background subshells', async () => {
  const shell = await createShell();
  const shapes = [
    ['sleep 30', 1],
    ['(sleep 1; echo X > /workspace/note-sub.txt) &\nsleep 30', 2],
    ['sleep 30 &\nsleep 30 &\nsleep 30', 3],
  ];
  for (const [command, count] of shapes) {
    const running = shell.run(command);
    await wait(250);
    const started = Date.now();
    await shell.cancel();
    const result = await running;
    assert.ok(Date.now() - started < 1500, command);
    assert.equal(result.exitCode, 130, command);
    assert.match(result.output, /cancelled\n/, command);
    assert.equal(Number(STOPPED_NOTE.exec(result.output)?.[1]), count, `${command}: ${JSON.stringify(result.output)}`);
  }
  await wait(1300);
  assert.equal(existsSync('/workspace/note-sub.txt'), false);
});

test('a cancelled foreground call that had nothing running says so, and a call that ran to the end carries no note', async () => {
  const shell = await createShell();
  assert.doesNotMatch((await shell.run('echo hi')).output, /killed/);
  const running = shell.run('echo a\nsleep 0.1\necho b');
  await wait(20);
  await shell.cancel();
  assert.doesNotMatch((await running).output, /nothing this job/);
});

test('a foreground command that does not stop within the settle bound is named in the note, and the call still returns within that bound', async () => {
  const shell = await createShell();
  const exec = shell.engine.exec.bind(shell.engine);
  shell.engine.exec = (line, options) => {
    if (line.includes('stubborn')) options.run.track('stubborn', new Promise(() => {}));
    return exec(line, options);
  };
  const running = shell.run('echo stubborn; sleep 30');
  await wait(250);
  const started = Date.now();
  await shell.cancel();
  const result = await running;
  const took = Date.now() - started;
  assert.ok(took >= 1900 && took < 3500, `took ${took}ms`);
  assert.equal(result.exitCode, 130);
  assert.match(result.output, /\[killed: stubborn did not confirm it stopped within 2s and may still be running; check its files before trusting them\]\n$/);
  assert.doesNotMatch(result.output, /nothing this call started is still running/);
});

test('the next call after a cancelled one carries no stale note', async () => {
  const shell = await createShell();
  const first = shell.run('sleep 30');
  await wait(100);
  await shell.cancel();
  assert.match((await first).output, STOPPED_NOTE);
  assert.equal((await shell.run('echo X')).output, 'X\n');
});

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
const resultTexts = (turn) => turn.events.filter((event) => event.type === 'tool/result').map((event) => event.data.message.content.flatMap((block) => block.content).map((part) => part.text).join(''));

test('through the Freddie host, job_kill of two background jobs of detached subshells leaves nothing written after the kill', async () => {
  const rounds = Math.max(3, Math.floor(ITER / 2));
  const calls = [];
  for (let i = 0; i < rounds; i++) {
    const first = i * 2 + 1;
    calls.push([
      { name: 'bash', args: { command: detached(`host${i}`, 1, 3), description: 'detach one', run_in_background: true } },
      { name: 'bash', args: { command: detached(`host${i}`, 2, 2), description: 'detach two', run_in_background: true } },
    ]);
    if (i % 3 === 1) calls.push([{ name: 'bash', args: { command: 'sleep 0.2', description: 'let them run' } }]);
    calls.push([{ name: 'job_kill', args: { job_id: `bash-${first}` } }, { name: 'job_kill', args: { job_id: `bash-${first + 1}` } }]);
    calls.push([{ name: 'job_output', args: { job_id: `bash-${first}`, wait: true } }, { name: 'job_output', args: { job_id: `bash-${first + 1}`, wait: true } }]);
  }
  const stub = await startProviderServer((_request, index) => (index < calls.length ? { usage, tools: calls[index] } : { usage, text: 'done' }));
  const shell = await createShell();
  const jobs = new Map();
  const atKill = new Map();
  const reports = [];
  const roundOf = (id) => `host${Math.floor((id - 1) / 2)}`;
  const host = {
    fsOp: async () => ({}),
    bash: (command) => shell.run(command),
    cancelBash: () => shell.cancel(),
    bashStart: async (command) => {
      jobs.set(jobs.size + 1, shell.spawn(command));
      return jobs.size;
    },
    bashWait: async (id) => jobs.get(id).done,
    bashKill: async (id) => {
      const sent = jobs.get(id).kill();
      atKill.set(id, filesOf(roundOf(id)));
      const report = { ...sent, ...(await jobs.get(id).settle()) };
      reports.push(report);
      return report;
    },
  };
  const freddie = await start({ host, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });
  try {
    const texts = resultTexts(await freddie.prompt('go'));
    await wait(1500);
    const outputs = texts.filter((text) => /\[status: killed/.test(text));
    assert.equal(outputs.length, rounds * 2, texts.join('\n---\n'));
    for (const text of outputs) assert.match(text, /\[killed: (nothing was running|stopped \d+ running commands?); nothing this job started is still running\]/);
    assert.equal(reports.length, rounds * 2);
    for (const report of reports) assert.equal(report.settled, true);
    for (let i = 0; i < rounds; i++) {
      const known = new Set([...atKill].filter(([id]) => roundOf(id) === `host${i}`).flatMap(([, files]) => [...files]));
      assert.deepEqual(lateOf(`host${i}`, known), [], `round ${i}`);
    }
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});
