import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_SANDBOX, SANDBOX_PARAM, freddieMount, sandboxId, validSandboxId, workspaceMount } from '../web/shims/sandbox.js';

const desktopFile = resolve(process.env.WEB_XFCE_DIR ?? new URL('../../web-xfce', import.meta.url).pathname, 'web', 'js', 'sandbox.mjs');
const desktop = existsSync(desktopFile) ? await import(pathToFileURL(desktopFile).href) : null;
const skip = desktop ? false : `web-xfce is not checked out beside this repo (${desktopFile})`;

const VALID = ['a', 'Z', '0', '-', 'default', 'work-2', 'abc-123', 'UPPER-lower-09', 'a'.repeat(40)];
const INVALID = ['', 'a'.repeat(41), 'a b', 'a_b', 'a.b', 'a/b', '..', 'é', 'a\n', ' a', 'a--b ', '\u0000'];
const NOT_STRINGS = [null, undefined, 1, {}, ['a']];

test('both implementations accept and refuse the same sandbox ids', { skip }, () => {
  for (const id of [...VALID, ...INVALID, ...NOT_STRINGS]) {
    assert.equal(validSandboxId(id), desktop.isValidId(id), `id ${JSON.stringify(id)}`);
  }
  for (const id of VALID) assert.equal(validSandboxId(id), true, id);
  for (const id of [...INVALID, ...NOT_STRINGS]) assert.equal(validSandboxId(id), false, JSON.stringify(id));
});

test('both implementations name the workspace OPFS folder thebird-workspace--<id>, with the default unsuffixed', { skip }, () => {
  assert.equal(DEFAULT_SANDBOX, desktop.DEFAULT_ID);
  for (const id of VALID) {
    const expected = id === DEFAULT_SANDBOX ? 'thebird-workspace' : `thebird-workspace--${id}`;
    assert.equal(workspaceMount(id), expected, id);
    assert.equal(desktop.opfsName(id), expected, id);
  }
});

test('web-xfce erases the Freddie folder thebird-freddie--<id> beside the workspace folder', { skip }, () => {
  for (const id of VALID) {
    assert.deepEqual(desktop.OPFS_BASES.map((base) => desktop.opfsName(id, base)), [workspaceMount(id), freddieMount(id)], id);
    assert.equal(freddieMount(id), id === DEFAULT_SANDBOX ? 'thebird-freddie' : `thebird-freddie--${id}`, id);
  }
});

test('both implementations select the sandbox with the same URL parameter', { skip }, () => {
  assert.equal(SANDBOX_PARAM, desktop.PARAM);
  for (const id of VALID) {
    const search = `?x=1&${SANDBOX_PARAM}=${id}`;
    assert.equal(sandboxId(search), id);
    assert.equal(desktop.requestedId(search), id);
  }
  assert.equal(sandboxId(''), DEFAULT_SANDBOX);
  assert.equal(desktop.requestedId(''), null);
});
