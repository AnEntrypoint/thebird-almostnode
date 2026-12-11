import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEBIRD_FX_CAPABILITIES, THEBIRD_FX_SYSTEM_PROMPT, assertNoHostRefusal, fxPromptFor } from '../web/fx-capabilities.js';

test('the system prompt says node scripts run through jz and npm is not available', () => {
  assert.match(THEBIRD_FX_SYSTEM_PROMPT, /jz compiler/);
  assert.match(THEBIRD_FX_SYSTEM_PROMPT, /npm and npx are not available/);
  assert.match(THEBIRD_FX_CAPABILITIES.runtime, /jz/);
});

test('the system prompt puts the working directory in /workspace and shows pages through thebird_register', () => {
  assert.ok(THEBIRD_FX_SYSTEM_PROMPT.includes('working directory is /workspace'));
  assert.ok(THEBIRD_FX_SYSTEM_PROMPT.includes('thebird_register'));
  assert.ok(THEBIRD_FX_SYSTEM_PROMPT.includes('Decide instead of asking'));
});

test('the system prompt never tells the agent the tools are missing', () => {
  assert.deepEqual(assertNoHostRefusal(THEBIRD_FX_SYSTEM_PROMPT), []);
});

test('fxPromptFor appends the task after the system prompt', () => {
  const prompt = fxPromptFor('  make a gui  ');
  assert.ok(prompt.startsWith(THEBIRD_FX_SYSTEM_PROMPT));
  assert.ok(prompt.endsWith('Task: make a gui'));
});
