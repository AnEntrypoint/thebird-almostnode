import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGm, createNodeHost, defineTool } from '../sdk/gm/index.js';
import { startStubOpenAi } from './support/stub-openai.mjs';

const withGm = async (respond, options, run) => {
  const root = mkdtempSync(join(tmpdir(), 'gm-sdk-'));
  const stub = await startStubOpenAi({ respond });
  const gm = await createGm({ host: createNodeHost({ root }), provider: { apiKey: 'k', model: 'stub', baseUrl: `http://127.0.0.1:${stub.port}/v1` }, ...options });
  try {
    return await run({ gm, root, stub });
  } finally {
    gm.close();
    await stub.close();
    rmSync(root, { recursive: true, force: true });
  }
};

test('a turn calls a tool, the file lands on disk, and stream yields the events in order', async () => {
  const respond = (_, count) => (count === 1 ? { toolCalls: [{ name: 'write_file', args: { path: 'out.txt', content: 'from gm\n' } }] } : { text: 'done' });
  await withGm(respond, {}, async ({ gm, root }) => {
    const seen = [];
    for await (const event of gm.stream('write it')) seen.push(event.type);
    assert.ok(seen.indexOf('tool_start') < seen.indexOf('tool_end') && seen.at(-1) === 'turn_end');
    assert.equal(readFileSync(join(root, 'out.txt'), 'utf8'), 'from gm\n');
  });
});

test('run returns the final text and the session is saved under /workspace/.gm/sessions', async () => {
  await withGm(() => ({ text: 'hello there' }), {}, async ({ gm, root }) => {
    assert.equal(await gm.run('hi'), 'hello there');
    assert.match(readFileSync(join(root, '.gm', 'sessions', `${gm.id}.json`), 'utf8'), /hello there/);
  });
});

test('a defineTool tool is offered to the model and runs through the engine', async () => {
  const echo = defineTool('echo_upper', 'Upper-case a string.', { text: { type: 'string' } }, ['text'], async ({ text }) => text.toUpperCase());
  const respond = (_, count) => (count === 1 ? { toolCalls: [{ name: 'echo_upper', args: { text: 'abc' } }] } : { text: 'ok' });
  await withGm(respond, { extraTools: [echo] }, async ({ gm, stub }) => {
    await gm.run('go');
    assert.ok(stub.requests[0].tools.includes('echo_upper'));
    assert.match(stub.requests[1].messages.map((message) => message.text).join('\n'), /ABC/);
  });
});

test('a custom subagent profile is offered through the Agent tool description', async () => {
  const profiles = { reviewer: { name: 'reviewer', description: 'Reviews a diff.', prompt: 'Review it.', tools: null, hostVerbs: null } };
  await withGm(() => ({ text: 'ok' }), { profiles }, async ({ gm }) => {
    const agent = gm.session.tools().find((tool) => tool.name === 'Agent');
    assert.match(typeof agent.description === 'function' ? agent.description() : agent.description, /reviewer: Reviews a diff/);
  });
});

test('run_code host verbs read, write, copy and remove through the host', async () => {
  const body = "await gm.fs_write({ path: '/workspace/v.txt', base64: btoa('verb') }); await gm.fs_copy({ from: '/workspace/v.txt', to: '/workspace/w.txt' }); const read = await gm.fs_read({ path: '/workspace/w.txt' }); await gm.fs_remove({ path: '/workspace/v.txt' }); const gone = await gm.fs_exists({ path: '/workspace/v.txt' }); const bad = await gm.fs_rename({ from: 1, to: 'x' }); return JSON.stringify([atob(read.base64), gone.exists, bad.code]);";
  const respond = (_, count) => (count === 1 ? { toolCalls: [{ name: 'run_code', args: { body } }] } : { text: 'ok' });
  await withGm(respond, {}, async ({ gm, stub }) => {
    await gm.run('go');
    assert.match(stub.requests[1].messages.map((message) => message.text).join('\n'), /\[\\"verb\\",false,\\"EINVAL\\"\]|\["verb",false,"EINVAL"\]/);
  });
});
