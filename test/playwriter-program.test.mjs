import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../web/program-runner.js';

globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.postMessage ??= () => {};
globalThis.location ??= { origin: 'null' };
const { programSource } = await import('../web/playwriter-in-page.js');

const envelope = (value) => JSON.stringify({ code: 0, out: JSON.stringify({ value }), err: '' });
const failure = (error) => JSON.stringify({ code: 0, out: JSON.stringify({ error }), err: '' });

const run = async (code, answers) => {
  const calls = [];
  const builtin = async (name, argv) => {
    calls.push([argv[0], JSON.parse(argv[1])]);
    const answer = answers[argv[0]];
    return typeof answer === 'function' ? answer(JSON.parse(argv[1])) : answer;
  };
  const { output } = await runProgram(programSource(code, 5000), '/workspace', { builtin });
  return { output, calls };
};

test('a page opened from a program is usable: goto and evaluate reach the bridge with its handle', async () => {
  const { output, calls } = await run(
    'const p = await context.newPage(); await p.goto("http://x/"); const v = await p.evaluate("1+1"); return v;',
    { createPage: envelope({ handle: 'page-1', url: 'about:blank', title: '' }), cdp: envelope({ result: { type: 'number', value: 2 } }) },
  );
  assert.match(output, /THEBIRD-PLAYWRITER\{"ok":true,"value":2/);
  assert.equal(calls[0][0], 'createPage');
  assert.equal(calls.find(([name, payload]) => name === 'cdp' && payload.method === 'Page.navigate')[1].handle, 'page-1');
});

test('an error from the bridge reaches the program as an error with its message', async () => {
  const { output } = await run('const p = await context.newPage(); return 1;', { createPage: failure('the extension did not answer') });
  assert.match(output, /the extension did not answer/);
});
test('a second program in the same process still runs', async () => {
  const { output } = await run('return 7;', {});
  assert.match(output, /"value":7/);
});

test('console.log inside a program goes to the bridge log, not to the result line', async () => {
  const { output, calls } = await run('console.log("hello"); return 1;', { log: envelope({}) });
  assert.equal(calls[0][0], 'log');
  assert.match(output, /"value":1/);
});
