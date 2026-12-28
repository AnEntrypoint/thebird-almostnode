import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SANDBOX, sandboxId, validSandboxId, withSandbox, workspaceMount } from '../web/shims/sandbox.js';

const mountFor = async (search, tag) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true, writable: true });
  try {
    return (await import(`../web/shims/fs.js?mount=${tag}`)).MOUNT;
  } finally {
    if (before) Object.defineProperty(globalThis, 'location', before);
    else delete globalThis.location;
  }
};

test('a page without a sandbox param, or with the default one, keeps the original mount', async () => {
  assert.equal(workspaceMount(sandboxId('')), 'thebird-workspace');
  assert.equal(workspaceMount(sandboxId('?sandbox=')), 'thebird-workspace');
  assert.equal(workspaceMount(sandboxId('?sandbox=default')), 'thebird-workspace');
  assert.equal(workspaceMount(DEFAULT_SANDBOX), 'thebird-workspace');
  assert.equal(await mountFor('', 'none'), 'thebird-workspace');
  assert.equal(await mountFor('?commandTimeoutMs=5', 'timeout-only'), 'thebird-workspace');
  assert.equal(await mountFor('?sandbox=default', 'default'), 'thebird-workspace');
});

test('a sandbox id gives the file system its own OPFS folder beside the default', async () => {
  assert.equal(workspaceMount('work-2'), 'thebird-workspace--work-2');
  assert.equal(await mountFor('?embed=term&sandbox=abc-123', 'abc'), 'thebird-workspace--abc-123');
  assert.notEqual(await mountFor('?sandbox=one', 'one'), await mountFor('?sandbox=two', 'two'));
});

test('ids that could leave the folder or confuse the name are refused', async () => {
  for (const bad of ['..', '../x', 'a/b', 'a\\b', 'a.b', 'a b', 'a_b', 'a%2Fb', 'é', 'a'.repeat(41), '.', '/']) {
    assert.equal(validSandboxId(bad), false, bad);
    assert.throws(() => sandboxId('?sandbox=' + encodeURIComponent(bad)), /invalid sandbox id/, bad);
  }
  await assert.rejects(mountFor('?sandbox=../escape', 'escape'), /invalid sandbox id/);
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
