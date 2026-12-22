import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

globalThis.self ??= globalThis;
globalThis.Buffer = (await import('../web/shims/buffer.js')).Buffer;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url))) : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { JUST_BASH_VERSION } = await import('../web/shell-wrap.js');
const { existsSync, mkdirSync, statSync, writeFileSync } = await import('../web/shims/fs.js');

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

test('--version names the GNU release a command follows, then the in-page shell, and exits 0', async () => {
  const shell = await createShell();
  for (const name of ['ls', 'cp', 'rm', 'tree', 'timeout', 'rg', 'jq', 'curl', 'wget', 'bash', 'sh', 'cat', 'sed', 'awk', 'find']) {
    const result = await shell.run(`${name} --version`);
    assert.equal(result.exitCode, 0, name);
    assert.match(result.output, new RegExp(`^(?:.*GNU.*\\n)?${name} \\(in-page shell, just-bash ${JUST_BASH_VERSION.replaceAll('.', '\\.')}\\)\\n$`), name);
  }
  assert.equal((await shell.run('rg -V')).exitCode, 0);
  assert.equal((await shell.run('sed --version | grep -q GNU && ls --version | grep -q coreutils && echo gnu')).output, 'gnu\n');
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
    assert.equal(result.output, 'BEFORE\ncancelled\n[killed: stopped 1 running command; nothing this call started is still running]\n', command);
  }
});

test('a command that outlives the shell timeout reports exit 124 after the output it had produced', async () => {
  const shell = await createShell({ commandTimeoutMs: 300 });
  const started = Date.now();
  const result = await shell.run('echo BEFORE; echo ERR >&2; sleep 10; echo AFTER');
  assert.ok(Date.now() - started < 3000);
  assert.equal(result.exitCode, 124);
  assert.equal(result.output, 'BEFORE\nERR\nerror: resource limit exceeded: execution timeout (0.3s)\n[killed: stopped 1 running command; nothing this call started is still running]\n');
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

test('set takes -o inside a cluster of short options, as bash does, so set -euo pipefail works in a line, bash -c and a script file', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(command)).output;
  assert.equal(await run(`bash -c 'set -euo pipefail; false | true; echo unreachable'; echo rc=$?`), 'rc=1\n');
  assert.equal(await run(`bash -c 'set -ue -o pipefail; set +euo pipefail; false | true; echo rc=$?'`), 'rc=0\n');
  assert.equal(await run(`bash -c 'set -euo pipefail a b; echo "$#:$1:$2"'`), '2:a:b\n');
  assert.equal(await run(`bash -c 'set -oe pipefail; set -o | grep -E "^(errexit|pipefail) "'`), 'errexit        \ton\npipefail       \ton\n');
  assert.match(await run(`bash -c 'set -euo bogus' 2>&1; echo rc=$?`), /^bash: line 1: set: bogus: invalid option name\nrc=2\n$/);
  assert.equal(await run(`mkdir -p /workspace/setclusters && printf 'set -euo pipefail\\necho file-ok\\n' > /workspace/setclusters/a.sh && bash /workspace/setclusters/a.sh && chmod +x /workspace/setclusters/a.sh && /workspace/setclusters/a.sh`), 'file-ok\nfile-ok\n');
  assert.equal(await run(`set -euo pipefail; echo "set -euo pipefail"; set +euo pipefail`), 'set -euo pipefail\n');
});

test('trap runs an EXIT handler when the call, bash -c or script that set it ends, by its end, exit or set -e, with its functions, its last variables and $?', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(command)).output;
  assert.equal(await run(`trap 'echo bye $?' EXIT; echo t1`), 't1\nbye 0\n');
  assert.equal(await run('echo next'), 'next\n');
  assert.equal(await run(`bash -c 'tmp=/a; trap "echo cleaning \\$tmp" EXIT; tmp=/b; exit 3'; echo rc=$?`), 'cleaning /b\nrc=3\n');
  await run(`mkdir -p /workspace/traps && printf 'set -euo pipefail\\ncleanup() {\\n  echo "cleanup $1 rc=$?"\\n  rm -rf "$tmp"\\n}\\ntmp=$(mktemp -d)\\necho "$tmp" > /workspace/traps/made\\ntrap "cleanup now" EXIT\\necho work\\nfalse\\necho unreachable\\n' > /workspace/traps/a.sh`);
  assert.equal(await run('bash /workspace/traps/a.sh; echo rc=$?'), 'work\ncleanup now rc=1\nrc=1\n');
  assert.equal(await run('test -e "$(cat /workspace/traps/made)"; echo gone=$?'), 'gone=1\n');
  assert.equal(await run(`cd /tmp && trap 'pwd' EXIT; cd /workspace`), '/workspace\n');
  assert.equal(await run(`trap 'echo x' EXIT INT; trap -p; trap - EXIT; trap`), "trap -- 'echo x' EXIT\ntrap -- 'echo x' SIGINT\ntrap -- 'echo x' SIGINT\n");
  assert.equal(await run(`trap 'y' BOGUS 2>&1; echo rc=$?`), 'bash: trap: BOGUS: invalid signal specification\nrc=1\n');
  assert.equal(await run(`trap 'echo e' ERR 2>&1; echo rc=$?; false`), 'rc=0\ne\n');
  assert.equal(await run('false; echo next; trap -p'), 'next\n');
  assert.equal(await run('trap -l | head -1'), ' 1) SIGHUP\t 2) SIGINT\t 3) SIGQUIT\t 4) SIGILL\t 5) SIGTRAP\n');
});

test('bash and sh take options before a script file, -c or -s, as bash does: -x, -e, -euo pipefail, -n, -O, --, and -l, -i and --norc, which change nothing in the page, and leave a script\'s own --help to the script', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/bashopts && ${command}`)).output;
  await shell.run(`mkdir -p /workspace/bashopts && cd /workspace/bashopts && printf '#!/bin/bash\\necho "0=$0 1=$1 n=$#"\\nfalse\\necho after\\n' > s.sh && printf 'if then\\n' > bad.sh`);
  assert.equal(await run('bash -x s.sh a 2>/dev/null'), '0=s.sh 1=a n=1\nafter\n');
  assert.equal(await run('bash -x s.sh a 2>trace.txt >/dev/null; cat trace.txt'), "+ echo '0=s.sh 1=a n=1'\n+ false\n+ echo after\n");
  assert.equal(await run('bash -e s.sh a; echo rc=$?'), '0=s.sh 1=a n=1\nrc=1\n');
  assert.equal(await run('bash -euo pipefail s.sh a b; echo rc=$?'), '0=s.sh 1=a n=2\nrc=1\n');
  assert.equal(await run('bash -- s.sh z; echo rc=$?'), '0=s.sh 1=z n=1\nafter\nrc=0\n');
  assert.equal(await run('bash -n s.sh; echo rc=$?'), 'rc=0\n');
  assert.match(await run('bash -n bad.sh 2>&1; echo rc=$?'), /^bad\.sh: line 2: syntax error: unexpected end of file\nrc=2\n$/);
  assert.equal(await run(`bash -lc 'echo hi $0'`), 'hi bash\n');
  assert.equal(await run(`bash -ec 'false; echo no'; echo rc=$?`), 'rc=1\n');
  assert.equal(await run(`sh -e -c 'false; echo no'; echo rc=$?`), 'rc=1\n');
  assert.equal(await run(`echo 'echo from-stdin $# $1' | bash -s a b`), 'from-stdin 2 a\n');
  assert.equal(await run(`bash -O nullglob -c 'echo /nonexistent*'`), '\n');
  assert.equal(await run(`bash --norc --noprofile -i -c 'echo plain $0' nm`), 'plain nm\n');
  assert.equal(await run('bash -e missing.sh 2>&1; echo rc=$?'), 'bash: missing.sh: No such file or directory\nrc=127\n');
  assert.equal(await run('bash -c 2>&1; echo rc=$?'), 'bash: -c: option requires an argument\nrc=2\n');
  assert.equal(await run('chmod +x s.sh && ./s.sh --help 2>&1; bash s.sh --help; bash -c \'echo "$0 $1"\' name --help'), '0=./s.sh 1=--help n=1\nafter\n0=s.sh 1=--help n=1\nafter\nname --help\n');
});

test('a command with no command word has status 0 or its last command substitution\'s, so set -e survives an assignment after a failed test, and cmd || rc=$? still reads the failure', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(command)).output;
  assert.equal(await run(`bash -c 'set -e; if false; then :; else x=1; fi; echo done=$x'`), 'done=1\n');
  assert.equal(await run(`bash -c 'set -e; [[ -n "" ]] && echo yes; y=2; echo y=$y'`), 'y=2\n');
  assert.equal(await run(`bash -c 'set -e; f() { if false; then :; else v=(a b); fi; }; f; echo ok=\${#v[@]}'`), 'ok=2\n');
  assert.equal(await run(`bash -c 'false || rc=$?; echo rc=$rc'`), 'rc=1\n');
  assert.equal(await run(`bash -c 'false; x=1; echo st=$?'`), 'st=0\n');
  assert.equal(await run(`bash -c 'x=$(exit 3); echo st=$?'`), 'st=3\n');
  assert.equal(await run(`bash -c 'false; y=$(( $? + 1 )) m=(a $? b); echo "$y \${m[*]}"'`), '2 a 1 b\n');
  assert.equal(await run(`mkdir -p /workspace/barestatus && cd /workspace/barestatus && false; > made; echo st=$?; ls made`), 'st=0\nmade\n');
  assert.equal(await run('set -x; false || z=1; set +x'), '+ false\n+ z=1\n+ set +x\n');
});

test('cmp compares two files byte by byte as GNU cmp does: silent when equal, the first difference, -s, -l, EOF on the shorter file, stdin, and status 2 for a missing file', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/cmpcase && ${command}`)).output;
  await shell.run(`mkdir -p /workspace/cmpcase && cd /workspace/cmpcase && printf 'a\\nb\\n' > a && printf 'a\\nb\\n' > same && printf 'a\\nc\\n' > c && printf 'a\\n' > short && : > empty`);
  assert.equal(await run('cmp a same; echo rc=$?'), 'rc=0\n');
  assert.equal(await run('cmp a c; echo rc=$?'), 'a c differ: byte 3, line 2\nrc=1\n');
  assert.equal(await run('cmp -s a c; echo rc=$?'), 'rc=1\n');
  assert.equal(await run('cmp -l a c; echo rc=$?'), '3 142 143\nrc=1\n');
  assert.equal(await run('cmp short a 2>&1; echo rc=$?'), 'cmp: EOF on short after byte 2, line 1\nrc=1\n');
  assert.equal(await run('cmp empty a 2>&1; echo rc=$?'), 'cmp: EOF on empty which is empty\nrc=1\n');
  assert.equal(await run(`printf 'a\\nb\\n' | cmp a - ; echo rc=$?`), 'rc=0\n');
  assert.equal(await run('cmp a nope 2>&1; echo rc=$?'), 'cmp: nope: No such file or directory\nrc=2\n');
});

test('a script started by env, exec, command, timeout, xargs or find -exec runs by its #! line as when it is run by its path, and env exports its variables to the script', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/launchers && ${command}`)).output;
  await shell.run(`mkdir -p /workspace/launchers && cd /workspace/launchers && printf '#!/usr/bin/env bash\\nset -euo pipefail\\nif false; then :; else got=1; fi\\necho "0=$0 1=\${1:-} FOO=\${FOO:-} got=$got"\\n' > s.sh && chmod +x s.sh`);
  assert.equal(await run('env FOO=3 ./s.sh a'), '0=./s.sh 1=a FOO=3 got=1\n');
  assert.equal(await run('env FOO=3 bash s.sh a'), '0=s.sh 1=a FOO=3 got=1\n');
  assert.equal(await run('export FOO=9; env -u FOO ./s.sh a; env -i FOO=5 ./s.sh b; unset FOO'), '0=./s.sh 1=a FOO= got=1\n0=./s.sh 1=b FOO=5 got=1\n');
  assert.equal(await run(`bash -c 'exec ./s.sh a'`), '0=./s.sh 1=a FOO= got=1\n');
  assert.equal(await run('command ./s.sh a; command -v ./s.sh'), '0=./s.sh 1=a FOO= got=1\n./s.sh\n');
  assert.equal(await run('timeout 5 ./s.sh a'), '0=./s.sh 1=a FOO= got=1\n');
  assert.equal(await run('echo x | xargs ./s.sh; find . -name s.sh -exec ./s.sh {} \\;'), '0=./s.sh 1=x FOO= got=1\n0=./s.sh 1=./s.sh FOO= got=1\n');
  const traced = await run('set -x; env FOO=2 ./s.sh q >/dev/null; set +x');
  assert.match(traced, /^\+ env FOO=2 \.\/s\.sh q$/m);
  assert.doesNotMatch(traced, /__thebird/);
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
  assert.match(script.output, /^git: Could not find HEAD\.\nrc=1\n$/);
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
  assert.equal(await run('hash ls; hash -t ls'), '/usr/bin/ls\nrc=0\n');
  assert.equal(await run('hash ls cat git; hash -t ls cat git'), 'ls\t/usr/bin/ls\ncat\t/usr/bin/cat\ngit\t/usr/bin/git\nrc=0\n');
  assert.equal(await run('hash -t nosuchcmd 2>&1'), 'bash: hash: nosuchcmd: not found\nrc=1\n');
  assert.equal(await run('hash -t 2>&1'), 'bash: hash: -t: option requires an argument\nrc=1\n');
  assert.equal(await run('hash ls; hash -t ls nosuchcmd 2>/dev/null'), 'ls\t/usr/bin/ls\nrc=1\n');
  assert.equal(await run('hash ls; hash -p /opt/custom/tool tool; hash -t tool ls'), 'tool\t/opt/custom/tool\nls\t/usr/bin/ls\nrc=0\n');
  assert.equal(await run('type hash'), 'hash is a shell builtin\nrc=0\n');
  assert.equal(await run('hash ls; hash -r; hash -t ls 2>&1'), 'bash: hash: ls: not found\nrc=1\n');
});

test('sleep takes bash durations, rejects bad ones, and ends the moment its call is cancelled', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('sleep 0.05 0.05; echo rc=$?')).output, 'rc=0\n');
  assert.equal((await shell.run('sleep 0.01s; echo rc=$?')).output, 'rc=0\n');
  assert.equal((await shell.run('sleep 2>&1; echo rc=$?')).output, "sleep: missing operand\nTry 'sleep --help' for more information.\nrc=1\n");
  assert.equal((await shell.run('sleep abc 2>&1; echo rc=$?')).output, "sleep: invalid time interval 'abc'\nTry 'sleep --help' for more information.\nrc=1\n");
  const started = Date.now();
  const result = await cancelAfter(shell, 100, 'sleep 30');
  assert.equal(result.exitCode, 130);
  assert.ok(Date.now() - started < 1500);
});

test('ls -la dates the . and .. rows from the directories themselves, not from the epoch', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/lsdates/inner');
  const listing = (await shell.run('ls -la /workspace/lsdates/inner')).output;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();
  const today = `${months[now.getMonth()]} ${String(now.getDate()).padStart(2, ' ')}`;
  assert.match(listing, new RegExp(`^total 8\\ndrwxr-xr-x 2 user user 4096 ${today} \\d\\d:\\d\\d \\.\\ndrwxr-xr-x 3 user user 4096 ${today} \\d\\d:\\d\\d \\.\\.\\n$`));
});

test('ls -l shows the modes the file system holds, so it agrees with test -x for command stubs and for chmod', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(command)).output;
  assert.match(await run('ls -l /usr/bin/ls'), /^-rwxr-xr-x 1 user user +\d+ .+ \/usr\/bin\/ls\n$/);
  assert.equal(await run('test -x /usr/bin/ls; echo $?'), '0\n');
  assert.match(await run('cd /usr/bin; ls -l cat'), /^-rwxr-xr-x /);
  const listing = await run('ls -l /usr/bin');
  const rows = listing.split('\n').filter((line) => /^[-d][rwx-]{9} /.test(line));
  assert.ok(rows.length > 10);
  assert.deepEqual(rows.filter((row) => !row.startsWith('-rwxr-xr-x ')), []);
  await run('echo hi > /workspace/modes.txt; mkdir -p /workspace/modes-dir');
  assert.match(await run('ls -l /workspace/modes.txt'), /^-rw-r--r-- /);
  assert.equal(await run('test -x /workspace/modes.txt; echo $?'), '1\n');
  await run('chmod 755 /workspace/modes.txt');
  assert.match(await run('ls -l /workspace/modes.txt'), /^-rwxr-xr-x /);
  assert.equal(await run('test -x /workspace/modes.txt; echo $?'), '0\n');
  await run('chmod 600 /workspace/modes.txt');
  assert.match(await run('ls -l /workspace/modes.txt'), /^-rw------- /);
  assert.equal(await run('test -x /workspace/modes.txt; echo $?'), '1\n');
  assert.match(await run('ls -ld /workspace/modes-dir'), /^drwxr-xr-x /);
  const inDir = await run('cd /workspace; ls -la | grep modes.txt');
  assert.match(inDir, /^-rw------- .* modes\.txt\n$/);
  assert.match(await run('cd /workspace; ls -ldF modes.txt modes-dir'), /drwxr-xr-x .* modes-dir\/\n[\s\S]*-rw------- .* modes\.txt\n/);
  assert.equal(await run('ls /usr/bin/ls'), '/usr/bin/ls\n');
  assert.equal(await run('test -x /usr/bin/nosuchcmd; echo $?'), '1\n');
});

test('kill %N stops a background job started with & and an unknown job is a clear failure', async () => {
  const shell = await createShell();
  const result = await shell.run('sleep 30 &\nsleep 0.2; kill %1; wait; echo end');
  assert.equal(result.output, '[1] started\nend\n');
  const missing = await shell.run('kill %9');
  assert.equal(missing.ok, false);
  assert.equal(missing.exitCode, 1);
  assert.match(missing.output, /kill: %9: no such job/);
});

test('node -e gives its arguments to process.argv after the node path, as node does, and a script keeps its own path first', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('node -e "console.log(JSON.stringify(process.argv))" foo bar')).output, '["/usr/bin/node","foo","bar"]\n');
  assert.equal((await shell.run('node -p "[process.argv0, process.execPath].join()"; command -v node')).output, 'node,/usr/bin/node\n/usr/bin/node\n');
  assert.equal((await shell.run('node -p "process.argv.slice(1).join()" x y')).output, 'x,y\n');
  await shell.run("printf 'console.log(JSON.stringify(process.argv.slice(1)))\\n' > /workspace/argv.js");
  assert.equal((await shell.run('node /workspace/argv.js a b')).output, '["/workspace/argv.js","a","b"]\n');
});

test('an uncaught error names the throw\'s own line and column on the first line too, and no frame of the module wrapper follows the script\'s frames', async () => {
  const shell = await createShell();
  await shell.run("printf 'function boom() { throw new Error(\"first line\"); }\\nboom();\\n' > /workspace/first-line.js");
  const result = await shell.run('node /workspace/first-line.js');
  assert.equal(result.exitCode, 1);
  assert.match(result.output, /^\/workspace\/first-line\.js:1\nfunction boom\(\) \{ throw new Error\("first line"\); \}\n {18}\^\n\nError: first line\n    at boom \(\/workspace\/first-line\.js:1:25\)\n    at Object\.<anonymous> \(\/workspace\/first-line\.js:2:1\)\n/);
  assert.equal(result.output.match(/first-line\.js/g).length, 3);
});

test('a script that throws at once does not take the shell\'s timers with it: sleep and the next command still run', async () => {
  const shell = await createShell();
  await shell.run("printf 'throw new Error(\"at once\")\\n' > /workspace/throws.js");
  const started = Date.now();
  const watchdog = new Promise((resolve) => {
    const poll = () => (Date.now() - started > 5000 ? resolve({ output: 'still running after 5 s' }) : setImmediate(poll));
    poll();
  });
  const result = await Promise.race([shell.run('node /workspace/throws.js 2>/dev/null; sleep 0.1; echo next'), watchdog]);
  assert.equal(result.output, 'next\n');
  assert.equal(await new Promise((resolve) => setTimeout(() => resolve('fired'), 10)), 'fired');
});

test('npm test and npm run run their scripts in the shell\'s own environment: builtins, node and the caller\'s variables are all there', async () => {
  const shell = await createShell();
  mkdirSync('/workspace/scripts-env', { recursive: true });
  writeFileSync('/workspace/scripts-env/package.json', JSON.stringify({ name: 'scripts-env', version: '1.0.0', scripts: { test: 'echo testing && node -e "console.log(6*7)"', env: "printenv HOME; echo $npm_lifecycle_event; printf 'a\\nb\\n' | wc -l" } }));
  const tested = await shell.run('cd /workspace/scripts-env && npm test');
  assert.equal(tested.exitCode, 0, tested.output);
  assert.equal(tested.output, '\n> scripts-env@1.0.0 test\n> echo testing && node -e "console.log(6*7)"\n\ntesting\n42\n');
  const env = await shell.run('cd /workspace/scripts-env && npm run env');
  assert.equal(env.exitCode, 0, env.output);
  assert.match(env.output, /\n\n\/workspace\nenv\n2\n$/);
});

test('running a script with node leaves the script file as it was: its modification time does not move', async () => {
  const shell = await createShell();
  await shell.run("printf 'console.log(\"ran\")\\n' > /workspace/untouched.js");
  const before = statSync('/workspace/untouched.js').mtimeMs;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await shell.run('node /workspace/untouched.js')).output, 'ran\n');
  assert.equal(statSync('/workspace/untouched.js').mtimeMs, before);
});

test('a script with a #! line keeps its line numbers: the throw is reported on the line it is on', async () => {
  const shell = await createShell();
  await shell.run("printf '#!/usr/bin/env node\\nfunction boom() { throw new Error(\"second line\"); }\\nboom();\\n' > /workspace/shebang.js");
  const result = await shell.run('node /workspace/shebang.js');
  assert.equal(result.exitCode, 1);
  assert.match(result.output, /^\/workspace\/shebang\.js:2\n.*\n {18}\^\n\nError: second line\n    at boom \(\/workspace\/shebang\.js:2:25\)\n    at Object\.<anonymous> \(\/workspace\/shebang\.js:3:1\)\n/);
  await shell.run("printf '#!/usr/bin/env node' > /workspace/only-shebang.js");
  assert.equal((await shell.run('node /workspace/only-shebang.js; echo $?')).output, '0\n');
});

test('uname -m and -a name the same architecture as node\'s process.arch', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('uname -m; uname -a; node -p "process.arch + \' \' + require(\'os\').arch()"')).output, 'x86_64\nLinux localhost in-page thebird x86_64 GNU/Linux\nx64 x64\n');
  assert.equal((await shell.run('uname -p -i')).output, 'unknown unknown\n');
});

test('an uncaught error in a script prints stack frames with the script path and the line of the throw', async () => {
  const shell = await createShell();
  await shell.run("printf 'function f() {\\n  throw new Error(\"boom\");\\n}\\nf();\\n' > /workspace/throws.js");
  const result = await shell.run('node /workspace/throws.js');
  assert.equal(result.exitCode, 1);
  assert.match(result.output, /^\/workspace\/throws\.js:2\n  throw new Error\("boom"\);\n  \^\n\nError: boom\n    at f \(\/workspace\/throws\.js:2:9\)\n    at Object\.<anonymous> \(\/workspace\/throws\.js:4:1\)/);
});

test('in-page git status, log and config read like git: a long status by default, log formats, per-repository user config as the author, and a loud refusal of the flags it does not take', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitread && ${command} 2>&1`)).output;
  await shell.run('mkdir -p /workspace/gitread && cd /workspace/gitread && git init -q && echo a > a.txt && echo b > b.txt');
  assert.equal(await run('git status'), 'On branch master\n\nNo commits yet\n\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n\ta.txt\n\tb.txt\n\nnothing added to commit but untracked files present (use "git add" to track)\n');
  assert.equal(await run('git status -sb'), '## master\n?? a.txt\n?? b.txt\n');
  assert.equal(await run('git status --porcelain'), '?? a.txt\n?? b.txt\n');
  assert.equal(await run('git config user.name; echo "rc=$?"'), 'rc=1\n');
  await run('git config user.name "Ada Lovelace" && git config user.email ada@example.com');
  assert.equal(await run('git config user.email'), 'ada@example.com\n');
  const listed = await run('git config --list');
  assert.match(listed, /^user\.name=Ada Lovelace$/m);
  assert.match(listed, /^user\.email=ada@example\.com$/m);
  assert.match(await run('git config --global user.name x'), /--global is not supported/);
  assert.match(await run('git config --list --show-origin'), /git config --list --show-origin is not supported in the in-page shell/);
  await run('git add a.txt && echo c >> b.txt');
  assert.equal(await run('git status'), 'On branch master\n\nNo commits yet\n\nChanges to be committed:\n  (use "git rm --cached <file>..." to unstage)\n\tnew file:   a.txt\n\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n\tb.txt\n\n');
  await shell.run('cd /workspace/gitread && printf "# r\\n" > README.md && cp README.md AGENTS.md && cp README.md ARCHITECTURE.md && cp README.md DESIGN.md && git add -A && git commit -q -m first -m "the body"');
  assert.equal(await run('git status'), 'On branch master\nnothing to commit, working tree clean\n');
  assert.match(await run('git log'), /^commit [0-9a-f]{40}\nAuthor: Ada Lovelace <ada@example\.com>\nDate:   \w{3} \w{3} \d+ \d\d:\d\d:\d\d \d{4} [+-]\d{4}\n\n    first\n\n    the body\n$/);
  assert.match(await run("git log --format='%h|%an|%ae|%s|%b'"), /^[0-9a-f]{7}\|Ada Lovelace\|ada@example\.com\|first\|the body\n$/);
  assert.match(await run('git log --oneline -n 1'), /^[0-9a-f]{7} first\n$/);
  assert.equal(await run('git log -0'), '');
  await run('echo changed > a.txt');
  assert.equal(await run('git status'), 'On branch master\nChanges not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n\tmodified:   a.txt\n\nno changes added to commit (use "git add" and/or "git commit -a")\n');
  assert.match(await run('git diff'), /^diff --git a\/a\.txt b\/a\.txt\n(index [0-9a-f]{7}\.\.[0-9a-f]{7} 100644\n)?--- a\/a\.txt\n\+\+\+ b\/a\.txt\n(@@ -1 \+1 @@\n)?-a\n\+changed\n$/);
  for (const [command, refusal] of [['git log --reverse', /git log --reverse is not supported/], ['git log --format=fuller', /--format=fuller is not supported/], ['git status --ignored', /git status --ignored is not supported/], ['git diff --word-diff', /git diff --word-diff is not supported/]]) {
    const refused = await run(`${command}; echo rc=$?`);
    assert.match(refused, refusal, command);
    assert.match(refused, /^rc=1$/m, command);
  }
});

test('in-page git status lists untracked paths after the tracked changes and shows an untracked directory as dir/, as git does, unless -uall or -uno', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitstatusu && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitstatusu/src && cd /workspace/gitstatusu && git init -q && echo a > a.txt && echo z > src/z.txt && git add -A');
  await run('mkdir -p fresh/deep src/new && echo 1 > fresh/deep/1.txt && echo 2 > fresh/2.txt && echo n > src/new/n.txt && echo m > src/m.txt && echo b > b.txt');
  assert.equal(await run('git status --short'), 'A  a.txt\nA  src/z.txt\n?? b.txt\n?? fresh/\n?? src/m.txt\n?? src/new/\n');
  assert.equal(await run('git status -s -uall'), 'A  a.txt\nA  src/z.txt\n?? b.txt\n?? fresh/2.txt\n?? fresh/deep/1.txt\n?? src/m.txt\n?? src/new/n.txt\n');
  assert.equal(await run('git status -s --untracked-files=no'), 'A  a.txt\nA  src/z.txt\n');
  assert.match(await run('git status'), /Untracked files:\n  \(use "git add <file>\.\.\." to include in what will be committed\)\n\tb\.txt\n\tfresh\/\n\tsrc\/m\.txt\n\tsrc\/new\/\n/);
});

test('in-page git stages with -A, -u, a directory and a file, unstages with reset and restore --staged, and rejects a pathspec that matches nothing', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitcase && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitcase && cd /workspace/gitcase && git init');
  await shell.run('cd /workspace/gitcase && mkdir -p src && echo a > top.txt && echo b > src/a.txt && echo c > src/b.txt');
  assert.equal(await run('git add -A'), '');
  assert.match(await run('git status -s'), /A  top\.txt[\s\S]*A  src\/a\.txt|A  src\/a\.txt[\s\S]*A  top\.txt/);
  assert.equal(await run('git reset top.txt'), '');
  assert.match(await run('git status --short'), /\?\? top\.txt/);
  assert.equal(await run('git restore --staged src/a.txt'), '');
  assert.equal(await run('git add src'), '');
  assert.equal(await run('git rm --cached src/b.txt'), "rm 'src/b.txt'\n");
  assert.match(await run('git add nonexistent.txt'), /pathspec 'nonexistent\.txt' did not match any files/);
  assert.match(await run('git add --bogus'), /git add --bogus is not supported in the in-page shell/);
  assert.match(await run('git commit --amend'), /not supported/);
  assert.equal((await shell.run('cd /workspace/gitcase && git add nonexistent.txt')).exitCode, 128);
});

