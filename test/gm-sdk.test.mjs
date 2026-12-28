import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGm, createNodeHost, defineTool } from '../sdk/gm/index.js';
import { requestView, startProviderServer } from 'gm-lib/testing';

const withGm = async (respond, options, run) => {
  const root = mkdtempSync(join(tmpdir(), 'gm-sdk-'));
  const stub = await startProviderServer(respond);
  const gm = await createGm({ host: createNodeHost({ root }), provider: { apiKey: 'k', model: 'stub', baseUrl: stub.url }, ...options });
  try {
    return await run({ gm, root, stub });
  } finally {
    gm.close();
    await stub.close();
    rmSync(root, { recursive: true, force: true });
  }
};

test('a turn calls a tool, the file lands on disk, and stream yields the events in order', async () => {
  const respond = (_, index) => (index === 0 ? { tools: [{ name: 'write_file', args: { path: 'out.txt', content: 'from gm\n' } }] } : { text: 'done' });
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
  const respond = (_, index) => (index === 0 ? { tools: [{ name: 'echo_upper', args: { text: 'abc' } }] } : { text: 'ok' });
  await withGm(respond, { extraTools: [echo] }, async ({ gm, stub }) => {
    await gm.run('go');
    assert.ok(requestView(stub.requests[0]).tools.includes('echo_upper'));
    assert.match(requestView(stub.requests[1]).messages.map((message) => message.text).join('\n'), /ABC/);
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
  const body = "await fs_write({ path: '/workspace/v.txt', base64: btoa('verb') }); await fs_copy({ from: '/workspace/v.txt', to: '/workspace/w.txt' }); const read = await fs_read({ path: '/workspace/w.txt' }); await fs_remove({ path: '/workspace/v.txt' }); const gone = await fs_exists({ path: '/workspace/v.txt' }); const bad = await fs_rename({ from: 1, to: 'x' }); return JSON.stringify([atob(read.base64), gone.exists, bad, typeof gm]);";
  const respond = (_, index) => (index === 0 ? { tools: [{ name: 'run_code', args: { body } }] } : { text: 'ok' });
  await withGm(respond, {}, async ({ gm, stub }) => {
    await gm.run('go');
    const reply = requestView(stub.requests[1]).messages.map((message) => message.text).join('\n');
    assert.match(reply, /verb/);
    assert.match(reply, /EINVAL/);
    assert.match(reply, /must be a string/);
    assert.match(reply, /undefined/);
  });
});

const writeThenDone = (path, content) => (_, index) => (index === 0 ? { tools: [{ name: 'write_file', args: { path, content } }] } : { text: 'done' });

test('ask mode denies a write when nobody can answer, and yolo allows it', async () => {
  await withGm(writeThenDone('no.txt', 'x'), { permissionMode: 'ask' }, async ({ gm, root, stub }) => {
    await gm.run('write');
    assert.match(requestView(stub.requests[1]).messages.map((message) => message.text).join('\n'), /permission denied/);
    assert.throws(() => readFileSync(join(root, 'no.txt')));
  });
  await withGm(writeThenDone('yes.txt', 'x'), {}, async ({ gm, root }) => {
    await gm.run('write');
    assert.equal(readFileSync(join(root, 'yes.txt'), 'utf8'), 'x');
  });
});

test('ask mode asks the host, and answering a allows the tool from then on', async () => {
  const asked = [];
  const ask = async (question) => (asked.push(question), 'a');
  const root = mkdtempSync(join(tmpdir(), 'gm-sdk-'));
  const stub = await startProviderServer(writeThenDone('ok.txt', 'y'));
  const gm = await createGm({ host: createNodeHost({ root, ask }), interactive: true, permissionMode: 'ask', provider: { apiKey: 'k', model: 'stub', baseUrl: stub.url } });
  await gm.run('write');
  assert.equal(readFileSync(join(root, 'ok.txt'), 'utf8'), 'y');
  assert.match(asked[0], /Allow write_file ok\.txt\?/);
  assert.ok(gm.session.permissions.allow.has('write_file'));
  gm.close();
  await stub.close();
  rmSync(root, { recursive: true, force: true });
});

test('undo restores the previous file text and removes a file the turn created', async () => {
  await withGm(writeThenDone('u.txt', 'new\n'), {}, async ({ gm, root }) => {
    await gm.run('make it');
    assert.match(await gm.session.undo.diff(), /\+new/);
    assert.deepEqual(await gm.session.undoFiles(), ['u.txt']);
    assert.throws(() => readFileSync(join(root, 'u.txt')));
  });
});

test('rewind drops the last turn from the context and undoes its files', async () => {
  const respond = (_, index) => (index === 0 ? { tools: [{ name: 'write_file', args: { path: 'r.txt', content: 'z' } }] } : index === 1 ? { tools: [{ name: 'Bash', args: { command: 'true' } }] } : { text: 'done' });
  await withGm(respond, {}, async ({ gm, root }) => {
    await gm.run('one');
    const result = await gm.session.rewind(1);
    assert.equal(result.turns, 1);
    assert.equal(gm.messages.length, 0);
    assert.throws(() => readFileSync(join(root, 'r.txt')));
  });
});

test('plan mode offers read-only tools only', async () => {
  await withGm(() => ({ text: 'a plan' }), {}, async ({ gm, stub }) => {
    gm.session.setPlan(true);
    await gm.run('plan it');
    assert.ok(!requestView(stub.requests[0]).tools.includes('write_file') && requestView(stub.requests[0]).tools.includes('read_file'));
  });
});

test('fork and rename keep the messages under a new id, and export writes markdown', async () => {
  await withGm(() => ({ text: 'answer' }), {}, async ({ gm, root }) => {
    await gm.run('question');
    const first = gm.id;
    await gm.session.rename('my work');
    const next = gm.session.fork();
    assert.notEqual(next, first);
    assert.equal(gm.session.title(), 'my work (fork)');
    assert.equal(gm.messages.length, 2);
    const path = await gm.session.exportMarkdown();
    assert.match(readFileSync(join(root, path.replace('/workspace/', '')), 'utf8'), /## You\n\nquestion[\s\S]*## gm\n\nanswer/);
  });
});

test('compact replaces the history with the summary the model returns', async () => {
  await withGm((body) => ({ text: requestView({ body }).messages.at(-1).text.includes('Summarize this conversation') ? 'the summary' : 'ok' }), {}, async ({ gm }) => {
    await gm.run('a');
    await gm.run('b');
    const result = await gm.session.compact();
    assert.equal(result.after, 2);
    assert.match(gm.messages[0].content, /the summary/);
  });
});

test('unifiedDiff shows only the changed lines with context and ignores a trailing newline', async () => {
  const { unifiedDiff } = await import('gm-lib');
  assert.equal(unifiedDiff('f', 'a\nb\n', 'a\nb\n'), '');
  assert.equal(unifiedDiff('f', '', 'a\nb\n'), '--- f\n+++ f\n@@\n+a\n+b');
  assert.equal(unifiedDiff('f', 'a\nb\nc\n', 'a\nB\nc\n'), '--- f\n+++ f\n@@\n a\n-b\n+B\n c');
});
