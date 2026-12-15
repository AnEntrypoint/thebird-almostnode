import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { JUST_BASH_VERSION } = await import('../web/shell-wrap.js');
const { existsSync, mkdirSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });

const manifest = JSON.parse(readFileSync(new URL('../web/vendor/engine-deps/manifest.json', import.meta.url), 'utf8'));

const cancelAfter = (shell, ms, command) => {
  const running = shell.run(command);
  setTimeout(() => shell.cancel(), ms);
  return running;
};

test('the version the probes print is the just-bash the engine bundle was built from', () => {
  assert.equal(manifest.packages.find((entry) => entry.name === 'just-bash').version, JUST_BASH_VERSION);
});

test('--version prints one line and exits 0 for every shim, and bash itself answers it', async () => {
  const shell = await createShell();
  for (const name of ['ls', 'cp', 'rm', 'tree', 'timeout', 'rg', 'jq', 'curl', 'wget', 'bash', 'sh', 'cat', 'sed', 'awk', 'find']) {
    const result = await shell.run(`${name} --version`);
    assert.equal(result.exitCode, 0, name);
    assert.match(result.output, new RegExp(`^${name} \\(in-page shell, just-bash ${JUST_BASH_VERSION.replaceAll('.', '\\.')}\\)\\n$`), name);
  }
  assert.equal((await shell.run('rg -V')).exitCode, 0);
});

test('an unsupported option exits non-zero with the message on stderr only', async () => {
  const shell = await createShell();
  for (const command of ['ls --bogus', 'cp --bogus', 'rm --bogus', 'jq --bogus', 'curl --bogus', 'cat -Z', 'sed --bogus']) {
    const result = await shell.run(`${command} 2>/dev/null`);
    assert.notEqual(result.exitCode, 0, command);
    assert.equal(result.output, '', command);
    const shown = await shell.run(command);
    assert.match(shown.output, /\S/, command);
  }
});

test('cat shows control characters, tabs and line ends with -v, -T, -E, -A, -e and -t', async () => {
  const shell = await createShell();
  await shell.run("printf 'a\\tb\\001\\nc\\n' > /workspace/view.txt");
  const cases = { '-v': 'a\tb^A\nc\n', '-T': 'a^Ib\x01\nc\n', '-E': 'a\tb\x01$\nc$\n', '-A': 'a^Ib^A$\nc$\n', '-e': 'a\tb^A$\nc$\n', '-t': 'a^Ib^A\nc\n', '-nE': '     1\ta\tb\x01$\n     2\tc$\n' };
  for (const [flags, expected] of Object.entries(cases)) {
    const result = await shell.run(`cat ${flags} /workspace/view.txt`);
    assert.equal(result.exitCode, 0, flags);
    assert.equal(result.output, expected, flags);
  }
  assert.equal((await shell.run('cat /workspace/view.txt')).output, 'a\tb\x01\nc\n');
  assert.equal((await shell.run('cat -v < /workspace/view.txt')).output, 'a\tb^A\nc\n');
});

test('cancelling a command returns the output it had already produced', async () => {
  const shell = await createShell();
  for (const command of ['echo BEFORE; sleep 10', 'echo BEFORE\nsleep 10\necho AFTER', 'f() { echo BEFORE; sleep 10; echo AFTER; }; f']) {
    const result = await cancelAfter(shell, 300, command);
    assert.equal(result.exitCode, 130, command);
    assert.equal(result.output, 'BEFORE\ncancelled\n', command);
  }
});

test('a command that outlives the shell timeout reports exit 124 after the output it had produced', async () => {
  const shell = await createShell({ commandTimeoutMs: 300 });
  const started = Date.now();
  const result = await shell.run('echo BEFORE; echo ERR >&2; sleep 10; echo AFTER');
  assert.ok(Date.now() - started < 3000);
  assert.equal(result.exitCode, 124);
  assert.equal(result.output, 'BEFORE\nERR\nerror: resource limit exceeded: execution timeout (0.3s)\n');
  assert.equal((await shell.run('echo next')).output, 'next\n');
});

test('a loop that keeps running after the cancel is stopped and the shell stays usable', async () => {
  const shell = await createShell();
  const result = await cancelAfter(shell, 300, 'while true; do sleep 1; done');
  assert.equal(result.exitCode, 130);
  assert.equal((await shell.run('echo alive')).output, 'alive\n');
});

test('exported variables and the working directory survive a cancelled command', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/sub');
  await shell.run('cd /workspace/sub');
  await shell.run('export KEPT=yes');
  await cancelAfter(shell, 200, 'sleep 5');
  assert.equal((await shell.run('pwd; echo $KEPT')).output, '/workspace/sub\nyes\n');
});