test('in-page git commit says what its gate requires, prints git\'s summary, and is authored by the repository\'s user.name and user.email', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitsummary && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitsummary && cd /workspace/gitsummary && git init -q && printf "a\\nb\\n" > code.txt');
  await run('git add code.txt');
  const refused = await shell.run('cd /workspace/gitsummary && git commit -m first');
  assert.equal(refused.exitCode, 1);
  assert.match(refused.output, /^git: commit refused by the in-page commit gate, which every commit made in this shell must pass\. Failed checks:\n  docs: README\.md, AGENTS\.md, ARCHITECTURE\.md, DESIGN\.md must be committed at the repository root, and every repository path they name in backticks must be in the commit\. not committed: README\.md, AGENTS\.md, ARCHITECTURE\.md, DESIGN\.md\nNothing was committed; fix these and run git commit again\.$/m);
  await run('for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done; git add -A');
  await run('git config user.name "Test User"');
  const half = await shell.run('cd /workspace/gitsummary && git commit -m first');
  assert.equal(half.exitCode, 1);
  assert.match(half.output, /Author identity unknown: user\.email is not set/);
  await run('git config user.email test@example.com');
  assert.match(await run('git commit -m "first line" -m "body"'), /^\[[\w-]+ \(root-commit\) [0-9a-f]{7}\] first line\n 5 files changed, 6 insertions\(\+\)\n create mode 100644 AGENTS\.md\n create mode 100644 ARCHITECTURE\.md\n create mode 100644 DESIGN\.md\n create mode 100644 README\.md\n create mode 100644 code\.txt\n$/);
  await run('printf "a\\nc\\nd\\n" > code.txt && echo x > new.txt && git add -A');
  assert.match(await run('git commit -m second'), /^\[[\w-]+ [0-9a-f]{7}\] second\n 2 files changed, 3 insertions\(\+\), 1 deletion\(-\)\n create mode 100644 new\.txt\n$/);
  await run('rm code.txt && git add -A');
  assert.match(await run('git commit -m third'), /^\[[\w-]+ [0-9a-f]{7}\] third\n 1 file changed, 3 deletions\(-\)\n delete mode 100644 code\.txt\n$/);
  assert.equal(await run('git log -1 --format="%an <%ae>"'), 'Test User <test@example.com>\n');
});

test('a node program prints its console arguments as Node formats them, and nothing reaches the page console', async () => {
  const shell = await createShell();
  const leaked = [];
  const real = { log: console.log, error: console.error };
  console.log = (...args) => leaked.push(args);
  console.error = (...args) => leaked.push(args);
  try {
    const result = await shell.run(`node -e "console.log({ a: 1, b: [1, 2] }); console.log([1, 'x']); console.log('%s=%d', 'n', 5, 'rest', { r: true }); console.log(null, undefined, 3n); console.error('to', 'stderr')"`);
    assert.equal(result.output, "{ a: 1, b: [ 1, 2 ] }\n[ 1, 'x' ]\nn=5 rest { r: true }\nnull undefined 3n\nto stderr\n");
  } finally {
    Object.assign(console, real);
  }
  assert.deepEqual(leaked, []);
});

test('git init creates the repository in the directory it is given, quietly with -q, with -b as its first branch', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/initcase && cd /workspace/initcase');
  assert.equal((await shell.run('cd /workspace/initcase && git init -q fresh/repo')).output, '');
  assert.equal(existsSync('/workspace/initcase/fresh/repo/.git/HEAD'), true);
  assert.equal(existsSync('/workspace/initcase/.git'), false);
  assert.equal((await shell.run('cd /workspace/initcase && git init -b trunk ../initcase/other')).output, 'Initialized empty Git repository in /workspace/initcase/other/.git/\n');
  assert.match((await shell.run('cat /workspace/initcase/other/.git/HEAD')).output, /refs\/heads\/trunk/);
  assert.doesNotMatch((await shell.run('cd /workspace/initcase/fresh/repo && echo x > f && git add f && git commit -qam init')).output, /not supported/);
  const bad = await shell.run('cd /workspace/initcase && git init --bare');
  assert.equal(bad.exitCode, 1);
  assert.match(bad.output, /git init --bare is not supported/);
});

test('uname, id, nproc and mktemp exist in the page shell, and mktemp makes a file or a directory that is really there', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('uname')).output, 'Linux\n');
  assert.match((await shell.run('uname -a')).output, /^Linux localhost .* x86_64 GNU\/Linux\n$/);
  assert.equal((await shell.run('id -un')).output, (await shell.run('whoami')).output);
  assert.match((await shell.run('id')).output, /^uid=1000\(user\) gid=1000\(user\)/);
  assert.match((await shell.run('nproc')).output, /^\d+\n$/);
  const file = (await shell.run('mktemp')).output.trim();
  const directory = (await shell.run('mktemp -d')).output.trim();
  assert.match(file, /^\/tmp\/tmp\.[a-zA-Z0-9]{10}$/);
  assert.equal(existsSync(file), true);
  assert.equal(existsSync(directory), true);
  assert.equal((await shell.run('mktemp nox')).exitCode, 1);
});

test('node exits with process.exitCode when a script ends on its own or calls process.exit(), emits exit, and runs nothing after process.exit() that a catch could print', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('node -e "process.exitCode = 3"; echo "rc=$?"')).output, 'rc=3\n');
  assert.equal((await shell.run(`node -e "process.on('exit', (code) => console.log('exit', code)); process.exitCode = 2"; echo "rc=$?"`)).output, 'exit 2\nrc=2\n');
  assert.equal((await shell.run('node -e "process.exitCode = 4; process.exit()"; echo "rc=$?"')).output, 'rc=4\n');
  mkdirSync('/workspace/exit-caught', { recursive: true });
  writeFileSync('/workspace/exit-caught/main.js', "process.on('exit', (code) => console.log('exit listener', code));\nasync function main() {\n  console.log('working');\n  process.exit(3);\n}\nmain().catch((error) => {\n  console.error('main failed:', error);\n  process.exit(1);\n  console.log('ran on');\n}).catch((error) => {\n  console.log('caught again', error.message);\n});\ntry {\n  process.exit(0);\n} catch (error) {\n  console.log('caught', error.message);\n}\n");
  assert.equal((await shell.run('cd /workspace/exit-caught && node main.js; echo "rc=$?"')).output, 'working\nexit listener 3\nrc=3\n');
});

test('require.main is the module node was asked to run, in that script and in what it requires', async () => {
  mkdirSync('/workspace/main-module', { recursive: true });
  writeFileSync('/workspace/main-module/lib.js', 'module.exports = { libIsMain: require.main === module, mainFile: require.main && require.main.filename };\n');
  writeFileSync('/workspace/main-module/cli.js', "const lib = require('./lib.js');\nif (require.main === module) console.log('direct', JSON.stringify(lib));\n");
  const shell = await createShell();
  assert.equal((await shell.run('cd /workspace/main-module && node cli.js')).output, 'direct {"libIsMain":false,"mainFile":"/workspace/main-module/cli.js"}\n');
  assert.equal((await shell.run('cd /workspace/main-module && node -e "console.log(require.main)"')).output, 'undefined\n');
});

test('os.homedir() is $HOME and os.tmpdir() is $TMPDIR or /tmp, as in Node', async () => {
  const shell = await createShell();
  assert.equal((await shell.run(`node -e "const os = require('os'); console.log(os.homedir(), os.tmpdir(), os.homedir === require('node:os').homedir)"`)).output, '/workspace /tmp true\n');
  assert.equal((await shell.run(`HOME=/home/ada TMPDIR=/var/tmp/ node --input-type=module -e "import { homedir, tmpdir } from 'node:os'; console.log(homedir(), tmpdir())"`)).output, '/home/ada /var/tmp\n');
});

test('assert has the loose equal, notEqual, deepEqual and notDeepEqual, and assert/strict maps them to the strict forms', async () => {
  const shell = await createShell();
  const script = [
    "const assert = require('assert');",
    "assert.equal(1, '1'); assert.notEqual(1, 2); assert.deepEqual({ a: [1] }, { a: ['1'] }); assert.notDeepEqual({ a: 1 }, { a: 2 });",
    "for (const check of [() => require('assert/strict').equal(1, '1'), () => assert.strict.deepEqual({ a: 1 }, { a: '1' }), () => assert.strictEqual(1, 2), () => assert.equal(1, 2)]) {",
    "  try { check(); console.log('passed'); } catch (error) { console.log(error.code, JSON.stringify(error.message)); }",
    '}',
  ].join('\n');
  writeFileSync('/workspace/asserts.js', `${script}\n`);
  assert.equal((await shell.run('node /workspace/asserts.js')).output, [
    'ERR_ASSERTION "Expected values to be strictly equal:\\n\\n1 !== \'1\'\\n"',
    'ERR_ASSERTION "Expected values to be strictly deep-equal:\\n\\n{\\"a\\":1}\\n\\nshould equal\\n\\n{\\"a\\":\\"1\\"}\\n"',
    'ERR_ASSERTION "Expected values to be strictly equal:\\n\\n1 !== 2\\n"',
    'ERR_ASSERTION "1 == 2"',
    '',
  ].join('\n'));
});

test('node:test runs a file\'s tests with the spec report, and node --test finds the test files and fails when one does', async () => {
  mkdirSync('/workspace/node-test/test', { recursive: true });
  mkdirSync('/workspace/node-test/node_modules/dep', { recursive: true });
  writeFileSync('/workspace/node-test/sum.test.js', [
    "const test = require('node:test');",
    "const assert = require('node:assert');",
    "test('adds', () => { assert.strictEqual(1 + 1, 2); });",
    "test('waits', async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });",
    "test('nests', async (t) => { await t.test('inner', () => {}); });",
    "test.skip('later', () => { throw new Error('never runs'); });",
    '',
  ].join('\n'));
  writeFileSync('/workspace/node-test/test/suite.mjs', [
    "import { describe, it, beforeEach, mock } from 'node:test';",
    "import assert from 'node:assert/strict';",
    'let runs = 0;',
    "describe('suite', () => {",
    '  beforeEach(() => { runs += 1; });',
    "  it('first', () => assert.equal(runs, 1));",
    "  it('mocks', () => { const twice = mock.fn((x) => x * 2); twice(3); assert.equal(twice.mock.calls[0].result, 6); });",
    '});',
    '',
  ].join('\n'));
  writeFileSync('/workspace/node-test/node_modules/dep/x.test.js', "throw new Error('node_modules is not searched');\n");
  writeFileSync('/workspace/node-test/broken.js', "const test = require('node:test');\ntest('breaks', () => { require('node:assert').strictEqual(1, 2); });\n");
  const shell = await createShell();
  const plain = (output) => output.replace(/\(\d+(?:\.\d+)?ms\)/g, '(ms)').replace(/duration_ms [\d.]+/, 'duration_ms N');
  const single = await shell.run('cd /workspace/node-test && node sum.test.js; echo "rc=$?"');
  assert.equal(plain(single.output), '✔ adds (ms)\n✔ waits (ms)\n▶ nests\n  ✔ inner (ms)\n✔ nests (ms)\n﹣ later (ms) # SKIP\nℹ tests 5\nℹ suites 0\nℹ pass 4\nℹ fail 0\nℹ cancelled 0\nℹ skipped 1\nℹ todo 0\nℹ duration_ms N\nrc=0\n');
  const found = await shell.run('cd /workspace/node-test && node --test; echo "rc=$?"');
  assert.match(plain(found.output), /^✔ adds \(ms\)\n[^]*▶ suite\n  ✔ first \(ms\)\n  ✔ mocks \(ms\)\n✔ suite \(ms\)\nℹ tests 7\nℹ suites 1\nℹ pass 6\nℹ fail 0\n[^]*rc=0\n$/);
  const failing = await shell.run('cd /workspace/node-test && node --test broken.js sum.test.js; echo "rc=$?"');
  assert.match(failing.output, /^✖ breaks \(/);
  assert.match(failing.output, /AssertionError \[ERR_ASSERTION\]: Expected values to be strictly equal:/);
  assert.match(failing.output, /ℹ fail 1\n[^]*✖ failing tests:\n\n✖ breaks[^]*rc=1\n$/);
  assert.equal((await shell.run('cd /workspace/node-test && node --test missing.test.js 2>&1; echo "rc=$?"')).output, "Could not find '/workspace/node-test/missing.test.js'\nrc=1\n");
});

test('in-page git diff prints hunks with context, compares the index, a commit or two commits, takes --stat, --name-only, --name-status, --check, --quiet and paths, and git branch takes -a, -r and -vv', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitdiff && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitdiff/sub && cd /workspace/gitdiff && git init -q && git config user.name T && git config user.email t@example.com && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && seq 1 12 > code.txt && printf "a\\nb" > nn.txt && echo s > sub/s.txt && git add -A && git commit -q -m first');
  await run('sed -i -e "1s/.*/one/" -e "10s/.*/ten/" code.txt && printf "a\\nc" > nn.txt && echo t > sub/s.txt');
  assert.match(await run('git diff code.txt'), /^diff --git a\/code\.txt b\/code\.txt\nindex [0-9a-f]{7}\.\.[0-9a-f]{7} 100644\n--- a\/code\.txt\n\+\+\+ b\/code\.txt\n@@ -1,4 \+1,4 @@\n-1\n\+one\n 2\n 3\n 4\n@@ -7,6 \+7,6 @@\n 7\n 8\n 9\n-10\n\+ten\n 11\n 12\n$/);
  assert.match(await run('git diff nn.txt'), /@@ -1,2 \+1,2 @@\n a\n-b\n\\ No newline at end of file\n\+c\n\\ No newline at end of file\n$/);
  assert.equal(await run('git diff --stat'), ' code.txt  | 4 ++--\n nn.txt    | 2 +-\n sub/s.txt | 2 +-\n 3 files changed, 4 insertions(+), 4 deletions(-)\n');
  assert.equal(await run('cd sub && git diff --name-only -- .'), 'sub/s.txt\n');
  assert.equal(await run('git diff --quiet; echo rc=$?'), 'rc=1\n');
  await run('git add code.txt');
  assert.equal(await run('git diff --name-only'), 'nn.txt\nsub/s.txt\n');
  assert.equal(await run('git diff --cached --name-status'), 'M\tcode.txt\n');
  assert.equal(await run('git diff --staged --quiet; echo rc=$?'), 'rc=1\n');
  assert.equal(await run('git diff HEAD --name-only'), 'code.txt\nnn.txt\nsub/s.txt\n');
  await run('git add -A && git commit -q -m second');
  assert.equal(await run('git diff; git diff --quiet; echo rc=$?'), 'rc=0\n');
  assert.equal(await run('git diff HEAD~1 HEAD --name-only'), 'code.txt\nnn.txt\nsub/s.txt\n');
  assert.equal(await run('git diff HEAD~1..HEAD --stat -- sub'), ' sub/s.txt | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)\n');
  await run(`printf 'a \\nb\\n\\tc  \\n  \\tx\\n<<<<<<< HEAD\\n\\n' > code.txt`);
  assert.equal(await run('git diff --check code.txt; echo rc=$?'), 'code.txt:1: trailing whitespace.\n+a \ncode.txt:3: trailing whitespace.\n+\tc  \ncode.txt:4: space before tab in indent.\n+  \tx\ncode.txt:5: leftover conflict marker\ncode.txt:6: new blank line at EOF.\nrc=2\n');
  await run('git add code.txt');
  assert.equal(await run('git diff --check; echo rc=$?'), 'rc=0\n');
  assert.match(await run('git diff --cached --check; echo rc=$?'), /^code\.txt:1: trailing whitespace\.\n[^]*rc=2\n$/);
  assert.equal(await run('git branch -avv'), (await run('git branch -v')));
  assert.equal(await run('git branch -a -v'), (await run('git branch -v')));
  assert.equal(await run('git branch -r'), '');
  for (const [command, refusal] of [['git diff nope', /ambiguous argument 'nope': unknown revision or path not in the working tree/], ['git diff --word-diff', /git diff --word-diff is not supported/]]) {
    const refused = await run(`${command}; echo rc=$?`);
    assert.match(refused, refusal, command);
    assert.match(refused, /^rc=1$/m, command);
  }
});

test('in-page git restores files from the index or a commit with restore and checkout -- paths, and moves the branch with reset --soft, --mixed and --hard', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitrestore && ${command} 2>&1`)).output;
  await shell.run('mkdir -p /workspace/gitrestore/sub && cd /workspace/gitrestore && git init -q && git config user.name T && git config user.email t@example.com && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && echo 1 > a.txt && echo s > sub/s.txt && git add -A && git commit -q -m first && echo 2 > a.txt && echo t > sub/s.txt && echo n > new.txt && git add -A && git commit -q -m second');
  assert.equal(await run('echo dirty > a.txt && git restore a.txt; echo rc=$?; cat a.txt'), 'rc=0\n2\n');
  assert.equal(await run('echo dirty > a.txt && git checkout -- a.txt; cat a.txt'), 'Updated 1 path from the index\n2\n');
  assert.equal(await run('echo dirty > a.txt && git checkout -q a.txt; cat a.txt'), '2\n');
  assert.match(await run('git checkout HEAD~1 -- a.txt; cat a.txt; git status --short'), /^Updated 1 path from [0-9a-f]{7}\n1\nM  a\.txt\n$/);
  assert.equal(await run('git restore --staged --worktree a.txt; cat a.txt; git status --short'), '2\n');
  assert.equal(await run('cd sub && git restore --source=HEAD~1 s.txt; cat s.txt; git status --short'), 's\n M sub/s.txt\n');
  assert.equal(await run('git restore sub; cat sub/s.txt'), 't\n');
  assert.equal(await run('git restore nope.txt 2>&1; echo rc=$?'), "git: pathspec 'nope.txt' did not match any file(s) known to git\nrc=1\n");
  assert.equal(await run('git reset --soft HEAD~1; git status --short; git log --oneline | wc -l'), 'M  a.txt\nA  new.txt\nM  sub/s.txt\n1\n');
  assert.equal(await run('git commit -q -m again && git reset HEAD~1'), 'Unstaged changes after reset:\nM\ta.txt\nM\tsub/s.txt\n');
  assert.equal(await run('git status --short'), ' M a.txt\n M sub/s.txt\n?? new.txt\n');
  assert.equal(await run('git add -A && git commit -q -m third && git reset HEAD~1 -- a.txt; git status --short'), 'Unstaged changes after reset:\nM\ta.txt\nMM a.txt\n');
  assert.equal(await run('git reset --soft HEAD a.txt 2>&1; echo rc=$?'), 'git: Cannot do soft reset with paths.\nrc=1\n');
  assert.equal(await run('git reset --hard origin/main 2>&1; echo rc=$?'), "fatal: ambiguous argument 'origin/main': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\nrc=128\n");
  assert.match(await run('git reset --keep HEAD 2>&1; echo rc=$?'), /^git reset --keep is not supported in the in-page shell; [^\n]*\nrc=1\n$/);
  assert.equal(await run('git restore 2>&1; echo rc=$?'), 'git: you must specify path(s) to restore\nrc=1\n');
  assert.match(await run('echo dirty > sub/s.txt && echo u > untracked.txt && git reset --hard HEAD~1; ls; cat a.txt sub/s.txt; git status --short'), /^HEAD is now at [0-9a-f]{7} first\nAGENTS\.md\nARCHITECTURE\.md\nDESIGN\.md\nREADME\.md\na\.txt\nsub\nuntracked\.txt\n1\ns\n\?\? untracked\.txt\n$/);
  assert.equal(await run('echo dirty > a.txt && git reset -q --hard; echo rc=$?; cat a.txt; git log --oneline | wc -l'), 'rc=0\n1\n1\n');
});

test('in-page git log --graph draws branches and merges in topological order, as git does', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitgraph && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitgraph && cd /workspace/gitgraph && git init -q -b main && git config user.name T && git config user.email t@example.com && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && git add -A && git commit -q -m base');
  assert.equal(await run('git checkout -q -b f && echo 1 > f && git add f && git commit -q -m F1 && echo 2 >> f && git add f && git commit -q -m F2 && git checkout --quiet main && echo m > m && git add m && git commit -q -m M1 && git merge -q --no-ff f -m "Merge f" && git switch -q -c g && echo g > g && git add g && git commit -q -m G1 && git switch -q main && git merge --quiet --no-ff g -m "Merge g" && echo x > x && git add x && git commit -q -m after && git merge -q g && git checkout -q main; echo rc=$?'), 'rc=0\n');
  assert.equal(await run('git log --graph --format=%s'), '* after\n*   Merge g\n|\\  \n| * G1\n|/  \n*   Merge f\n|\\  \n| * F2\n| * F1\n* | M1\n|/  \n* base\n');
  assert.match(await run('git log --graph'), /^\* commit [0-9a-f]{40}\n\| Author: T <t@example\.com>\n\| Date: [^\n]+\n\| \n\|     after\n\|   \n\*   commit [0-9a-f]{40}\n\|\\  Merge: [0-9a-f]{7} [0-9a-f]{7}\n\| \| Author: [^]*\n\| \* commit [0-9a-f]{40}\n\|\/  Author: T <t@example\.com>\n\|   Date: [^\n]+\n\|   \n\|       G1\n\|   \n\*   commit [^]*\n\* commit [0-9a-f]{40}\n  Author: T <t@example\.com>\n  Date: [^\n]+\n  \n      base\n$/);
  assert.equal(await run('git log --graph --format=%s -3'), '* after\n*   Merge g\n|\\  \n| * G1\n|/  \n');
  const [first, second] = (await run('git rev-parse --short HEAD~1^1 HEAD~1^2')).trim().split('\n');
  assert.match(await run('git log -1 HEAD~1'), new RegExp(`^commit [0-9a-f]{40}\nMerge: ${first} ${second}\nAuthor: T <t@example\\.com>\n`));
  assert.match(await run('git log -1 --format=short HEAD~1'), new RegExp(`^commit [0-9a-f]{40}\nMerge: ${first} ${second}\nAuthor: T`));
});

test('git takes -C <dir>, -c <key>=<value> for the author and the first branch, and --no-pager before the command', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace && ${command}`)).output;
  assert.equal(await run('git -c init.defaultBranch=trunk init -q gitglobal && git -C gitglobal symbolic-ref --short HEAD'), 'trunk\n');
  await run('cd gitglobal && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done');
  assert.equal(await run('git -C gitglobal add -A && git -C /workspace/gitglobal -c user.name="Grace Hopper" -c user.email=grace@example.com commit -q -m first; echo rc=$?'), 'rc=0\n');
  assert.equal(await run("git --no-pager -C gitglobal log --format='%an <%ae> %s'"), 'Grace Hopper <grace@example.com> first\n');
  assert.equal(await run('mkdir -p gitglobal/sub && git -C gitglobal/sub rev-parse --show-prefix'), 'sub/\n');
  assert.match(await run('git -C nowhere status 2>&1; echo rc=$?'), /^git: cannot change to 'nowhere': No such file or directory\nrc=1\n$/);
  assert.match(await run('git -c nokey status 2>&1; echo rc=$?'), /key does not contain a section: nokey\nrc=1\n$/);
});

test('in-page git show prints a commit, its patch or stat, or a committed file, log takes --stat and --name-status, and ls-files lists the tracked files', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitshow && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitshow && cd /workspace/gitshow && git init -q && git config user.name T && git config user.email t@example.com && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && printf "a\\nb\\n" > code.txt && mkdir -p src && echo x > src/m.js && git add -A && git commit -q -m first');
  await run('printf "a\\nc\\nd\\n" > code.txt && rm src/m.js && echo new > n.txt && git add -A && git commit -q -m second');
  assert.match(await run('git show'), /^commit [0-9a-f]{40}\nAuthor: T <t@example\.com>\nDate: [^\n]+\n\n    second\n\ndiff --git a\/code\.txt b\/code\.txt\n(index [0-9a-f]{7}\.\.[0-9a-f]{7} 100644\n)?--- a\/code\.txt\n\+\+\+ b\/code\.txt\n(@@ -1,2 \+1,3 @@\n a\n)?-b\n\+c\n\+d\ndiff --git a\/n\.txt b\/n\.txt\nnew file mode 100644\n(index 0000000\.\.[0-9a-f]{7}\n)?--- \/dev\/null\n\+\+\+ b\/n\.txt\n(@@ -0,0 \+1 @@\n)?\+new\ndiff --git a\/src\/m\.js b\/src\/m\.js\ndeleted file mode 100644\n(index [0-9a-f]{7}\.\.0000000\n)?--- a\/src\/m\.js\n\+\+\+ \/dev\/null\n(@@ -1 \+0,0 @@\n)?-x\n$/);
  assert.match(await run('git show --stat'), /\n\n    second\n\n code\.txt \| 3 \+\+-\n n\.txt    \| 1 \+\n src\/m\.js \| 1 -\n 3 files changed, 3 insertions\(\+\), 2 deletions\(-\)\n$/);
  assert.match(await run('git log --oneline --name-status'), /^[0-9a-f]{7} second\nM\tcode\.txt\nA\tn\.txt\nD\tsrc\/m\.js\n[0-9a-f]{7} first\nA\tAGENTS\.md\n/);
  assert.match(await run('git log --stat'), /\n 3 files changed, 3 insertions\(\+\), 2 deletions\(-\)\n\ncommit [0-9a-f]{40}\n[^]*\n 6 files changed, 7 insertions\(\+\)\n$/);
  assert.equal(await run('git show HEAD~1:code.txt'), 'a\nb\n');
  assert.match(await run('git show --oneline -s HEAD^'), /^[0-9a-f]{7} first\n$/);
  assert.equal(await run('git ls-files'), 'AGENTS.md\nARCHITECTURE.md\nDESIGN.md\nREADME.md\ncode.txt\nn.txt\n');
  for (const [command, refusal, code] of [['git show nope', /^fatal: ambiguous argument 'nope': unknown revision or path not in the working tree\.\nUse '--' to separate paths from revisions/, 128], ['git show HEAD:missing.txt', /path 'missing\.txt' does not exist in 'HEAD'/, 1], ['git ls-files -o', /git ls-files -o is not supported/, 1], ['git show --raw', /git show --raw is not supported/, 1]]) {
    const refused = await run(`${command}; echo rc=$?`);
    assert.match(refused, refusal, command);
    assert.match(refused, new RegExp(`^rc=${code}$`, 'm'), command);
  }
});

test('a commit leaves no .thebird directory behind in the repository, and keeps one that was already there', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitclean && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitclean && cd /workspace/gitclean && git init -q && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && git add -A && git commit -q -m first');
  assert.equal(await run('ls -A'), '.git\nAGENTS.md\nARCHITECTURE.md\nDESIGN.md\nREADME.md\n');
  await run('mkdir .thebird && echo keep > .thebird/own.txt && echo more >> README.md && git commit -q -a -m second');
  assert.equal(await run('ls -A .thebird'), 'own.txt\n');
});

test('child_process runs commands in the shell itself, with arguments quoted, the program\'s cwd and env, /usr/bin/node and /bin paths, and promisify', async () => {
  mkdirSync('/workspace/child-proc', { recursive: true });
  writeFileSync('/workspace/child-proc/x.txt', 'x');
  writeFileSync('/workspace/child-proc/run.js', [
    "const cp = require('node:child_process');",
    "const { promisify } = require('node:util');",
    'const steps = [',
    "  () => new Promise((done) => cp.execFile(process.execPath, ['-e', 'console.log(\"child\", JSON.stringify(process.argv.slice(1)))', 'a b'], (error, stdout) => done(`execFile ${error} ${stdout.trim()}`))),",
    "  () => new Promise((done) => { const child = cp.spawn('/bin/echo', ['a  b', \"it's\"]); let out = ''; child.stdout.on('data', (chunk) => { out += chunk; }); child.on('close', (code) => done(`spawn ${code} ${out.trim()}`)); }),",
    "  () => new Promise((done) => cp.exec('echo $FOO; pwd', { env: { ...process.env, FOO: 'bar' } }, (error, stdout) => done(`exec ${stdout.trim().replace('\\n', ' ')}`))),",
    "  () => promisify(cp.exec)('ls').then(({ stdout, stderr }) => `promisified ${JSON.stringify(stdout)} ${JSON.stringify(stderr)}`),",
    "  () => promisify(cp.execFile)('node', ['-e', 'process.exit(3)']).catch((error) => `rejected ${error.code}`),",
    '];',
    '(async () => { for (const step of steps) console.log(await step()); })();',
    '',
  ].join('\n'));
  const shell = await createShell();
  assert.equal((await shell.run('cd /workspace/child-proc && node run.js')).output, [
    'execFile null child ["a b"]',
    "spawn 0 a  b it's",
    'exec bar /workspace/child-proc',
    'promisified "run.js\\nx.txt\\n" ""',
    'rejected 3',
    '',
  ].join('\n'));
  const sync = await shell.run(`cd /workspace/child-proc && node -e "for (const name of ['execSync', 'execFileSync', 'spawnSync']) { try { require('child_process')[name]('ls'); } catch (e) { console.log(e.message.split(':')[0]); } }"`);
  assert.equal(sync.output, 'child_process.execSync is not available in the in-page node\nchild_process.execFileSync is not available in the in-page node\nchild_process.spawnSync is not available in the in-page node\n');
});

