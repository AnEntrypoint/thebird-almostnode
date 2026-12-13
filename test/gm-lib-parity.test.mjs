import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGmHostTools, pageHostDefaults, systemPromptFor } from 'gm-lib/browser';
import { thebirdGmTools } from '../web/gm-host-tools.js';
import { THEBIRD_GM_SYSTEM_PROMPT } from 'gm-lib/browser';

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

test('the offered system prompt is the thebird page prompt, byte for byte', () => {
  const prompt = systemPromptFor(pageHostDefaults());
  assert.equal(prompt.length, 16956);
  assert.equal(hash(prompt), '699025d6e6286f7f');
  assert.equal(prompt, THEBIRD_GM_SYSTEM_PROMPT);
});

test('the page offers the same tools in the same order, with the thebird tools before run_code', () => {
  const host = { ...pageHostDefaults(), localState: () => null };
  const names = createGmHostTools(host, thebirdGmTools(host)).map((tool) => tool.name);
  assert.deepEqual(names, [
    'read_file', 'glob_files', 'grep_files', 'edit_file', 'write_file', 'Bash', 'AskUserQuestion',
    'thebird_pane', 'thebird_run', 'thebird_ports', 'thebird_layout', 'thebird_craft', 'thebird_desktop',
    'thebird_register', 'thebird_unregister', 'run_code',
  ]);
});
