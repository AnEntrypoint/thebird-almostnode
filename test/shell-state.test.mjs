import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
globalThis.Buffer = (await import('../web/shims/buffer.js')).Buffer;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url))) : realFetch(url));

const { createShell } = await import('../web/bash-shell.js');
const { createPtyAdapter } = await import('../web/pty-adapter.js');
const { mkdirSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace/state', { recursive: true });

const steps = async (options, lines) => {
  const shell = await createShell(options);
  await shell.run('cd /workspace/state');
  for (const [command, output] of lines) assert.equal((await shell.run(command)).output, output, command);
  return shell;
};

test('a << inside quotes or arithmetic is not a here-document, and a call that leaves one open warns, runs and leaves nothing behind for the next call', () => steps({}, [
  ['n=3; echo $((1 << n))', '8\n'],
  ['echo "a << b"', 'a << b\n'],
  ["node -e 'let n = 3; console.log(1 << n)'", '8\n'],
  ['cat <<X', "bash: line 1: warning: here-document at line 1 delimited by end-of-file (wanted `X')\n"],
  ['echo after', 'after\n'],
  ['cat <<X\nbody', "bash: line 2: warning: here-document at line 1 delimited by end-of-file (wanted `X')\nbody\n"],
  ["echo 'open", "bash: unexpected EOF while looking for matching `''\n"],
  ['for i in 1 2', 'bash: syntax error: unexpected end of file\n'],
  ['echo a \\', 'a \\\n'],
  ['echo still here', 'still here\n'],
]));

test('the terminal waits for the rest of an unfinished command, as an interactive bash does: here-documents, quotes, loops, functions, pipes and a trailing backslash', async () => {
  const shell = await createShell({ lasting: true });
  assert.equal((await shell.run('cat <<A')).unfinished, true);
  assert.equal((await shell.run('  a b')).unfinished, true);
  assert.equal((await shell.run('')).unfinished, true);
  assert.equal((await shell.run('A')).output, '  a b\n\n');
  await steps({ lasting: true }, [
    ["echo 'open", ''], ["more'", 'open\nmore\n'],
    ['for i in 1 2', ''], ['do echo $i', ''], ['done', '1\n2\n'],
    ['f() {', ''], ['echo in f; }', ''], ['f', 'in f\n'],
    ['echo a |', ''], ['cat', 'a\n'],
    ['echo $(', ''], ['echo sub)', 'sub\n'],
    ['echo a \\', ''], ['b', 'a b\n'],
    ['if true; then )', "bash: syntax error near unexpected token `)'\n"],
    ['echo $((1 << 2))', '4\n'],
  ]);
  const cancelled = await createShell({ lasting: true });
  await cancelled.run("echo 'never");
  await cancelled.cancel();
  assert.equal((await cancelled.run('echo free')).output, 'free\n');
});

test('the terminal keeps functions, arrays, aliases, options, read-only names, open files and the directory stack between lines', () => steps({ lasting: true }, [
  ['greet() { echo "hi $1"; }; list=(a "b c"); declare -A map=([k]=v); alias hey=greet; set -o pipefail; shopt -s nullglob; readonly fixed=1', ''],
  ['greet you; echo "${#list[@]} ${list[1]} ${map[k]}"; hey there', 'hi you\n2 b c v\nhi there\n'],
  ['false | true; echo $?; echo none*; fixed=2', '1\n\nbash: fixed: readonly variable\n'],
  ['exec 5> five.txt; echo one >&5', ''],
  ['echo two >&5; exec 5>&-; cat five.txt', 'one\ntwo\n'],
  ['mkdir -p sub; pushd sub > /dev/null', ''],
  ['popd > /dev/null; pwd', '/workspace/state\n'],
  ['PATH=$PATH:/workspace/state/tools', ''],
  ['case $PATH in *:/workspace/state/tools) echo kept;; esac', 'kept\n'],
  ['set -u; echo $missing', 'bash: missing: unbound variable\n'],
  ['set +u; greet again', 'hi again\n'],
]));

test('the tool shell keeps variables, arrays and the folder between calls, but no functions, aliases or options, so one call cannot break the next', () => steps({}, [
  ['greet() { echo hi; }; alias hey=greet; list=(a "b c"); one=1; set -e; shopt -s nullglob; mkdir -p sub; cd sub', ''],
  ['pwd; echo "${#list[@]} ${list[1]} $one"', '/workspace/state/sub\n2 b c 1\n'],
  ['false; echo none*', 'none*\n'],
  ['greet', 'bash: greet: command not found\n'],
  ['hey', 'bash: hey: command not found\n'],
]));

test('background jobs see the functions, arrays and options of the shell that starts them, and wait, kill, jobs, disown, fg and bg work through "$@" and eval too', async () => {
  await steps({ lasting: true }, [
    ['f() { echo "f $1"; }; a=(x y); f 1 > job.txt & wait; cat job.txt', '[1] started\nf 1\n'],
    ['echo "${a[1]}" > job.txt & wait; cat job.txt', '[1] started\ny\n'],
    ['run() { "$@"; }; sleep 5 & run kill $!; run wait $!; echo $?', '[1] started\n143\n'],
    ["eval 'sleep 0.05 && echo done > job.txt &'; wait; cat job.txt", '[1] started\ndone\n'],
    ['sleep 0.2 & disown; jobs; disown', '[1] started\nbash: disown: current: no such job\n'],
    ['fg', 'bash: fg: current: no such job\n'],
    ['kill() { echo mine; }; kill 5; unset -f kill; kill 99999', 'mine\nbash: kill: (99999) - No such process\n'],
  ]);
  const shell = await createShell();
  assert.equal((await shell.run('cd /workspace/state; nohup sh -c "sleep 0.1; echo served" > n.log 2>&1 & disown')).output, '[1] started\n');
  assert.equal((await shell.run('sleep 0.4; cat /workspace/state/n.log')).output, 'served\n');
});

test('history lists, repeats nothing, deletes and clears the terminal lines, and an unfinished command is one entry', () => steps({ lasting: true }, [
  ['echo one', 'one\n'],
  ['for i in 1', ''], ['do echo $i; done', '1\n'],
  ['history 3', '    2  echo one\n    3  for i in 1\ndo echo $i; done\n    4  history 3\n'],
  ['history -d 2; history 3', '    2  for i in 1\ndo echo $i; done\n    3  history 3\n    4  history -d 2; history 3\n'],
  ['history -c; history', ''],
]));

test('wrong options and operands of the builtins say what bash says, with its usage line and exit status', () => steps({}, [
  ['cd a b; echo $?', 'bash: cd: too many arguments\n1\n'],
  ['cd -Z; echo $?', 'bash: cd: -Z: invalid option\ncd: usage: cd [-L|[-P [-e]] [-@]] [dir]\n2\n'],
  ['read -d; echo $?', 'bash: read: -d: option requires an argument\nread: usage: read [-ers] [-a array] [-d delim] [-i text] [-n nchars] [-N nchars] [-p prompt] [-t timeout] [-u fd] [name ...]\n2\n'],
  ['readonly ok=1 1x=2; echo "$? $ok"', "bash: readonly: `1x=2': not a valid identifier\n1 1\n"],
  ['getopts; echo $?', 'getopts: usage: getopts optstring name [arg ...]\n2\n'],
  ['enable nope; echo $?', 'bash: enable: nope: not a shell builtin\n1\n'],
  ['[ a = b; echo $?', "bash: [: missing `]'\n2\n"],
  ['times', '0m0.000s 0m0.000s\n0m0.000s 0m0.000s\n'],
  ["printf 'g() { f; }\\nf() { caller; caller 0; caller 1; caller 2; echo $?; }\\ng\\n' > c.sh; bash c.sh", '1 c.sh\n1 g c.sh\n3 main c.sh\n1\n'],
]));

test('a path below a plain file is not a directory and a symlink loop has too many levels, in the shell and in node', () => steps({}, [
  ['echo x > plain; cat plain/y; echo $?', 'cat: plain/y: Not a directory\n1\n'],
  ['cat < plain/y; echo z > plain/y; . plain/y; cd plain/y; cd plain', 'bash: plain/y: Not a directory\nbash: plain/y: Not a directory\nbash: plain/y: Not a directory\nbash: cd: plain/y: Not a directory\nbash: cd: plain: Not a directory\n'],
  ['./plain/y; echo $?', 'bash: ./plain/y: Not a directory\n126\n'],
  ['ln -s l2 l1; ln -s l1 l2; cd l1; cd /workspace/../workspace/state && pwd', 'bash: cd: l1: Too many levels of symbolic links\n/workspace/state\n'],
  ["node -e \"try { require('fs').readFileSync('plain/y') } catch (error) { console.log(error.code) }\"", 'ENOTDIR\n'],
  ['[ -e plain/ ]; echo $?', '1\n'],
]));

test('every command left out of the engine bundle is one the page defines itself', async () => {
  const { REPLACED } = await import('../scripts/engine-pin/engine-commands.mjs');
  const shell = await createShell();
  const commands = shell.engine.commands();
  assert.deepEqual(REPLACED.filter((name) => !commands.includes(name)), []);
  assert.equal((await shell.run(`type -t ${REPLACED.join(' ')} | sort -u`)).output, 'builtin\nfile\n');
});

const page = (shell) => {
  const writes = [];
  const term = { cols: 80, rows: 24, write: (text) => writes.push(text) };
  const client = { run: (command) => shell.run(command), cwd: async () => shell.cwd(), cancel: () => shell.cancel(), complete: async () => [], resize() {} };
  return { pty: createPtyAdapter({ term, client }), text: () => writes.join('').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '') };
};

test('pasting several lines into the terminal runs each one, and an unfinished command shows the > prompt until it ends or Ctrl-C or Ctrl-D drops it', async () => {
  const { pty, text } = page(await createShell({ lasting: true }));
  pty.paste('cat <<END\none\n\n\ttwo\nEND\necho last\nech');
  await pty.whenIdle();
  await pty.refreshPrompt();
  assert.match(text(), /one\r?\n\r?\n two\r?\n(?:[^]*)last\n/);
  assert.equal(pty.state().line, 'ech');
  pty.onData('\x15');
  pty.runLine("echo 'open");
  await pty.whenIdle();
  assert.equal(pty.state().prompt, '> ');
  pty.onData('\x03');
  await pty.refreshPrompt();
  assert.match(pty.state().prompt, /^thebird \/workspace> $/);
  pty.runLine('echo free');
  await pty.whenIdle();
  assert.match(text(), /free\n/);
  pty.runLine('while true');
  await pty.whenIdle();
  pty.onData('\x04');
  await pty.refreshPrompt();
  assert.match(pty.state().prompt, /^thebird/);
});