test('a child started by spawn or exec reads what the program writes to child.stdin before it ends it, and a child whose stdin is never written runs at once', async () => {
  mkdirSync('/workspace/child-stdin', { recursive: true });
  writeFileSync('/workspace/child-stdin/run.js', [
    "const cp = require('node:child_process');",
    "const collect = (child) => new Promise((done) => { let out = ''; child.stdout.on('data', (chunk) => { out += chunk; }); child.on('close', (code) => done(`${code} ${JSON.stringify(out)}`)); });",
    '(async () => {',
    "  const a = cp.spawn('cat'); a.stdin.end('hello'); console.log('end', await collect(a));",
    "  const b = cp.spawn('wc', ['-l']); b.stdin.write('x\\n'); b.stdin.write(Buffer.from('y\\n')); b.stdin.end(); console.log('writes', await collect(b));",
    "  const c = cp.spawn('ls'); console.log('untouched', await collect(c));",
    "  const d = cp.spawn(process.execPath, ['-e', 'let s = \"\"; process.stdin.on(\"data\", (chunk) => { s += chunk; }); process.stdin.on(\"end\", () => console.log(JSON.parse(s).n))'], { stdio: ['pipe', 'pipe', 'pipe'] }); d.stdin.end(JSON.stringify({ n: 42 })); console.log('node', await collect(d));",
    "  console.log('exec', await new Promise((done) => { const e = cp.exec('tr a-z A-Z', (error, stdout) => done(stdout.trim())); e.stdin.end('shout'); }));",
    '})();',
    '',
  ].join('\n'));
  const shell = await createShell();
  assert.equal((await shell.run('cd /workspace/child-stdin && node run.js 2>/dev/null')).output, 'end 0 "hello"\nwrites 0 "2\\n"\nuntouched 0 "run.js\\n"\nnode 0 "42\\n"\nexec SHOUT\n');
});

test('fs.rmSync and fs.promises.lstat work when taken off the module, as a named import is', async () => {
  mkdirSync('/workspace/unbound', { recursive: true });
  writeFileSync('/workspace/unbound/run.mjs', [
    "import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';",
    "import { lstat } from 'node:fs/promises';",
    "mkdirSync('/workspace/unbound/tree/a', { recursive: true });",
    "writeFileSync('/workspace/unbound/tree/a/f.txt', 'x');",
    "(async () => {",
    "  console.log((await lstat('/workspace/unbound/tree/a/f.txt')).isFile());",
    "  rmSync('/workspace/unbound/tree', { recursive: true, force: true });",
    "  console.log(existsSync('/workspace/unbound/tree'));",
    '})();',
    '',
  ].join('\n'));
  const shell = await createShell();
  assert.equal((await shell.run('node /workspace/unbound/run.mjs 2>&1')).output, 'true\nfalse\n');
});

test('a node program reads /dev/null as empty, writes to it without effect, and stats it as a character device', async () => {
  writeFileSync('/workspace/devnull.js', [
    "const fs = require('fs');",
    "const info = fs.statSync('/dev/null');",
    "fs.writeFileSync('/dev/null', 'x');",
    "fs.appendFileSync('/dev/null', 'y');",
    "console.log(JSON.stringify(fs.readFileSync('/dev/null', 'utf8')), fs.readFileSync('/dev/null').length, fs.existsSync('/dev/null'), info.isFile(), info.isCharacterDevice(), info.size);",
    '',
  ].join('\n'));
  const shell = await createShell();
  assert.equal((await shell.run('node /workspace/devnull.js 2>&1; cat /dev/null | wc -c')).output, '"" 0 true false true 0\n0\n');
});

test('node:fs/promises has rm, mkdtemp and constants next to the functions it already had', async () => {
  writeFileSync('/workspace/fsp.mjs', [
    "import { mkdtemp, rm, writeFile, constants, access } from 'node:fs/promises';",
    "import { existsSync } from 'node:fs';",
    '(async () => {',
    "  const dir = await mkdtemp('/tmp/fsp-');",
    "  await writeFile(`${dir}/a.txt`, 'a');",
    '  await access(`${dir}/a.txt`, constants.R_OK);',
    '  await rm(dir, { recursive: true, force: true });',
    "  console.log(dir.startsWith('/tmp/fsp-'), existsSync(dir), typeof constants.F_OK);",
    '})();',
    '',
  ].join('\n'));
  const shell = await createShell();
  assert.equal((await shell.run('node /workspace/fsp.mjs 2>&1')).output, 'true false number\n');
});

test('assert.throws and assert.rejects take a validation function, a class, a RegExp or an object of expected properties', async () => {
  writeFileSync('/workspace/expect.js', [
    "const assert = require('assert');",
    "const boom = () => { throw Object.assign(new TypeError('boom'), { code: 'E_BOOM' }); };",
    "const checks = [",
    "  () => assert.throws(boom, (error) => error.code === 'E_BOOM'),",
    "  () => assert.throws(boom, TypeError),",
    "  () => assert.throws(boom, /bo+m/),",
    "  () => assert.throws(boom, { name: 'TypeError', message: /boom/, code: 'E_BOOM' }),",
    "  () => assert.throws(boom, { name: 'RangeError' }),",
    "  () => assert.throws(boom, () => false),",
    "  () => assert.throws(boom, RangeError),",
    "];",
    "for (const check of checks) { try { check(); console.log('ok'); } catch (error) { console.log(error.code, error.message.split('\\n')[0]); } }",
    "assert.rejects(Promise.reject(new Error('later')), (error) => error.message === 'later').then(() => console.log('rejects ok'));",
    '',
  ].join('\n'));
  const shell = await createShell();
  assert.equal((await shell.run('node /workspace/expect.js 2>&1')).output, [
    'ok', 'ok', 'ok', 'ok',
    'ERR_ASSERTION Expected values to be strictly deep-equal at "name":',
    'ERR_ASSERTION The validation function is expected to return "true". Received false',
    'ERR_ASSERTION The error is expected to be an instance of "RangeError". Received "TypeError"',
    'rejects ok',
    '',
  ].join('\n'));
});

test('top-level await runs in a module, waits for an imported module that uses it, and a late throw or process.exit sets the exit code', async () => {
  mkdirSync('/workspace/tla', { recursive: true });
  writeFileSync('/workspace/tla/dep.mjs', "export const value = await Promise.resolve('from dep');\n");
  writeFileSync('/workspace/tla/main.mjs', "import { value } from './dep.mjs';\nconst waited = await new Promise((resolve) => setTimeout(() => resolve(42), 20));\nconsole.log(waited, value);\n");
  writeFileSync('/workspace/tla/bare.mjs', "const n = await Promise.resolve(7);\nconsole.log('bare', n);\n");
  writeFileSync('/workspace/tla/late.mjs', "await null;\nthrow new Error('late failure');\n");
  writeFileSync('/workspace/tla/exit.mjs', "await null;\nprocess.exit(5);\n");
  writeFileSync('/workspace/tla/nested.mjs', 'function f() { await 1; }\n');
  const shell = await createShell();
  const run = async (file) => (await shell.run(`cd /workspace/tla && node ${file} 2>&1; echo "rc=$?"`)).output;
  assert.equal(await run('main.mjs'), '42 from dep\nrc=0\n');
  assert.equal(await run('bare.mjs'), 'bare 7\nrc=0\n');
  assert.match(await run('late.mjs'), /^file:\/\/\/workspace\/tla\/late\.mjs:2\nthrow new Error\('late failure'\);\n\^\n\nError: late failure\n[^]*rc=1\n$/);
  assert.equal(await run('exit.mjs'), 'rc=5\n');
  assert.match(await run('nested.mjs'), /^file:\/\/\/workspace\/tla\/nested\.mjs:1\nfunction f\(\) \{ await 1; \}\n {15}\^{5}\n\nSyntaxError: Unexpected reserved word\n[^]*rc=1\n$/);
});

test('require of a missing module or an unknown node: builtin fails with Node\'s code and message', async () => {
  const shell = await createShell();
  const probe = (id) => `node -e "try { require('${id}'); } catch (e) { console.log(e.code, e.message.split('\\n')[0]); }"`;
  assert.equal((await shell.run(probe('no-such-package'))).output, "MODULE_NOT_FOUND Cannot find module 'no-such-package'\n");
  assert.equal((await shell.run(probe('./missing.js'))).output.split(' ')[0], 'MODULE_NOT_FOUND');
  assert.equal((await shell.run(probe('node:sqlite'))).output, 'ERR_UNKNOWN_BUILTIN_MODULE No such built-in module: node:sqlite\n');
  assert.equal((await shell.run(`node -e "console.log(typeof require('node:fs').readFileSync, typeof require('node:test'))"`)).output, 'function function\n');
});

test('a syntax error names the file and line and points at the column, as Node prints it, and node --check only checks', async () => {
  mkdirSync('/workspace/syntax', { recursive: true });
  writeFileSync('/workspace/syntax/bad.js', "const a = 1;\nconsole.log('ran');\nconst s = [1].join(');\n");
  writeFileSync('/workspace/syntax/lib.js', 'module.exports = {\n  a: 1,\n  b: ,\n};\n');
  writeFileSync('/workspace/syntax/bad.mjs', "import fs from 'fs';\nconst x = ;\n");
  writeFileSync('/workspace/syntax/ok.js', "console.log('ran');\n");
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/syntax && ${command} 2>&1; echo "rc=$?"`)).output;
  assert.equal(await run('node bad.js'), "/workspace/syntax/bad.js:3\nconst s = [1].join(');\n                   ^^^\n\nSyntaxError: Invalid or unexpected token\n\nNode.js v24.24.0\nrc=1\n");
  assert.equal(await run(`node -e "require('./lib.js')"`), '/workspace/syntax/lib.js:3\n  b: ,\n     ^\n\nSyntaxError: Unexpected token \',\'\n\nNode.js v24.24.0\nrc=1\n');
  assert.equal(await run('node bad.mjs'), "file:///workspace/syntax/bad.mjs:2\nconst x = ;\n          ^\n\nSyntaxError: Unexpected token ';'\n\nNode.js v24.24.0\nrc=1\n");
  assert.equal(await run('node --check ok.js'), 'rc=0\n');
  assert.equal(await run('node -c bad.js'), "/workspace/syntax/bad.js:3\nconst s = [1].join(');\n                   ^^^\n\nSyntaxError: Invalid or unexpected token\n\nNode.js v24.24.0\nrc=1\n");
  assert.equal(await run('node -e "const x = ;"'), "[eval]:1\nconst x = ;\n          ^\n\nSyntaxError: Unexpected token ';'\n\nNode.js v24.24.0\nrc=1\n");
});

test('an error in a module with import or export reports the line it is on in the file', async () => {
  mkdirSync('/workspace/esm-lines', { recursive: true });
  writeFileSync('/workspace/esm-lines/lib.mjs', "import path from 'node:path';\nexport const join = (a, b) => path.join(a, b);\n\nexport const explode = () => {\n  throw new Error('explode');\n};\n");
  writeFileSync('/workspace/esm-lines/main.mjs', "import { explode } from './lib.mjs';\n\n\nexplode();\n");
  const shell = await createShell();
  const output = (await shell.run('cd /workspace/esm-lines && node main.mjs 2>&1')).output;
  assert.match(output, /^file:\/\/\/workspace\/esm-lines\/lib\.mjs:5\n  throw new Error\('explode'\);\n  \^\n\nError: explode\n    at explode \(file:\/\/\/workspace\/esm-lines\/lib\.mjs:5:9\)\n    at file:\/\/\/workspace\/esm-lines\/main\.mjs:4:1\n/);
});

test('in-page git log and show take --decorate, and formats take %d and %D', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitdecorate && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitdecorate && cd /workspace/gitdecorate && git init -q && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && git add -A && git commit -q -m first && git branch side && echo x >> README.md && git commit -q -a -m second');
  assert.match(await run('git log --oneline --decorate'), /^[0-9a-f]{7} \(HEAD -> master\) second\n[0-9a-f]{7} \(side\) first\n$/);
  assert.match(await run('git log --decorate -1'), /^commit [0-9a-f]{40} \(HEAD -> master\)\n/);
  assert.match(await run('git log --format="%h|%d|%D"'), /^[0-9a-f]{7}\| \(HEAD -> master\)\|HEAD -> master\n[0-9a-f]{7}\| \(side\)\|side\n$/);
  assert.match(await run('git show --oneline --decorate -s HEAD~1'), /^[0-9a-f]{7} \(side\) first\n$/);
  assert.match(await run('git log --oneline -1'), /^[0-9a-f]{7} second\n$/);
});

test('in-page git branch is silent, checkout and switch print git\'s messages, and an unknown or existing branch is refused', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitbranch && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitbranch && cd /workspace/gitbranch && git init -q && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && git add -A && git commit -q -m first');
  assert.equal(await run('git branch side'), '');
  assert.equal(await run('git checkout side'), "Switched to branch 'side'\n");
  assert.equal(await run('git checkout side'), "Already on 'side'\n");
  assert.equal(await run('git switch -c feature'), "Switched to a new branch 'feature'\n");
  assert.equal(await run('git switch master'), "Switched to branch 'master'\n");
  assert.equal(await run('git checkout nope; echo rc=$?'), "git: pathspec 'nope' did not match any file(s) known to git\nrc=1\n");
  assert.equal(await run('git checkout -b side 2>&1; echo rc=$?'), "git: a branch named 'side' already exists\nrc=1\n");
  assert.equal(await run('git branch'), '  feature\n* master\n  side\n');
});

test('an executable file run by path starts the interpreter its #! line names, and a script that exits returns to the caller', async () => {
  mkdirSync('/workspace/shebang', { recursive: true });
  writeFileSync('/workspace/shebang/cli.js', '#!/usr/bin/env node\nconsole.log("argv", process.argv.slice(2).join(","));\nprocess.exitCode = 4;\n');
  writeFileSync('/workspace/shebang/stdin.js', '#!/usr/bin/node\nconsole.log(require("fs").readFileSync(0, "utf8").trim());\n');
  writeFileSync('/workspace/shebang/exits.sh', '#!/bin/bash\necho "sh $1 $FOO"; cat; exit 3\n');
  writeFileSync('/workspace/shebang/plain.txt', 'echo x\n');
  writeFileSync('/workspace/shebang/bare.sh', './cli.js "from $0"\n');
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/shebang && chmod +x cli.js stdin.js exits.sh bare.sh && ${command}`)).output;
  assert.equal(await run('./cli.js a "b c"; echo rc=$?'), 'argv a,b c\nrc=4\n');
  assert.equal(await run('d=$PWD; FOO=1 "$d"/cli.js x | tr a-z A-Z; echo "sub=$(./cli.js q)"'), 'ARGV X\nsub=argv q\n');
  assert.equal(await run('echo piped | ./stdin.js'), 'piped\n');
  assert.equal(await run('FOO=z ./exits.sh one <<< in; echo rc=$?'), 'sh one z\nin\nrc=3\n');
  assert.equal(await run('./bare.sh'), 'argv from ./bare.sh\n');
  assert.equal(await run('set -x; ./cli.js t; set +x'), '+ ./cli.js t\nargv t\n+ set +x\n');
  assert.equal(await run('./plain.txt 2>&1; echo rc=$?; ./missing 2>&1; echo rc=$?'), 'bash: ./plain.txt: Permission denied\nrc=126\nbash: ./missing: No such file or directory\nrc=127\n');
});

test('in-page git merges a branch, parses revisions, logs other branches and deletes, renames and moves branches', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitmerge && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitmerge && cd /workspace/gitmerge && git init -q -b main && for f in README.md AGENTS.md ARCHITECTURE.md DESIGN.md; do echo "# $f" > $f; done && git add -A && git commit -q -m first && git switch -c side && echo x > x.txt && git add x.txt && git commit -q -m "add x" && git switch main');
  assert.match(await run('git log --oneline side'), /^[0-9a-f]{7} add x\n[0-9a-f]{7} first\n$/);
  assert.match(await run('git log --oneline --all'), /^[0-9a-f]{7} (add x|first)\n[0-9a-f]{7} (add x|first)\n$/);
  assert.equal(await run('git rev-parse --abbrev-ref HEAD'), 'main\n');
  assert.equal(await run('git symbolic-ref HEAD && git symbolic-ref --short HEAD'), 'refs/heads/main\nmain\n');
  assert.equal(await run('git rev-parse --short side'), `${(await run('git rev-parse side')).slice(0, 7)}\n`);
  assert.equal(await run('git rev-parse --show-toplevel --git-dir --is-inside-work-tree'), '/workspace/gitmerge\n.git\ntrue\n');
  assert.match(await run('git branch -v'), /^\* main [0-9a-f]{7} first\n  side [0-9a-f]{7} add x\n$/);
  assert.match(await run('git merge side'), /^Updating [0-9a-f]{7}\.\.[0-9a-f]{7}\nFast-forward\n x\.txt \| 1 \+\n 1 file changed, 1 insertion\(\+\)\n$/);
  assert.equal(await run('cat x.txt && git merge side'), 'x\nAlready up to date.\n');
  assert.match(await run('git branch -d side'), /^Deleted branch side \(was [0-9a-f]{7}\)\.\n$/);
  await run('git switch -c a && echo a > a.txt && git add a.txt && git commit -q -m a && git switch main && echo b > b.txt && git add b.txt && git commit -q -m b');
  assert.equal(await run('git merge a -m "merge a"'), "Merge made by the 'ort' strategy.\n a.txt | 1 +\n 1 file changed, 1 insertion(+)\n");
  assert.match(await run('cat a.txt b.txt && git log -1 --format="%s %P"'), /^a\nb\nmerge a [0-9a-f]{40} [0-9a-f]{40}\n$/);
  await run('git switch -c c && echo c >> README.md && git commit -q -a -m c && git switch main && echo d >> README.md && git commit -q -a -m d');
  assert.equal(await run('git merge c 2>&1; echo rc=$?; git status --short'), 'Auto-merging README.md\nCONFLICT (content): Merge conflict in README.md\nAutomatic merge failed; fix conflicts and then commit the result.\nrc=1\nUU README.md\n');
  assert.equal(await run('git merge --abort && git status --short && git merge --abort 2>&1; echo rc=$?'), 'fatal: There is no merge to abort (MERGE_HEAD missing).\nrc=128\n');
  assert.equal(await run('git branch -d c 2>&1; echo rc=$?'), "git: the branch 'c' is not fully merged\nIf you are sure you want to delete it, run 'git branch -D c'\nrc=1\n");
  assert.match(await run('git branch -D c'), /^Deleted branch c \(was [0-9a-f]{7}\)\.\n$/);
  assert.equal(await run('git branch -m main trunk && git branch && git branch --show-current'), '  a\n* trunk\ntrunk\n');
  assert.equal(await run('git branch -f a HEAD~1 && git rev-parse a HEAD~1 | uniq | wc -l'), '1\n');
  assert.equal(await run('git branch a 2>&1; echo rc=$?'), "git: a branch named 'a' already exists\nrc=1\n");
});

test('an error thrown in a node timer or fs callback ends the program with exit 1 and its stack, unless process.on(uncaughtException) takes it', async () => {
  mkdirSync('/workspace/uncaught', { recursive: true });
  writeFileSync('/workspace/uncaught/timer.js', "setTimeout(() => { throw new Error('late'); }, 10);\nsetTimeout(() => console.log('not reached'), 200);\n");
  writeFileSync('/workspace/uncaught/fs.js', "require('fs').readFile('/nope', () => { throw new TypeError('in callback'); });\nsetTimeout(() => console.log('not reached'), 200);\n");
  writeFileSync('/workspace/uncaught/handled.js', "process.on('uncaughtException', (error) => console.log('handled', error.message));\nsetTimeout(() => { throw new Error('late'); }, 10);\nsetTimeout(() => console.log('still running'), 100);\n");
  writeFileSync('/workspace/uncaught/exits.js', "setTimeout(() => process.exit(3), 10);\n");
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/uncaught && ${command}`)).output;
  assert.match(await run('node timer.js 2>&1; echo rc=$?'), /^\/workspace\/uncaught\/timer\.js:1\n.*\n {19}\^\n\nError: late\n    at [^\n]*timer\.js:1:26[^]*\nrc=1\n$/);
  assert.match(await run('node fs.js 2>&1; echo rc=$?'), /^\/workspace\/uncaught\/fs\.js:1\n.*\n {40}\^\n\nTypeError: in callback\n    at [^]*\nrc=1\n$/);
  assert.equal(await run('node handled.js; echo rc=$?'), 'handled late\nstill running\nrc=0\n');
  assert.equal(await run('node exits.js; echo rc=$?'), 'rc=3\n');
});

test('a quoted string that spans lines keeps the leading whitespace of each line', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('printf "%s|" "\nfor x in y:\n    print(x)\n"')).output, '\nfor x in y:\n    print(x)\n|');
  assert.equal((await shell.run("echo 'a\n  b'; node -e \"\n  console.log(1)\n\"")).output, 'a\n  b\n1\n');
  assert.equal((await shell.run('  if true; then\n    echo in\n  fi\ncat <<-EOF\n\tx\n\tEOF')).output, 'in\nx\n');
});

test('ls with several file operands lists them as one block, without a blank line between files', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/lsfiles/d && cd /workspace/lsfiles && echo a > a && echo b > b');
  assert.equal((await shell.run('cd /workspace/lsfiles && ls a b && ls a b | wc -l')).output, 'a\nb\n2\n');
  assert.match((await shell.run('cd /workspace/lsfiles && ls -l a b')).output, /^-rw-r--r-- [^\n]* a\n-rw-r--r-- [^\n]* b\n$/);
  assert.equal((await shell.run('cd /workspace/lsfiles && ls a d')).output, 'a\n\nd:\n');
});

test('fs.readFile in a node program takes its encoding as a string and gives a Buffer without one', async () => {
  mkdirSync('/workspace/readfile', { recursive: true });
  writeFileSync('/workspace/readfile/a.txt', 'hi\n');
  writeFileSync('/workspace/readfile/read.js', "const fs = require('fs');\nfs.readFile('a.txt', 'utf8', (error, text) => {\n  fs.readFile('a.txt', (error2, bytes) => {\n    fs.readFile('a.txt', 'base64', (error3, encoded) => console.log(JSON.stringify([typeof text, text, bytes.toString(), Buffer.isBuffer(bytes), encoded])));\n  });\n});\n");
  const shell = await createShell();
  assert.equal((await shell.run('cd /workspace/readfile && node read.js')).output, '["string","hi\\n","hi\\n",true,"aGkK"]\n');
});

test('in-page git log on a branch with no commits prints git\'s fatal line and exits 128', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/gitunborn && cd /workspace/gitunborn && git init -q');
  const result = await shell.run('cd /workspace/gitunborn && git log --oneline');
  assert.equal(result.exitCode, 128);
  assert.match(result.output, /^fatal: your current branch 'master' does not have any commits yet\n$/);
  assert.match((await shell.run('cd /workspace/gitunborn && git log --oneline || echo "status $?"')).output, /status 128\n/);
});

test('od takes GNU types, sizes and address radixes, and refuses a type string it cannot print as GNU od does', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/odcase && printf hello > /workspace/odcase/h');
  const out = async (command) => (await shell.run(`cd /workspace/odcase && ${command} 2>&1; echo rc=$?`)).output;
  assert.equal(await out("od -An -tx1 h"), " 68 65 6c 6c 6f\nrc=0\n");
  assert.equal(await out("od -A n -t x1 h"), " 68 65 6c 6c 6f\nrc=0\n");
  assert.equal(await out("od -Ao -tx1 h"), "0000000 68 65 6c 6c 6f\n0000005\nrc=0\n");
  assert.equal(await out("od -An h"), " 062550 066154 000157\nrc=0\n");
  assert.equal(await out("od -An -c h"), "   h   e   l   l   o\nrc=0\n");
  assert.equal(await out("od -An -tx2 h"), " 6568 6c6c 006f\nrc=0\n");
  assert.equal(await out("od -x h"), "0000000 6568 6c6c 006f\n0000005\nrc=0\n");
  assert.equal(await out("od -Ad h"), "0000000 062550 066154 000157\n0000005\nrc=0\n");
  assert.equal(await out("od -tx3 h"), "od: invalid type string 'x3';\nthis system doesn't provide a 3-byte integral type\nrc=1\n");
  assert.equal(await out("od -tq h"), "od: invalid character 'q' in type string 'q'\nrc=1\n");
});

test('xxd dumps, prints plain hex, reverses plain hex, and refuses what it cannot do', async () => {
  const shell = await createShell();
  await shell.run("mkdir -p /workspace/xxdcase && printf 'AB\\n' > /workspace/xxdcase/ab && printf '#include <stdio.h>' > /workspace/xxdcase/inc");
  const out = async (command) => (await shell.run(`cd /workspace/xxdcase && ${command}`)).output;
  assert.equal(await out('xxd ab'), `00000000: 4142 0a${' '.repeat(34)}AB.\n`);
  assert.equal(await out('xxd inc'), '00000000: 2369 6e63 6c75 6465 203c 7374 6469 6f2e  #include <stdio.\n00000010: 683e                                     h>\n');
  assert.equal(await out('printf hello | xxd -p'), '68656c6c6f\n');
  assert.equal(await out('printf hello | xxd -u -c 4 -s 1 -l 3'), '00000001: 656C 6C    ell\n');
  assert.equal(await out('printf 68656c6c6f | xxd -r -p'), 'hello');
  assert.equal(await out('xxd -p ab | xxd -r -p > back && cmp ab back && echo same'), 'same\n');
  assert.equal(await out('xxd -p ab hex.txt && cat hex.txt'), '41420a\n');
  assert.match(await out('xxd -r ab'), /^xxd: -r without -p is not supported/);
  assert.match(await out('xxd -b ab'), /^xxd: -b is not supported in the in-page shell/);
  assert.equal((await shell.run('cd /workspace/xxdcase && xxd missing')).exitCode, 2);
  assert.equal(await out('command -v xxd'), '/usr/bin/xxd\n');
});

test('binary bytes survive a redirect, an append and a hex round trip, and od, xxd and cmp read them as bytes', async () => {
  mkdirSync('/workspace/bincase', { recursive: true });
  writeFileSync('/workspace/bincase/bin', new Uint8Array([255, 128, 0, 65]));
  writeFileSync('/workspace/bincase/utf', new TextEncoder().encode('é\n'));
  const shell = await createShell();
  const out = async (command) => (await shell.run(`cd /workspace/bincase && ${command}`)).output;
  const shimFs = await import('../web/shims/fs.js');
  const hex = (name) => Buffer.from(shimFs.readFileSync(`/workspace/bincase/${name}`)).toString('hex');
  await out('cat bin > c1 && cat bin >> c1 && cp bin c2 && cat utf > u2 && printf ff80 | xxd -r -p > x1');
  assert.equal(hex('c1'), 'ff800041ff800041');
  assert.equal(hex('c2'), 'ff800041');
  assert.equal(hex('u2'), 'c3a90a');
  assert.equal(hex('x1'), 'ff80');
  assert.equal(await out('od -An -tx1 bin'), ' ff 80 00 41\n');
  assert.equal(await out('od -An -tx1 utf bin'), ' c3 a9 0a ff 80 00 41\n');
  assert.equal(await out('cat bin | od -An -tx1 -'), ' ff 80 00 41\n');
  assert.equal(await out('xxd -p bin && cat bin | xxd -p'), 'ff800041\nff800041\n');
  assert.equal(await out('printf ff80c3 | xxd -r -p | xxd -p'), 'ff80c3\n');
  assert.equal(await out('cmp bin c2 && echo same'), 'same\n');
  assert.match(await out('od nothere'), /^od: nothere: No such file or directory\n$/);
});

test('printf and echo -e write the bytes their high escapes name, keep literal text UTF-8, and xxd -g and od -v work', async () => {
  mkdirSync('/workspace/esccase', { recursive: true });
  const shell = await createShell();
  const out = async (command) => (await shell.run(`cd /workspace/esccase && ${command}`)).output;
  const shimFs = await import('../web/shims/fs.js');
  const hex = (name) => Buffer.from(shimFs.readFileSync(`/workspace/esccase/${name}`)).toString('hex');
  await out("printf '\\xff\\x80\\x00\\x41' > p1 && printf '\\377\\200' > p2 && echo -ne '\\xfe' > e1 && printf 'é\\n' > t1 && printf '%s\\n' é > t2 && printf 'A\\x08' > l1");
  assert.equal(hex('p1'), 'ff800041');
  assert.equal(hex('p2'), 'ff80');
  assert.equal(hex('e1'), 'fe');
  assert.equal(hex('t1'), 'c3a90a');
  assert.equal(hex('t2'), 'c3a90a');
  assert.equal(hex('l1'), '4108');
  assert.equal(await out('xxd -g 1 p1'), `00000000: ff 80 00 41${' '.repeat(38)}...A\n`);
  assert.equal(await out('xxd -g4 p1'), `00000000: ff800041${' '.repeat(29)}...A\n`);
  assert.equal(await out('od -An -tx1 -v p1'), ' ff 80 00 41\n');
});

test('nohup runs its command with the output and status unchanged, and refuses a missing operand or command as GNU nohup does', async () => {
  const shell = await createShell();
  await shell.run('mkdir -p /workspace/nohupcase');
  const run = (command) => shell.run(`cd /workspace/nohupcase && ${command}`);
  assert.equal((await run('nohup echo hi; echo rc=$?')).output, 'hi\nrc=0\n');
  assert.equal((await run('nohup sh -c "echo out; exit 3" > log 2>&1; echo rc=$?; cat log')).output, 'rc=3\nout\n');
  const missing = await run('nohup');
  assert.equal(missing.exitCode, 125);
  assert.match(missing.output, /^nohup: missing operand/);
  const absent = await run('nohup not-a-command-here');
  assert.equal(absent.exitCode, 127);
  assert.match(absent.output, /^nohup: failed to run command 'not-a-command-here': No such file or directory/);
  assert.equal((await run('command -v nohup')).output, '/usr/bin/nohup\n');
});

test('process substitution reads each command as a file, bytes keep their values through a pipe, and set -x shows set -euo pipefail as written', async () => {
  mkdirSync('/workspace/pipecase', { recursive: true });
  writeFileSync('/workspace/pipecase/bin', new Uint8Array([255, 128, 0, 65]));
  const shell = await createShell();
  const out = async (command) => (await shell.run(`cd /workspace/pipecase && ${command}`)).output;
  const shimFs = await import('../web/shims/fs.js');
  assert.equal(await out('cat <(echo a) <(echo b)'), 'a\nb\n');
  assert.equal(await out('diff <(printf "1\\n2\\n") <(printf "1\\n3\\n") | tail -2'), '---\n> 3\n');
  await out('cat bin | cat > copy');
  assert.equal(Buffer.from(shimFs.readFileSync('/workspace/pipecase/copy')).toString('hex'), 'ff800041');
  assert.equal(await out('set -x; set -euo pipefail; echo t'), '+ set -euo pipefail\n+ echo t\nt\n');
});

test('an error message names the /workspace path it is about instead of <path>', async () => {
  const shell = await createShell();
  const result = await shell.run('ls /workspace/not-here; cat /workspace/not-here.txt; cd /workspace/not-a-dir');
  assert.equal(result.output, "ls: cannot access '/workspace/not-here': No such file or directory\ncat: /workspace/not-here.txt: No such file or directory\nbash: cd: /workspace/not-a-dir: No such file or directory\n");
});

test('$! names the last background job, and wait, kill and jobs take its pid or %N anywhere in a script', async () => {
  mkdirSync('/workspace/jobcase', { recursive: true });
  const shell = await createShell();
  const out = async (command) => (await shell.run(`cd /workspace/jobcase\n${command}`)).output;
  assert.equal(await out('(sleep 0.1; exit 3) &\np=$!\nwait "$p"\nprintf "rc=%s\\n" "$?"\nif [ "$p" -gt 0 ]; then echo has-pid; else echo no-pid; fi\nwait "$p"; echo again=$?'), '[1] started\nrc=3\nhas-pid\nagain=3\n');
  assert.match(await out('sleep 0.1 & jobs -p; wait %1; echo rc=$?'), /^\[1\] started\n[1-9]\d*\nrc=0\n$/);
  assert.match(await out('sleep 5 & kill "$!"; wait $!; echo rc=$?'), /^\[1\] started\n[^]*rc=143\n$/);
  assert.equal(await out('wait 4242 2>&1; echo rc=$?; wait %77 2>&1; echo rc=$?'), 'bash: wait: pid 4242 is not a child of this shell\nrc=127\nbash: wait: %77: no such job\nrc=127\n');
  assert.equal(await out('f() { sleep 0.1 & wait $!; echo f=$?; }; f'), '[1] started\nf=0\n');
  assert.equal(await out('g() { echo g-ran; }; g & wait $!; echo rc=$?'), '[1] started\ng-ran\nrc=0\n');
  assert.equal(await out('for i in 1 2; do sleep 0.05 & done; wait; echo loop-rc=$?'), '[1] started\n[2] started\nloop-rc=0\n');
  assert.equal(await out("bash -c 'sleep 0.05 & wait $!; echo inner=$?'"), 'inner=0\n');
  assert.equal(await out('echo a; sleep 0.05 &'), '[1] started\na\n');
  assert.equal(await out('{ sleep 0.05 & echo in-group; } > grouped.txt; x=$(sleep 0.05 & echo sub); cat grouped.txt; echo "$x"; wait'), '[2] started\n[3] started\nin-group\nsub\n');
  assert.equal(await out('wait; echo rc=$?'), 'rc=0\n');
  assert.equal(await out('(sleep 0.05; wait; echo job-done) & wait $!'), '[1] started\njob-done\n');
});

test('umask prints and sets the mask in octal and symbolic form, and new files and directories take it, as node\'s process.umask does', async () => {
  mkdirSync('/workspace/umaskcase', { recursive: true });
  const shell = await createShell();
  const out = async (command) => (await shell.run(`cd /workspace/umaskcase && ${command}`)).output;
  try {
    assert.equal(await out('umask; umask -S; umask -p'), '0022\nu=rwx,g=rx,o=rx\numask 0022\n');
    assert.equal(await out('umask 077 && touch secret && mkdir private && ls -ld secret private | cut -c1-10'), 'drwx------\n-rw-------\n');
    assert.equal(await out('umask u=rwx,g=rx,o= && umask'), '0027\n');
    assert.equal(await out("node -e 'console.log(process.umask().toString(8))'"), '27\n');
    const bad = await shell.run('umask 9; echo rc=$?');
    assert.equal(bad.output, 'bash: umask: 9: octal number out of range\nrc=1\n');
    assert.equal(await out('umask 022; ( umask 077; umask; echo x > inner ); umask; echo y > outer; ls -l inner outer | cut -c1-10'), '0077\n0022\n-rw-------\n-rw-r--r--\n');
    assert.equal(await out('umask 027; bash -c umask; ( bash -c "umask 0" ); umask; node -e "console.log(Object.keys(process.env).filter((name) => name.startsWith(String.fromCharCode(95, 95))).length)"'), '0027\n0027\n0\n');
    assert.equal(await out('umask'), '0027\n');
    assert.equal(await out('env | grep -c __thebird; umask 022'), '0\n');
  } finally {
    await shell.run('umask 022');
  }
  assert.equal(await out('touch open && ls -l open | cut -c1-10'), '-rw-r--r--\n');
});

test('a multi-line call that only just-bash parses runs as one script, and cd takes a quoted directory', async () => {
  mkdirSync('/workspace/wholecase', { recursive: true });
  const shell = await createShell();
  const result = await shell.run("cd '/workspace/wholecase'\ndiff <(printf 'alpha\\nbeta\\n') <(printf 'alpha\\ndelta\\n') > d.out\nprintf 'rc=%s\\n' \"$?\"\npwd");
  assert.equal(result.output, 'rc=1\n/workspace/wholecase\n');
  assert.equal((await shell.run("cd '/workspace'; pwd")).output, '/workspace\n');
});

test('a script file runs its & jobs in the background with their own pids and statuses, in functions, loops and if, and kill, wait -n and jobs answer as bash does', async () => {
  mkdirSync('/workspace/jobscript', { recursive: true });
  writeFileSync('/workspace/jobscript/run.sh', [
    'start() { ( sleep 0.05; exit "$1" ) & local pid=$!; wait "$pid"; echo "function rc=$? pid>0=$([ "$pid" -gt 0 ] && echo yes)"; }',
    'start 6',
    'pids=""',
    'for n in 1 2 3; do ( sleep 0.05; exit "$n" ) & pids="$pids $!"; done',
    'for pid in $pids; do wait "$pid"; echo "loop rc=$?"; done',
    '( sleep 0.05; exit 5 ) &',
    'if wait $!; then echo ok; else echo "failed rc=$?"; fi',
    'echo done',
    '',
  ].join('\n'));
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/jobscript\n${command}`)).output;
  assert.equal(await run('bash run.sh'), 'function rc=6 pid>0=yes\nloop rc=1\nloop rc=2\nloop rc=3\nfailed rc=5\ndone\n');
  assert.equal(await run('( sleep 0.2; exit 4 ) & ( sleep 0.05; exit 9 ) & wait -n; echo n=$?; wait -n; echo n=$?; wait -n; echo none=$?'), '[1] started\n[2] started\nn=9\nn=4\nnone=127\n');
  assert.match(await run('sleep 5 & kill -9 %%; wait $!; echo rc=$?'), /^\[1\] started\n[^]*rc=137\n$/);
  assert.match(await run('sleep 0.2 & jobs; jobs -l; jobs -p; wait'), /^\[1\] started\n\[1\]\+  Running {17}sleep 0\.2 &\n\[1\]\+ (\d+) Running {17}sleep 0\.2 &\n\1\n$/);
  assert.equal(await run('(exit 3) & sleep 0.05; jobs'), '[1] started\n[1]+  Exit 3                  (exit 3)\n');
  assert.equal(await run('sleep 0.05 & env | grep -c __thebird; wait'), '[1] started\n0\n');
  assert.equal(await run('echo early & sleep 0.1; jobs; echo after'), '[1] started\nearly\n[1]+  Done                    echo early\nafter\n');
});

