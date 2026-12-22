import assert from 'node:assert/strict';
import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const ARM64 = 183;

const machineOf = (path) => {
  const head = Buffer.alloc(20);
  const file = openSync(path, 'r');
  readSync(file, head);
  closeSync(file);
  return head.toString('latin1', 0, 4) === '\x7fELF' ? head.readUInt16LE(18) : null;
};

test('every program that thebird adds to the machine is built for its processor', () => {
  const programs = ['guest', '.thebird/guest'].flatMap((folder) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => [path, machineOf(path)])
    .filter(([, machine]) => machine !== null);
  assert.ok(programs.length > 0);
  assert.deepEqual(programs.filter(([, machine]) => machine !== ARM64), []);
});
