import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { startProviderServer } from 'gm-lib/testing';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url, ...rest));

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync } = await import('../web/shims/fs.js');
const { createCraftLoader } = await import('../web/craft-loader.js');
const { createGmHost } = await import('../web/gm-host.js');
const { freddieTool } = await import('../web/freddie/plugins-tools.js');
const { start } = await import('../web/vendor/freddie/host.js');

mkdirSync('/workspace', { recursive: true });

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };

const settles = (work, ms = 4000) => {
  let timer;
  return Promise.race([work, new Promise((resolve) => { timer = setTimeout(resolve, ms, 'still running'); })]).finally(() => clearTimeout(timer));
};

const until = async (ready) => {
  while (!ready()) await delay(20);
};

const chats = (commands) => startProviderServer((body) => {
  if (body.messages.some((message) => message.role === 'tool')) return { usage, text: 'done' };
  const asked = JSON.stringify(body.messages);
  const chat = Object.keys(commands).find((word) => asked.includes(word));
  return { usage, tools: [{ name: 'bash', args: { command: commands[chat], description: 'run' } }] };
});

const boot = (stub, host) => start({ host: { fsOp: async () => ({}), ...host }, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });

const resultText = (turn) => turn.events.filter((event) => event.type === 'tool/result').flatMap((event) => event.data.message.content).flatMap((block) => block.content).map((part) => part.text).join('');

const stopFirstChat = (freddie) => freddie.ctx.get('agents').roots()[0].cancel({ kind: 'user' });

test('Stop reaches a command that started while an earlier one was still running', async () => {
  const shell = await createShell();
  const first = shell.run('sleep 0.2');
  const second = shell.run('sleep 8');
  await first;
  await shell.cancel();
  assert.equal((await settles(second)).exitCode, 130);
});

test('stopping one call by its key stops its background jobs and leaves the other calls and theirs running', async () => {
  const shell = await createShell();
  const mine = shell.run('sleep 8 &\nsleep 8', { key: 'mine' });
  const theirs = shell.run('(sleep 1; echo theirs) &\nwait', { key: 'theirs' });
  await delay(300);
  await shell.cancel('mine');
  const stopped = await settles(mine);
  assert.equal(stopped.exitCode, 130);
  assert.match(stopped.output, /\[killed: stopped 2 running commands; nothing this call started is still running\]/);
  const other = await theirs;
  assert.equal(other.exitCode, 0);
  assert.match(other.output, /^theirs$/m);
  assert.doesNotMatch(other.output, /cancelled|killed/);
});

test('an unfinished heredoc or quote in one tool call does not swallow the commands of later calls', async () => {
  const shell = await createShell();
  for (const unfinished of ['cat <<EOF', 'echo "open']) {
    await shell.run(unfinished);
    assert.equal((await shell.run('echo after')).output, 'after\n', unfinished);
  }
});

test('the page host sends a call key with its command and with its cancel', () => {
  const sent = [];
  const client = { serve() {}, tool: (...args) => sent.push(['tool', ...args]), cancelTool: (...args) => sent.push(['cancelTool', ...args]) };
  const host = createGmHost({ client });
  host.bash('echo hi', { key: 'one' });
  host.cancelBash('one');
  assert.deepEqual(sent, [['tool', 'echo hi', 'one'], ['cancelTool', 'one']]);
});

test('Stop in one chat leaves the command another chat is running alone', { timeout: 30000 }, async () => {
  const shell = await createShell();
  let started = 0;
  const stub = await chats({ CHATONE: 'sleep 8; echo one', CHATTWO: 'sleep 1.5; echo two' });
  const freddie = await boot(stub, {
    bash: (command, { key } = {}) => {
      started += 1;
      return shell.run(command, { key });
    },
    cancelBash: (key) => shell.cancel(key),
  });
  try {
    const one = freddie.prompt('CHATONE');
    await until(() => started === 1);
    const two = freddie.prompt('CHATTWO');
    await until(() => started === 2);
    stopFirstChat(freddie);
    assert.notEqual(await settles(one), 'still running');
    assert.equal(resultText(await two), 'two\n');
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('Stop ends a bash call even when the shell never answers the cancel', { timeout: 30000 }, async () => {
  let asked = 0;
  const stub = await chats({ CHATONE: 'anything' });
  const freddie = await boot(stub, {
    bash: () => {
      asked += 1;
      return new Promise(() => {});
    },
    cancelBash: () => {},
  });
  try {
    const one = freddie.prompt('CHATONE');
    await until(() => asked === 1);
    stopFirstChat(freddie);
    assert.notEqual(await settles(one, 6000), 'still running');
  } finally {
    await settles(freddie.dispose());
    await stub.close();
  }
});

test('Stop ends a thebird tool that does not watch the signal, here thebird_craft wait', { timeout: 30000 }, async () => {
  const loader = createCraftLoader({ fetchFn: () => new Promise(() => {}), storage: null, base: 'http://site.test/thebird/', events: { emit() {} } });
  const stop = new AbortController();
  const waiting = freddieTool(loader.tool(), {}).execute({ action: 'wait', app: 'gridcraft', seconds: 8 }, { signal: stop.signal, id: 'call' });
  stop.abort();
  await assert.rejects(settles(waiting, 6000), /thebird_craft: stopped before it finished/);
});
