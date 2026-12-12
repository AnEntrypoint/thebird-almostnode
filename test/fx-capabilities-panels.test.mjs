import test from 'node:test';
import assert from 'node:assert/strict';
import { THEBIRD_FX_SYSTEM_PROMPT } from '../web/fx-capabilities.js';

test('the system prompt names the panel folder the page mounts', () => {
  assert.match(THEBIRD_FX_SYSTEM_PROMPT, /\/workspace\/panels\/<name>\/index\.html/);
});