test('a background node server keeps its job running while it listens, and kill or cancel closes it, while a foreground one still returns', async () => {
  mkdirSync('/workspace/jobserver', { recursive: true });
  writeFileSync('/workspace/jobserver/s.js', "require('http').createServer((q, s) => s.end('up')).listen(Number(process.argv[2]))\n");
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/jobserver\n${command}`)).output;
  assert.equal(await run('node s.js 4791 & sleep 0.3; jobs; curl -s http://localhost:4791/'), '[1] started\n[1]+  Running                 node s.js 4791 &\nup');
  assert.match(await run('kill %1; wait %1; echo rc=$?; curl -s http://localhost:4791/; echo curl=$?'), /rc=143\n[^]*curl=7\n$/);
  assert.equal(await run('node s.js 4792; curl -s http://localhost:4792/'), 'up');
  const job = shell.spawn('cd /workspace/jobserver && node s.js 4793');
  await settle(300);
  assert.equal(await run('curl -s http://localhost:4793/'), 'up');
  assert.equal(job.kill().killed, true);
  await job.done;
  assert.match(await run('curl -s http://localhost:4793/; echo curl=$?'), /curl=7\n$/);
});

test('ps, pgrep and pkill list and signal the shell\'s jobs as processes', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(command)).output;
  const listed = await run('sleep 3 & ( sleep 3 ) & ps');
  const [first, second] = [...listed.matchAll(/^ +(\d+) pts\/0 +00:00:00 sleep 3$/gm)].map((match) => match[1]);
  assert.equal(Number(second), Number(first) + 1);
  assert.equal(listed, `[1] started\n[2] started\n    PID TTY          TIME CMD\n      1 pts/0    00:00:00 bash\n${first.padStart(7)} pts/0    00:00:00 sleep 3\n${second.padStart(7)} pts/0    00:00:00 sleep 3\n`);
  assert.equal(await run(`ps -ef | grep -c sleep; ps aux | head -1; ps -o pid,comm --no-headers -p ${first}`), `2\nUSER         PID %CPU %MEM TTY      STAT     TIME COMMAND\n${first.padStart(7)} sleep\n`);
  assert.equal(await run('pgrep sleep; pgrep -l -n sleep; pgrep -af "\\( sleep"; pgrep -c sleep; pgrep nothing; echo rc=$?'), `${first}\n${second}\n${second} sleep\n2\nrc=1\n`);
  assert.equal(await run('pkill -9 -n sleep; echo rc=$?; wait %2; echo w=$?; pgrep sleep'), `rc=0\nw=137\n${first}\n`);
  assert.equal(await run('pkill -f "sleep 3"; wait %1; echo w=$?; pgrep sleep; echo rc=$?; pkill sleep; echo none=$?'), 'w=143\nrc=1\nnone=1\n');
  assert.equal(await run('ps -Z; echo rc=$?; pgrep; echo rc=$?'), 'ps: -Z: not supported in the in-page shell; use ps, ps -ef, ps aux, ps -p <pid> or ps -o <fields>\nrc=1\npgrep: no matching criteria specified\nTry `pgrep --help\' for more information.\nrc=2\n');
});

test('what a real agent found in the built page: timeout, job numbers in a nested shell, node http to an in-page server, curl requests, symlinks and the missing commands', async () => {
  mkdirSync('/workspace/agentfound', { recursive: true });
  writeFileSync('/workspace/agentfound/s.js', "require('http').createServer((q, s) => { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => { s.statusCode = q.url === '/missing' ? 404 : 200; s.setHeader('content-type', 'text/plain'); s.end(`${q.method} ${q.url} [${b}] ${q.headers['content-type'] ?? ''} ${q.headers['x-t'] ?? ''}`); }); }).listen(4795)\n");
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/agentfound\n${command}`)).output;
  assert.equal(await run('echo before; timeout 0.2 sleep 3; echo rc=$?; echo after'), 'before\nrc=124\nafter\n');
  assert.match(await run("bash -c 'sleep 3 & jobs; kill %1; wait %1; echo inner=$?' 2>&1"), /^\[1\]\+  Running {17}sleep 3 &\ninner=143\n$/);
  assert.equal(await run('node s.js; echo up'), 'up\n');
  assert.equal(await run(`node -e "require('http').get('http://127.0.0.1:4795/a?b=1', (r) => { let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => console.log(r.statusCode, d)); })"`), '200 GET /a?b=1 []  \n');
  assert.equal(await run(`node -e "fetch('http://localhost:4795/p', { method: 'POST', body: 'hi', headers: { 'X-T': 'tt' } }).then(async (r) => console.log(r.status, await r.text()))"`), '200 POST /p [hi] text/plain;charset=UTF-8 tt\n');
  assert.equal(await run("curl -s -X PUT -d a=1 -d b=2 -H 'X-T: h' http://localhost:4795/u; curl -s --json '{}' http://localhost:4795/j"), 'PUT /u [a=1&b=2] application/x-www-form-urlencoded hPOST /j [{}] application/json ');
  assert.match(await run("curl -s -o /dev/null -w '%{http_code}' http://localhost:4795/; curl -sI http://localhost:4795/ | tr -d '\\r'"), /^200HTTP\/1\.1 200 OK\ncontent-type: text\/plain\nDate: \w{3}, \d{2} \w{3} \d{4} [\d:]{8} GMT\nConnection: keep-alive\nKeep-Alive: timeout=5\n\n$/);
  assert.equal(await run('curl -sf http://localhost:4795/missing; echo rc=$?; curl -sSf http://localhost:4795/missing; echo rc=$?; curl -s http://localhost:4796/; echo rc=$?; curl -sS http://localhost:4796/; echo rc=$?'), "rc=22\ncurl: (22) The requested URL returned error: 404\nrc=22\nrc=7\ncurl: (7) Failed to connect to localhost port 4796 after 0 ms: Couldn't connect to server\nrc=7\n");
  assert.equal(await run('mkdir links && ln -s gone links/broken && ln -s s.js links/good && rm links/broken && ls links && rm -rf links; echo rc=$?; ls -d links'), "good\nrc=0\nls: cannot access 'links': No such file or directory\n");
  assert.equal(await run("ln -s s.js view && ls -l view | awk '{ print $1, $(NF - 2), $(NF - 1), $NF }'; unlink view; unlink view; echo rc=$?; ls -l /dev/null | cut -c1-10"), "lrwxrwxrwx view -> s.js\nunlink: cannot unlink 'view': No such file or directory\nrc=1\ncrw-rw-rw-\n");
  assert.equal(await run(`mkdir gone && ln -s nowhere gone/x && node -e "require('fs').rmSync('gone', { recursive: true }); console.log(require('fs').existsSync('gone'))"`), 'false\n');
  assert.equal(await run('ulimit -n; ( ulimit -n 64; ulimit -n ); ulimit -n; ulimit'), '1024\n64\n1024\nunlimited\n');
  assert.equal(await run("printf 'a\\nb\\nc\\n' | xargs -n1 echo; printf 'x\\ny\\n' | xargs --max-args=2 echo"), 'a\nb\nc\nx y\n');
  assert.match(await run('sleep 3 & killall sleep; echo rc=$?; wait; killall sleep; echo rc=$?'), /^\[1\] started\nrc=0\n[^]*sleep: no process found\nrc=1\n$/);
});

test('a call shows each top-level command\'s errors where it ran, not after all the output, and curl and wget take a timeout', async () => {
  const shell = await createShell();
  assert.equal((await shell.run('ls nope; echo a; ls nope2 2>/dev/null; echo b')).output, "ls: cannot access 'nope': No such file or directory\na\nb\n");
  assert.equal((await shell.run('set -e; false && true; echo hi; f() { echo in; ls nf; }; f; echo after')).output, "hi\nin\nls: cannot access 'nf': No such file or directory\n");
  assert.equal((await shell.run('x=$(ls q 2>&1); echo "[$x]"; bash -c "ls q2 2>/dev/null; echo y"')).output, "[ls: cannot access 'q': No such file or directory]\ny\n");
  await shell.run("node -e \"require('http').createServer(() => {}).listen(4794)\"");
  assert.equal((await shell.run('curl -sS -m 0.2 http://localhost:4794/; echo rc=$?; curl -s -m 0.2 http://localhost:4794/; echo rc=$?')).output.replace(/after \d+/g, 'after N'), 'curl: (28) Operation timed out after N milliseconds with 0 bytes received\nrc=28\nrc=28\n');
  assert.equal((await shell.run('wget -q -T 0.2 -t 1 -O- http://localhost:4794/; echo rc=$?')).output, 'rc=4\n');
  assert.match((await shell.run('wget -T 0.2 -t 1 -O- http://localhost:4794/; echo rc=$?')).output, /HTTP request sent, awaiting response\.\.\. Read error \(Connection timed out\) in headers\.\nGiving up\.\n\nrc=4\n$/);
  assert.equal((await shell.run('curl -s --max-time=x http://localhost:4794/; echo rc=$?')).output, "curl: option --max-time: expected a proper numerical parameter\ncurl: try 'curl --help' or 'curl --manual' for more information\nrc=2\n");
});

test('what a real agent found building an HTTP API in the built page: status phrases and headers, refused and held ports, timeout around curl, live job logs and pgrep of an npm script', async () => {
  mkdirSync('/workspace/apifound/src', { recursive: true });
  writeFileSync('/workspace/apifound/package.json', JSON.stringify({ name: 'apifound', scripts: { start: 'node src/server.js' } }));
  writeFileSync('/workspace/apifound/src/server.js', "const http = require('http'); http.createServer((q, s) => { console.error('req', q.url); if (q.url === '/hang') return; if (q.url === '/chunks') { s.write('a'); s.end('b'); return; } s.writeHead(q.url === '/new' ? 201 : q.url === '/gone' ? 204 : 404, { 'content-type': 'text/plain' }); s.end(q.url === '/gone' ? undefined : 'x'); }).listen(process.env.PORT || 4791, function () { console.log('listening', this.address().port); }).on('error', (e) => { console.log('error', e.code, e.message); process.exit(1); });\n");
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/apifound\n${command}`)).output;
  assert.equal(await run('cd /workspace && cd apifound && npm start > server.log 2>&1 &'), '[1] started\n');
  await settle(300);
  assert.equal(await run('cat server.log'), 'listening 4791\n');
  assert.equal(await run("curl -si http://127.0.0.1:4791/new | tr -d '\\r' | grep -v '^Date'; curl -s -o /dev/null -w '%{http_code}\\n' localhost:4791/gone; curl -sI localhost:4791/nope | head -1"), 'HTTP/1.1 201 Created\ncontent-type: text/plain\nConnection: keep-alive\nKeep-Alive: timeout=5\nTransfer-Encoding: chunked\n\nx\n204\nHTTP/1.1 404 Not Found\r\n');
  assert.equal(await run("curl -si localhost:4791/chunks | tr -d '\\r' | grep -i 'transfer-encoding\\|^ab'"), 'Transfer-Encoding: chunked\nab\n');
  assert.equal(await run('cat server.log'), 'listening 4791\nreq /new\nreq /gone\nreq /nope\nreq /chunks\n');
  assert.match(await run('pgrep -f src/server.js; pgrep -x node; pgrep -f nothing-like-it; echo rc=$?'), /^(\d+)\n\1\nrc=1\n$/);
  assert.equal(await run('PORT=4791 node src/server.js; echo rc=$?'), 'error EADDRINUSE listen EADDRINUSE: address already in use 0.0.0.0:4791\nrc=1\n');
  assert.equal((await run('timeout 0.3 curl -sS --max-time 5 http://127.0.0.1:4791/hang; echo rc=$?; curl -sS -m 0.2 localhost:4791/hang; echo rc=$?')).replace(/after \d+/g, 'after N'), 'rc=124\ncurl: (28) Operation timed out after N milliseconds with 0 bytes received\nrc=28\n');
  assert.equal(await run(`node -e "const net = require('net'); for (const port of [4791, 4789]) net.connect(port, '127.0.0.1').on('connect', function () { console.log(port, 'connected'); this.end(); }).on('error', (e) => console.log(port, e.code, e.message))"`), '4791 connected\n4789 ECONNREFUSED connect ECONNREFUSED 127.0.0.1:4789\n');
  assert.equal(await run(`node -e "require('http').get('http://127.0.0.1:4789/', () => {}).on('error', (e) => console.log(e.code, e.address, e.port))"; node -e "fetch('http://localhost:4789/').catch((e) => console.log(e.message, e.cause.code))"`), 'ECONNREFUSED 127.0.0.1 4789\nfetch failed ECONNREFUSED\n');
  assert.equal(await run(`node -e "fetch('http://localhost:4791/new').then((r) => console.log(r.status, r.statusText, r.headers.get('content-length')))"`), '201 Created null\n');
  assert.equal(await run(`node -e "require('net').connect(5432, 'db.example.com').on('error', (e) => console.log(e.code))"`), 'EHOSTUNREACH\n');
  assert.equal(await run('curl -s ftp://example.com/x; echo rc=$?; curl -sS ftp://example.com/x; echo rc=$?'), 'rc=1\ncurl: (1) Protocol "ftp" not supported or disabled in libcurl\nrc=1\n');
  assert.equal(await run('PORT=4793 node src/server.js >> appended.log &'), '[2] started\n');
  await settle(300);
  assert.equal(await run('cat appended.log; PORT=4794 node src/server.js; curl -s localhost:4794/new; PORT=4794 node src/server.js; curl -s localhost:4794/new'), 'listening 4793\nlistening 4794\nxlistening 4794\nx');
  assert.match(await run('pkill -f src/server.js; echo rc=$?; wait; cat server.log appended.log'), /^rc=0\n[^]*listening 4791\nreq \/new\nreq \/gone\nreq \/nope\nreq \/chunks\nreq \/hang\nreq \/hang\nreq \/new\nlistening 4793\n$/);
  assert.equal(await run('curl -s localhost:4791/; echo rc=$?; curl -s localhost:4793/; echo rc=$?'), 'rc=7\nrc=7\n');
});

test('what a second real agent found in the built page: Buffer encodings, $VAR job logs, tail -f, curl data from stdin, a job program\'s pid, and the page\'s own origin stays reachable', async () => {
  mkdirSync('/workspace/secondfound', { recursive: true });
  writeFileSync('/workspace/secondfound/s.js', "require('http').createServer((q, s) => { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => { console.log('req', q.url, b); s.end(b); }); }).listen(process.env.PORT, () => console.log('up', process.pid, process.ppid));\n");
  writeFileSync('/workspace/secondfound/t.log', 'one\ntwo\n');
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/secondfound\n${command}`)).output;
  assert.equal(await run(`node -e 'const b = Buffer.alloc(12); console.log(b.write("DIRC", 0, "ascii"), b.write("ff", 4, "hex"), b.write("zz", "latin1"), b.write("abcdef", 6, 2), b.toString("hex")); console.log(b, Buffer.from("hi"), new Uint8Array([1, 2]), Buffer.from("hello world").indexOf("world"), Buffer.from("abc").includes("bc"), Buffer.alloc(5).fill("ab").toString())'`), '4 1 2 2 7a7a5243ff00616200000000\n<Buffer 7a 7a 52 43 ff 00 61 62 00 00 00 00> <Buffer 68 69> Uint8Array(2) [ 1, 2 ] 6 true ababa\n');
  assert.equal(await run('LOG=server.log; PORT=4781 node s.js > "$LOG" 2>&1 &'), '[1] started\n');
  await settle(300);
  assert.match(await run("printf '{\"b\":2}' | curl -s -X POST --data-binary @- localhost:4781/echo; curl -s -d @- localhost:4781/form <<'X'\nhi\nX\ncat server.log"), /^\{"b":2\}hiup [1-9]\d* [1-9]\d+\nreq \/echo \{"b":2\}\nreq \/form hi\n$/);
  assert.match(await run("node -e 'console.log(process.pid, process.ppid)'"), /^[1-9]\d* [1-9]\d+\n$/);
  assert.equal(await run('tail -f t.log > follow.out & sleep 0.3; echo three >> t.log; sleep 0.4; kill %2; wait %2; cat follow.out; timeout 0.3 tail -f t.log; echo rc=$?'), '[2] started\none\ntwo\nthree\nrc=124\n');
  assert.equal(await run('kill %1; wait; tail -n 1 server.log'), 'req /form hi\n');
  const { fetchLocalServer } = await import('../web/engine/shims/http.js');
  globalThis.location = { hostname: '127.0.0.1', port: '16612', protocol: 'http:' };
  try {
    assert.equal(await fetchLocalServer('http://127.0.0.1:16612/web/x.js'), null);
    await assert.rejects(fetchLocalServer('http://127.0.0.1:16613/'), (error) => error.cause?.code === 'ECONNREFUSED');
    assert.equal(await fetchLocalServer('http://127.0.0.1:16613/', {}, { refuse: false }), null);
  } finally {
    delete globalThis.location;
  }
});

test('the page\'s Buffer, the one a node program gets in the browser, takes an encoding in write, searches and fills with strings, and prints as Node does', async () => {
  const { Buffer: PageBuffer } = await import('../web/shims/buffer.js');
  const { inspect } = (await import('../web/engine/shims/util.js')).default;
  const bytes = PageBuffer.alloc(12);
  assert.deepEqual([bytes.write('DIRC', 0, 'ascii'), bytes.write('ff', 4, 'hex'), bytes.write('zz', 'latin1'), bytes.write('abcdef', 6, 2), bytes.write('x', 11, 'utf8'), bytes.write('long', 11)], [4, 1, 2, 2, 1, 1]);
  assert.equal(bytes.toString('hex'), '7a7a5243ff0061620000006c');
  assert.deepEqual([PageBuffer.from('hello world').indexOf('world'), PageBuffer.from('hello').indexOf('l', -2), PageBuffer.from('abc').includes('bc'), PageBuffer.from('abc').indexOf(0x63), PageBuffer.alloc(5, 'ab').toString(), PageBuffer.alloc(4).fill('ff', 'hex').toString('hex')], [6, 3, true, 2, 'ababa', 'ffffffff']);
  const saved = globalThis.Buffer;
  globalThis.Buffer = PageBuffer;
  try {
    assert.equal(inspect(PageBuffer.from('hi')), '<Buffer 68 69>');
    assert.equal(inspect({ b: PageBuffer.alloc(52) }), `{\n  b: <Buffer ${Array(50).fill('00').join(' ')} ... 2 more bytes>\n}`);
    assert.equal(inspect(new Uint8Array([1, 2])), 'Uint8Array(2) [ 1, 2 ]');
  } finally {
    globalThis.Buffer = saved;
  }
});

test('what a third real agent found in the built page: sqlite3 .import, jq group_by and unique order their results, and a killed job\'s log holds only what it wrote', async () => {
  const { setWasmLoader } = await import('../web/sqlite-in-page.js');
  setWasmLoader(async () => new Uint8Array(readFileSync(new URL('../web/vendor/sqlite/sql-wasm.wasm', import.meta.url))));
  mkdirSync('/workspace/thirdfound', { recursive: true });
  writeFileSync('/workspace/thirdfound/d.csv', 'id,name,note\n1,ann,"a, b"\n2,bob,"say ""hi"""\n3,cy\r\n');
  writeFileSync('/workspace/thirdfound/p.txt', '7|x\n8|y\n');
  writeFileSync('/workspace/thirdfound/j.json', '[{"d":"S","v":1},{"d":"D","v":2},{"d":"S","v":3},{"d":"E","v":4}]');
  writeFileSync('/workspace/thirdfound/s.js', "require('http').createServer((q, r) => r.end('ok')).listen(4782, () => console.log('listening'));\n");
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/thirdfound\n${command}`)).output;
  assert.equal(await run("sqlite3 d.db <<'SQL'\n.mode csv\n.import d.csv people\n.mode list\nselect count(*), group_concat(note, '/') from people;\n.import --csv --skip 1 d.csv people\nselect count(*) from people where note is null;\n.schema people\nSQL"), '3|a, b/say "hi"\n2\nCREATE TABLE people("id" TEXT, "name" TEXT, "note" TEXT);\n');
  assert.equal(await run('sqlite3 d.db "create table t(a integer, b text)" ".import p.txt t" "select a + 1, b from t"; sqlite3 d.db ".import nope.csv x"; echo rc=$?; sqlite3 d.db ".import d.csv"; echo rc=$?'), '8|x\n9|y\nError: cannot open "nope.csv"\nrc=1\nError: Usage: .import [--csv] [--skip N] FILE TABLE\nrc=1\n');
  assert.equal(await run("jq -c 'group_by(.d) | map({d: .[0].d, n: length})' j.json; echo '[3,1,1,\"b\",null,\"a\",false]' | jq -c 'unique'; echo '{\"unique\":1}' | jq -c '.unique, \"group_by(x) unique\"'; jq -c --arg x unique 'unique_by(.d) | map(.d), $x' j.json"), '[{"d":"D","n":1},{"d":"E","n":1},{"d":"S","n":2}]\n[null,false,1,3,"a","b"]\n1\n"group_by(x) unique"\n["D","E","S"]\n"unique"\n');
  assert.equal(await run('node s.js > server.log 2>&1 & sleep 0.3; kill %1; wait; cat server.log'), '[1] started\nlistening\n');
  const { fetchForPython } = await import('../web/python-in-page.js');
  assert.equal(await run('node s.js &'), '[1] started\n');
  await settle(300);
  const reply = await fetchForPython({ url: 'http://127.0.0.1:4782/x', method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: btoa('hi') });
  assert.deepEqual({ ...reply, headers: reply.headers.filter(([key]) => key !== 'date') }, { status: 200, reason: 'OK', headers: [['keep-alive', 'timeout=5'], ['content-length', '2'], ['connection', 'close']], body: btoa('ok') });
  assert.deepEqual(await fetchForPython({ url: 'http://127.0.0.1:4783/', method: 'GET', headers: {}, body: '' }), { refused: true });
  await run('kill %1; wait');
});

