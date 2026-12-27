import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..');
const start = join(root, 'guest', 'agents', 'start');
const retire = join(root, 'guest', 'agents', 'retire');
const PROGRAM = `#!/bin/bash
here=$(dirname "$(realpath "$0")")
cat "$here/../note"
[ -z "\${STAY:-}" ] || { echo; while [ ! -e "$STAY" ]; do sleep 0.1; done; }
cat "$here/../note"
printf "%s\\n" "$@"
exit 7
`;

const hostProgram = (origin) => `#!${process.execPath}
const { Writable } = require('node:stream');
const [stdout, stderr] = [process.stdout, process.stderr].map(Writable.toWeb);
const { fetch } = globalThis;
globalThis.fetch = (url, options) => fetch(url.replace('https://registry.npmjs.org', '${origin}'), options);
import('${join(root, 'desktop', 'network', 'npm-package.js')}')
  .then(({ npmPackage }) => npmPackage({ args: process.argv.slice(2), stdout, stderr, isTTY: { stderr: true } }))
  .catch(({ message }) => { console.error(message); process.exitCode = 1; });
`;

const until = async (holds) => {
  for (let tries = 0; tries < 300; tries += 1) {
    if (holds()) return;
    await delay(100);
  }
  assert.fail(`never held: ${holds}`);
};

