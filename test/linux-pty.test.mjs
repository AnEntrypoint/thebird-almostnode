import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxPty } from '../web/linux-pty.js';

const fakeTerm = () => ({ cols: 80, rows: 24, parser: { registerOscHandler() {} }, write() {} });

test('keys typed and a new size set while the shell starts reach it when it is open', async () => {
  const calls = [];
  const opened = Promise.withResolvers();
  const term = fakeTerm();
  const machine = {
    watch() {},
    openTerminal: (id, size) => { calls.push(['open', size]); return opened.promise; },
    resize: (id, ...size) => calls.push(['resize', ...size]),
    type: (id, data) => calls.push(['type', data]),
  };
  const pty = createLinuxPty({ term, id: 'primary', machine });
  const started = pty.start();
  pty.onData('l');
  pty.onData('s\r');
  Object.assign(term, { cols: 100, rows: 30 });
  assert.deepEqual(calls, [['open', { cols: 80, rows: 24 }]]);
  opened.resolve();
  await started;
  pty.onData('x');
  assert.deepEqual(calls.slice(1), [['resize', 100, 30], ['type', 'ls\r'], ['type', 'x']]);
});
