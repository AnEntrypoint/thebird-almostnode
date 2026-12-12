import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeCall, nativeTools } from '../src/craft-registry.js';

const hasCli = (() => {
  try {
    execFileSync('command', ['-v', 'wordcraft-cli'], { shell: '/bin/sh', stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

test('an app without a native host is refused by name', { skip: false }, async () => {
  await assert.rejects(nativeTools(mkdtempSync(join(tmpdir(), 'craft-')), 'nosuchapp'), /unknown craft app nosuchapp/);
});

test('wordcraft tools come from its own mcp server, and a call runs there', { skip: !hasCli && 'wordcraft-cli is not on PATH on this host' }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'craft-'));
  const listed = await nativeTools(root, 'wordcraft');
  assert.equal(listed.server.name, 'wordcraft');
  assert.ok(listed.tools.some((tool) => tool.name === 'list_commands'));
  const call = await nativeCall(root, 'wordcraft', 'list_commands', { query: 'bold' });
  assert.match(JSON.stringify(call.result), /format\.bold/);
});