const tarball = (files) => {
  const blocks = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text);
    const header = Buffer.alloc(512);
    header.write(`package/${name}`, 0);
    header.write('0000644\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.write('        ', 148);
    header.write('0', 156);
    header.write('ustar\0', 257);
    header.write('00', 263);
    header.write(`${[...header].reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
};

test('what a fourth real agent found in the built page: crypto digests, fs.watch, timers/promises, readline over bytes, worker_threads, a streamed spawn, process.chdir and npm init and lock records', async () => {
  mkdirSync('/workspace/fourthfound', { recursive: true });
  const files = {
    'hash.js': "const c = require('crypto'); console.log(c.createHash('sha256').update('hello').digest('hex'), c.createHash('md5').update('hello').digest('hex'), c.createHash('sha1').update('hel').update(Buffer.from('lo')).digest('base64'), c.createHmac('sha256', 'key').update('x').digest('hex'), c.pbkdf2Sync('pw', 'salt', 10, 8, 'sha512').toString('hex'), c.hash('sha1', 'abc'));\n",
    'child.js': "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); (async () => { for (const i of [1, 2, 3]) { console.log('part-' + i); await wait(60); } process.exitCode = 4; })();\n",
    'spawn.js': "const c = require('child_process').spawn(process.execPath, ['child.js']); const seen = []; c.stdout.on('data', (d) => seen.push(String(d))); c.on('close', (code) => console.log(JSON.stringify({ code, seen })));\n",
    'watch.js': "const fs = require('fs'); fs.writeFileSync('w.txt', 'a'); const w = fs.watch('w.txt', (type, name) => { console.log(type, name); w.close(); }); w.on('close', () => console.log('closed', w instanceof require('events'))); setTimeout(() => fs.appendFileSync('w.txt', 'b'), 150);\n",
    'timers.mjs': "import { setTimeout as wait, setInterval as every } from 'node:timers/promises'; console.log(await wait(5, 'value')); const ac = new AbortController(); ac.abort(); await wait(5, 'x', { signal: ac.signal }).catch((e) => console.log(e.name, e.code)); let n = 0; for await (const v of every(5, 'tick')) { console.log(v, ++n); if (n === 2) break; }\n",
    'lines.js': "const fs = require('fs'); fs.writeFileSync('r.txt', 'one\\ntwø\\n'); const rl = require('readline').createInterface({ input: fs.createReadStream('r.txt') }); const seen = []; rl.on('line', (l) => seen.push(l)); rl.on('close', () => console.log(JSON.stringify(seen)));\n",
    'main.js': "const { Worker, isMainThread } = require('worker_threads'); const w = new Worker('./job.js', { workerData: { base: 20 } }); const seen = []; w.on('online', () => seen.push('online')); w.on('message', (m) => { seen.push(m); w.postMessage('stop'); }); w.on('exit', (code) => console.log(JSON.stringify(seen), code, isMainThread)); w.postMessage(1);\nconst bad = new Worker('throw new Error(\"boom\")', { eval: true }); bad.on('error', (e) => console.log('error', e.message)); bad.on('exit', (code) => console.log('bad exit', code));\n",
    'job.js': "const { parentPort, workerData, isMainThread } = require('worker_threads'); parentPort.on('message', (m) => (m === 'stop' ? parentPort.close() : parentPort.postMessage({ sum: workerData.base + m, isMainThread })));\n",
    'once.js': "const { Worker } = require('worker_threads'); const w = new Worker('const { parentPort } = require(\"worker_threads\"); parentPort.once(\"message\", (m) => { parentPort.postMessage(m * 2); parentPort.close(); });', { eval: true }); w.on('message', (m) => console.log('reply', m)); w.on('exit', (code) => console.log('exit', code)); w.postMessage(21);\n",
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(`/workspace/fourthfound/${name}`, text);
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/fourthfound\n${command}`)).output;
  const native = await import('node:crypto');
  assert.equal(await run('node hash.js'), `${[native.createHash('sha256').update('hello').digest('hex'), native.createHash('md5').update('hello').digest('hex'), native.createHash('sha1').update('hello').digest('base64'), native.createHmac('sha256', 'key').update('x').digest('hex'), native.pbkdf2Sync('pw', 'salt', 10, 8, 'sha512').toString('hex'), native.hash('sha1', 'abc')].join(' ')}\n`);
  assert.equal(await run('node spawn.js'), '{"code":4,"seen":["part-1\\n","part-2\\n","part-3\\n"]}\n');
  assert.equal(await run('node watch.js'), 'change w.txt\nclosed true\n');
  assert.equal(await run('node timers.mjs'), 'value\nAbortError ABORT_ERR\ntick 1\ntick 2\n');
  assert.equal(await run('node lines.js'), '["one","twø"]\n');
  assert.equal(await run('node main.js'), 'error boom\nbad exit 1\n["online",{"sum":21,"isMainThread":false}] 0 true\n');
  assert.equal(await run('node once.js'), 'reply 42\nexit 0\n');
  assert.equal(await run(`node -e 'process.chdir("..");console.log(process.cwd());try{process.chdir("nope")}catch(e){console.log(e.code)}'`), '/workspace\nENOENT\n');
  const server = createServer((request, response) => {
    if (request.url === '/tiny') {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ name: 'tiny', 'dist-tags': { latest: '1.2.3' }, versions: { '1.2.3': { name: 'tiny', version: '1.2.3', dist: { tarball: `http://127.0.0.1:${server.address().port}/tiny-1.2.3.tgz` } } } }));
    } else if (request.url === '/tiny-1.2.3.tgz') response.end(tarball({ 'package.json': '{"name":"tiny","version":"1.2.3"}', 'index.js': 'module.exports = 7;\n' }));
    else response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    writeFileSync('/workspace/fourthfound/package.json', '{"name":"kept","scripts":{"start":"node main.js"}}');
    assert.equal(await run('npm init -y | head -3; node -p "require(\'./package.json\').scripts.start"'), 'Wrote to /workspace/fourthfound/package.json:\n\n{\nnode main.js\n');
    await run(`npm install tiny --registry http://127.0.0.1:${server.address().port}`);
    assert.equal(await run('node -p "JSON.stringify([require(\'./package-lock.json\').packages[\'\'].dependencies, require(\'./package.json\').dependencies, require(\'tiny\')])"'), '[{"tiny":"^1.2.3"},{"tiny":"^1.2.3"},7]\n');
  } finally {
    server.close();
  }
});

test('what a fifth real agent found in the built page: fs callbacks, globs, cp, opendir, FileHandle and real fs streams, mock.timers, StringDecoder, AsyncLocalStorage over timers, intervals and beforeExit, child.kill signals, a streamed fetch from an in-page server and import assertions', async () => {
  mkdirSync('/workspace/fifthfound', { recursive: true });
  const files = {
    'fsa.js': 'const fs = require(\'fs\'); fs.mkdirSync(\'src/sub\', { recursive: true }); fs.writeFileSync(\'src/a.js\', \'1\'); fs.writeFileSync(\'src/sub/b.js\', \'2\'); fs.writeFileSync(\'src/c.txt\', \'3\'); fs.writeFileSync(\'src/.hidden.js\', \'4\');\nconsole.log(JSON.stringify([fs.globSync(\'src/**/*.js\').sort(), fs.globSync(\'**/*.{js,txt}\', { cwd: \'src\' }).sort(), fs.globSync(\'src/*\', { exclude: [\'src/sub\'] }).sort()]));\nfs.cpSync(\'src\', \'dst\', { recursive: true }); console.log(fs.readdirSync(\'dst\').sort().join(\',\'), fs.readFileSync(\'dst/sub/b.js\', \'utf8\'));\ntry { fs.cpSync(\'src\', \'dst2\'); } catch (e) { console.log(e.code); }\nfs.writeFileSync(\'t.txt\', \'hello\'); fs.truncateSync(\'t.txt\', 2); console.log(JSON.stringify(fs.readFileSync(\'t.txt\', \'utf8\')));\nconst fd = fs.openSync(\'f.bin\', \'w+\'); fs.writeSync(fd, \'abcdef\'); fs.writeSync(fd, \'XY\', 1); const buf = Buffer.alloc(4); console.log(fs.readSync(fd, buf, 0, 4, 0), buf.toString(), fs.readSync(fd, buf, { position: 4 }), buf.toString()); fs.closeSync(fd);\nconst d = fs.opendirSync(\'src\'); const names = []; let ent; while ((ent = d.readSync())) names.push(ent.name + (ent.isDirectory() ? \'/\' : \'\')); d.closeSync(); console.log(names.sort().join(\',\'));\ntry { fs.mkdir(\'x\'); } catch (e) { console.log(e.code); }\n',
    'fsb.js': 'const fs = require(\'fs\');\nfs.writeFile(\'w.txt\', \'hello\', (err) => fs.rename(\'w.txt\', \'r.txt\', (e2) => fs.exists(\'r.txt\', (ok) => fs.unlink(\'r.txt\', (e3) => fs.mkdir(\'m/n\', { recursive: true }, (e4) => fs.rm(\'m\', { recursive: true }, (e5) => {\n  console.log(\'chain\', err, e2, ok, e3, e4, e5, fs.existsSync(\'m\'));\n  fs.writeFileSync(\'f.bin\', \'abcdef\');\n  fs.open(\'f.bin\', \'r\', (e, fd) => { const b = Buffer.alloc(3); fs.read(fd, b, 0, 3, null, (e6, n, bb) => { console.log(\'read\', e6, n, bb.toString()); fs.close(fd, (e7) => console.log(\'closed\', e7)); }); });\n}))))));\n',
    'fsc.mjs': 'import fs from \'node:fs\'; fs.mkdirSync(\'src/sub\', { recursive: true }); fs.writeFileSync(\'src/a.js\', \'1\'); fs.writeFileSync(\'src/sub/b.js\', \'2\');\nconst fh = await fs.promises.open(\'h.txt\', \'w\'); await fh.write(\'one\\ntwo\\n\'); await fh.appendFile(\'three\\n\'); await fh.close(); console.log(fs.readFileSync(\'h.txt\', \'utf8\').split(\'\\n\').length);\nconst out = []; for await (const f of fs.promises.glob(\'src/*.js\')) out.push(f); console.log(out);\nconst names = []; for await (const e of await fs.promises.opendir(\'src\')) names.push(e.name); console.log(names.sort());\nawait fs.promises.cp(\'src\', \'dst3\', { recursive: true }); console.log(fs.existsSync(\'dst3/sub/b.js\'));\n',
    'fsd.mjs': 'import fs from \'node:fs\'; fs.writeFileSync(\'h.txt\', \'one\\ntwo\\n\');\nconst rh = await fs.promises.open(\'h.txt\'); console.log((await rh.stat()).size, typeof rh.fd); const lines = []; for await (const l of rh.readLines()) lines.push(l); console.log(lines, rh.fd); await rh.stat().catch((e) => console.log(e.code, e.syscall, e.message)); await rh.close(); console.log(\'closed again\');\n',
    'fse.mjs': 'import fs from \'node:fs\';\nconst fh = await fs.promises.open(\'e.txt\', \'w\'); console.log(fs.existsSync(\'e.txt\'), fs.statSync(\'e.txt\').size); await fh.write(\'abc\'); console.log(fs.readFileSync(\'e.txt\', \'utf8\'), (await fh.stat()).size); await fh.writeFile(\'XY\'); await fh.appendFile(\'!\'); await fh.close(); console.log(fs.readFileSync(\'e.txt\', \'utf8\'));\nconst fd = fs.openSync(\'e.txt\', \'r+\'); fs.writeSync(fd, \'Z\'); console.log(fs.readFileSync(\'e.txt\', \'utf8\'), fs.fstatSync(fd).size); fs.fsyncSync(fd); fs.closeSync(fd);\nconst ws = fs.createWriteStream(\'s.txt\'); ws.write(\'part\'); ws.on(\'open\', () => console.log(\'open\', fs.existsSync(\'s.txt\'))); ws.end(\'-end\', () => console.log(fs.readFileSync(\'s.txt\', \'utf8\')));\n',
    'fsf.mjs': 'import fs from \'node:fs\'; import { pipeline } from \'node:stream/promises\'; import { once } from \'node:events\';\nfs.writeFileSync(\'in.txt\', \'hello world\\n\');\nconst r = fs.createReadStream(\'in.txt\', { encoding: \'utf8\', start: 6 }); r.on(\'open\', (fd) => console.log(\'open\', typeof fd)); let got = \'\'; for await (const c of r) got += c; console.log(JSON.stringify(got), r.bytesRead);\nconst w = fs.createWriteStream(\'out.txt\'); w.on(\'open\', () => console.log(\'w open\')); w.write(\'a\'); w.write(Buffer.from(\'b\')); w.end(\'c\', () => console.log(\'ended\', fs.readFileSync(\'out.txt\', \'utf8\'), w.bytesWritten)); await once(w, \'close\'); console.log(\'w close\');\nawait pipeline(fs.createReadStream(\'in.txt\'), fs.createWriteStream(\'copy.txt\')); console.log(\'copy\', JSON.stringify(fs.readFileSync(\'copy.txt\', \'utf8\')));\nconst a = fs.createWriteStream(\'out.txt\', { flags: \'a\' }); a.end(\'d\'); await once(a, \'finish\'); console.log(fs.readFileSync(\'out.txt\', \'utf8\'));\nfs.createReadStream(\'missing.txt\').on(\'error\', (e) => console.log(\'error\', e.code));\nfs.createReadStream(\'in.txt\', { start: 0, end: 4 }).pipe(process.stdout); \nconst fh = await fs.promises.open(\'in.txt\'); let viaHandle = \'\'; for await (const c of fh.createReadStream({ encoding: \'utf8\', start: 6, end: 9 })) viaHandle += c; console.log(JSON.stringify(viaHandle), fh.fd);\n',
    'mt.mjs': 'import { test, mock } from \'node:test\'; import assert from \'node:assert\';\ntest(\'timers\', () => { mock.timers.enable({ apis: [\'setTimeout\', \'setInterval\', \'Date\'], now: 1000 }); const fn = mock.fn(); setTimeout(fn, 50); const iv = mock.fn(); const h = setInterval(iv, 20); mock.timers.tick(49); assert.equal(fn.mock.callCount(), 0); mock.timers.tick(1); assert.equal(fn.mock.callCount(), 1); assert.equal(iv.mock.callCount(), 2); assert.equal(Date.now(), 1050); clearInterval(h); mock.timers.reset(); });\ntest(\'after reset real timers work\', async () => { await new Promise((r) => setTimeout(r, 5)); });\n',
    'sd.js': 'const { StringDecoder } = require(\'string_decoder\'); const d = new StringDecoder(\'utf8\'); const b = Buffer.from(\'A€B\'); console.log(JSON.stringify([d.write(b.subarray(0, 2)), d.write(b.subarray(2)), d.end()])); const h = new StringDecoder(\'base64\'); console.log(h.write(Buffer.from(\'ab\')) + \'|\' + h.end(Buffer.from(\'c\')));\n',
    'als.mjs': 'import { AsyncLocalStorage } from \'node:async_hooks\'; const als = new AsyncLocalStorage(); console.log(await als.run({ id: 9 }, () => new Promise((r) => setTimeout(() => r(als.getStore()), 10)))); const run = als.run({ id: 1 }, () => AsyncLocalStorage.snapshot()); console.log(run(() => als.getStore()), als.getStore());\n',
    'iv.js': 'let n = 0; const h = setInterval(() => { console.log(\'tick\', ++n); if (n === 3) clearInterval(h); }, 20); const u = setInterval(() => {}, 1000); u.unref(); console.log(typeof h.ref, h.hasRef(), u.hasRef());\n',
    'be.js': 'let once = false; process.on(\'beforeExit\', (c) => { console.log(\'beforeExit\', c); if (!once) { once = true; setTimeout(() => console.log(\'more work\'), 10); } }); process.on(\'exit\', (c) => console.log(\'exit\', c));\n',
    'kill.mjs': 'import { spawn } from \'node:child_process\'; const child = spawn(process.execPath, [\'-e\', \'process.on("SIGINT", () => { console.log("child-got-sigint"); process.exit(0); }); console.log("child-ready"); setInterval(() => {}, 1000);\']); child.stdout.on(\'data\', (d) => { process.stdout.write(\'out: \' + d); if (String(d).includes(\'ready\')) setTimeout(() => console.log(\'kill\', child.kill(\'SIGINT\')), 50); }); child.on(\'exit\', (code, sig) => console.log(\'exit\', code, sig)); const c2 = spawn(process.execPath, [\'-e\', \'console.log("b"); setInterval(() => {}, 1000)\']); c2.stdout.once(\'data\', () => setTimeout(() => c2.kill(), 30)); c2.on(\'exit\', (code, sig) => console.log(\'exit2\', code, sig, c2.killed, c2.signalCode));\n',
    'fetch.mjs': 'import http from \'node:http\'; const server = http.createServer((req, res) => { if (req.url === \'/never\') { res.writeHead(200); res.write(\'first-\'); return; } res.writeHead(200, { \'content-type\': \'text/plain\' }); let i = 0; const t = setInterval(() => { if (i < 3) res.write(\'c\' + (i++) + \'|\'); else { clearInterval(t); res.end(\'end\'); } }, 30); }); await new Promise((r) => server.listen(0, \'127.0.0.1\', r)); const base = \'http://127.0.0.1:\' + server.address().port; const t0 = Date.now(); const resp = await fetch(base + \'/s\'); const reader = resp.body.getReader(); const chunks = []; for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(Buffer.from(value).toString()); } console.log(resp.status, resp.headers.get(\'transfer-encoding\'), chunks.length > 1, chunks.join(\'\')); const ac = new AbortController(); const r2 = await fetch(base + \'/never\', { signal: ac.signal }); setTimeout(() => ac.abort(), 50); try { await r2.text(); } catch (e) { console.log(\'aborted\', e.name); } try { await fetch(base + \'/never\', { signal: AbortSignal.timeout(1) }).then((r) => r.text()); } catch (e) { console.log(\'timeout\', e.name); } server.close();\n',
    'old.mjs': 'import data from \'./d.json\' assert { type: \'json\' };\n',
    'imp.mjs': 'import data from \'./d.json\' with { type: \'json\' }; import d2 from \'./d.json\' with { type: \'json\' }; console.log(data.a, d2.a);\n',
    'd.json': '{"a":5}\n',
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(`/workspace/fifthfound/${name}`, text);
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/fifthfound\n${command}`)).output;
  assert.equal(await run('node fsa.js'), '[["src/a.js","src/sub/b.js"],["a.js","c.txt","sub/b.js"],["src/a.js","src/c.txt"]]\n.hidden.js,a.js,c.txt,sub 2\nERR_FS_EISDIR\n"he"\n4 aXYd 2 efYd\n.hidden.js,a.js,c.txt,sub/\nERR_INVALID_ARG_TYPE\n');
  assert.equal(await run('node fsb.js'), 'chain null null true null null null false\nread null 3 abc\nclosed null\n');
  assert.equal(await run('rm -rf src; node fsc.mjs'), "4\n[ 'src/a.js' ]\n[ 'a.js', 'sub' ]\ntrue\n");
  assert.equal(await run('node fsd.mjs'), "8 number\n[ 'one', 'two' ] -1\nEBADF fstat file closed\nclosed again\n");
  assert.equal(await run('node fse.mjs'), 'true 0\nabc 3\nabcXY!\nZbcXY! 6\nopen true\npart-end\n');
  assert.equal(await run('node fsf.mjs'), 'open number\n"world\\n" 6\nw open\nended abc 3\nw close\ncopy "hello world\\n"\nabcd\nerror ENOENT\nhello"worl" -1\n');
  assert.equal(await run(`timeout 5 node -e "throw new Error('x')" 2>/dev/null; echo rc=$?; timeout 5 node -e "throw new Error('y')" 2>&1 | sed -n 5p`), 'rc=1\nError: y\n');
  assert.equal(await run('node --test mt.mjs | grep -E "^(✔|✖|ℹ (pass|fail))" | sed "s/ (.*ms)//"'), '✔ timers\n✔ after reset real timers work\nℹ pass 2\nℹ fail 0\n');
  assert.equal(await run('node sd.js'), '["A","€B",""]\n|YWJj\n');
  assert.equal(await run('node als.mjs'), '{ id: 9 }\n{ id: 1 } undefined\n');
  assert.equal(await run('node iv.js'), 'function true false\ntick 1\ntick 2\ntick 3\n');
  assert.equal(await run('node be.js'), 'beforeExit 0\nmore work\nbeforeExit 0\nexit 0\n');
  assert.equal(await run('node kill.mjs | sort'), 'exit 0 null\nexit2 null SIGTERM true SIGTERM\nkill true\nout: child-got-sigint\nout: child-ready\n');
  assert.equal(await run('node fetch.mjs'), '200 chunked true c0|c1|c2|end\naborted AbortError\ntimeout TimeoutError\n');
  assert.equal(await run('node imp.mjs'), '5 5\n');
});

test('what a sixth real agent found in the built page: top-level await ordering, writes to fd 1 and 2, UTF-8 and binary stdin, printf UTF-8 escapes, fs.cp with URLs, npx flags, folder and tarball installs, npm pack, Node\'s console and util.inspect, and process warnings', async () => {
  mkdirSync('/workspace/sixthfound', { recursive: true });
  const files = {
    "tla.mjs": "console.log('tla start');\nexport const tlaValue = await new Promise((r) => setTimeout(() => r('ready'), 20));\nconsole.log('tla end');\n",
    "mid.mjs": "import { tlaValue } from './tla.mjs';\nconsole.log('mid sees', tlaValue);\nexport const mid = tlaValue + '+mid';\n",
    "main.mjs": "import { mid } from './mid.mjs';\nimport { tlaValue } from './tla.mjs';\nconsole.log('main sees', mid, tlaValue);\nconst dyn = await import('./late.mjs');\nconsole.log('dynamic', dyn.late);\ntry { await import('./bad.mjs'); } catch (e) { console.log('bad', e.message); }\n",
    "late.mjs": "export const late = await Promise.resolve(42);\n",
    "bad.mjs": "await new Promise((r) => setTimeout(r, 5));\nthrow new Error('tla failed');\n",
    "out.js": "const fs = require('fs'); fs.writeSync(1, 'w1\\n'); fs.writeSync(2, 'e1\\n'); fs.writeFileSync(1, 'f1\\n'); fs.appendFileSync('/dev/stdout', 'a1\\n'); fs.writeFileSync('/dev/stderr', 'e2\\n'); console.log(fs.fstatSync(1).isFIFO(), process.stdout.fd, process.stderr.fd, process.stdin.fd);\n",
    "cp.js": "const fs = require('fs'); const { pathToFileURL } = require('url'); fs.mkdirSync('cpsrc/d', { recursive: true }); fs.writeFileSync('cpsrc/d/x', '1'); fs.cpSync(pathToFileURL('cpsrc'), pathToFileURL('cpdst'), { recursive: true }); try { fs.cpSync(new URL('http://x/'), 'y'); } catch (e) { console.log(e.code); } fs.promises.cp(new URL('file://' + process.cwd() + '/cpsrc/'), 'cpdst2', { recursive: true }).then(() => console.log(fs.readFileSync('cpdst/d/x', 'utf8'), fs.existsSync('cpdst2/d/x')));\n",
    "con.js": "console.count(); console.count('x'); console.count(); console.countReset(); console.count();\nconsole.group('G'); console.log('inside'); console.group(); console.info({ a: 1 }); console.groupEnd(); console.warn('w'); console.groupEnd(); console.log('out');\nconsole.assert(1 === 1, 'never'); console.assert(false, 'bad %s', 'thing'); console.assert(false);\nconsole.table([{ a: 1, b: 'x' }, { a: 2 }]); console.table(new Map([['k', 1]])); console.table('str');\nconsole.dir({ a: { b: { c: { d: 1 } } } }, { depth: 0 }); console.dirxml({ z: 1 });\nconsole.timeEnd('nope'); console.time('t'); console.time('t'); console.countReset('none');\nconsole.log(require('console') === console, typeof new (require('console').Console)(process.stdout).table);\n",
    "insp.js": "class Foo { constructor() { this.x = 1; } }\nconst o = Object.create(null); o.k = 'v';\nconsole.log({ 'a-b': 1, s: \"it's\", n: { d: { e: { f: 1 } } } });\nconsole.log(new Array(30).fill(7));\nconsole.log({ alpha: 'aaaaaaaaaaaaaaaa', beta: 'bbbbbbbbbbbbbbbbbb', gamma: 'cccccccccccccccccc', delta: [1, 2, 3] });\nconsole.log(class A {}, function f() {}, () => {}, Symbol('s'), 10n, -0, [undefined, null], new Foo(), o);\nconsole.log(new Map([['k', { v: 1 }]]), new Set([1]), new Date(0), /x/g, [1, , 3], 'a\\nb', [ 'a\\nb' ], Buffer.from('hi'));\nconst e = new Error('boom'); e.code = 'E1'; console.log(require('util').inspect(e).split('\\n').filter((l) => !l.startsWith('    at ')).join('|'));\nconsole.log(require('util').format('%s:%d:%i:%j:%o', 'a', 42, 3.9, { j: 1 }, [1]));\n",
    "warn.js": "process.emitWarning('careful'); process.emitWarning('old api', 'DeprecationWarning', 'DEP0001'); process.emitWarning('w', { code: 'C1', detail: 'more' }); process.on('warning', (w) => console.log('heard', w.name, w.code));\n",
    "ea.js": "console.log(process.execArgv, process.argv.slice(2));\n",
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(`/workspace/sixthfound/${name}`, text);
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/sixthfound\n${command}`)).output;
  await run("mkdir -p lib/bin app app2 && printf '{\\n  \"name\": \"lib-tool\",\\n  \"version\": \"1.0.0\",\\n  \"bin\": {\"lib-tool\": \"bin/cli.js\"},\\n  \"files\": [\"bin\"],\\n  \"scripts\": {\"prepack\": \"echo prepacking\"}\\n}\\n' > lib/package.json && printf '#!/usr/bin/env node\\nconsole.log(JSON.stringify(process.argv.slice(2)));\\n' > lib/bin/cli.js && chmod +x lib/bin/cli.js && echo '# lib' > lib/README.md && echo notes > lib/notes.txt && echo '{\"name\":\"app\",\"version\":\"1.0.0\"}' > app/package.json && echo '{\"name\":\"app2\",\"version\":\"1.0.0\"}' > app2/package.json");
  assert.equal(await run("node main.mjs"), "tla start\ntla end\nmid sees ready\nmain sees ready+mid ready\ndynamic 42\nbad tla failed\n");
  assert.equal(await run("node out.js 2>/dev/null | cat"), "w1\nf1\na1\ntrue 1 2 0\n");
  assert.equal(await run("node out.js 2>&1 >/dev/null"), "e1\ne2\n");
  assert.equal(await run("printf 'h\\xc3\\xa9llo\\n' | node -e \"process.stdin.on('data', (d) => console.log(d.length, JSON.stringify(d.toString())))\""), "7 \"héllo\\n\"\n");
  assert.equal(await run("printf '\\xff\\x00\\x01' | node -e \"console.log([...require('fs').readFileSync(0)])\""), "[ 255, 0, 1 ]\n");
  assert.equal(await run("printf 'abc' | node -e \"const fs = require('fs'); const b = Buffer.alloc(8); const n = fs.readSync(0, b); console.log(n, b.toString('utf8', 0, n))\""), "3 abc\n");
  assert.equal(await run("printf 'console.log(\"from stdin \\xc3\\xa9\")' | node"), "from stdin é\n");
  assert.equal(await run("printf 'caf\\xc3\\xa9 \\xe2\\x9c\\x93 \\xff' | od -An -tx1; printf '%b|%s\\n' 'h\\xc3\\xa9' '\\xc3'"), " 63 61 66 c3 a9 20 e2 9c 93 20 ff\nhé|\\xc3\n");
  assert.equal(await run("node cp.js"), "ERR_INVALID_URL_SCHEME\n1 true\n");
  assert.equal(await run("node -p \"require('url').pathToFileURL('a b#c/').href === 'file://' + process.cwd() + '/a%20b%23c/'\""), "true\n");
  assert.equal(await run("cd app && npm install ../lib >/dev/null 2>&1; readlink node_modules/lib-tool; node -p \"require('./package.json').dependencies\""), "../../lib\n{ 'lib-tool': 'file:../lib' }\n");
  assert.equal(await run("cd app && npx lib-tool --version -V hash --help a=b; npm exec lib-tool -- --q; npm exec -- lib-tool --r"), "[\"--version\",\"-V\",\"hash\",\"--help\",\"a=b\"]\n[\"--q\"]\n[\"--r\"]\n");
  assert.equal(await run("cd lib && npm pack --dry-run 2>&1 >/dev/null | grep -E 'notice ([0-9]|total|filename)'"), "npm notice 6B README.md\nnpm notice 72B bin/cli.js\nnpm notice 149B package.json\nnpm notice filename: lib-tool-1.0.0.tgz\nnpm notice total files: 3\n");
  assert.equal(await run("cd lib && npm pack --ignore-scripts --json 2>/dev/null | node -e \"const [p] = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(p.filename, p.entryCount, p.files.map((f) => f.path + ':' + f.mode).join(' '))\""), "lib-tool-1.0.0.tgz 3 README.md:420 bin/cli.js:493 package.json:420\n");
  assert.equal(await run("cd lib && npm pack 2>/dev/null; ls *.tgz"), "\n> lib-tool@1.0.0 prepack\n> echo prepacking\n\nprepacking\nlib-tool-1.0.0.tgz\nlib-tool-1.0.0.tgz\n");
  assert.equal(await run("cd app2 && npm install ../lib/lib-tool-1.0.0.tgz >/dev/null 2>&1; node -p \"require('./package.json').dependencies\"; ls node_modules/lib-tool; npx lib-tool ok"), "{ 'lib-tool': 'file:../lib/lib-tool-1.0.0.tgz' }\nREADME.md\nbin\npackage.json\n[\"ok\"]\n");
  assert.equal(await run("node con.js 2>/dev/null"), "default: 1\nx: 1\ndefault: 2\ndefault: 1\nG\n  inside\n    { a: 1 }\nout\n┌─────────┬───┬─────┐\n│ (index) │ a │ b   │\n├─────────┼───┼─────┤\n│ 0       │ 1 │ 'x' │\n│ 1       │ 2 │     │\n└─────────┴───┴─────┘\n┌───────────────────┬─────┬────────┐\n│ (iteration index) │ Key │ Values │\n├───────────────────┼─────┼────────┤\n│ 0                 │ 'k' │ 1      │\n└───────────────────┴─────┴────────┘\nstr\n{ a: [Object] }\n{ z: 1 }\ntrue function\n");
  assert.equal(await run("node con.js 2>&1 >/dev/null | sed -E 's/node:[0-9]+/node:N/'"), "  w\nAssertion failed: bad thing\nAssertion failed\n(node:N) Warning: No such label 'nope' for console.timeEnd()\n(Use `node --trace-warnings ...` to show where the warning was created)\n(node:N) Warning: Label 't' already exists for console.time()\n(node:N) Warning: Count for 'none' does not exist\n");
  assert.equal(await run("node insp.js"), "{ 'a-b': 1, s: \"it's\", n: { d: { e: [Object] } } }\n[\n  7, 7, 7, 7, 7, 7, 7, 7, 7,\n  7, 7, 7, 7, 7, 7, 7, 7, 7,\n  7, 7, 7, 7, 7, 7, 7, 7, 7,\n  7, 7, 7\n]\n{\n  alpha: 'aaaaaaaaaaaaaaaa',\n  beta: 'bbbbbbbbbbbbbbbbbb',\n  gamma: 'cccccccccccccccccc',\n  delta: [ 1, 2, 3 ]\n}\n[class A] [Function: f] [Function (anonymous)] Symbol(s) 10n -0 [ undefined, null ] Foo { x: 1 } [Object: null prototype] { k: 'v' }\nMap(1) { 'k' => { v: 1 } } Set(1) { 1 } 1970-01-01T00:00:00.000Z /x/g [ 1, <1 empty item>, 3 ] a\nb [ 'a\\nb' ] <Buffer 68 69>\nError: boom|  code: 'E1'|}\na:42:3:{\"j\":1}:[ 1, [length]: 1 ]\n");
  assert.equal(await run("node warn.js 2>/dev/null"), "heard Warning undefined\nheard DeprecationWarning DEP0001\nheard Warning C1\n");
  assert.equal(await run("node warn.js 2>&1 >/dev/null | sed -E 's/node:[0-9]+/node:N/'"), "(node:N) Warning: careful\n(Use `node --trace-warnings ...` to show where the warning was created)\n(node:N) [DEP0001] DeprecationWarning: old api\n(node:N) [C1] Warning: w\nmore\n");
  assert.equal(await run("node --no-warnings warn.js 2>&1; NODE_NO_WARNINGS=1 node warn.js 2>&1 >/dev/null; echo quiet"), "heard Warning undefined\nheard DeprecationWarning DEP0001\nheard Warning C1\nquiet\n");
  assert.equal(await run("node -e \"require('util').inspect.defaultOptions.depth = 0\" && node -p \"({ a: { b: { c: 1 } } })\""), "{ a: { b: { c: 1 } } }\n");
  assert.equal(await run("node --trace-warnings --max-old-space-size=100 ea.js x"), "[ '--trace-warnings', '--max-old-space-size=100' ] [ 'x' ]\n");
});

