import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyEdits, clientArgs, dataDir, install, installName, manualSteps, parse } from '../scripts/freefall.mjs';
import { EDITS, FREEFALL } from '../scripts/freefall-pin.mjs';

const folder = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'thebird-freefall-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('the Freefall command reads its flags and refuses the others', () => {
  assert.deepEqual(parse([]), { action: 'start' });
  assert.deepEqual(parse(['--private', 'gedit', '--yes', '--port', '4200']), { action: 'start', app: 'gedit', yes: true, webPort: 4200 });
  assert.deepEqual(parse(['install']), { action: 'install' });
  assert.throws(() => parse(['--mode', 'drive']), /unknown argument --mode/);
  assert.throws(() => parse(['--private']), /--private needs a value/);
});

test('the Linux client looks only unless one program is named, and never drives the pointer', () => {
  assert.deepEqual(clientArgs({ port: 8765 }), ['--brain', 'ws://127.0.0.1:8765/v1/session', '--stay']);
  assert.deepEqual(clientArgs({ port: 9000, app: 'gedit', yes: true }), ['--brain', 'ws://127.0.0.1:9000/v1/session', '--stay', '--mode', 'background', '--private', 'gedit', '--yes']);
});

test('what is installed is pinned by commit and checksum', () => {
  assert.match(FREEFALL.commit, /^[0-9a-f]{40}$/);
  assert.equal(JSON.parse(readFileSync(new URL('../web/freefall/app/PIN.json', import.meta.url), 'utf8')).commit, FREEFALL.commit);
  for (const { sha256 } of Object.values(FREEFALL.downloads)) assert.match(sha256, /^[0-9a-f]{64}$/);
  assert.match(manualSteps('darwin'), new RegExp(`shasum -a 256 Freefall-macOS\\.dmg\n     it must print ${FREEFALL.downloads.darwin.sha256}`));
  assert.match(manualSteps('win32'), new RegExp(FREEFALL.downloads.win32.sha256));
  assert.equal(manualSteps('aix'), 'Freefall has no build for aix.');
  assert.equal(dataDir({ XDG_DATA_HOME: '/data' }, '/home/me'), join('/data', 'thebird-freefall'));
  assert.equal(dataDir({}, '/home/me'), join('/home/me', '.local', 'share', 'thebird-freefall'));
});

test('an edit applies only where the pinned source matches it exactly once', (t) => {
  const root = folder(t);
  writeFileSync(join(root, 'a.rs'), 'one two two\n');
  applyEdits(root, [{ file: 'a.rs', find: 'one', replace: '$& and more' }]);
  assert.equal(readFileSync(join(root, 'a.rs'), 'utf8'), '$& and more two two\n');
  assert.throws(() => applyEdits(root, [{ file: 'a.rs', find: 'two', replace: '2' }]), /found 2 times/);
  assert.throws(() => applyEdits(root, [{ file: 'a.rs', find: 'three', replace: '3' }]), /found 0 times/);
  assert.ok(EDITS.every(({ file, find, replace }) => file && find && replace.length > 0));
});

test('a finished install is reused, and only links the script made are replaced', (t) => {
  const home = folder(t);
  const env = { PATH: '' };
  const dir = join(dataDir(env, home), installName());
  mkdirSync(join(dir, 'bin'), { recursive: true });
  writeFileSync(join(dir, 'bin', 'freefall-linux'), '');
  writeFileSync(join(dir, 'installed.json'), '{"pipewire":false}');
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'freefall'), 'mine');
  const said = [];
  const made = install({ env, home, log: (line) => said.push(line) });
  assert.equal(made.client, join(dir, 'bin', 'freefall-linux'));
  assert.equal(readlinkSync(join(home, '.local', 'bin', 'freefall-linux')), made.client);
  assert.equal(readFileSync(join(home, '.local', 'bin', 'freefall'), 'utf8'), 'mine');
  assert.match(said.join('\n'), /kept .*freefall: it is not a link this script made/);
  assert.match(said.join('\n'), /is installed in/);
  assert.ok(existsSync(made.client));
  const refused = spawnSync(made.brain, ['fly'], { encoding: 'utf8' });
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /unknown argument fly/);
});
