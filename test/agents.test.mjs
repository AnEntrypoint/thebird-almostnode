import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..');
const start = join(root, 'guest', 'agents', 'start');

const hostProgram = (origin) => `#!${process.execPath}
const { Writable } = require('node:stream');
const [stdout, stderr] = [process.stdout, process.stderr].map(Writable.toWeb);
const { fetch } = globalThis;
globalThis.fetch = (url, options) => fetch(url.replace('https://registry.npmjs.org', '${origin}'), options);
import('${join(root, 'desktop', 'network', 'npm-package.js')}')
  .then(({ npmPackage }) => npmPackage({ args: process.argv.slice(2), stdout, stderr, isTTY: { stderr: true } }))
  .catch(({ message }) => { console.error(message); process.exitCode = 1; });
`;

test('an agent is taken from npm when it is first used, whole or not at all', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'agents-'));
  t.after(() => rmSync(work, { recursive: true }));
  mkdirSync(join(work, 'package', 'bin'), { recursive: true });
  writeFileSync(join(work, 'package', 'bin', 'agent'), '#!/bin/bash\ncat "$(realpath "$0" | xargs dirname)/../note"\nprintf "%s\\n" "$@"\nexit 7\n', { mode: 0o755 });
  const pack = async (note) => {
    writeFileSync(join(work, 'package', 'note'), note);
    return (await run('tar', ['-czf', '-', '-C', work, 'package'], { encoding: 'buffer' })).stdout;
  };
  const other = await pack('not what was published\n');
  const packed = await pack('beside it\n');
  const integrity = `sha512-${createHash('sha512').update(packed).digest('base64')}`;

  const asked = [];
  let sent;
  const registry = createServer(({ url }, response) => {
    asked.push(url);
    response.end(url === '/packed.tgz' ? sent : JSON.stringify({ dist: { tarball: 'https://registry.npmjs.org/packed.tgz', integrity } }));
  });
  await new Promise((resolve) => { registry.listen(0, '127.0.0.1', resolve); });
  t.after(() => registry.close());
  mkdirSync(join(work, 'bin'));
  writeFileSync(join(work, 'bin', 'npm-package'), hostProgram(`http://127.0.0.1:${registry.address().port}`), { mode: 0o755 });

  const home = join(work, 'home');
  const agent = () => run(start, ['agent', '@scope/agent-linux-arm64/latest', 'bin/agent', 'two words', '--flag'], { env: { ...process.env, HOME: home, PATH: `${join(work, 'bin')}:${process.env.PATH}`, NO_PROXY: '127.0.0.1' } })
    .then(() => assert.fail(), ({ code, stdout, stderr }) => ({ code, stdout, stderr }));

  for (sent of [packed.subarray(0, -20), other]) {
    const damaged = await agent();
    assert.equal(damaged.code, 1);
    assert.equal(damaged.stdout, '');
    assert.equal(existsSync(join(home, '.local', 'bin', 'agent')), false);
    assert.deepEqual(readdirSync(join(home, '.local', 'share', 'agents')), []);
  }

  sent = packed;
  asked.length = 0;
  const { code, stdout, stderr } = await agent();
  assert.deepEqual([code, stdout], [7, 'beside it\ntwo words\n--flag\n']);
  assert.match(stderr, /\r100 %\n/);
  assert.deepEqual(asked, ['/@scope/agent-linux-arm64/latest', '/packed.tgz']);
  assert.equal((await agent()).stdout, stdout);
  assert.equal(asked.length, 2);
});