const machine = async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'agents-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  mkdirSync(join(work, 'package', 'bin'), { recursive: true });
  writeFileSync(join(work, 'package', 'bin', 'agent'), PROGRAM, { mode: 0o755 });
  writeFileSync(join(work, 'package', 'blob'), randomBytes(1 << 20));

  const registry = { asked: [], hold: undefined, version: '1' };
  registry.publish = async (version, note) => {
    writeFileSync(join(work, 'package', 'package.json'), JSON.stringify({ version }));
    writeFileSync(join(work, 'package', 'note'), note);
    registry.packed = (await run('tar', ['-czf', '-', '-C', work, 'package'], { encoding: 'buffer', maxBuffer: 1 << 24 })).stdout;
    registry.version = version;
    registry.integrity = `sha512-${createHash('sha512').update(registry.packed).digest('base64')}`;
    registry.sent = registry.packed;
  };
  const server = createServer(async ({ url }, response) => {
    registry.asked.push(url);
    if (url !== '/packed.tgz') {
      response.end(JSON.stringify({ version: registry.version, dist: { tarball: 'https://registry.npmjs.org/packed.tgz', integrity: registry.integrity, unpackedSize: 1 << 20 } }));
      return;
    }
    response.setHeader('content-length', registry.sent.length);
    response.write(registry.sent.subarray(0, registry.sent.length >> 1));
    await registry.hold;
    response.end(registry.sent.subarray(registry.sent.length >> 1));
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  registry.stop = () => { server.closeAllConnections(); server.close(); };
  t.after(registry.stop);

  const origin = `http://127.0.0.1:${server.address().port}`;
  const curl = (await run('bash', ['-c', 'command -v curl'])).stdout.trim();
  mkdirSync(join(work, 'bin'));
  writeFileSync(join(work, 'bin', 'npm-package'), hostProgram(origin), { mode: 0o755 });
  writeFileSync(join(work, 'bin', 'curl'), `#!/bin/bash\nexec ${curl} "\${@/https:\\/\\/registry.npmjs.org/${origin}}"\n`, { mode: 0o755 });

  const home = join(work, 'home');
  const kept = join(home, '.local', 'share', 'agents', 'agent');
  const argv = [start, ['agent', '@scope/agent-linux-arm64/latest', 'bin/agent', 'two words', '--flag']];
  const options = (env) => ({ env: { ...process.env, HOME: home, PATH: `${join(work, 'bin')}:${process.env.PATH}`, NO_PROXY: '127.0.0.1', ...env } });
  return {
    work,
    home,
    kept,
    registry,
    agent: (env) => run(...argv, options(env)).then(() => assert.fail(), ({ code, stdout, stderr }) => ({ code, stdout, stderr })),
    begin: (env, more) => spawn(...argv, { ...options(env), ...more }),
    folders: () => readdirSync(kept).filter((each) => each.length === 6),
    version: () => JSON.parse(readFileSync(join(kept, 'current', 'package.json'), 'utf8')).version,
    aged: () => writeFileSync(join(kept, 'checked'), '2000-01-01\n'),
  };
};

const said = (note) => `${note}${note}two words\n--flag\n`;

test('an agent is taken from npm when it is first used, whole or not at all', async (t) => {
  const { home, kept, registry, agent, folders } = await machine(t);
  await registry.publish('0', 'not what was published\n');
  const other = registry.packed;
  await registry.publish('1', 'beside it\n');

  for (const sent of [registry.packed.subarray(0, -20), other]) {
    registry.sent = sent;
    const damaged = await agent();
    assert.equal(damaged.code, 1);
    assert.equal(damaged.stdout, '');
    assert.deepEqual(readdirSync(kept), []);
  }

  registry.sent = registry.packed;
  registry.asked.length = 0;
  const { code, stdout, stderr } = await agent();
  assert.deepEqual([code, stdout], [7, said('beside it\n')]);
  assert.match(stderr, /\r100 %\n/);
  assert.deepEqual(registry.asked, ['/@scope/agent-linux-arm64/latest', '/packed.tgz']);
  assert.equal((await agent()).stdout, stdout);
  assert.equal(registry.asked.length, 2);
  assert.equal(folders().length, 1);
  assert.equal(existsSync(join(home, '.local', 'bin')), false);
});

test('two first starts download once', async (t) => {
  const { registry, agent, folders } = await machine(t);
  await registry.publish('1', 'once\n');
  registry.hold = delay(1000);
  const both = await Promise.all([agent(), agent()]);
  assert.deepEqual(both.map(({ stdout }) => stdout), [said('once\n'), said('once\n')]);
  assert.equal(registry.asked.filter((url) => url === '/packed.tgz').length, 1);
  assert.equal(both.filter(({ stderr }) => /waiting for the download/.test(stderr)).length, 1);
  assert.equal(folders().length, 1);
});

test('the next start removes what a killed download left', async (t) => {
  const { kept, registry, agent, begin, folders } = await machine(t);
  await registry.publish('1', 'whole\n');
  registry.hold = new Promise(() => {});
  const killed = begin({}, { detached: true, stdio: 'ignore' });
  await until(() => existsSync(kept) && folders().some((folder) => readdirSync(join(kept, folder)).length > 0));
  process.kill(-killed.pid, 'SIGKILL');
  await new Promise((resolve) => { killed.on('close', resolve); });
  const [partial] = folders();

  registry.hold = undefined;
  assert.equal((await agent()).stdout, said('whole\n'));
  assert.equal(folders().length, 1);
  assert.notEqual(folders()[0], partial);
});

test('a new version is taken after the agent ends, beside the old one, and offline the old one runs', async (t) => {
  const { work, kept, registry, agent, begin, folders, version, aged } = await machine(t);
  await registry.publish('1', 'first\n');
  await agent();
  const [first] = folders();

  await registry.publish('2', 'second\n');
  await agent();
  assert.equal(registry.asked.length, 2);
  aged();
  assert.equal((await agent()).stdout, said('first\n'));
  await until(() => version() === '2' && folders().length === 1);
  assert.notEqual(folders()[0], first);
  const second = readlinkSync(join(kept, 'current'));
  assert.equal((await agent()).stdout, said('second\n'));

  const stay = join(work, 'leave');
  const held = begin({ STAY: stay });
  let heard = '';
  held.stdout.on('data', (chunk) => { heard += chunk; });
  await until(() => heard.startsWith('second\n'));
  await registry.publish('3', 'third\n');
  aged();
  await agent();
  await until(() => version() === '3');
  await delay(1000);
  assert.deepEqual(folders().sort(), [second, readlinkSync(join(kept, 'current'))].sort());
  writeFileSync(stay, '');
  await new Promise((resolve) => { held.on('close', resolve); });
  assert.equal(heard, `second\n\nsecond\ntwo words\n--flag\n`);
  aged();
  assert.equal((await agent()).stdout, said('third\n'));
  await until(() => folders().length === 1);

  registry.stop();
  aged();
  assert.equal((await agent()).stdout, said('third\n'));
  await delay(2000);
  assert.deepEqual([version(), readFileSync(join(kept, 'checked'), 'utf8')], ['3', '2000-01-01\n']);
});

test('a boot takes away the links and downloads of the earlier agent scripts, and nothing else', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'agents-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const agents = join(home, '.local', 'share', 'agents');
  const bin = join(home, '.local', 'bin');
  const put = (...path) => {
    mkdirSync(dirname(join(...path)), { recursive: true });
    writeFileSync(join(...path), '');
  };
  const link = (name, target) => {
    mkdirSync(bin, { recursive: true });
    symlinkSync(target, join(bin, name));
  };
  for (const path of ['claude/package.json', 'claude/claude', 'codex/package.json', 'codex/vendor/codex', 'opencode/package.json', 'opencode/bin/opencode', 'copilot.a1B2c3/copilot', 'skills/package.json', 'copilot/abc123/package.json', 'opencode-upstream/Xy12Ab/package.json', 'opencode-upstream/checked']) put(agents, path);
  symlinkSync('Xy12Ab', join(agents, 'opencode-upstream', 'current'));
  link('claude', join(agents, 'claude', 'claude'));
  link('codex', join(agents, 'codex', 'vendor', 'codex'));
  link('opencode', join(agents, 'opencode', 'bin', 'opencode'));
  link('mine', '/usr/bin/true');
  link('native', join(home, '.local', 'share', 'claude', 'versions', '1'));
  put(bin, 'script');

  for (let boot = 0; boot < 2; boot += 1) {
    await run(retire, [home, join(home, 'absent')]);
    assert.deepEqual(readdirSync(bin).sort(), ['mine', 'native', 'script']);
    assert.deepEqual(readdirSync(agents).sort(), ['copilot', 'opencode-upstream', 'skills']);
    assert.deepEqual(readdirSync(join(agents, 'opencode-upstream')).sort(), ['Xy12Ab', 'checked', 'current']);
    assert.equal(existsSync(join(agents, 'copilot', 'abc123', 'package.json')), true);
  }
});