test('what a seventh real agent found in the built page: a BOM kept by decoding and stripped by require, od -j and -N, npm version, git tag and stash, git\'s long status, and tar, each as Node, npm, git and GNU print it', async () => {
  mkdirSync('/workspace/seventhfound', { recursive: true });
  const shell = await createShell();
  const hashless = (text) => text.replace(/\b[0-9a-f]{7,40}\b/g, 'H');
  const cases = [
    ["node -e 'const b=Buffer.from([0xef,0xbb,0xbf,0x78]); const s=b.toString(\"utf8\"); console.log(s.length, s.charCodeAt(0), new TextDecoder().decode(b).length)'", "2 65279 1\n"],
    ["printf '\\357\\273\\277{\"a\":1}' > bom.json && printf '\\357\\273\\277module.exports = 7;\\n' > bom.js", ""],
    ["node -e 'const fs=require(\"fs\"); console.log(require(\"./bom.json\").a, require(\"./bom.js\"), fs.readFileSync(\"bom.json\",\"utf8\").charCodeAt(0), new (require(\"string_decoder\").StringDecoder)(\"utf8\").write(fs.readFileSync(\"bom.json\")).length)'", "1 7 65279 8\n"],
    ["printf 'hello world' | od -An -tx1 -j 6 -N 3", " 77 6f 72\n"],
    ["printf 'hello world' > hw.txt && od -c -j2 -N4 hw.txt", "H   l   l   o    \nH\n"],
    ["od -N x hw.txt; echo rc=$?", "od: invalid -N argument 'x'\nrc=1\n"],
    ["mkdir -p rp && cd rp && printf '# r\\n' > README.md && cp README.md AGENTS.md && cp README.md ARCHITECTURE.md && cp README.md DESIGN.md && printf '{\\n  \"name\": \"rp\",\\n  \"version\": \"1.0.0\",\\n  \"scripts\": {\\n    \"version\": \"echo now $npm_package_version\"\\n  }\\n}\\n' > package.json && git init -q && git add -A && git commit -qm init", ""],
    ["cd rp && npm version minor -m 'Release %s'; echo rc=$?", "\n> version\n> echo now $npm_package_version\n\nnow 1.1.0\nv1.1.0\nrc=0\n"],
    ["cd rp && git log --format=%s && git tag -n", "Release 1.1.0\ninit\nv1.1.0          Release 1.1.0\n"],
    ["cd rp && npm version 1.1.0; echo rc=$?", "npm ERR! Version not changed\nrc=1\n"],
    ["cd rp && npm version prerelease --preid beta --no-git-tag-version --ignore-scripts && git status --short && git checkout -q -- package.json", "v1.1.1-beta.0\n M package.json\n"],
    ["cd rp && npm version oops; echo rc=$?", "npm ERR! Invalid version: oops\nrc=1\n"],
    ["cd rp && git tag v0 HEAD~1 && git tag -a v1 -m 'one' -m 'two' && git tag && git tag -n2 && git tag -l 'v1*'", "v0\nv1\nv1.1.0\nv0              init\nv1              one\n    \nv1.1.0          Release 1.1.0\nv1\nv1.1.0\n"],
    ["cd rp && git tag v1; echo rc=$?", "fatal: tag 'v1' already exists\nrc=128\n"],
    ["cd rp && git tag -d v0; echo rc=$?", "Deleted tag 'v0' (was H)\nrc=0\n"],
    ["cd rp && git tag -d nope; echo rc=$?", "error: tag 'nope' not found.\nrc=1\n"],
    ["cd rp && git log --oneline --decorate -1", "H (HEAD -> master, tag: v1.1.0, tag: v1) Release 1.1.0\n"],
    ["cd rp && git rev-parse v1^{} v1.1.0 HEAD", "H\nH\nH\n"],
    ["cd rp && git stash; echo rc=$?", "No local changes to save\nrc=0\n"],
    ["cd rp && echo extra >> README.md && git add README.md && echo more >> AGENTS.md && git stash push -m wip-docs && git stash list && git status --short && git stash show", "Saved working directory and index state On master: wip-docs\nstash@{0}: On master: wip-docs\n AGENTS.md | 1 +\n README.md | 1 +\n 2 files changed, 2 insertions(+)\n"],
    ["cd rp && echo local >> AGENTS.md && git stash pop; echo rc=$?", "error: Your local changes to the following files would be overwritten by merge:\n\tAGENTS.md\nPlease commit your changes or stash them before you merge.\nAborting\nOn branch master\nChanges not staged for commit:\n  (use \"git add <file>...\" to update what will be committed)\n  (use \"git restore <file>...\" to discard changes in working directory)\n\tmodified:   AGENTS.md\n\nno changes added to commit (use \"git add\" and/or \"git commit -a\")\nThe stash entry is kept in case you need it again.\nrc=1\n"],
    ["cd rp && git checkout -q -- AGENTS.md && git stash pop", "On branch master\nChanges not staged for commit:\n  (use \"git add <file>...\" to update what will be committed)\n  (use \"git restore <file>...\" to discard changes in working directory)\n\tmodified:   AGENTS.md\n\tmodified:   README.md\n\nno changes added to commit (use \"git add\" and/or \"git commit -a\")\nDropped refs/stash@{0} (H)\n"],
    ["cd rp && git stash drop; echo rc=$?", "No stash entries found.\nrc=1\n"],
    ["cd rp && git status", "On branch master\nChanges not staged for commit:\n  (use \"git add <file>...\" to update what will be committed)\n  (use \"git restore <file>...\" to discard changes in working directory)\n\tmodified:   AGENTS.md\n\tmodified:   README.md\n\nno changes added to commit (use \"git add\" and/or \"git commit -a\")\n"],
    ["cd rp && git add -A && git status", "On branch master\nChanges to be committed:\n  (use \"git restore --staged <file>...\" to unstage)\n\tmodified:   AGENTS.md\n\tmodified:   README.md\n\n"],
    ["cd rp && git log nope; echo rc=$?", "fatal: ambiguous argument 'nope': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\nrc=128\n"],
    ["mkdir -p tz/src/lib && cd tz && echo hi > src/a.txt && echo js > src/lib/m.js && tar -czf out.tgz src && tar -tzf out.tgz | sort", "src/\nsrc/a.txt\nsrc/lib/\nsrc/lib/m.js\n"],
    ["cd tz && tar -tvzf out.tgz src/a.txt | awk '{print $1, $3, $6, length($0) - length($2)}'", "-rw-r--r-- 3 src/a.txt 48\n"],
    ["cd tz && mkdir x && tar -xzf out.tgz -C x --strip-components=1 && cat x/a.txt x/lib/m.js && tar -xzOf out.tgz src/lib/m.js", "hi\njs\njs\n"],
    ["cd tz && tar -tf out.tgz nope; echo rc=$?", "tar: nope: Not found in archive\ntar: Exiting with failure status due to previous errors\nrc=2\n"],
    ["cd tz && tar -xf missing.tar; echo rc=$?", "tar: missing.tar: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now\nrc=2\n"],
  ];
  for (const [command, expected] of cases) assert.equal(hashless((await shell.run(`cd /workspace/seventhfound && ${command} 2>&1`)).output), expected, command);
});