test('a failing git command exits non-zero with the error on stderr, so set -e stops the script', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/dead/.git');
  await shell.run('cd /workspace/dead');
  for (const command of ['git status', 'git add .', 'git diff', 'git log', 'git frobnicate', 'git checkout missing']) {
    const result = await shell.run(`${command} 2>/dev/null; echo rc=$?`);
    assert.equal(result.output, 'rc=1\n', command);
  }
  const stopped = await shell.run('set -e\ngit status\necho SAILED');
  assert.equal(stopped.exitCode, 1);
  assert.match(stopped.output, /^git: Could not find HEAD\.\n$/);
  const piped = await shell.run('set -e; git status && echo SAILED');
  assert.equal(piped.exitCode, 1);
  assert.doesNotMatch(piped.output, /SAILED/);
  const script = await shell.run("printf 'set -e\\ngit status\\necho SAILED\\n' > /workspace/run.sh; bash /workspace/run.sh; echo rc=$?");
  assert.match(script.output, /^rc=1\n/);
  assert.doesNotMatch(script.output, /SAILED/);
});

const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const leftBehind = (names) => names.filter((name) => existsSync(`/workspace/${name}`));

test('a cancelled call stops the background subshells it started, so none of them writes after the stop', async () => {
  const shell = await createShell();
  const shapes = {
    'fg-wait.txt': '(sleep 2; echo SUBSURVIVED > /workspace/fg-wait.txt) & wait',
    'fg-sleep.txt': '(sleep 2; echo SUBSURVIVED >/workspace/fg-sleep.txt) &\nsleep 30',
    'fg-group.txt': '(cd /workspace; (sleep 2; echo SUBSURVIVED > fg-group.txt) &) & wait',
    'fg-child.txt': 'bash -c "sleep 2; echo SUBSURVIVED > /workspace/fg-child.txt" & sleep 30',
  };
  for (const command of Object.values(shapes)) {
    const result = await cancelAfter(shell, 300, command);
    assert.equal(result.exitCode, 130, command);
    assert.equal(result.ok, false, command);
  }
  await settle(2600);
  assert.deepEqual(leftBehind(Object.keys(shapes)), []);
  assert.equal((await shell.run('jobs')).output, '');
  assert.equal((await shell.run('echo alive')).output, 'alive\n');
});

test('a killed spawned job leaves no file behind, not even an empty one, and does not truncate an existing one', async () => {
  const shell = await createShell();
  await shell.run('echo KEEP > /workspace/job-keep.txt');
  const commands = [
    '(sleep 2; echo SUBSURVIVED >/workspace/job-sub.txt) & wait',
    'cd /workspace\n(sleep 2; echo SUBSURVIVED >job-sub2.txt) &\nsleep 30',
    '(sleep 2; echo SUBSURVIVED > /workspace/job-keep.txt) & wait',
  ];
  const jobs = commands.map((command) => shell.spawn(command));
  await settle(300);
  for (const job of jobs) job.kill();
  for (const job of jobs) assert.equal((await job.done).exitCode, 130);
  await settle(2600);
  assert.deepEqual(leftBehind(['job-sub.txt', 'job-sub2.txt']), []);
  assert.equal((await shell.run('cat /workspace/job-keep.txt')).output, 'KEEP\n');
});

test('a cancelled call leaves a background job of an earlier call running', async () => {
  const shell = await createShell();
  await shell.run('(sleep 1; echo EARLIER > /workspace/earlier.txt) &');
  await cancelAfter(shell, 200, 'sleep 5');
  await settle(1400);
  assert.equal((await shell.run('cat /workspace/earlier.txt')).output, 'EARLIER\n');
});

test('hash -t prints the path of a known command and exits 0, and errors with exit 1 for an unknown one', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`${command}; echo rc=$?`)).output;
  assert.equal(await run('hash -t ls'), '/usr/bin/ls\nrc=0\n');
  assert.equal(await run('hash -t ls cat git'), 'ls\t/usr/bin/ls\ncat\t/usr/bin/cat\ngit\t/usr/bin/git\nrc=0\n');
  assert.equal(await run('hash -t nosuchcmd 2>&1'), 'bash: hash: nosuchcmd: not found\nrc=1\n');
  assert.equal(await run('hash -t 2>&1'), 'bash: hash: -t: option requires an argument\nrc=1\n');
  assert.equal(await run('hash -t ls nosuchcmd 2>/dev/null'), 'ls\t/usr/bin/ls\nrc=1\n');
  assert.equal(await run('hash -p /opt/custom/tool tool; hash -t tool ls'), 'tool\t/opt/custom/tool\nls\t/usr/bin/ls\nrc=0\n');
  assert.equal(await run('type hash'), 'hash is a shell builtin\nrc=0\n');
  assert.equal(await run('hash ls; hash -r; hash -t ls'), '/usr/bin/ls\nrc=0\n');
});

test('sleep takes bash durations, rejects bad ones, and ends the moment its call is cancelled', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('sleep 0.05 0.05; echo rc=$?')).output, 'rc=0\n');
  assert.equal((await shell.run('sleep 0.01s; echo rc=$?')).output, 'rc=0\n');
  assert.equal((await shell.run('sleep 2>&1; echo rc=$?')).output, 'sleep: missing operand\nrc=1\n');
  assert.equal((await shell.run('sleep abc 2>&1; echo rc=$?')).output, "sleep: invalid time interval 'abc'\nrc=1\n");
  const started = Date.now();
  const result = await cancelAfter(shell, 100, 'sleep 30');
  assert.equal(result.exitCode, 130);
  assert.ok(Date.now() - started < 1500);
});
