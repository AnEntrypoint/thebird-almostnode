import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshShell } from './support/shell-engine.mjs';

globalThis.postMessage = () => {};

const settles = (work) => {
  let timer;
  return Promise.race([work, new Promise((resolve) => { timer = setTimeout(resolve, 3000, 'still waiting'); })]).finally(() => clearTimeout(timer));
};

const refused = async (sh, commands, message) => {
  for (const command of commands) {
    const result = await settles(sh.run(command));
    assert.notEqual(result, 'still waiting', command);
    assert.equal(result.exitCode, 1, command);
    assert.match(result.output, message, command);
  }
};

test('an interactive gm in a shell nobody is typing at is refused instead of waiting', async () => {
  const sh = await freshShell('no-person-gm');
  await refused(sh, ['gm', 'gm -c', 'gm --resume abc', 'gm "fix it"'], /interactive gm session waits for a person typing at a thebird terminal/);
});

test('a command that opens a dialog is refused in a shell nobody is typing at instead of waiting', async () => {
  const sh = await freshShell('no-person-dialog');
  await refused(sh, ['upload', 'upload -d', 'folder open', 'sandbox import --yes'], /a person at a thebird terminal has to answer, and this shell has none/);
});

test('a terminal gets the page dialogs, and a shell with no person still uses a folder permission already given', async () => {
  const { dialogs } = await import('../web/shell-files.js');
  const { page } = await import('../web/page-link.js');
  assert.equal(dialogs({ THEBIRD_TERMINAL: '1' }).ui, page);
  const { ui } = dialogs({});
  assert.equal(await ui.askFolderPermission({ handle: { queryPermission: async () => 'granted' } }), 'granted');
  await assert.rejects(ui.askFolderPermission({ handle: { queryPermission: async () => 'prompt' } }), /this shell has none/);
});