test('what later real agents found in the built page: merged streams keep their order, GNU sed and tr forms, bracket patterns, BASH_SOURCE, timeout and kill reach signal handlers, process.kill and pids, curl -w on a refused connection, inodes for cp, mv, ls -i and stat, the npm banner, and make, each as bash, GNU, Node, curl and npm print it', async () => {
  mkdirSync('/workspace/laterfound', { recursive: true });
  const shell = await createShell();
  const cases = [
    ["node -e 'console.log(1); console.error(2); console.log(3); process.stderr.write(\"4\\n\")'", "1\n2\n3\n4\n"],
    ["bash -c 'echo a; echo b >&2; echo c'", "a\nb\nc\n"],
    ["printf 'one two\\nthree\\n' | sed -E 's/(\\w+)/\\u\\1/g; 2s/.*/\\U&/'", "One Two\nTHREE\n"],
    ["printf 'a.b.c.d\\n' | sed 's/\\./-/2g'", "a.b-c-d\n"],
    ["printf 'x\\ny\\n' > s.txt && sed -i.bak -e '1a\\added' --expression='$s/y/Y/' s.txt && cat s.txt s.txt.bak", "x\nadded\nY\nx\ny\n"],
    ["printf 'a\\0b\\0' | sed -z 's/^/>/' | tr '\\0' '\\n'", ">a\n>b\n"],
    ["echo hello | tr a-z A-Z && printf 'aabbccd\\n' | tr -s 'a-c' && echo abcd | tr -t abc xy && echo 'a1b2' | tr -d '[:digit:]' && printf 'a\\tb\\n' | tr '\\t' '\\101'", "HELLO\nabcd\nxycd\nab\naAb\n"],
    ["echo a | tr 'z-a' x; echo rc=$?", "tr: range-endpoints of 'z-a' are in reverse collating sequence order\nrc=1\n"],
    ["echo a | tr; echo rc=$?", "tr: missing operand\nTry 'tr --help' for more information.\nrc=1\n"],
    ["for w in a 5 ']' '!'; do case $w in [!0-9]) echo \"$w not-digit\";; *) echo \"$w digit\";; esac; done", "a not-digit\n5 digit\n] not-digit\n! not-digit\n"],
    ["[[ x == [[:alpha:]] ]] && echo alpha; case ']' in []]) echo bracket;; esac; case b in [=b=]) echo equiv;; esac", "alpha\nbracket\nequiv\n"],
    ["printf 'f(){ echo \"in ${BASH_SOURCE[0]} from ${BASH_SOURCE[1]}\"; }\\n' > lib.sh && printf 'source ./lib.sh\\nf\\necho \"main ${BASH_SOURCE[0]}\"\\n' > main.sh && bash main.sh", "in ./lib.sh from main.sh\nmain main.sh\n"],
    ["timeout 0.2 sleep 5; echo rc=$?; timeout --preserve-status 0.2 sleep 5; echo rc=$?", "rc=124\nrc=143\n"],
    ["timeout -v 0.2 sleep 5; echo rc=$?", "timeout: sending signal TERM to command 'sleep'\nrc=124\n"],
    ["timeout 0.1; echo rc=$?; timeout -s NOPE 1 true; echo rc=$?", "Try 'timeout --help' for more information.\nrc=125\ntimeout: 'NOPE': invalid signal\nTry 'timeout --help' for more information.\nrc=125\n"],
    ["timeout -s TERM 1 node -e 'process.on(\"SIGTERM\", () => { console.log(\"term\"); process.exit(3); }); setInterval(() => {}, 1000)'; echo rc=$?", "term\nrc=124\n"],
    ["timeout --preserve-status -s TERM 1 node -e 'process.on(\"SIGTERM\", () => { console.log(\"term\"); process.exit(3); }); setInterval(() => {}, 1000)'; echo rc=$?", "term\nrc=3\n"],
    ["node -e 'process.on(\"SIGTERM\", () => { console.log(\"handled\"); process.exit(3); }); setInterval(() => {}, 1000)' & sleep 1; kill -TERM $!; wait $!; echo rc=$?", "[1] started\nhandled\nrc=3\n"],
    ["node -e 'process.on(\"SIGUSR1\", () => { console.log(\"usr1\"); process.exit(0); }); process.kill(process.pid, \"SIGUSR1\"); setTimeout(() => {}, 1000)'", "usr1\n"],
    ["node -e 'for (const [pid, sig] of [[999999, 0], [process.pid, \"SIGNOPE\"], [\"x\", 0]]) { try { process.kill(pid, sig); } catch (e) { console.log(e.code, e.syscall ?? \"-\"); } }'", "ESRCH kill\nERR_UNKNOWN_SIGNAL -\nERR_INVALID_ARG_TYPE -\n"],
    ["node -e 'const c = require(\"child_process\").spawn(process.execPath, [\"-e\", \"console.log(process.pid)\"]); let out = \"\"; c.stdout.on(\"data\", (d) => out += d); c.on(\"close\", () => console.log(out.trim() === String(c.pid)))'", "true\n"],
    ["curl -s -o /dev/null -w '%{http_code}\\n' http://localhost:4797/; echo rc=$?", "000\nrc=7\n"],
    ["echo a > c1 && echo b > c2 && cp c1 c2 && cat c2 && ln c1 c3 && cp c1 c3; echo rc=$?", "a\ncp: 'c1' and 'c3' are the same file\nrc=1\n"],
    ["echo z > i1 && ls -i i1 | cut -d' ' -f1 > n1 && mv i1 i2 && ls -i i2 | cut -d' ' -f1 | cmp - n1 && echo kept", "kept\n"],
    ["mkdir -p np && cd np && echo '{\"scripts\":{\"t\":\"echo hi\"}}' > package.json && npm run t", "\n> t\n> echo hi\n\nhi\n"],
    ["mkdir -p mk/src && cd mk && echo 'int x;' > src/a.c && printf 'vpath %%.c src\\n%%.o: %%.c\\n\\t@echo cc $< -o $@; touch $@\\nall: a.o\\n.PHONY: all\\n' > Makefile && make && make && make a.o", "cc src/a.c -o a.o\nmake: Nothing to be done for 'all'.\nmake: 'a.o' is up to date.\n"],
    ["cd mk && make nope; echo rc=$?; printf 'x:\\n  echo bad\\n' > bad.mk && make -f bad.mk; echo rc=$?", "make: *** No rule to make target 'nope'.  Stop.\nrc=2\nbad.mk:2: *** missing separator.  Stop.\nrc=2\n"],
    ["cd mk && printf 'v = $(shell echo out; echo err >&2)\\nall:\\n\\t@echo [$(v)] $(origin MAKECMDGOALS)\\n\\t-@false\\n\\t@$(MAKE) -s -C src -f ../sub.mk V=1\\n' > top.mk && printf 'all:\\n\\t@echo sub $(MAKELEVEL) $(V) [$(MAKEFLAGS)]\\n' > sub.mk && make -f top.mk; echo rc=$?", "err\n[out] undefined\nmake: [top.mk:4: all] Error 1 (ignored)\nsub 1 1 [s -- V=1]\nrc=0\n"],
    ["echo s > sf && ln sf sg && stat -c '%h %s %%i' sf; stat --printf='%n|%h\\n' sf sg; ls -l sf | cut -c1-12; stat --format='[%n]' sf; ls -i sf sg | awk '{print $1 == p, $2; p = $1}'", "2 2 %i\nsf|2\nsg|2\n-rw-r--r-- 2\n[sf]\n0 sf\n1 sg\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd /workspace/laterfound && { ${command}\n} 2>&1`)).output, expected, command);
});

test('what a sweep against GNU tools found: od, dd and bc, the /dev devices, ls -l and stat, realpath and readlink, wc widths, the wording of missing-file errors and test integer errors, each as GNU coreutils, bc and bash print them', async () => {
  const dir = '/workspace/gnufound';
  mkdirSync(dir, { recursive: true });
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd ${dir} && { ${command}\n} 2>&1`)).output.replaceAll(dir, 'DIR');
  const cases = [
    ["printf 'hello world\\n' > in.txt && dd if=in.txt of=out.txt bs=4 count=2 status=none && cat out.txt; echo; dd if=in.txt bs=1 skip=6 count=5 conv=ucase 2>/dev/null; echo", "hello wo\nWORLD\n"],
    ["printf 'abcdef' > a6 && dd if=a6 of=a6c bs=4 2>&1 | head -2; cat a6c; echo; dd if=a6 bs=4 conv=sync status=none | od -An -c", "1+1 records in\n1+1 records out\nabcdef\n   a   b   c   d   e   f  \\0  \\0\n"],
    ["dd if=/dev/zero bs=1k count=3 status=none | wc -c; head -c 16 /dev/urandom | wc -c; cat /dev/null | wc -c; head -c 4 /dev/zero | od -An -tx1", "3072\n16\n0\n 00 00 00 00\n"],
    ["dd if=nothere of=x 2>&1; echo rc=$?; dd bs=x 2>&1; echo rc=$?; dd foo=1 2>&1; echo rc=$?", "dd: failed to open 'nothere': No such file or directory\nrc=1\ndd: invalid number: 'x'\nrc=1\ndd: unrecognized operand 'foo=1'\nTry 'dd --help' for more information.\nrc=1\n"],
    ["printf 'abc' > p3 && printf 'XY' | dd of=p3 bs=1 seek=1 conv=notrunc status=none && cat p3; echo", "aXY\n"],
    ["echo '2^100; scale=5; 1/3; 7%3; sqrt(2); -2^2; obase=16; 255; ibase=2; 1010' | bc", "1267650600228229401496703205376\n.33333\n.00001\n1.41421\n4\nFF\nA\n"],
    ["echo 'scale=10; 4*a(1)' | bc -l; echo 'e(1); l(10); s(1); c(1)' | bc -l", "3.1415926532\n2.71828182845904523536\n2.30258509299404568401\n.84147098480789650665\n.54030230586813971740\n"],
    ["echo 'define f(n) { if (n < 2) return n; return f(n-1) + f(n-2); }; f(20); x = 3; x += 4; x; x++; x; i = 0; while (i < 3) { print i, \"\\n\"; i += 1 }' | bc", "6765\n7\n7\n8\n0\n1\n2\n"],
    ["echo '2^300' | bc; echo 'obase=20; 12345' | bc; echo 'length(123.45); scale(1.250)' | bc", "20370359763344860862684456884093781610514683936659362506361404493543\\\n81299763336706183397376\n 01 10 17 05\n5\n3\n"],
    ["mkdir -p lsl/sub && printf 'abc' > lsl/f && ln -s f lsl/link && ls -l lsl | sed 's/ [A-Z][a-z][a-z] [ 0-9][0-9] [0-9:]\\{5\\}/ DATE/'", "total 8\n-rw-r--r-- 1 user user    3 DATE f\nlrwxrwxrwx 1 user user    1 DATE link -> f\ndrwxr-xr-x 2 user user 4096 DATE sub\n"],
    ["ls -l /dev/null /dev/zero | sed 's/ [A-Z][a-z][a-z] [ 0-9][0-9] [0-9:]\\{5\\}/ DATE/' | awk '{print $1, $5, $6, $NF}'", "crw-rw-rw- 1, 3 /dev/null\ncrw-rw-rw- 1, 5 /dev/zero\n"],
    ["printf '12345' > st && stat --printf='%n %s\\t%F\\n' st; stat -c '%s %n' st; stat --format='%F' . ; echo", "st 5\tregular file\n5 st\ndirectory\n\n"],
    ["od -tx1 -w4 -v /dev/null; printf 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' | od -c; printf 'ab' | od -tu1 -tx1", "0000000\n0000000   a   a   a   a   a   a   a   a   a   a   a   a   a   a   a   a\n*\n0000060   a   a   a   a\n0000064\n0000000  97  98\n         61  62\n0000002\n"],
    ["printf '\\001\\002\\003\\004' | od -td4 --endian=big; printf 'abcd' | od -A x -j 1 -N 2 -c; printf 'hi' | od -tfF 2>&1; echo rc=$?", "0000000    16909060\n0000004\n000001   b   c\n000003\n0000000      3.7813e-41\n0000002\nrc=0\n"],
    ["head nothere; echo rc=$?", "head: cannot open 'nothere' for reading: No such file or directory\nrc=1\n"],
    ["tail nothere; echo rc=$?", "tail: cannot open 'nothere' for reading: No such file or directory\nrc=1\n"],
    ["echo a > wa && wc -l wa nothere; echo rc=$?", "1 wa\nwc: nothere: No such file or directory\n1 total\nrc=1\n"],
    ["sort nothere; echo rc=$?", "sort: cannot read: nothere: No such file or directory\nrc=2\n"],
    ["find nothere; echo rc=$?", "find: 'nothere': No such file or directory\nrc=1\n"],
    ["stat nothere; echo rc=$?", "stat: cannot statx 'nothere': No such file or directory\nrc=1\n"],
    ["cat dd1; echo rc=$?", "cat: dd1: No such file or directory\nrc=1\n"],
    ["readlink -f nothere/x; echo rc=$?", "rc=1\n"],
    ["basename; echo rc=$?", "basename: missing operand\nTry 'basename --help' for more information.\nrc=1\n"],
    ["dirname; echo rc=$?", "dirname: missing operand\nTry 'dirname --help' for more information.\nrc=1\n"],
    ["seq; echo rc=$?", "seq: missing operand\nTry 'seq --help' for more information.\nrc=1\n"],
    ["sed p nothere; echo rc=$?", "sed: can't read nothere: No such file or directory\nrc=2\n"],
    ["awk 1 nothere; echo rc=$?", "awk: cannot open \"nothere\" (No such file or directory)\nrc=2\n"],
    ["xargs -n; echo rc=$?", "xargs: option requires an argument -- 'n'\nTry 'xargs --help' for more information.\nrc=1\n"],
    ["test 1 -eq x; echo rc=$?", "bash: test: x: integer expression expected\nrc=2\n"],
    ["expr 1 +; echo rc=$?", "expr: syntax error: missing argument after '+'\nrc=2\n"],
    ["tac nothere; echo rc=$?", "tac: failed to open 'nothere' for reading: No such file or directory\nrc=1\n"],
    ["nl nothere; echo rc=$?", "nl: nothere: No such file or directory\nrc=1\n"],
    ["join nothere wa; echo rc=$?", "join: nothere: No such file or directory\nrc=1\n"],
    ["file nothere; echo rc=$?", "nothere: cannot open `nothere' (No such file or directory)\nrc=0\n"],
    ["split nothere; echo rc=$?", "split: cannot open 'nothere' for reading: No such file or directory\nrc=1\n"],
    ["rev nothere; echo rc=$?", "rev: cannot open nothere: No such file or directory\nrc=1\n"],
    ["fold nothere; echo rc=$?", "fold: nothere: No such file or directory\nrc=1\n"],
    ["expand nothere; echo rc=$?", "expand: nothere: No such file or directory\nrc=1\n"],
    ["strings nothere; echo rc=$?", "strings: 'nothere': No such file\nrc=1\n"],
    ["sleep x; echo rc=$?", "sleep: invalid time interval 'x'\nTry 'sleep --help' for more information.\nrc=1\n"],
    ["jq . nothere; echo rc=$?", "jq: error: Could not open file nothere: No such file or directory\nrc=2\n"],
    ["env -i nothere; echo rc=$?", "env: 'nothere': No such file or directory\nrc=127\n"],
    ["mkdir -p rp/a/b && touch rp/a/f && ln -sf a/b rp/lb && ln -sf ../f rp/a/b/up && ln -sf /nonexist rp/dang && ln -sf loop1 rp/loop2 && ln -sf loop2 rp/loop1 && cd rp && realpath a/b lb lb/up . .. a/../a/./b; echo rc=$?", "DIR/rp/a/b\nDIR/rp/a/b\nDIR/rp/a/f\nDIR/rp\nDIR\nDIR/rp/a/b\nrc=0\n"],
    ["cd rp && realpath nothere nothere/x a/f/x dang loop1; echo rc=$?", "DIR/rp/nothere\nrealpath: nothere/x: No such file or directory\nrealpath: a/f/x: Not a directory\n/nonexist\nrealpath: loop1: Too many levels of symbolic links\nrc=1\n"],
    ["cd rp && realpath -e nothere a/f dang; echo rc=$?; realpath -m nothere/x/../y a/f/x; echo rc=$?", "realpath: nothere: No such file or directory\nDIR/rp/a/f\nrealpath: dang: No such file or directory\nrc=1\nDIR/rp/nothere/y\nDIR/rp/a/f/x\nrc=0\n"],
    ["cd rp && realpath; echo rc=$?; realpath -x; echo rc=$?; realpath --bogus; echo rc=$?", "realpath: missing operand\nTry 'realpath --help' for more information.\nrc=1\nrealpath: invalid option -- 'x'\nTry 'realpath --help' for more information.\nrc=1\nrealpath: unrecognized option '--bogus'\nTry 'realpath --help' for more information.\nrc=1\n"],
    ["cd rp && readlink lb; readlink a; echo rc=$?; readlink -f lb/up nothere nothere/x; echo rc=$?; readlink -e lb nothere; echo rc=$?; readlink -m nothere/x/..; readlink -v a nothere; echo rc=$?", "a/b\nrc=1\nDIR/rp/a/f\nDIR/rp/nothere\nrc=1\nDIR/rp/a/b\nrc=1\nDIR/rp/nothere\nreadlink: a: Invalid argument\nreadlink: nothere: No such file or directory\nrc=1\n"],
    ["cd rp && readlink -n lb; echo; readlink -n lb dang; readlink; echo rc=$?; readlink -f loop1; echo rc=$?", "a/b\nreadlink: ignoring --no-newline with multiple arguments\na/b\n/nonexist\nreadlink: missing operand\nTry 'readlink --help' for more information.\nrc=1\nrc=1\n"],
    ["echo a > wa; printf 'hello world\\nfoo\\n' > wb; mkdir -p wd; wc -l wa; wc -l wa wb; wc wa wb; wc -lw wa wb; wc -c wb; echo x | wc -l; echo x | wc; wc wa nothere wb; echo rc=$?", "1 wa\n 1 wa\n 2 wb\n 3 total\n 1  1  2 wa\n 2  3 16 wb\n 3  4 18 total\n 1  1 wa\n 2  3 wb\n 3  4 total\n16 wb\n1\n      1       1       2\n 1  1  2 wa\nwc: nothere: No such file or directory\n 2  3 16 wb\n 3  4 18 total\nrc=1\n"],
    ["wc nothere wa; echo rc=$?; wc wd wa; echo rc=$?; cat wb | wc -l - wa; seq 1 2000 > big; wc -l big wa", "wc: nothere: No such file or directory\n1 1 2 wa\n1 1 2 total\nrc=1\nwc: wd: Is a directory\n      0       0       0 wd\n      1       1       2 wa\n      1       1       2 total\nrc=1\n      2 -\n      1 wa\n      3 total\n2000 big\n   1 wa\n2001 total\n"],
    ["ls nothere; echo rc=$?; mkdir -p lsx; ls lsx/nope lsx; echo rc=$?; ls \"it's\"", "ls: cannot access 'nothere': No such file or directory\nrc=2\nls: cannot access 'lsx/nope': No such file or directory\nlsx:\nrc=2\nls: cannot access \"it's\": No such file or directory\n"],
    ["{ echo a; ls nothere | cat; echo b; } 2>&1", "a\nls: cannot access 'nothere': No such file or directory\nb\n"],
    ["dd if=/dev/zero bs=1k count=2 status=none | wc -c; dd if=/dev/zero bs=2x1k count=1 status=none | wc -c; dd if=/dev/zero bs=1KB count=1 status=none | wc -c; dd bs=1m 2>&1", "2048\n2048\n1000\ndd: invalid number: '1m'\n"],
    ["node -e 'require(\"child_process\").exec(\"node -e \\\"console.log(1);console.error(2)\\\"\", (e,o,er)=>console.log(JSON.stringify([o,er])))'", "[\"1\\n\",\"2\\n\"]\n"],
    ["node -e 'const r=require(\"child_process\").spawn(\"sh\",[\"-c\",\"echo out; echo err >&2\"]); let o=\"\",e=\"\"; r.stdout.on(\"data\",d=>o+=d); r.stderr.on(\"data\",d=>e+=d); r.on(\"close\",()=>console.log(JSON.stringify([o,e])))'", "[\"out\\n\",\"err\\n\"]\n"],
  ];
  for (const [command, expected] of cases) assert.equal(await run(command), expected, command);
  assert.match(await run("echo '1 +' | bc; echo rc=$?; echo '1/0' | bc; echo rc=$?; bc nothere; echo rc=$?"), /^\(standard_in\) 2: syntax error\nrc=0\nRuntime error \(func=\(main\), adr=\d+\): Divide by zero\nrc=0\nFile nothere is unavailable\.\nrc=1\n$/);
});

test('job pids are unique across shells, and a killed node child does not leave the shell\'s own timers behind, so timeout still fires', { timeout: 20000 }, async () => {
  const [one, two] = [await createShell(), await createShell()];
  const first = (await one.run('sleep 1 & echo $!; kill %1')).output.match(/^\d+$/m)?.[0];
  const second = (await two.run('sleep 1 & echo $!; kill %1')).output.match(/^\d+$/m)?.[0];
  assert.ok(first && second && first !== second, `${first} ${second}`);
  mkdirSync('/workspace/killedchild', { recursive: true });
  writeFileSync('/workspace/killedchild/k.mjs', 'import { spawn } from \'node:child_process\'; const child = spawn(process.execPath, [\'-e\', \'process.on("SIGINT", () => { console.log("child-got-sigint"); process.exit(0); }); console.log("child-ready"); setInterval(() => {}, 1000);\']); child.stdout.on(\'data\', (d) => { process.stdout.write(\'out: \' + d); if (String(d).includes(\'ready\')) setTimeout(() => console.log(\'kill\', child.kill(\'SIGINT\')), 50); }); child.on(\'exit\', (code, sig) => console.log(\'exit\', code, sig)); const c2 = spawn(process.execPath, [\'-e\', \'console.log("b"); setInterval(() => {}, 1000)\']); c2.stdout.once(\'data\', () => setTimeout(() => c2.kill(), 30)); c2.on(\'exit\', (code, sig) => console.log(\'exit2\', code, sig, c2.killed, c2.signalCode));\n');
  assert.equal((await one.run('cd /workspace/killedchild && node k.mjs | sort')).output, 'exit 0 null\nexit2 null SIGTERM true SIGTERM\nkill true\nout: child-got-sigint\nout: child-ready\n');
  const fresh = await createShell();
  assert.equal((await fresh.run('timeout 0.2 sleep 5; echo rc=$?')).output, 'rc=124\n');
});

test('what an eleventh real agent found in the built page: ps and pgrep -f show a job\'s expanded arguments, so pkill -f "$marker" reaches it, and a job started through env or nohup env keeps its pid, its live log and its signal handlers', async () => {
  const dir = '/workspace/eleventhfound';
  mkdirSync(dir, { recursive: true });
  const shell = await createShell();
  const cases = [
    ["printf '%s\\n' 'const s = require(\"http\").createServer((q, r) => r.end(\"ok\")).listen(Number(process.env.PORT || 4811), () => console.log(\"up\", process.pid, process.argv.slice(2).join(\" \")));' 'process.on(\"SIGTERM\", () => { console.log(\"term\"); process.exit(143); });' > srv.js; m=b11-marker; node srv.js --marker \"$m\" > log1 2>&1 & p=$!; sleep 0.4; ps -eo pid,args | tail -1 | sed \"s/^ *$p /PID /\"; pgrep -af \"$m\" | sed \"s/^$p /PID /\"; pkill -f \"$m\"; echo rc=$?; wait $p; echo w=$?; sed \"s/ $p / PID /\" log1", "[1] started\nPID node srv.js --marker b11-marker\nPID node srv.js --marker b11-marker\nrc=0\nw=143\nup PID --marker b11-marker\nterm\n"],
    ["nohup env PORT=4812 node srv.js > log2 2>&1 & p=$!; sleep 0.4; ps -eo pid,args | tail -1 | sed \"s/^ *$p /PID /\"; sed \"s/ $p / PID /\" log2; kill -TERM $p; wait $p; echo w=$?; sed \"s/ $p / PID /\" log2", "[1] started\nPID node srv.js\nup PID \nw=143\nup PID \nterm\n"],
    ["env PORT=4813 node srv.js > log3 2>&1 & p=$!; sleep 0.4; sed \"s/ $p / PID /\" log3; kill $p; wait $p; echo w=$?", "[1] started\nup PID \nw=143\n"],
    ["printf '%s\\n' 'const s = require(\"http\").createServer((q, r) => r.end(\"ok\")).listen(Number(process.env.PORT || 4801), () => console.log(\"up\", process.pid, process.argv.slice(2).join(\" \")));' 'process.on(\"SIGTERM\", () => { console.log(\"term\"); process.exit(143); });' > srv.js; rm -f lg && nohup env PORT=4814 node srv.js > lg 2>&1 & p=$!; sleep 0.4; ps -eo pid,args | tail -1 | sed \"s/^ *$p /PID /\"; cat lg | sed \"s/ $p / PID /\"; kill $p; wait $p; echo w=$?", "[1] started\nPID node srv.js\nup PID \nw=143\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd ${dir} && { ${command}\n} 2>&1`)).output, expected, command);
});

test('what a twelfth real agent found in the built page: a script run by path or sourced under 2>&1 interleaves its streams, timeout keeps a server alive until its signal and says when it cannot run a command, stat and ls show times as GNU does, touch takes -t, -d, -r, -a and -m, date takes -r, and cp and mv keep modes and times', { timeout: 60000 }, async () => {
  const zone = process.env.TZ;
  process.env.TZ = 'UTC';
  try {
    const dir = '/workspace/twelfthfound';
    mkdirSync(dir, { recursive: true });
    const shell = await createShell();
    const cases = [
      ["printf '#!/usr/bin/env bash\\necho o1\\necho e1 >&2\\necho o2\\necho e2 >&2\\n' > o.sh && chmod +x o.sh && ./o.sh 2>&1; echo ---; bash o.sh 2>&1; echo ---; source ./o.sh 2>&1; echo ---; . ./o.sh 2>&1; echo ---; ./o.sh 2>&1 | cat; echo ---; f() { ./o.sh; }; f 2>&1; echo ---; timeout 5 ./o.sh 2>&1; echo ---; { ./o.sh; } 2>&1 | cat", "o1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n---\no1\ne1\no2\ne2\n"],
      ["timeout 0.1 -s TERM sleep 1; echo rc=$?", "timeout: failed to run command '-s': No such file or directory\nrc=127\n"],
      ["timeout 1 nosuchcmd; echo rc=$?", "timeout: failed to run command 'nosuchcmd': No such file or directory\nrc=127\n"],
      ["printf 'x' > nx.sh; timeout 1 ./nx.sh; echo rc=$?", "timeout: failed to run command './nx.sh': Permission denied\nrc=126\n"],
      ["printf '%s\\n' 'require(\"http\").createServer((q, r) => r.end(\"ok\")).listen(4841, () => console.log(\"up\"));' 'process.on(\"SIGTERM\", () => { console.log(\"term\"); process.exit(143); });' > ts.js; timeout -s TERM 0.5 node ts.js; echo rc=$?; timeout --preserve-status 0.5 node ts.js; echo rc=$?; timeout -s INT 0.5 node ts.js; echo rc=$?", "up\nterm\nrc=124\nup\nterm\nrc=143\nup\nrc=124\n"],
      ["printf '%s\\n' 'require(\"http\").createServer((q, r) => r.end(\"ok\")).listen(4842, () => console.log(\"up\"));' > tn.js; timeout 0.5 node tn.js; echo rc=$?; timeout -s KILL 0.5 node tn.js; echo rc=$?", "up\nrc=124\nup\nrc=137\n"],
      ["timeout 1 ./nope.sh; echo rc=$?", "timeout: failed to run command './nope.sh': No such file or directory\nrc=127\n"],
      ["printf a > s1 && : > e1 && ln -sf s1 sl && mkdir -p d && printf x > 'a b' && stat s1 e1 sl d 'a b' /dev/null | sed -E 's/[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:.]+ \\+0000/T/; s/Inode: [0-9]+ +/Inode: I /; s/Device: [0-9,]+/Device: D/'", "  File: s1\n  Size: 1         \tBlocks: 8          IO Block: 4096   regular file\nDevice: D\tInode: I Links: 1\nAccess: (0644/-rw-r--r--)  Uid: ( 1000/    user)   Gid: ( 1000/    user)\nAccess: T\nModify: T\nChange: T\n Birth: -\n  File: e1\n  Size: 0         \tBlocks: 0          IO Block: 4096   regular empty file\nDevice: D\tInode: I Links: 1\nAccess: (0644/-rw-r--r--)  Uid: ( 1000/    user)   Gid: ( 1000/    user)\nAccess: T\nModify: T\nChange: T\n Birth: -\n  File: sl -> s1\n  Size: 2         \tBlocks: 0          IO Block: 4096   symbolic link\nDevice: D\tInode: I Links: 1\nAccess: (0777/lrwxrwxrwx)  Uid: ( 1000/    user)   Gid: ( 1000/    user)\nAccess: T\nModify: T\nChange: T\n Birth: -\n  File: d\n  Size: 4096      \tBlocks: 8          IO Block: 4096   directory\nDevice: D\tInode: I Links: 2\nAccess: (0755/drwxr-xr-x)  Uid: ( 1000/    user)   Gid: ( 1000/    user)\nAccess: T\nModify: T\nChange: T\n Birth: -\n  File: a b\n  Size: 1         \tBlocks: 8          IO Block: 4096   regular file\nDevice: D\tInode: I Links: 1\nAccess: (0644/-rw-r--r--)  Uid: ( 1000/    user)   Gid: ( 1000/    user)\nAccess: T\nModify: T\nChange: T\n Birth: -\n  File: /dev/null\n  Size: 0         \tBlocks: 0          IO Block: 4096   character special file\nDevice: D\tInode: I Links: 1     Device type: 1,3\nAccess: (0666/crw-rw-rw-)  Uid: ( 1000/    user)   Gid: ( 1000/    user)\nAccess: T\nModify: T\nChange: T\n Birth: -\n"],
      ["stat -c '%N|%F|%f|%b|%B|%o|%t|%T|%m|%w|%a|%A|%s|%h' sl d /dev/null s1 e1; stat -L -c '%F %N' sl; ln -sf nowhere dl; stat -c '%F %N' dl; stat -L dl; echo rc=$?; stat; echo rc=$?; stat -x s1; echo rc=$?", "'sl' -> 's1'|symbolic link|a1ff|0|512|4096|0|0|/|-|777|lrwxrwxrwx|2|1\n'd'|directory|41ed|8|512|4096|0|0|/|-|755|drwxr-xr-x|4096|2\n'/dev/null'|character special file|21b6|0|512|4096|1|3|/dev|-|666|crw-rw-rw-|0|1\n's1'|regular file|81a4|8|512|4096|0|0|/|-|644|-rw-r--r--|1|1\n'e1'|regular empty file|81a4|0|512|4096|0|0|/|-|644|-rw-r--r--|0|1\nregular file 'sl'\nsymbolic link 'dl' -> 'nowhere'\nstat: cannot statx 'dl': No such file or directory\nrc=1\nstat: missing operand\nTry 'stat --help' for more information.\nrc=1\nstat: invalid option -- 'x'\nTry 'stat --help' for more information.\nrc=1\n"],
      ["stat --printf '%n\\t%s\\n' s1 e1; stat -c '%-5s|%5s|%05s|%#a|%%|%' s1; stat -t s1 | cut -d' ' -f1-6,9-11,16; stat -f -c %n:%T .; stat -c %n -- s1", "s1\t1\ne1\t0\n1    |    1|00001|0644|%|%\ns1 1 8 81a4 1000 1000 1 0 0 4096\n.:tmpfs\ns1\n"],
      ["touch -t 2020 x; echo rc=$?; touch -t 13010000 x; echo rc=$?; touch -d 'garbage' x; echo rc=$?; touch -r nope x; echo rc=$?; touch -c nofile; echo rc=$?; ls; touch nodir/x; echo rc=$?; touch; echo rc=$?", "touch: invalid date format '2020'\nrc=1\ntouch: invalid date format '13010000'\nrc=1\ntouch: invalid date format 'garbage'\nrc=1\ntouch: failed to get attributes of 'nope': No such file or directory\nrc=1\nrc=0\na b\nd\ndl\ne1\nnx.sh\no.sh\ns1\nsl\ntn.js\nts.js\ntouch: cannot touch 'nodir/x': No such file or directory\nrc=1\ntouch: missing file operand\nTry 'touch --help' for more information.\nrc=1\n"],
      ["touch -t 9901020304 y; stat -c %y y; touch -t 6901020304.59 y; stat -c %y y; touch -t 6801020304 y; stat -c %y y; touch -a -t 202001010000 y; stat -c '%x|%y' y; touch -m -d @86400 y; stat -c '%x|%y' y; touch --time=atime -d '2001-02-03' y; stat -c %x y; touch -d '2021-03-04T05:06:07Z' y; stat -c %y y; touch -x y; echo rc=$?; touch --date 2020-01-01 y; stat -c %y y; touch -h y; echo rc=$?", "1999-01-02 03:04:00.000000000 +0000\n1969-01-02 03:04:59.000000000 +0000\n2068-01-02 03:04:00.000000000 +0000\n2020-01-01 00:00:00.000000000 +0000|2068-01-02 03:04:00.000000000 +0000\n2020-01-01 00:00:00.000000000 +0000|1970-01-02 00:00:00.000000000 +0000\n2001-02-03 00:00:00.000000000 +0000\n2021-03-04 05:06:07.000000000 +0000\ntouch: invalid option -- 'x'\nTry 'touch --help' for more information.\nrc=1\n2020-01-01 00:00:00.000000000 +0000\nrc=0\n"],
      ["printf a > t1; touch -t 202001020304.05 t1; stat -c '%Y %y %n' t1; touch -r t1 t6; stat -c '%y' t6; touch -m -t 199912312359 t7; date -r t7 '+%F %T'; date -r nope; echo rc=$?; ls -l t7 t1 | cut -c1-11,24-", "1577934245 2020-01-02 03:04:05.000000000 +0000 t1\n2020-01-02 03:04:05.000000000 +0000\n1999-12-31 23:59:00\ndate: nope: No such file or directory\nrc=1\n-rw-r--r-- 1 Jan  2  2020 t1\n-rw-r--r-- 0 Dec 31  1999 t7\n"],
      ["printf a > z; touch -d '2021-03-04 05:06:07' z; stat -c '%Y|%y|%X' z; touch -t 202001020304.05 z q; ls -l --time-style=+%s z q | cut -d' ' -f6-", "1614834367|2021-03-04 05:06:07.000000000 +0000|1614834367\n1577934245 q\n1577934245 z\n"],
      ["touch -t 202001020304.05 o2; ls -l --time-style=iso o2; ls -l --time-style=long-iso o2; ls -l --time-style=bogus o2; echo rc=$?; ls --time-style=full-iso o2; ls -l --time-style='+%Y/%m' o2; ls -l --time-style='+%F %T|%b|%e|%a|%j|%y|%H%M%S|%s|%z' o2; ls --full-time o2; ls -l --time-style posix-iso o2; ls -l --time-style=posix-full-iso o2", "-rw-r--r-- 1 user user 0 2020-01-02  o2\n-rw-r--r-- 1 user user 0 2020-01-02 03:04 o2\nls: invalid argument 'bogus' for 'time style'\nValid arguments are:\n  - [posix-]full-iso\n  - [posix-]long-iso\n  - [posix-]iso\n  - [posix-]locale\n  - +FORMAT (e.g., +%H:%M) for a 'date'-style format\nTry 'ls --help' for more information.\nrc=2\no2\n-rw-r--r-- 1 user user 0 2020/01 o2\n-rw-r--r-- 1 user user 0 2020-01-02 03:04:05|Jan| 2|Thu|002|20|030405|1577934245|+0000 o2\n-rw-r--r-- 1 user user 0 2020-01-02 03:04:05.000000000 +0000 o2\n-rw-r--r-- 1 user user 0 Jan  2  2020 o2\n-rw-r--r-- 1 user user 0 Jan  2  2020 o2\n"],
      ["printf a > m1; chmod 750 m1; touch -t 202001020304.05 m1; cp m1 c1; cp -p m1 c2; printf b > c3; chmod 600 c3; cp m1 c3; cp -a m1 c4; cp --preserve=mode m1 c5; cp --preserve=timestamps m1 c6; stat -c '%a %y %n' c1 c2 c3 c4 c5 c6 | sed 's/2026-[0-9-]* [0-9:.]*/NOW/'", "750 NOW +0000 c1\n750 2020-01-02 03:04:05.000000000 +0000 c2\n600 NOW +0000 c3\n750 2020-01-02 03:04:05.000000000 +0000 c4\n750 NOW +0000 c5\n750 2020-01-02 03:04:05.000000000 +0000 c6\n"],
      ["mkdir -p sd/in; printf x > sd/in/f; chmod 700 sd/in/f; chmod 711 sd/in; touch -t 202001020304 sd/in/f; cp -r sd dd; cp -rp sd dp; stat -c '%a %n' dd/in dd/in/f dp/in dp/in/f; stat -c '%y' dp/in/f; umask 077; printf q > u1; chmod 644 u1; cp u1 u2; stat -c '%a' u2", "711 dd/in\n700 dd/in/f\n711 dp/in\n700 dp/in/f\n2020-01-02 03:04:00.000000000 +0000\n600\n"],
      ["printf a > v1; chmod 600 v1; touch -t 202001020304.05 v1; mv v1 v2; stat -c '%a %y %n' v2; mkdir -p tgt; cp -p v2 tgt/; stat -c '%a %y %n' tgt/v2", "600 2020-01-02 03:04:05.000000000 +0000 v2\n600 2020-01-02 03:04:05.000000000 +0000 tgt/v2\n"],
    ];
    for (const [command, expected] of cases) assert.equal((await shell.run(`cd ${dir} && { ${command}\n} 2>&1`)).output.replaceAll(dir, 'DIR'), expected, command);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('set -x prints each trace before the command runs, as bash does: a script under bash -x and 2>&1, a command whose own stderr is redirected, a for or case header, ++ inside a command substitution, and the prefix assignment of a command', async () => {
  const dir = '/workspace/tracedfound';
  mkdirSync(dir, { recursive: true });
  const shell = await createShell();
  const cases = [
    ["printf 'echo o1\\necho e1 >&2\\nx=2\\necho o2\\n' > o.sh; bash -x o.sh 2>&1", "+ echo o1\no1\n+ echo e1\ne1\n+ x=2\n+ echo o2\no2\n"],
    ["printf 'set -x\\necho a\\nls nope\\necho b\\n' > p.sh; bash p.sh 2>&1", "+ echo a\na\n+ ls nope\nls: cannot access 'nope': No such file or directory\n+ echo b\nb\n"],
    ["set -x; echo a; echo b >&2; set +x", "+ echo a\na\n+ echo b\nb\n+ set +x\n"],
    ["bash -c 'set -x; echo a; echo b' 2>&1 | cat", "+ echo a\na\n+ echo b\nb\n"],
    ["set -x; echo a 2>/dev/null; ls nope 2>/dev/null; set +x", "+ echo a\na\n+ ls nope\n+ set +x\n"],
    ["f() { local v=1; echo $v; }; set -x; f; x=$(echo hi); echo \"$x\"; set +x", "+ f\n+ local v=1\n+ echo 1\n1\n++ echo hi\n+ x=hi\n+ echo hi\nhi\n+ set +x\n"],
    ["bash -x -c 'for i in 1 2; do echo $i; done; [ 1 = 1 ] && echo ok' 2>&1", "+ for i in 1 2\n+ echo 1\n1\n+ for i in 1 2\n+ echo 2\n2\n+ '[' 1 = 1 ']'\n+ echo ok\nok\n"],
    ["set -x; node -e 'console.log(1); console.error(2)'; set +x", "+ node -e 'console.log(1); console.error(2)'\n1\n2\n+ set +x\n"],
    ["bash -c 'set -x; (echo a); x=$(echo b; echo c >&2); for i in 1; do :; done; case z in z) echo z;; esac; while false; do :; done; y=1 echo hi; f() { echo f; }; f' 2>&1", "+ echo a\na\n++ echo b\n++ echo c\nc\n+ x=b\n+ for i in 1\n+ :\n+ case z in\n+ echo z\nz\n+ false\n+ y=1\n+ echo hi\nhi\n+ f\n+ echo f\nf\n"],
    ["for i in 1 2; do echo $i; echo e$i >&2; done", "1\ne1\n2\ne2\n"],
    ["bash -c 'for i in 1 2; do echo $i; echo e$i >&2; done' 2>&1", "1\ne1\n2\ne2\n"],
    ["if true; then echo a; echo b >&2; echo c; fi", "a\nb\nc\n"],
    ["f() { echo a; echo b >&2; echo c; }; f", "a\nb\nc\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd ${dir} && { ${command}\n} 2>&1`)).output, expected, command);
});

test('an ERR trap runs once for the command that failed, as bash does: not for a condition, the left of && or ||, a negated command or an enclosing group, inside a function or subshell only under set -E, with $LINENO naming the failing line; and set -e is ignored inside a function called on the left of || as well', async () => {
  const dir = '/workspace/errtraps';
  mkdirSync(dir, { recursive: true });
  const shell = await createShell();
  const cases = [
    ["bash -c 'set -Eeuo pipefail; trap \"echo ERR-TRAP rc=\\$? >&2\" ERR; trap \"echo EXIT-TRAP >&2\" EXIT; false'; echo rc=$?", "ERR-TRAP rc=1\nEXIT-TRAP\nrc=1\n"],
    ["bash -c 'trap \"echo err \\$?\" ERR; false; echo after; true && false; false && true; if false; then :; fi; ! false; false || true; f() { false; echo in-f; }; f; echo end'", "err 1\nafter\nerr 1\nin-f\nend\n"],
    ["bash -c 'set -E; trap \"echo err \\$?\" ERR; f() { false; echo in-f; }; f; x=$(false); echo x'", "err 1\nin-f\nerr 1\nx\n"],
    ["bash -c 'trap \"echo err; exit 7\" ERR; echo a; false; echo not-here'; echo rc=$?", "a\nerr\nrc=7\n"],
    ["bash -c 'trap \"echo err\" ERR; trap -p ERR; trap - ERR; false; echo ok'", "trap -- 'echo err' ERR\nok\n"],
    ["printf 'set -e\\ntrap '\"'\"'echo \"failed at line $LINENO\" >&2'\"'\"' ERR\\necho one\\nls /nope\\necho two\\n' > e.sh; bash e.sh; echo rc=$?", "one\nls: cannot access '/nope': No such file or directory\nfailed at line 4\nrc=2\n"],
    ["trap 'echo top-err' ERR; false; bash -c 'false; echo child-ok'; trap - ERR", "top-err\nchild-ok\n"],
    ["bash -c 'trap \"echo E\" ERR; { false; }; (false); [[ a == b ]]; (( 0 )); false | true; true | false; echo done'", "E\nE\nE\nE\nE\ndone\n"],
    ["bash -c 'trap \"echo E \\$LINENO\" ERR\nf() {\n  return 3\n}\nf\nfor i in 1; do false; done\nwhile true; do false; break; done\necho end'", "E 5\nE 6\nE 7\nend\n"],
    ["bash -c 'trap \"echo E\" ERR; set -o pipefail; false | true; echo x'", "E\nx\n"],
    ["bash -c 'set -o errtrace; trap \"echo E\" ERR; g() { false; }; g; echo \"r=$?\"'", "E\nE\nr=1\n"],
    ["bash -c 'trap \"echo E >&2\" ERR; x=$(false); echo got; ls nope 2>/dev/null; echo d' 2>&1", "E\ngot\nE\nd\n"],
    ["bash -c 'set -e; trap \"echo handled\" ERR; f() { false; echo no; }; f || echo or; echo fin'", "no\nfin\n"],
    ["bash -c 'set -e; f() { false; echo no; }; f || echo or; echo fin'", "no\nfin\n"],
    ["bash -c 'set -e; trap \"echo handled\" ERR; f() { false; echo no; }; f || echo or; echo fin'; echo rc=$?", "no\nfin\nrc=0\n"],
    ["bash -c 'set -e; trap \"echo handled\" ERR; false || echo or; echo fin'; echo rc=$?", "or\nfin\nrc=0\n"],
    ["bash -c 'set -e; ! false; echo a; false && true; echo b; true && false; echo no'; echo rc=$?", "a\nb\nrc=1\n"],
    ["bash -c 'set -e; f(){ false; echo inner; }; if f; then echo y; fi; while f; do break; done; f && echo and; echo end'; echo rc=$?", "inner\ny\ninner\ninner\nand\nend\nrc=0\n"],
    ["bash -c 'set -e; x=$(false); echo after'; echo rc=$?", "rc=1\n"],
    ["bash -c 'set -e; g(){ false; echo g; }; ! g; echo n; g || true; echo m; g; echo never'; echo rc=$?", "g\nn\ng\nm\nrc=1\n"],
    ["bash -c 'set -e; (false; echo sub) || echo or; echo z'; echo rc=$?", "sub\nz\nrc=0\n"],
    ["bash -c 'set -e; { false; echo grp; } && echo and; echo q'; echo rc=$?", "grp\nand\nq\nrc=0\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd ${dir} && { ${command}\n} 2>&1`)).output, expected, command);
});

test('git leaves a conflicted merge to resolve as git does: conflict markers, UU and Unmerged paths in status, a refused commit until git add, a two-parent commit from MERGE_MSG with --no-edit, merge --abort, and git blame, checkout -qb <start> and a log that lists each commit of a merge once', async () => {
  const shell = await createShell();
  const run = async (command) => (await shell.run(`cd /workspace/gitconflict && ${command}`)).output;
  await shell.run('mkdir -p /workspace/gitconflict');
  await run('git init -q -b main . && printf "# r\\n" > README.md && for f in AGENTS.md ARCHITECTURE.md DESIGN.md; do echo x > $f; done && printf "a\\nb\\nc\\n" > conflict.txt && git add . && git commit -qm init');
  await run('git checkout -qb feature && printf "a\\nFEATURE\\nc\\n" > conflict.txt && echo new > added.txt && git add . && git commit -qm feat && git checkout -q main && printf "a\\nMAIN\\nc\\n" > conflict.txt && git commit -qam mainchange');
  assert.equal(await run('git merge feature; echo rc=$?; cat conflict.txt'), 'Auto-merging conflict.txt\nCONFLICT (content): Merge conflict in conflict.txt\nAutomatic merge failed; fix conflicts and then commit the result.\nrc=1\na\n<<<<<<< HEAD\nMAIN\n=======\nFEATURE\n>>>>>>> feature\nc\n');
  assert.equal(await run('git status'), 'On branch main\nYou have unmerged paths.\n  (fix conflicts and run "git commit")\n  (use "git merge --abort" to abort the merge)\n\nChanges to be committed:\n\tnew file:   added.txt\n\nUnmerged paths:\n  (use "git add <file>..." to mark resolution)\n\tboth modified:   conflict.txt\n\n');
  assert.equal(await run('git status --short'), 'A  added.txt\nUU conflict.txt\n');
  assert.equal(await run('git commit -m x 2>&1; echo rc=$?'), "error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\nU\tconflict.txt\nrc=128\n");
  assert.equal(await run('git merge feature 2>&1; echo rc=$?'), "error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\nrc=128\n");
  assert.equal(await run('printf "a\\nRESOLVED\\nc\\n" > conflict.txt && git add conflict.txt && git status'), 'On branch main\nAll conflicts fixed but you are still merging.\n  (use "git commit" to conclude merge)\n\nChanges to be committed:\n\tnew file:   added.txt\n\tmodified:   conflict.txt\n\n');
  assert.match(await run('git commit --no-edit'), /^\[main [0-9a-f]{7}\] Merge branch 'feature'\n$/);
  assert.equal(await run('git log --format=%s && git log -1 --format=%P | wc -w && ls .git/MERGE_HEAD 2>&1; cat added.txt'), "Merge branch 'feature'\nmainchange\nfeat\ninit\n2\nls: cannot access '.git/MERGE_HEAD': No such file or directory\nnew\n");
  await run('git checkout -qb other HEAD~1 && printf "a\\nX\\nc\\n" > conflict.txt && git commit -qam x');
  assert.equal(await run('git branch --show-current && git merge feature >/dev/null; echo rc=$?; git merge --abort; echo rc=$?; git status --short; cat conflict.txt'), 'other\nrc=1\nrc=0\na\nX\nc\n');
  assert.match(await run('git blame conflict.txt'), /^\^[0-9a-f]{7} \(lanmower \d{4}-\d\d-\d\d \d\d:\d\d:\d\d [+-]\d{4} 1\) a\n[0-9a-f]{8} \(lanmower [^)]* 2\) X\n\^[0-9a-f]{7} \(lanmower [^)]* 3\) c\n$/);
  assert.equal((await run('git blame -s README.md')).replace(/^\^[0-9a-f]{7}/, 'ROOT'), 'ROOT 1) # r\n');
  assert.match(await run('echo more >> conflict.txt && git blame -L 3,4 conflict.txt'), /^\^[0-9a-f]{7} \(lanmower {10}[^)]* 3\) c\n00000000 \(Not Committed Yet [^)]* 4\) more\n$/);
  assert.equal(await run('git blame nope.txt 2>&1; git blame -L 9 conflict.txt 2>&1; echo rc=$?'), "fatal: no such path 'nope.txt' in HEAD\nfatal: file conflict.txt has only 4 lines\nrc=128\n");
});

test('set -x traces (( )), a C-style for loop and each [[ ]] test as bash does, quotes a traced word as bash quotes it, and a pipeline under 2>&1 keeps the traces and messages of its earlier commands before its output', async () => {
  const dir = '/workspace/tracedtests';
  mkdirSync(dir, { recursive: true });
  const shell = await createShell();
  const cases = [
    ["bash -c 'set -x; ((a=1, b+=2)); ((x++)); (( y = 3 )); (( 0 )) || echo zero; for ((i=0; i<1; i++)); do :; done; echo $(( 1+2 ))' 2>&1", "+ (( a=1, b+=2 ))\n+ (( x++ ))\n+ ((  y = 3  ))\n+ ((  0  ))\n+ echo zero\nzero\n+ (( i=0 ))\n+ (( i<1 ))\n+ :\n+ (( i++ ))\n+ (( i<1 ))\n+ echo 3\n3\n"],
    ["set -x; (( z = 2 * 3 )) 2>/dev/null; echo $z; set +x", "+ echo 6\n6\n+ set +x\n"],
    ["bash -c 'a=\"x y\"; set -x; [[ $a == \"x y\" ]]; [[ $a == x* ]]; [[ \"$a\" != *\"z\"* ]]; [[ $a ]]; [[ -z \"\" ]]; [[ ! -n $a ]]; [[ 3 -lt 10 ]]; [[ $a =~ ^x ]]; [[ ! ( -z $a || -n \"\" ) ]]; [[ a > b ]] || true' 2>&1", "+ [[ x y == \\x\\ \\y ]]\n+ [[ x y == x* ]]\n+ [[ x y != *\\z* ]]\n+ [[ -n x y ]]\n+ [[ -z '' ]]\n+ [[ ! -n x y ]]\n+ [[ 3 -lt 10 ]]\n+ [[ x y =~ ^x ]]\n+ [[ -z x y ]]\n+ [[ -n '' ]]\n+ [[ a > b ]]\n+ true\n"],
    ["set -x; [[ -d / && -f /nope ]] && echo y; [[ 1 -eq 2 ]] 2>/dev/null; set +x", "+ [[ -d / ]]\n+ [[ -f /nope ]]\n+ set +x\n"],
    ["set -x; echo a | tr a b; set +x", "+ echo a\n+ tr a b\nb\n+ set +x\n"],
    ["ls nope | wc -l; echo rc=$?", "ls: cannot access 'nope': No such file or directory\n0\nrc=0\n"],
    ["{ echo out; echo err >&2; } | cat; echo after", "err\nout\nafter\n"],
    ["printf 'b\\na\\n' | sort | head -1", "a\n"],
    ["node -e 'console.error(\"E\"); console.log(\"O\")' | cat", "E\nO\n"],
    ["bash -c 'echo x; echo y >&2' | tr x z", "y\nz\n"],
    ["set -x; printf 'q\\n' | while read l; do echo got $l; done; set +x", "+ printf 'q\\n'\n+ read l\n+ echo got q\ngot q\n+ read l\n+ set +x\n"],
    ["false | true; echo ${PIPESTATUS[@]}", "1 0\n"],
    ["echo hi | cat 2>/dev/null; ls nope 2>/dev/null | cat; echo z", "hi\nz\n"],
    ["bash -c 'set -x; (echo a); x=$(echo b; echo c >&2); for i in 1; do :; done; case z in z) echo z;; esac; [[ 1 == 1 ]]; (( i=1+1 )); while false; do :; done; y=1 echo hi; f() { echo f; }; f' 2>&1", "+ echo a\na\n++ echo b\n++ echo c\nc\n+ x=b\n+ for i in 1\n+ :\n+ case z in\n+ echo z\nz\n+ [[ 1 == 1 ]]\n+ ((  i=1+1  ))\n+ false\n+ y=1\n+ echo hi\nhi\n+ f\n+ echo f\nf\n"],
    ["set -x; echo 'q\\n' \"a b\" \"it's\" $'tab\\there' '' '*' 'a\\b' $'nl\\nx' '$HOME' '~' 'x#y' '#z' 'a=b' $'\\001'; set +x", "+ echo 'q\\n' 'a b' 'it'\\''s' 'tab\there' '' '*' 'a\\b' 'nl\nx' '$HOME' '~' x#y '#z' a=b $'\\001'\nq\\n a b it's tab\there  * a\\b nl\nx $HOME ~ x#y #z a=b \u0001\n+ set +x\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd ${dir} && { ${command}\n} 2>&1`)).output, expected, command);
});

test('git rm removes tracked files and their emptied directories as git does (-r, -f, -q, --cached and git\'s refusals), a modify/delete or add/add conflict resolves with git add and git rm, status shows a file removed with --cached as deleted and untracked, and --format= prints no header', async () => {
  const shell = await createShell();
  const scripted = async (name, script) => {
    await shell.run(`rm -rf /workspace/${name} && mkdir -p /workspace/${name}`);
    return (await shell.run(`cd /workspace/${name} && git init -q -b main . && printf "# r\\n" > README.md && for f in AGENTS.md ARCHITECTURE.md DESIGN.md; do echo x > $f; done && { ${script}\n} 2>&1`)).output;
  };
  assert.equal(await scripted('gitrm', "mkdir d; printf 'a\\n' > d/x; printf 'b\\n' > d/y; printf 'c\\n' > f; printf 'g\\n' > g; printf 'h\\n' > h; git add .; git commit -qm init\ngit rm f; echo rc=$?; ls f 2>&1\ngit rm d; echo rc=$?\ngit rm -r -q d; echo rc=$?; ls d 2>&1\necho g2 > g; git rm g; echo rc=$?\ngit rm nope; echo rc=$?\necho h2 > h; git add h; git rm h; echo rc=$?; git rm --cached h; echo rc=$?; ls h; git status --short\ngit rm; echo rc=$?\n"), "rm 'f'\nrc=0\nls: cannot access 'f': No such file or directory\nfatal: not removing 'd' recursively without -r\nrc=128\nrc=0\nls: cannot access 'd': No such file or directory\nerror: the following file has local modifications:\n    g\n(use --cached to keep the file, or -f to force removal)\nrc=1\nfatal: pathspec 'nope' did not match any files\nrc=128\nerror: the following file has changes staged in the index:\n    h\n(use --cached to keep the file, or -f to force removal)\nrc=1\nrm 'h'\nrc=0\nh\nD  d/x\nD  d/y\nD  f\n M g\nD  h\n?? h\nfatal: No pathspec was given. Which files should I remove?\nrc=128\n");
  assert.equal(await scripted('gitmd', "printf 'a\\nb\\n' > keep.txt; printf 'x\\n' > gone.txt; printf 'y\\n' > gone2.txt; git add .; git commit -qm init\ngit checkout -qb feature; git rm -q gone.txt 2>/dev/null || { rm gone.txt; git add -A; }; printf 'y2\\n' > gone2.txt; printf 'theirs\\n' > both.txt; git add -A; git commit -qm feat\ngit checkout -q main; printf 'x2\\n' > gone.txt; rm gone2.txt; printf 'ours\\n' > both.txt; git add -A; git commit -qm main\ngit merge feature; echo rc=$?\ngit status --short\ngit status | sed -n '/Unmerged/,$p'\ncat both.txt\n\necho == resolve\necho merged > both.txt; git add both.txt gone.txt; git rm gone2.txt; git status --short; git status | head -3\ngit commit -q --no-edit; echo rc=$?; git log -1 --format=%s; git show --stat --format= HEAD | tail -1; ls\n"), "Auto-merging both.txt\nCONFLICT (add/add): Merge conflict in both.txt\nCONFLICT (modify/delete): gone.txt deleted in feature and modified in HEAD.  Version HEAD of gone.txt left in tree.\nCONFLICT (modify/delete): gone2.txt deleted in HEAD and modified in feature.  Version feature of gone2.txt left in tree.\nAutomatic merge failed; fix conflicts and then commit the result.\nrc=1\nAA both.txt\nUD gone.txt\nDU gone2.txt\nUnmerged paths:\n  (use \"git add/rm <file>...\" as appropriate to mark resolution)\n\tboth added:      both.txt\n\tdeleted by them: gone.txt\n\tdeleted by us:   gone2.txt\n\nno changes added to commit (use \"git add\" and/or \"git commit -a\")\n<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> feature\n== resolve\nrm 'gone2.txt'\nM  both.txt\nOn branch main\nAll conflicts fixed but you are still merging.\n  (use \"git commit\" to conclude merge)\nrc=0\nMerge branch 'feature'\n 1 file changed, 1 insertion(+), 1 deletion(-)\nAGENTS.md\nARCHITECTURE.md\nDESIGN.md\nREADME.md\nboth.txt\ngone.txt\nkeep.txt\n");
  assert.equal(await scripted('gitfmt', "git add .; git commit -qm init; echo more >> README.md; git commit -qam two\necho \"== a\"; git show --stat --format= HEAD\necho \"== b\"; git log --format= -n 2 | od -c | head -3\necho \"== c\"; git show --format= --name-only HEAD\necho \"== d\"; git log --format= --stat -1\n"), "== a\n README.md | 1 +\n 1 file changed, 1 insertion(+)\n== b\n0000000\n== c\nREADME.md\n== d\n README.md | 1 +\n 1 file changed, 1 insertion(+)\n");
});

test("bash runs \"$@\" and an unquoted $cmd as a command with its words split, evaluates $(( )) inside an array subscript and a command substitution inside $(( )) in the current directory, sets $BASH_COMMAND for an ERR trap, traces a case word and an assignment as bash does, reads GNU date's relative dates, and runs awk -f and join -o 0", async () => {
  const shell = await createShell();
  await shell.run('rm -rf /workspace/bashfields && mkdir -p /workspace/bashfields');
  const cases = [
    ["f() { \"$@\"; }; f printf '%s|' a 'b c'; echo; set -- echo x y; \"$@\"; cmd='echo two  words'; $cmd; E=; $E echo empty-name; run() { echo \"+ $*\"; \"$@\"; }; run true; echo rc=$?", "a|b c|\nx y\ntwo words\nempty-name\n+ true\nrc=0\n"],
    ["a=(x y z); i=0; echo ${a[$((i+1))]} ${a[$(( (i+1) ))]} \"${a[$(((i + 2)))]}\"; declare -A m; m[$(echo k)]=v; echo ${m[$(echo k)]}", "y y z\nv\n"],
    ["mkdir -p sub && cd sub && printf '1\\n2\\n3\\n' > w && echo $(( $(wc -l < w) - 1 )) && f() { echo 4; } && echo $(( $(f) * 2 )); cd ..", "2\n8\n"],
    ["trap 'echo \"cmd=[$BASH_COMMAND] status=$?\"' ERR; false; ls /nope >/dev/null 2>&1; x=$(false); g() { return 3; }; g a b; grep -q zz <<< \"a b\"; trap - ERR; echo \"${BASH_COMMAND-unset}\"", "cmd=[false] status=1\ncmd=[ls /nope > /dev/null 2>&1] status=2\ncmd=[x=$(false)] status=1\ncmd=[return 3] status=3\ncmd=[grep -q zz <<< \"a b\"] status=1\necho \"${BASH_COMMAND-unset}\"\n"],
    ["set -x; v='a b'; w=; y+=q; case $v in a*) :;; esac; case \"$v\" in *) :;; esac; set +x", "+ v='a b'\n+ w=\n+ y+=q\n+ case $v in\n+ :\n+ case \"$v\" in\n+ :\n+ set +x\n"],
    ["export TZ=UTC; for d in '2026-03-01 +45 days' '2026-03-01 45 days' '2026-03-01 -1 day' '2026-03-01 + 2 weeks' '2026-01-31 +1 month' '2026-03-01 1 week ago' '2026-03-01 next day' '2026-03-01 tomorrow' 'yesterday 2026-03-01' '2026-03-01 10:00 +3 hours' '2026-03-01 12:00 UTC +1 hour' 'Mar 1 2026 3pm' 'Sun Mar  1 10:00:00 UTC 2026' '@0 ' '2026-02-30' '2026-03-01 24:00'; do date -d \"$d\" '+%F %T' 2>&1; done; TZ=America/New_York date -d '2026-03-07 12:00 +1 day' '+%F %T %z'; date -d '2026-03-01 +1 day' -u +%s; touch -d '2026-03-01 +2 days' t && date -r t +%F", "2026-04-15 00:00:00\n2026-04-15 00:00:00\n2026-02-28 00:00:00\n2026-03-15 00:00:00\n2026-03-03 00:00:00\n2026-02-22 00:00:00\n2026-03-02 00:00:00\n2026-03-02 00:00:00\n2026-02-28 00:00:00\n2026-03-01 08:00:00\n2026-03-01 13:00:00\n2026-03-01 15:00:00\n2026-03-01 10:00:00\n1970-01-01 00:00:00\ndate: invalid date '2026-02-30'\ndate: invalid date '2026-03-01 24:00'\n2026-03-08 07:00:00 -0400\n1772409600\n2026-03-03\n"],
    ["printf 'BEGIN{print \"start\"}\\n{n+=$1}\\nEND{print n}\\n' > p.awk; printf '1\\n2\\n3\\n' > in.txt; awk -f p.awk in.txt; printf '4\\n5\\n' | awk -f p.awk; awk -v k=7 -F, -f p.awk in.txt; awk -fp.awk in.txt; printf 'BEGIN{x=1}\\n' > a1.awk; printf 'END{print x+1}\\n' > a2.awk; echo | awk -f a1.awk -f a2.awk; awk -- '{print \"<\" $0}' in.txt | head -1", "start\n6\nstart\n9\nstart\n6\nstart\n6\n2\n<1\n"],
    ["printf 'a 1\\nb 2\\nc 3\\n' > j1; printf 'a x\\nc y\\nd z\\n' > j2; join -o 0,1.2,2.2 j1 j2; join -a1 -a2 -e NA -o 0,1.2,2.2 j1 j2; join -o '0 2.2' j1 j2", "a 1 x\nc 3 y\na 1 x\nb 2 NA\nc 3 y\nd NA z\na x\nc y\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd /workspace/bashfields && { ${command}\n} 2>&1`)).output, expected, command);
});

test("patch applies, checks, reverses and rejects unified diffs as GNU patch does: -p, -R, -N, -i, -d, --dry-run, offsets, fuzz, a reversed patch, .orig and .rej files, and files that a diff -ruN creates or deletes", async () => {
  const shell = await createShell();
  await shell.run('rm -rf /workspace/patching && mkdir -p /workspace/patching');
  const cases = [
    ["printf 'a\\nb\\nc\\nd\\ne\\nf\\ng\\nh\\n' > f.txt && sed 's/^d$/D/' f.txt > f2 && mkdir -p a b && cp f.txt a/f.txt && cp f2 b/f.txt && printf -- '--- a/f.txt\\n+++ b/f.txt\\n@@ -1,7 +1,7 @@\\n a\\n b\\n c\\n-d\\n+D\\n e\\n f\\n g\\n' > p1.patch; patch -p1 --dry-run < p1.patch; patch -p1 < p1.patch; echo rc=$?; tr '\\n' ' ' < f.txt; echo; patch -p1 < p1.patch; echo rc=$?; patch -N -p1 < p1.patch; echo rc=$?; patch -R -p1 -i p1.patch; echo rc=$?; cat f.txt.rej; rm f.txt.rej; printf 'x\\ny\\n' | cat - f.txt > off.txt; patch off.txt < p1.patch; echo rc=$?; printf 'zzz\\n' > bad.txt; patch bad.txt p1.patch; echo rc=$?; ls; patch -p1 -i nope.patch; echo rc=$?; printf 'garbage\\n' | patch; echo rc=$?", "checking file f.txt\npatching file f.txt\nrc=0\na b c D e f g h \npatching file f.txt\nReversed (or previously applied) patch detected!  Assume -R? [n] \nApply anyway? [n] \nSkipping patch.\n1 out of 1 hunk ignored -- saving rejects to file f.txt.rej\nrc=1\npatching file f.txt\nReversed (or previously applied) patch detected!  Skipping patch.\n1 out of 1 hunk ignored -- saving rejects to file f.txt.rej\nrc=1\npatching file f.txt\nrc=0\n--- f.txt\n+++ f.txt\n@@ -1,7 +1,7 @@\n a\n b\n c\n-d\n+D\n e\n f\n g\npatching file off.txt\nHunk #1 succeeded at 3 (offset 2 lines).\nrc=0\npatching file bad.txt\nHunk #1 FAILED at 1.\n1 out of 1 hunk FAILED -- saving rejects to file bad.txt.rej\nrc=1\na\nb\nbad.txt\nbad.txt.orig\nbad.txt.rej\nf.txt\nf2\noff.txt\noff.txt.orig\np1.patch\npatch: **** Can't open patch file nope.patch : No such file or directory\nrc=2\npatch: **** Only garbage was found in the patch input.\nrc=2\n"],
    ["mkdir -p old/s new/s; printf '1\\n2\\n3\\n4\\n5\\n6\\n7\\n8\\n' > old/s/f; sed 's/4/four/' old/s/f > new/s/f; printf 'gone\\n' > old/g; printf 'born\\n' > new/b; diff -ruN old new > x.patch; echo rc=$?; cp -r old work; cd work && patch -p1 < ../x.patch; echo rc=$?; cd ..; diff -r work new; echo rc=$?; ls work; patch -d work -R -p1 < x.patch; diff -r old work && echo restored; printf '1\\n2\\n3\\n4\\n5\\n6\\n7\\n8\\n9\\n' > n.txt; sed -i 's/^3$/THREE/' n.txt; printf -- '--- n.txt\\n+++ n.txt\\n@@ -2,7 +2,7 @@\\n 2\\n 3\\n 4\\n-5\\n+five\\n 6\\n 7\\n 8\\n' | patch; tr '\\n' ' ' < n.txt", "rc=1\npatching file b\npatching file g\npatching file s/f\nrc=0\nrc=0\nb\ns\npatching file b\npatching file g\npatching file s/f\nrestored\npatching file n.txt\nHunk #1 succeeded at 2 with fuzz 2.\n1 2 THREE 4 five 6 7 8 9 "],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd /workspace/patching && { ${command}\n} 2>&1`)).output, expected, command);
});

test("diff compares directories as GNU diff does with -r, -q and -N, compares a file with the same name in a directory, and takes -w, -b, -B, -U, --unified=, --label and --color", async () => {
  const shell = await createShell();
  await shell.run('rm -rf /workspace/diffdirs && mkdir -p /workspace/diffdirs');
  const cases = [
    ["mkdir -p c/sub d/sub; printf '1\\n2\\n3\\n' > c/sub/n; printf '1\\nX\\n3\\n' > d/sub/n; printf 'q\\n' > c/q; printf 'q\\n' > d/q; printf 'only\\n' > c/oc; printf 'new\\n' > d/od; diff -r c d; echo rc=$?; diff -ru c d | sed 's/\\t.*//'; diff -qr c d; echo rc=$?; diff -rq c c; echo rc=$?; diff c d; echo rc=$?; diff c/q d; echo rc=$?; diff -N c/oc d/oc; echo rc=$?; diff c/oc d/oc; echo rc=$?", "Only in c: oc\nOnly in d: od\ndiff -r c/sub/n d/sub/n\n2c2\n< 2\n---\n> X\nrc=1\nOnly in c: oc\nOnly in d: od\ndiff -ru c/sub/n d/sub/n\n--- c/sub/n\n+++ d/sub/n\n@@ -1,3 +1,3 @@\n 1\n-2\n+X\n 3\nOnly in c: oc\nOnly in d: od\nFiles c/sub/n and d/sub/n differ\nrc=1\nrc=0\nOnly in c: oc\nOnly in d: od\nCommon subdirectories: c/sub and d/sub\nrc=1\nrc=0\n1d0\n< only\nrc=1\ndiff: d/oc: No such file or directory\nrc=2\n"],
    ["printf 'a b\\n\\nc\\n' > p; printf 'a  b\\nc\\n' > q; diff -w p q; echo rc=$?; diff -b p q; echo rc=$?; diff -wB p q; echo rc=$?; diff -B p q; echo rc=$?; printf 'a\\nb\\nc\\nd\\ne\\n' > r; printf 'a\\nb\\nX\\nd\\ne\\n' > s; diff -U1 --label r --label s r s; diff --unified=0 --color=never --label r --label s r s; diff -i <(echo ABC) <(echo abc); echo rc=$?", "2d1\n< \nrc=1\n2d1\n< \nrc=1\nrc=0\n1,2c1\n< a b\n< \n---\n> a  b\nrc=1\n--- r\n+++ s\n@@ -2,3 +2,3 @@\n b\n-c\n+X\n d\n--- r\n+++ s\n@@ -3 +3 @@\n-c\n+X\nrc=0\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd /workspace/diffdirs && { ${command}\n} 2>&1`)).output, expected, command);
});

test("select prints bash's menu (in columns to $COLUMNS) and $PS3 on standard error, reads $REPLY from its own standard input, reprints the menu for an empty line, sets the variable to the chosen word or to nothing, takes break, continue and return, prints a newline and fails at end of input, and loops over \"$@\" without in", async () => {
  const shell = await createShell();
  await shell.run('rm -rf /workspace/selecting && mkdir -p /workspace/selecting');
  const cases = [
    ["( select x in a b c; do echo \"got $x [$REPLY]\"; done <<< $'2\\n\\n9\\nfoo\\n 1 \\n' )", "1) a\n2) b\n3) c\n#? got b [2]\n#? 1) a\n2) b\n3) c\n#? got  [9]\n#? got  [foo]\n#? got a [ 1 ]\n#? 1) a\n2) b\n3) c\n#? \n"],
    ["( select x in $(seq 1 30); do break; done </dev/null )", "1) 1\t 4) 4\t 7) 7\t10) 10\t13) 13\t16) 16\t19) 19\t22) 22\t25) 25\t28) 28\n2) 2\t 5) 5\t 8) 8\t11) 11\t14) 14\t17) 17\t20) 20\t23) 23\t26) 26\t29) 29\n3) 3\t 6) 6\t 9) 9\t12) 12\t15) 15\t18) 18\t21) 21\t24) 24\t27) 27\t30) 30\n#? \n"],
    ["( PS3='pick: '; select x in 'a b' c; do echo \"$x\"; break; done <<< 1; echo rc=$? )", "1) a b\n2) c\npick: a b\nrc=0\n"],
    ["( set -- p q; select x; do echo $x; break; done <<< 2; echo rc=$?; select x in a; do echo in; done <<< 1; echo rc=$?; select x in; do :; done; echo rc=$? )", "1) p\n2) q\n#? q\nrc=0\n1) a\n#? in\n#? \nrc=1\nrc=0\n"],
    ["( printf '1\\n2\\n3\\n' > in; select x in one two three; do case $x in one) continue;; two) echo two;; three) break;; esac; done < in; echo rc=$?; f() { select o in yes no; do echo \"o=$o\"; return 4; done; }; f <<< 2; echo rc=$? )", "1) one\n2) two\n3) three\n#? #? two\n#? rc=0\n1) yes\n2) no\n#? o=no\nrc=4\n"],
    ["( COLUMNS=20; select x in alpha beta gamma delta epsilon zeta; do break; done </dev/null; select x in a b; do echo $x; done 2>err.txt <<< 1; cat err.txt; select y in c; do echo $y; break; done <<< 1 2>&1 | tr a-z A-Z )", "1) alpha\n2) beta\n3) gamma\n4) delta\n5) epsilon\n6) zeta\n#? \na\n\n1) a\n2) b\n#? #? 1) C\n#? C\n"],
  ];
  for (const [command, expected] of cases) assert.equal((await shell.run(`cd /workspace/selecting && { ${command}\n} 2>&1`)).output, expected, command);
});
