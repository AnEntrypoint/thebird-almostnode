import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPtyAdapter } from '../web/pty-adapter.js';

const stored = new Map();
globalThis.localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, String(value)) };

const session = () => {
  const ran = [];
  let screen = '';
  const term = { cols: 80, rows: 24, write: (text) => (screen += text) };
  const client = {
    run: async (command) => {
      ran.push(command);
      return { output: '' };
    },
    cwd: async () => '/workspace',
    complete: async () => [],
    cancel() {},
    resize() {},
  };
  const pty = createPtyAdapter({ term, client });
  const enter = async (keys) => {
    pty.onData(keys);
    await pty.whenIdle();
  };
  return { pty, ran, enter, screen: () => screen };
};

test('Ctrl+R finds older commands as the query grows, and Enter runs the match', async () => {
  const { pty, ran, enter, screen } = session();
  await enter('echo alpha\r');
  await enter('ls -l\r');
  await enter('echo beta\r');
  pty.onData('\x12ec');
  assert.equal(pty.state().line, 'echo beta');
  assert.match(screen(), /\(reverse-i-search\)`ec': echo beta/);
  pty.onData('\x12');
  assert.equal(pty.state().line, 'echo alpha');
  await enter('\r');
  assert.equal(ran.at(-1), 'echo alpha');
});

test('Ctrl+G puts the line back, an arrow keeps the match for editing, and a failed search says so', async () => {
  const { pty, screen } = session();
  pty.onData('typed\x12ls\x07');
  assert.equal(pty.state().line, 'typed');
  pty.onData('\x03\x12ls\x1b[C');
  assert.equal(pty.state().line, 'ls -l');
  pty.onData('\x03\x12zzz');
  assert.match(screen(), /\(failed reverse-i-search\)`zzz'/);
  pty.onData('\x07');
  assert.equal(pty.state().line, '');
});

test('history is read again in a new terminal and two terminals do not overwrite each other', async () => {
  stored.clear();
  const first = session();
  const second = session();
  await first.enter('one\r');
  await second.enter('two\r');
  await first.enter('three\r');
  assert.deepEqual(JSON.parse(stored.get('thebird.history')), ['one', 'two', 'three']);
  const reloaded = session();
  reloaded.pty.onData('\x1b[A');
  assert.equal(reloaded.pty.state().line, 'three');
});
