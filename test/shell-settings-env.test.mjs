import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { setAmbientEnv } = await import('../web/node-engine.js');
const { mkdirSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });

const show = async (shell, name) => (await shell.run(`printf '%s' "\${${name}-unset}"`)).output;

test('saved keys are shell variables that follow Settings, while export and unset in the shell win', async () => {
  setAmbientEnv({ OPENROUTER_API_KEY: 'made-up-one', GITHUB_TOKEN: 'made-up-hub' });
  const shell = await createShell();
  assert.equal(await show(shell, 'OPENROUTER_API_KEY'), 'made-up-one');
  assert.match((await shell.run('env')).output, /^GITHUB_TOKEN=made-up-hub$/m);
  assert.equal((await shell.run('node -e "process.stdout.write(process.env.OPENROUTER_API_KEY)"')).output, 'made-up-one');
  setAmbientEnv({ OPENROUTER_API_KEY: 'made-up-two' });
  assert.equal(await show(shell, 'OPENROUTER_API_KEY'), 'made-up-two');
  assert.equal(await show(shell, 'GITHUB_TOKEN'), 'unset');
  await shell.run('export OPENROUTER_API_KEY=made-up-mine');
  setAmbientEnv({ OPENROUTER_API_KEY: 'made-up-three', GITHUB_TOKEN: 'made-up-hub' });
  assert.equal(await show(shell, 'OPENROUTER_API_KEY'), 'made-up-mine');
  await shell.run('unset GITHUB_TOKEN');
  assert.equal(await show(shell, 'GITHUB_TOKEN'), 'unset');
  await shell.run('export GITHUB_TOKEN=made-up-back');
  assert.equal(await show(shell, 'GITHUB_TOKEN'), 'made-up-back');
  setAmbientEnv({});
  assert.equal(await show(shell, 'OPENROUTER_API_KEY'), 'made-up-mine');
});

test('background commands see the keys, and an unset key stays unset in them', async () => {
  setAmbientEnv({ OPENAI_API_KEY: 'made-up-open', GITHUB_TOKEN: 'made-up-hub' });
  const shell = await createShell();
  await shell.run('unset GITHUB_TOKEN');
  const result = await shell.run('(printf "%s %s" "$OPENAI_API_KEY" "${GITHUB_TOKEN-unset}") > /workspace/seen.txt &\nwait\ncat /workspace/seen.txt');
  assert.match(result.output, /made-up-open unset$/);
  setAmbientEnv({});
  assert.equal(await show(shell, 'OPENAI_API_KEY'), 'unset');
});
