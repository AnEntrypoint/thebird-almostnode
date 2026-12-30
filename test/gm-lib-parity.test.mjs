import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGmHostTools, pageHostDefaults, systemPromptFor, THEBIRD_GM_SYSTEM_PROMPT } from 'gm-lib/browser';
import { thebirdGmTools } from '../web/gm-host-tools.js';
import { CAPABILITY_SHAPES } from '../web/capability-shapes.js';
import { gmNote } from '../web/shell-notes.js';
import { pageSystemPrompt } from '../web/gm-host.js';

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

test('the page prompt is gm-lib\'s prompt with the audit discipline on, for the browser host', () => {
  const prompt = pageSystemPrompt();
  assert.equal(prompt, systemPromptFor({ ...pageHostDefaults(), surface: 'all', auditor: true, environmentPrompt: `${pageHostDefaults().environmentPrompt}\n\n${CAPABILITY_SHAPES}\n\n${gmNote()}` }));
  assert.ok(prompt.includes(CAPABILITY_SHAPES));
  assert.match(prompt, /# Audit discipline/);
  const base = prompt.replace(`\n\n${gmNote()}`, '');
  assert.equal(base.length, 20033);
  assert.equal(hash(base), '6bc3ec1bfa4c4d6a');
  assert.notEqual(prompt, THEBIRD_GM_SYSTEM_PROMPT);
});

test('the page offers the same tools in the same order, with the thebird tools before run_code', () => {
  const host = { ...pageHostDefaults(), localState: () => null };
  const names = createGmHostTools(host, thebirdGmTools(host)).map((tool) => tool.name);
  assert.deepEqual(names, [
    'read_file', 'glob_files', 'grep_files', 'edit_file', 'write_file', 'Bash', 'AskUserQuestion',
    'thebird_pane', 'thebird_run', 'thebird_layout', 'thebird_browser', 'thebird_craft', 'thebird_desktop', 'run_code',
  ]);
});
