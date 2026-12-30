import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const { createEngine } = await import('../web/node-engine.js');
const { mkdirSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });

const seen = [];
const engine = createEngine({ builtins: { opencode: async (args, { env }) => {
  seen.push(env.__thebird_live ?? null);
  return { stdout: 'answer\n', exitCode: 0 };
} } });
await engine.ready();

const modes = async (line) => {
  seen.length = 0;
  const result = await engine.exec(line);
  return { modes: [...seen], result };
};

test('opencode whose output reaches the screen is marked to print as it arrives', async () => {
  for (const line of ['opencode run hi', 'echo hi | opencode run', 'cd /workspace && opencode run hi', 'X=1; export Y=2; mkdir -p /workspace/live && opencode run hi', 'opencode run one 2>&1', 'false; opencode run hi', 'time opencode run hi']) {
    assert.deepEqual((await modes(line)).modes, ['all'], line);
  }
  assert.deepEqual((await modes('opencode run a && opencode run b')).modes, ['all', 'all']);
  assert.deepEqual((await modes('echo x > /workspace/x; opencode run hi')).modes, ['all']);
  assert.deepEqual((await modes('opencode run hi 2>/dev/null')).modes, ['out']);
  assert.deepEqual((await modes('opencode run hi 2> /workspace/err; echo done')).modes, ['out']);
});

test('opencode whose output is captured, redirected or follows other output is not marked', async () => {
  for (const line of [
    'opencode run hi > /workspace/out',
    'opencode run hi &> /workspace/out',
    'opencode run hi >&2',
    'opencode run hi | cat',
    'answer=$(opencode run hi)',
    'echo "$(opencode run hi)"',
    '(opencode run hi)',
    '{ opencode run hi; } > /workspace/out',
    'f() { opencode run hi; }; f',
    'echo first; opencode run hi',
    'cat /workspace/out; opencode run hi',
    "bash -c 'opencode run hi'",
    'opencode() { command opencode "$@" | cat; }; opencode run hi',
    'for i in 1; do opencode run hi; done',
  ]) {
    assert.deepEqual((await modes(line)).modes, [null], line);
  }
});

test('the mark stays out of the trace', async () => {
  const { result } = await modes('set -x; opencode run hi');
  assert.match(result.stderr, /opencode run hi/);
  assert.doesNotMatch(result.stderr, /__thebird/);
});
