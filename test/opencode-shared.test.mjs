import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createSharing } = await import('../web/opencode/shared.js');
const { remoteFetch, ORIGIN } = await import('../web/opencode/tui/remote-fetch.js');
const { serveFetch } = await import('../web/opencode/tui/serve.js');

const settle = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

const fakeServer = (name, log) => () => ({
  async run({ argv, signal, write, read }) {
    log.push(`${name} run ${argv.join(' ')}`);
    write(0, `${name} heard ${argv.join(' ')}\n`);
    if (argv[0] === 'read') write(0, `${name} read ${await read()}\n`);
    if (argv[0] === 'wait') await new Promise((resolve) => signal.addEventListener('abort', resolve));
    return signal.aborted ? 130 : 0;
  },
  connect(port) {
    log.push(`${name} connect`);
    const close = serveFetch(port, async (request) => {
      if (new URL(request.url).pathname === '/events') return new Response(new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode(`${name} event`)) }));
      return new Response(`${name} answered ${new URL(request.url).pathname}`);
    });
    return () => {
      log.push(`${name} disconnect`);
      close();
    };
  },
});

const invocation = (argv, over = {}) => {
  const output = [];
  return { output, argv, env: {}, cwd: '/workspace', tty: {}, cols: 80, raw: false, signal: new AbortController().signal, write: (stream, text) => output.push(text), read: async () => 'typed', ...over };
};

test('one tab runs opencode for the others and the next one takes over when it closes', async (t) => {
  const log = [];
  const name = `shared-${crypto.randomUUID()}`;
  const first = createSharing({ name, local: fakeServer('first', log) });
  const second = createSharing({ name, local: fakeServer('second', log) });
  t.after(() => {
    first.close();
    second.close();
  });
  const own = await first.link();
  const other = await second.link();

  const asked = invocation(['read', 'hi']);
  assert.equal(await other.run(asked), 0);
  assert.deepEqual(asked.output, ['first heard read hi\n', 'first read typed\n']);
  const direct = invocation(['own']);
  assert.equal(await own.run(direct), 0);
  assert.deepEqual(direct.output, ['first heard own\n']);

  const stop = new AbortController();
  const waiting = invocation(['wait'], { signal: stop.signal });
  const stopped = other.run(waiting);
  await settle();
  stop.abort();
  assert.equal(await stopped, 130);

  const channel = new MessageChannel();
  const disconnect = other.connect(channel.port1, invocation([]), () => {});
  const fetching = remoteFetch(channel.port2, () => assert.fail('left the page'));
  assert.equal(await (await fetching(`${ORIGIN}/session`)).text(), 'first answered /session');
  const events = (await fetching(`${ORIGIN}/events`)).body.getReader();
  assert.equal(new TextDecoder().decode((await events.read()).value), 'first event');
  const hanging = events.read();
  const running = invocation(['wait']);
  const orphaned = other.run(running);
  await settle();

  first.close();
  await assert.rejects(hanging, /this one runs it now/);
  assert.equal(await orphaned, 1);
  assert.match(running.output.at(-1), /run the command again/);
  assert.equal(await (await fetching(`${ORIGIN}/session`)).text(), 'second answered /session');
  const after = invocation(['after']);
  assert.equal(await (await second.link()).run(after), 0);
  assert.deepEqual(after.output, ['second heard after\n']);
  disconnect();
  channel.port2.close();
  assert.ok(log.includes('second disconnect'));
});
