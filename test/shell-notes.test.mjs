import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHELL_LIMITS, desktopNote, gmNote, shellNote } from '../web/shell-notes.js';

test('the agents are told what this shell lacks and whether the desktop command is there', () => {
  const offered = shellNote(true);
  for (const limit of SHELL_LIMITS) assert.ok(offered.includes(limit));
  assert.match(offered, /No native programs run/);
  assert.match(gmNote(true), /^No native programs run: .*desktop\.jpg/);
  assert.match(offered, /desktop\.jpg/);
  assert.doesNotMatch(offered, /only when the page is served/);
  assert.match(desktopNote(false), /is not available in this page/);
  assert.doesNotMatch(desktopNote(false), /run_task/);
  assert.match(desktopNote(), /this web desktop's own windows when the page is open inside it.*started with --desktop.*Elsewhere it says it is not available/);
  assert.match(desktopNote('page'), /operates this web desktop's own windows/);
});
