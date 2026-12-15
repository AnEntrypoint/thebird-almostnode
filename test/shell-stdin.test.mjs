import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });

const ask = async (command) => {
  const shell = await createShell();
  return shell.run(command);
};

test('node reads piped input through data and end events', async () => {
  const result = await ask(`printf 'hello-stdin\\n' | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log('got',JSON.stringify(d)))"`);
  assert.equal(result.exitCode, 0);
  assert.equal(result.output, 'got "hello-stdin\\n"\n');
});

test('node reads piped input with setEncoding, fs.readFileSync(0) and for await', async () => {
  assert.equal((await ask(`printf 'a\\nb\\n' | node -e "process.stdin.setEncoding('utf8');let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(d.split('\\n').length))"`)).output, '3\n');
  assert.equal((await ask(`printf 'x y\\n' | node -e "console.log(require('fs').readFileSync(0,'utf8').trim().toUpperCase())"`)).output, 'X Y\n');
  assert.equal((await ask(`printf 'l1\\nl2\\n' | node -e "(async()=>{let n=0;for await (const c of process.stdin) n+=String(c).length;console.log('bytes',n)})()"`)).output, 'bytes 6\n');
});

test('node readline over process.stdin emits each line and then close', async () => {
  const result = await ask(`printf 'q1\\nq2' | node -e "const rl=require('readline').createInterface({input:process.stdin});rl.on('line',l=>console.log('line',l));rl.on('close',()=>console.log('closed'))"`);
  assert.equal(result.output, 'line q1\nline q2\nclosed\n');
});

test('node without piped input sees the end of input instead of waiting', async () => {
  const result = await ask(`node -e "process.stdin.on('data',()=>console.log('data'));process.stdin.on('end',()=>console.log('empty-end'))" < /dev/null`);
  assert.equal(result.exitCode, 0);
  assert.equal(result.output, 'empty-end\n');
});
