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
const start = join(import.meta.dirname, '..', 'guest', 'agents', 'start');

test('an agent is taken from npm when it is first used, whole or not at all', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'agents-'));
  t.after(() => rmSync(work, { recursive: true }));
  mkdirSync(join(work, 'package', 'bin'), { recursive: true });
  writeFileSync(join(work, 'package', 'bin', 'agent'), '#!/bin/bash\ncat "$(realpath "$0" | xargs dirname)/../note"\nprintf "%s\\n" "$@"\nexit 7\n', { mode: 0o755 });
  writeFileSync(join(work, 'package', 'note'), 'beside it\n');
  const { stdout: packed } = await run('tar', ['-czf', '-', '-C', work, 'package'], { encoding: 'buffer' });
  const integrity = `sha512-${createHash('sha512').update(packed).digest('base64')}`;

  const asked = [];
  let sent = packed.subarray(0, -20);
  const registry = createServer(({ url }, response) => {
    asked.push(url);
    response.end(url === '/packed.tgz' ? sent : JSON.stringify({ dist: { tarball: `${origin}/packed.tgz`, integrity } }));
  });
  await new Promise((resolve) => { registry.listen(0, '127.0.0.1', resolve); });
  t.after(() => registry.close());
  const origin = `http://127.0.0.1:${registry.address().port}`;

  const home = join(work, 'home');
  const agent = () => run(start, ['agent', '@scope/agent-linux-arm64/latest', 'bin/agent', 'two words', '--flag'], { env: { ...process.env, HOME: home, npm_config_registry: `${origin}/`, NO_PROXY: '127.0.0.1' } })
    .then(() => assert.fail(), ({ code, stdout, stderr }) => ({ code, stdout, stderr }));

  const damaged = await agent();
  assert.notEqual(damaged.code, 7);
  assert.equal(damaged.stdout, '');
  assert.equal(existsSync(join(home, '.local', 'bin', 'agent')), false);
  assert.deepEqual(readdirSync(join(home, '.local', 'share', 'agents')), []);

  sent = packed;
  const { code, stdout } = await agent();
  assert.deepEqual([code, stdout], [7, 'beside it\ntwo words\n--flag\n']);
  assert.deepEqual(asked, ['/@scope/agent-linux-arm64/latest', '/packed.tgz', '/@scope/agent-linux-arm64/latest', '/packed.tgz']);
  assert.equal((await agent()).stdout, stdout);
  assert.equal(asked.length, 4);
});
