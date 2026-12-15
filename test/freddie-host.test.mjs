import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, join } from 'node:path';
import { createFsOps } from 'gm-lib';
import { requestView, startProviderServer } from 'gm-lib/testing';
import { start } from '../web/vendor/freddie/host.js';

const rooted = (root) => {
  const run = createFsOps(fs, { root, path: posix });
  const local = (path) => (path === undefined ? path : path.replace(/^\/workspace/, root));
  return (payload) => run({ ...payload, path: local(payload.path), from: local(payload.from), to: local(payload.to) });
};

test('the page host runs a Freddie turn that writes a file through the thebird file system and shell providers', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-host-'));
  const stub = await startProviderServer((_request, index) => {
    const usage = { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 };
    if (index === 0) return { usage, tools: [{ name: 'write', args: { file_path: 'hello.txt', content: 'FREDDIE' } }] };
    if (index === 1) return { usage, tools: [{ name: 'bash', args: { command: 'cat hello.txt', description: 'read it back' } }] };
    return { usage, text: 'done' };
  });
  const commands = [];
  const host = {
    fsOp: rooted(root),
    bash: async (command) => {
      commands.push(command);
      return { ok: true, exitCode: 0, output: readFileSync(join(root, 'hello.txt'), 'utf8') };
    },
  };
  const freddie = await start({ host, gm: () => ({ apiKey: 'stub-key', model: 'stub', provider: 'stub', baseUrl: stub.url }) });
  try {
    const turn = await freddie.prompt('write hello.txt');
    assert.equal(turn.answer.includes('done'), true);
    assert.deepEqual(turn.reason, { kind: 'completed' });
    assert.equal(readFileSync(join(root, 'hello.txt'), 'utf8'), 'FREDDIE');
    assert.equal(commands.length, 1);
    assert.match(commands[0], /cat hello\.txt/);
    assert.equal(requestView(stub.requests[0]).authorization, 'Bearer stub-key');
    assert.ok(requestView(stub.requests[0]).tools.includes('write'));
    assert.ok(requestView(stub.requests[0]).tools.includes('bash'));
    const results = turn.events.filter((event) => event.type === 'tool/result');
    assert.equal(results.length, 2);
    assert.ok(results.every((event) => event.data.message.content[0].isError === false));
  } finally {
    await freddie.dispose();
    await stub.close();
  }
});

test('a saved session that recorded the earlier provider name "page" resolves to the gm route and its live key', async () => {
  const root = mkdtempSync(join(tmpdir(), 'freddie-host-'));
  const host = { fsOp: rooted(root), bash: async () => ({ ok: true, exitCode: 0, output: '' }) };
  const freddie = await start({ host, gm: () => ({ apiKey: 'live-key', model: 'm', provider: 'stub', baseUrl: 'http://stub.invalid' }) });
  try {
    const { routes } = freddie.ctx.get('agentEngine');
    assert.equal(routes.route('page').name, 'gm');
    assert.equal(routes.route('page').baseUrl, routes.route('gm').baseUrl);
    assert.equal(await routes.apiKeyFor('page'), 'live-key');
    assert.equal(routes.route('nope'), undefined);
  } finally {
    await freddie.dispose();
  }
});
