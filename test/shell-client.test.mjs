import { test } from 'node:test';
import assert from 'node:assert/strict';

const workers = [];

class FakeWorker {
  constructor(url) {
    this.url = url;
    this.terminated = false;
    this.mode = FakeWorker.next.shift() ?? 'healthy';
    this.posted = [];
    workers.push(this);
    queueMicrotask(() => this.send({ m: 'ready', a: [] }));
  }

  addEventListener() {}

  removeEventListener() {}

  send(data) {
    if (!this.terminated) this.onmessage?.({ data, ports: [] });
  }

  postMessage({ i, m, a }) {
    this.posted.push([m, ...(a ?? [])]);
    if (this.terminated || this.mode === 'wedged') return;
    if (m === 'hasServer') return queueMicrotask(() => this.send({ i, ok: true, r: false }));
    if (m === 'run' && this.mode === 'busy') return;
    if (m === 'run') return queueMicrotask(() => this.send({ i, ok: true, r: { ok: true, exitCode: 0, signal: null, output: '' } }));
    if (m === 'tool' && this.mode === 'healthy') return queueMicrotask(() => this.send({ i, ok: true, r: { ok: true, exitCode: 0, signal: null, output: 'done\n' } }));
    if (m === 'tool' && this.mode === 'slow') setTimeout(() => this.send({ i, ok: true, r: { ok: false, exitCode: 124, signal: null, output: 'stopped late\n' } }), 2600);
  }

  terminate() {
    this.terminated = true;
  }
}
FakeWorker.next = [];

globalThis.Worker = FakeWorker;
globalThis.window = { addEventListener() {}, removeEventListener() {}, postMessage() {} };
globalThis.location = { href: 'http://page/', search: '', origin: 'http://page' };

const { shellClient } = await import('../web/shell-client.js');

test('a tool command whose worker no longer answers is settled and the worker replaced once a cancel goes unheeded', { timeout: 10000 }, async () => {
  const client = shellClient({ url: 'http://page/web/shell-worker.js' });
  const first = workers.at(-1);
  await client.ready;
  first.mode = 'wedged';
  const running = client.tool('node -e "while (true) {}"');
  client.cancelTool();
  const result = await running;
  assert.equal(result.exitCode, 130);
  assert.match(result.output, /the shell was restarted/);
  assert.equal(first.terminated, true);
  const second = workers.at(-1);
  assert.notEqual(second, first);
  assert.deepEqual(await client.tool('echo after'), { ok: true, exitCode: 0, signal: null, output: 'done\n' });
  client.close();
});

test('a tool command that is still answering keeps its worker and returns its own late result', { timeout: 10000 }, async () => {
  FakeWorker.next = ['slow'];
  const client = shellClient({ url: 'http://page/web/shell-worker.js' });
  const worker = workers.at(-1);
  await client.ready;
  const running = client.tool('sleep 30');
  client.cancelTool();
  assert.deepEqual(await running, { ok: false, exitCode: 124, signal: null, output: 'stopped late\n' });
  assert.equal(worker.terminated, false);
  assert.equal(workers.at(-1), worker);
  client.close();
});

test('a first Ctrl+C keeps a shell that still answers, and a second one restarts it', { timeout: 10000 }, async () => {
  FakeWorker.next = ['busy'];
  const client = shellClient({ url: 'http://page/web/shell-worker.js' });
  const worker = workers.at(-1);
  await client.ready;
  const running = client.run('slow-to-stop');
  client.cancel();
  await new Promise((resolve) => setTimeout(resolve, 2000));
  assert.equal(worker.terminated, false);
  client.cancel();
  assert.equal((await running).exitCode, 130);
  assert.equal(worker.terminated, true);
  client.close();
});

test('a stopped tool command still replaces a wedged worker after a later command has finished', { timeout: 10000 }, async () => {
  const client = shellClient({ url: 'http://page/web/shell-worker.js' });
  const worker = workers.at(-1);
  await client.ready;
  const posted = () => new Promise((resolve) => setImmediate(resolve));
  worker.mode = 'busy';
  const stuck = client.tool('node spin.js', 'one');
  await posted();
  worker.mode = 'healthy';
  await client.tool('echo hi', 'two');
  worker.mode = 'wedged';
  client.cancelTool('one');
  assert.match((await stuck).output, /the shell was restarted/);
  assert.equal(worker.terminated, true);
  assert.deepEqual(worker.posted.filter(([m]) => m === 'tool'), [['tool', 'node spin.js', 'one'], ['tool', 'echo hi', 'two']]);
  client.close();
});
