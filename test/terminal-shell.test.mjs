import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const sent = [];
globalThis.postMessage = (message) => sent.push(message);
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { type } = await import('../web/tty.js');
const { addProcessSource } = await import('../web/processes.js');
const { mkdirSync, readFileSync: read, writeFileSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });

const screenUp = async (marker) => {
  for (let turn = 0; turn < 500; turn++) {
    if (sent.some((message) => message.m === 'output' && message.a[0].includes(marker))) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`no screen showing ${marker}`);
};

const output = async (shell, command) => (await shell.run(command)).output;

test('a new terminal shell loads .profile and .bashrc, keeping aliases, functions and variables', async () => {
  writeFileSync('/workspace/.bashrc', [
    '# a stock guard',
    'case $- in',
    '    *i*) ;;',
    '      *) return;;',
    'esac',
    '[ -z "$PS1" ] && return',
    'alias greet="echo hello"',
    'export FROM_RC=rc',
    'shout() { echo "$1!"; }',
    'echo bashrc ran',
    '',
  ].join('\n'));
  writeFileSync('/workspace/.profile', 'export FROM_PROFILE=profile\nif [ -n "$BASH_VERSION" ]; then\n  . "$HOME/.bashrc"\nfi\n');
  const shell = await createShell({ terminal: true });
  assert.equal((await shell.loadRc()).output, 'bashrc ran\n');
  assert.equal(await output(shell, 'greet world'), 'hello world\n');
  assert.equal(await output(shell, 'shout hi'), 'hi!\n');
  assert.equal(await output(shell, 'echo $FROM_RC $FROM_PROFILE $EDITOR $PAGER'), 'rc profile nano less\n');
  assert.equal(await output(shell, 'env | grep -c BASH_ALIAS'), '0\n');
  assert.equal((await shell.run('false')).exitCode, 1);
  assert.equal(await output(shell, 'echo $?'), '1\n');
});

test('functions and aliases typed or sourced at the prompt stay for the next command', async () => {
  const shell = await createShell({ terminal: true });
  await shell.run('typed() { echo typed $1; }; alias again="echo again"');
  assert.equal(await output(shell, 'typed one; again'), 'typed one\nagain\n');
  writeFileSync('/workspace/lib.sh', 'fromfile() { echo from a file; }\n');
  await shell.run('source lib.sh');
  assert.equal(await output(shell, 'fromfile'), 'from a file\n');
  await shell.run('unset -f typed');
  assert.equal((await shell.run('typed')).exitCode, 127);
});

test('a shell without a terminal loads no startup files and keeps no functions', async () => {
  const shell = await createShell();
  await shell.run('lone() { echo lone; }');
  assert.equal((await shell.run('lone')).exitCode, 127);
});

test('a startup file with a syntax error is reported and skipped', async () => {
  writeFileSync('/workspace/.bashrc', 'if then\n');
  writeFileSync('/workspace/.profile', 'export STILL=loaded\n');
  const shell = await createShell({ terminal: true });
  assert.match((await shell.loadRc()).output, /~\/\.bashrc: syntax error/);
  assert.equal(await output(shell, 'echo $STILL'), 'loaded\n');
  writeFileSync('/workspace/.bashrc', '');
});

test('background jobs are listed and can be stopped, and ps shows what the sources report', async () => {
  const shell = await createShell({ terminal: true });
  await shell.run('sleep 30 &');
  const [job] = shell.jobList();
  assert.equal(job.command, 'sleep 30');
  const remove = addProcessSource(() => shell.jobList().map((entry) => ({ pid: entry.pid, kind: `job %${entry.id}`, command: entry.command })));
  assert.match(await output(shell, 'ps'), /PID +KIND +WHAT\n1001 +job %1 +sleep 30\n/);
  remove();
  await shell.run('kill %1; wait');
  assert.equal(shell.jobList().length, 0);
  assert.match(await output(shell, 'kill :4999'), /nothing listens on port 4999/);
});

test('less and more pass their input through when there is no terminal', async () => {
  const shell = await createShell();
  assert.equal(await output(shell, 'printf "a\\nb\\n" | less'), 'a\nb\n');
  assert.equal(await output(shell, 'printf "é\\n" | more'), 'é\n');
  assert.equal(await output(shell, 'command -v nano editor less more ps'), '/usr/bin/nano\n/usr/bin/editor\n/usr/bin/less\n/usr/bin/more\n/usr/bin/ps\n');
  const refused = await shell.run('nano x.txt');
  assert.equal(refused.exitCode, 1);
  assert.match(refused.output, /needs an interactive terminal/);
});

test('nano edits a file through the terminal and saves it', async () => {
  const shell = await createShell({ terminal: true });
  sent.length = 0;
  const running = shell.run('nano /workspace/note.txt');
  await screenUp('note.txt');
  type('written by hand\x0f\r\x18');
  assert.equal((await running).exitCode, 0);
  assert.equal(read('/workspace/note.txt', 'utf8'), 'written by hand\n');
  assert.ok(sent.some((message) => message.m === 'raw' && message.a[0] === false));
});

test('git commit without -m takes its message from the editor', async () => {
  const shell = await createShell({ terminal: true });
  await shell.run('mkdir -p /workspace/repo && cd /workspace/repo && git init -q && git config user.name t && git config user.email t@example.invalid');
  assert.equal((await shell.run('git commit')).exitCode, 1);
  await shell.run('for doc in README AGENTS ARCHITECTURE DESIGN; do echo "# doc" > $doc.md; done; echo content > file.txt && git add .');
  writeFileSync('/workspace/empty.sh', 'true\n');
  const aborted = await shell.run('EDITOR="sh /workspace/empty.sh" git commit');
  assert.equal(aborted.exitCode, 1);
  assert.match(aborted.output, /empty commit message/);
  writeFileSync('/workspace/message.sh', 'printf "from the editor\\n\\n# dropped\\n" > "$1"\n');
  const made = await shell.run('GIT_EDITOR="sh /workspace/message.sh" git commit');
  assert.equal(made.exitCode, 0, made.output);
  assert.match(made.output, /from the editor/);
  assert.equal(await output(shell, 'git log -1 --format=%B'), 'from the editor\n');
});
