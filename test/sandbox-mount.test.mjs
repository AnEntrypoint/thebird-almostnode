import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SANDBOX, sandboxId, validSandboxId, withSandbox, workspaceMount } from '../web/sandbox.js';

test('a page without a sandbox param, or with the default one, keeps the original folder', () => {
  for (const search of ['', '?sandbox=', '?sandbox=default', '?embed=term']) assert.equal(workspaceMount(sandboxId(search)), 'thebird-workspace', search);
  assert.equal(workspaceMount(DEFAULT_SANDBOX), 'thebird-workspace');
  assert.equal(workspaceMount(sandboxId('?embed=term&sandbox=abc-123')), 'thebird-workspace--abc-123');
});

test('ids that could leave the folder or confuse the name are refused', () => {
  for (const bad of ['..', '../x', 'a/b', 'a\\b', 'a.b', 'a b', 'a_b', 'a%2Fb', 'é', 'a'.repeat(41), '.', '/']) {
    assert.equal(validSandboxId(bad), false, bad);
    assert.throws(() => sandboxId('?sandbox=' + encodeURIComponent(bad)), /invalid sandbox id/, bad);
  }
  for (const good of ['a', 'A-1', '0', '--', 'a'.repeat(40), 'default']) assert.equal(validSandboxId(good), true, good);
});

test('withSandbox carries a non-default sandbox onto an embed URL and leaves the default URL unchanged', () => {
  const base = 'https://example.test/thebird/?sandbox=work&other=1';
  const previous = globalThis.location;
  globalThis.location = { search: '?sandbox=work&other=1' };
  try {
    assert.equal(withSandbox('?embed=term', base), 'https://example.test/thebird/?embed=term&sandbox=work');
    globalThis.location = { search: '?other=1' };
    assert.equal(withSandbox('?embed=term', base), 'https://example.test/thebird/?embed=term');
  } finally {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  }
});
