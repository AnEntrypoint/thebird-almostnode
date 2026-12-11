import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from '../web/shims/fs.js';
import { createSession, registerCommand, runSessionLine, sessionCommands, stageCommand, resetSession, cancelSession } from '../web/session.js';

let counter = 0;

const fresh = () => {
  const dir = `/sess-test-${process.pid}-${counter++}`;
  fs.mkdirSync(dir, { recursive: true });
  const session = createSession({ cwd: dir });
  const sh = async (command, options) => {
    const result = await session.run(command, undefined, undefined, options);
    return result;
  };
  const out = async (command) => (await sh(command)).stdout;
  return { dir, session, sh, out };
};

test('echo and exit code', async () => {
  const { sh } = fresh();
  const r = await sh('echo hello world');
  assert.deepEqual([r.exitCode, r.stdout, r.stderr], [0, 'hello world\n', '']);
  assert.equal((await sh('false')).exitCode, 1);
  assert.equal((await sh('exit 7')).exitCode, 7);
});

test('runSessionLine keeps the edge-builtin contract and cwd', async () => {
  const dir = `/sess-contract-${process.pid}`;
  fs.mkdirSync(`${dir}/sub`, { recursive: true });
  resetSession();
  const r = await runSessionLine('cd sub; pwd', dir);
  assert.equal(r.exitCode, 0);
  assert.equal(r.stdout, `${dir}/sub\n`);
  assert.equal(r.cwd, `${dir}/sub`);
  assert.deepEqual(Object.keys(r).sort(), ['cwd', 'exitCode', 'stderr', 'stdout']);
  const again = await runSessionLine('pwd', r.cwd);
  assert.equal(again.stdout, `${dir}/sub\n`);
  const seeded = await runSessionLine('echo $?', dir, 5);
  assert.equal(seeded.stdout, '5\n');
});

test('variables, functions, aliases and options persist across calls', async () => {
  const { sh, out } = fresh();
  await sh('x=5; export Y=why; f() { echo "f:$1"; }; alias hi="echo aliased"; set -u');
  assert.equal(await out('echo $x $Y'), '5 why\n');
  assert.equal(await out('f arg'), 'f:arg\n');
  const aliased = await sh('shopt -s expand_aliases; hi there');
  assert.match(aliased.stdout, /aliased there/);
  const r = await sh('echo $undefined_var');
  assert.notEqual(r.exitCode, 0);
  assert.match(r.stderr, /unbound variable/);
});

test('$? carries into the next call', async () => {
  const { sh } = fresh();
  await sh('false');
  assert.equal((await sh('echo $?')).stdout, '1\n');
});

test('command not found is 127 with the bash message', async () => {
  const { sh } = fresh();
  const r = await sh('nosuchcmd arg');
  assert.equal(r.exitCode, 127);
  assert.equal(r.stderr, 'bash: nosuchcmd: command not found\n');
});

test('arithmetic, parameter expansion and substrings', async () => {
  const { out } = fresh();
  assert.equal(await out('x=5; echo $((x*2)) $((x**2)) $((x%3)) $((x>3 ? 1 : 0))'), '10 25 2 1\n');
  assert.equal(await out('echo ${u:-def} ${u:=set} $u ${u:+alt} ${#u}'), 'def set set alt 3\n');
  assert.equal(await out('s=hello.tar.gz; echo ${s%.gz} ${s%%.*} ${s#hello.} ${s##*.}'), 'hello.tar hello tar.gz gz\n');
  assert.equal(await out('s=hello; echo ${s/l/L} ${s//l/L} ${s^^} ${s^} ${s:1:3} ${s: -2}'), 'heLlo heLLo HELLO Hello ell lo\n');
  assert.equal(await out('S=HeLLo; echo ${S,,} ${S,}'), 'hello heLLo\n');
  assert.equal(await out('s=abc; echo ${s/#a/X} ${s/%c/Y}'), 'Xbc abY\n');
  assert.equal(await out('(echo ${nope:?msg}) 2>&1; echo done'), 'bash: nope: msg\ndone\n');
});

test('arrays and associative arrays', async () => {
  const { out } = fresh();
  assert.equal(await out('a=(x y z); echo ${a[1]} ${#a[@]} ${a[@]} ${!a[@]}; a+=(w); echo ${a[@]}; unset a[0]; echo ${a[@]}'), 'y 3 x y z 0 1 2\nx y z w\ny z w\n');
  assert.equal(await out('declare -A m; m[k]=v; m[z]=y; echo ${m[k]} ${!m[@]}'), 'v k z\n');
  assert.equal(await out('a=(1 2 3); for i in "${a[@]}"; do echo -n "$i,"; done; echo'), '1,2,3,\n');
  assert.equal(await out('a=(a b c d); echo ${a[@]:1:2}'), 'b c\n');
});

test('brace expansion, tilde, quoting', async () => {
  const { out } = fresh();
  assert.equal(await out('echo a{1,2,3}b {a..e} {1..3} {01..03}'), 'a1b a2b a3b a b c d e 1 2 3 01 02 03\n');
  assert.equal(await out('echo ~'), '/workspace\n');
  assert.equal(await out("echo 'a  b' \"c  d\" e\\ f"), 'a  b c  d e f\n');
  assert.equal(await out("x='a b'; echo $x; echo \"$x\"; printf '[%s]' $x; echo"), 'a b\na b\n[a][b]\n');
  assert.equal(await out("echo $'tab\\there'"), 'tab\there\n');
});

test('command substitution and nesting', async () => {
  const { out } = fresh();
  assert.equal(await out('echo $(echo nested $(echo deep)) `echo tick`'), 'nested deep tick\n');
  assert.equal(await out('x=$(printf "a\\nb\\n\\n\\n"); echo "[$x]"'), '[a\nb]\n');
});

test('pipelines, status and pipefail', async () => {
  const { sh, out } = fresh();
  assert.equal(await out('printf "b\\na\\n" | sort | head -1'), 'a\n');
  assert.equal((await sh('false | true')).exitCode, 0);
  assert.equal((await sh('set -o pipefail; false | true')).exitCode, 1);
  assert.equal(await out('true | false; echo ${PIPESTATUS[@]}'), '0 1\n');
  assert.equal((await sh('! true')).exitCode, 1);
});

test('and/or lists, sequences and groups', async () => {
  const { out } = fresh();
  assert.equal(await out('true && echo a; false && echo b; false || echo c; { echo d; echo e; }'), 'a\nc\nd\ne\n');
  assert.equal(await out('(cd /; pwd); pwd | grep -c sess'), '/\n1\n');
  assert.equal(await out('(x=1; echo $x); echo ${x:-unset}'), '1\nunset\n');
});

test('redirects: files, append, input, stderr, dev/null, dup', async () => {
  const { dir, sh, out } = fresh();
  await sh('echo one > f; echo two >> f');
  assert.equal(fs.readFileSync(`${dir}/f`, 'utf8'), 'one\ntwo\n');
  assert.equal(await out('cat < f'), 'one\ntwo\n');
  assert.equal(await out('echo hidden > /dev/null; echo shown'), 'shown\n');
  const r = await sh('ls /nonexistent 2>&1 | head -1');
  assert.match(r.stdout, /No such file or directory/);
  assert.equal(r.stderr, '');
  assert.equal(await out('ls /nonexistent 2>/dev/null; echo $?'), '2\n');
  await sh('{ echo out; echo err >&2; } > both 2>&1');
  assert.equal(fs.readFileSync(`${dir}/both`, 'utf8'), 'out\nerr\n');
  await sh('{ echo o2; echo e2 >&2; } &> all');
  assert.equal(fs.readFileSync(`${dir}/all`, 'utf8'), 'o2\ne2\n');
  const e = await sh('echo oops >&2');
  assert.equal(e.stderr, 'oops\n');
  const bad = await sh('cat < missing');
  assert.equal(bad.exitCode, 1);
  assert.match(bad.stderr, /missing: No such file or directory/);
});

test('heredocs and here-strings', async () => {
  const { dir, sh, out } = fresh();
  assert.equal(await out('x=5; cat <<EOF\nvalue $x\nEOF'), 'value 5\n');
  assert.equal(await out("x=5; cat <<'EOF'\nvalue $x\nEOF"), 'value $x\n');
  assert.equal(await out('cat <<-EOF\n\tindented\n\tEOF'), 'indented\n');
  assert.equal(await out('cat <<< "here string"'), 'here string\n');
  await sh('cat > out.txt <<EOF\nline1\nline2\nEOF');
  assert.equal(fs.readFileSync(`${dir}/out.txt`, 'utf8'), 'line1\nline2\n');
  assert.equal(await out('read a b <<< "one two three"; echo "$a|$b"'), 'one|two three\n');
  assert.equal(await out('cat <<EOF | tr a-z A-Z\nshout\nEOF'), 'SHOUT\n');
  assert.equal(await out('cat <<EOF\n$(echo sub) $((1+2))\nEOF'), 'sub 3\n');
});

test('globbing against the filesystem', async () => {
  const { sh, out } = fresh();
  await sh('mkdir -p d/e; touch a.txt b.txt c.md d/x.txt d/e/y.txt .hidden');
  assert.equal(await out('echo *.txt'), 'a.txt b.txt\n');
  assert.equal(await out('echo [ab].txt ?.md'), 'a.txt b.txt c.md\n');
  assert.equal(await out('echo d/*'), 'd/e d/x.txt\n');
  assert.equal(await out('echo *'), 'a.txt b.txt c.md d\n');
  assert.equal(await out('echo .h*'), '.hidden\n');
  assert.equal(await out('echo *.nomatch'), '*.nomatch\n');
  assert.equal(await out('shopt -s nullglob; echo *.nomatch; echo end'), '\nend\n');
  assert.equal(await out('shopt -s globstar; echo **/*.txt'), 'a.txt b.txt d/e/y.txt d/x.txt\n');
  assert.equal(await out('for f in *.txt; do echo "<$f>"; done'), '<a.txt>\n<b.txt>\n');
  assert.equal(await out("echo '*.txt' \"*.txt\""), '*.txt *.txt\n');
});

test('if, while, until, for, arithmetic for, case, select-free loops', async () => {
  const { out } = fresh();
  assert.equal(await out('if [ 1 -lt 2 ]; then echo y; elif true; then echo m; else echo n; fi'), 'y\n');
  assert.equal(await out('i=0; while [ $i -lt 3 ]; do echo i$i; i=$((i+1)); done'), 'i0\ni1\ni2\n');
  assert.equal(await out('i=0; until [ $i -ge 2 ]; do echo u$i; ((i++)); done'), 'u0\nu1\n');
  assert.equal(await out('for i in 1 2 3; do [ $i = 2 ] && continue; echo $i; done'), '1\n3\n');
  assert.equal(await out('for i in 1 2 3 4; do [ $i = 3 ] && break; echo $i; done'), '1\n2\n');
  assert.equal(await out('for ((i=0; i<3; i++)); do echo -n $i; done; echo'), '012\n');
  assert.equal(await out('case foo in f*) echo match;; *) echo no;; esac; case x in a|b) echo ab;; x) echo x;; esac'), 'match\nx\n');
  assert.equal(await out('for i in 1 2; do for j in a b; do echo $i$j; done; done'), '1a\n1b\n2a\n2b\n');
  assert.equal(await out('while read l; do echo "got $l"; done <<< "a"'), 'got a\n');
  assert.equal(await out('printf "x\\ny\\n" | while read l; do echo "[$l]"; done'), '[x]\n[y]\n');
  assert.equal(await out('for i in 1 2 3; do for j in 1 2; do [ $j = 2 ] && break 2; echo $i$j; done; done'), '11\n');
});

test('[[ ]], (( )), test and regex', async () => {
  const { out, sh } = fresh();
  assert.equal(await out('[[ abc == a* ]] && echo glob; [[ abc =~ b(c) ]] && echo ${BASH_REMATCH[1]}; [[ -z "" && -n x ]] && echo strs'), 'glob\nc\nstrs\n');
  assert.equal(await out('((3 > 2)) && echo gt; (( x = 4 + 1 )); echo $x'), 'gt\n5\n');
  assert.equal((await sh('[ 1 -eq 2 ]')).exitCode, 1);
  assert.equal((await sh('test -d /')).exitCode, 0);
  assert.equal(await out('[ "a" = "a" ] && [ ! -e /nonexistent ] && echo ok'), 'ok\n');
  assert.equal(await out('[[ 5 -gt 3 || 1 -gt 2 ]] && echo or; [[ "b" > "a" ]] && echo lt'), 'or\nlt\n');
});

test('functions: args, local, return, recursion, scope', async () => {
  const { out, sh } = fresh();
  assert.equal(await out('f() { local a=$1; echo "got $a $#"; return 3; }; f hi there; echo $?'), 'got hi 2\n3\n');
  assert.equal(await out('x=1; f() { local x=2; echo $x; }; f; echo $x'), '2\n1\n');
  assert.equal(await out('fact() { if [ $1 -le 1 ]; then echo 1; else echo $(( $1 * $(fact $(( $1 - 1 ))) )); fi; }; fact 5'), '120\n');
  assert.equal(await out('f() { echo "$@"; echo "$*"; shift; echo $1; }; f a b c'), 'a b c\na b c\nb\n');
  assert.equal(await out('function g { echo in g; }; g; type g | head -1'), 'in g\ng is a function\n');
  assert.equal((await sh('f() { return 4; }; f')).exitCode, 4);
  assert.equal(await out('f() { echo $FUNCNAME; }; f'), 'f\n');
});

test('builtins: printf, read, set, shift, export, unset, eval, source, getopts, let', async () => {
  const { dir, sh, out } = fresh();
  assert.equal(await out('printf "%5.2f|%-4s|%03d|%x|%s\\n" 3.14159 ab 7 255 "q r"'), ' 3.14|ab  |007|ff|q r\n');
  assert.equal(await out('printf "%s-" a b c; echo'), 'a-b-c-\n');
  assert.equal(await out('set -- a b c; echo $# $2; shift; echo $@'), '3 b\nb c\n');
  assert.equal(await out('export A=1; sh -c \'echo $A\'; unset A; sh -c \'echo "[$A]"\''), '1\n[]\n');
  assert.equal(await out('eval "echo evald \\$((1+1))"'), 'evald 2\n');
  await sh('echo "S=sourced" > lib.sh');
  assert.equal(await out('source lib.sh; echo $S; unset S; . ./lib.sh; echo $S'), 'sourced\nsourced\n');
  assert.equal(await out('let "a = 2 + 3"; echo $a'), '5\n');
  assert.equal(await out('while getopts "ab:" o; do echo "$o=$OPTARG"; done <<< ""; set -- -a -b val; while getopts "ab:" o; do echo "$o=$OPTARG"; done'), 'a=\nb=val\n');
  assert.equal(await out('IFS=: read a b <<< "x:y"; echo $a $b'), 'x y\n');
  assert.equal(await out('echo -n no-newline; echo -e " a\\tb"'), 'no-newline a\tb\n');
  assert.equal(await out('type echo cd | cat'), 'echo is a shell builtin\ncd is a shell builtin\n');
  assert.equal(await out('command -v cd; command -v nosuch; echo $?'), 'cd\n1\n');
  const ro = await sh('readonly R=1; R=2; echo $R');
  assert.equal(ro.stdout, '1\n');
  assert.match(ro.stderr, /bash: R: readonly variable/);
  const logged = await sh('pwd >/dev/null; cd /nonexistent');
  assert.equal(logged.exitCode, 1);
  assert.match(logged.stderr, /bash: cd: \/nonexistent: No such file or directory/);
  assert.equal(await out('mkdir -p sub; cd sub; cd ..; pwd; cd - >/dev/null; pwd'), `${dir}\n${dir}/sub\n`);
});

test('trap EXIT, set -e, set -x and sh -c', async () => {
  const { sh, out } = fresh();
  assert.equal(await out('trap "echo bye" EXIT; echo run'), 'run\nbye\n');
  const e = await sh('set -e; false; echo not reached');
  assert.equal(e.exitCode, 1);
  assert.equal(e.stdout, '');
  assert.equal(await out('false || true; set -e; echo fine'), 'fine\n');
  const x = await sh('set -x; echo traced');
  assert.match(x.stderr, /\+ echo traced/);
  assert.equal(await out('bash -c "echo \\$0 \\$1" name arg'), 'name arg\n');
  assert.equal((await sh('sh -c "exit 3"')).exitCode, 3);
  assert.equal(await out('echo "echo from script \\$1" > s.sh; sh s.sh arg; bash ./s.sh x'), 'from script arg\nfrom script x\n');
});

test('background jobs and wait', async () => {
  const { out } = fresh();
  assert.equal(await out('(sleep 0.01; echo bg) & wait; echo after'), 'bg\nafter\n');
  assert.equal(await out('echo job & wait $!; echo $?'), 'job\n0\n');
});

test('syntax errors report and exit 2', async () => {
  const { sh } = fresh();
  const r = await sh('if then fi');
  assert.equal(r.exitCode, 2);
  assert.match(r.stderr, /syntax error/);
  const open = await sh('echo "unterminated');
  assert.equal(open.exitCode, 2);
});

test('AbortSignal cancels a long loop with exit 130', async () => {
  const { sh } = fresh();
  const controller = new AbortController();
  const pending = sh('while true; do :; done', { signal: controller.signal });
  setTimeout(() => controller.abort(), 30);
  const r = await pending;
  assert.equal(r.exitCode, 130);
  assert.match(r.stderr, /cancelled/);
  const after = await sh('echo alive');
  assert.equal(after.stdout, 'alive\n');
});

test('cancel stops sleep and keeps the session usable', async () => {
  const { session, sh } = fresh();
  const pending = sh('sleep 30; echo late');
  setTimeout(() => session.cancel(), 30);
  const r = await pending;
  assert.equal(r.exitCode, 130);
  assert.equal(r.stdout, '');
  assert.equal((await sh('echo ok')).stdout, 'ok\n');
});

test('an already aborted signal cancels before running', async () => {
  const { sh } = fresh();
  const controller = new AbortController();
  controller.abort();
  const r = await sh('echo never', { signal: controller.signal });
  assert.equal(r.exitCode, 130);
  assert.equal(r.stdout, '');
});

test('registerCommand adds a command with the documented context', async () => {
  const { sh } = fresh();
  let seen;
  registerCommand('tb-probe', async (ctx) => {
    seen = ctx;
    ctx.stdout(`argv=${ctx.argv.join(',')} stdin=${ctx.stdin}`);
    ctx.stderr('warn\n');
    return 4;
  });
  const r = await sh('echo input | tb-probe a b');
  assert.equal(r.stdout, 'argv=a,b stdin=input\n');
  assert.equal(r.stderr, 'warn\n');
  assert.equal(r.exitCode, 4);
  assert.ok(seen.fs && seen.env && seen.cwd && 'signal' in seen);
  assert.ok(sessionCommands().includes('tb-probe'));
  assert.match((await sh('type tb-probe')).stdout, /tb-probe is a shell builtin/);
});

test('registered commands may return a string or a result object', async () => {
  const { sh } = fresh();
  registerCommand('tb-str', () => 'text\n');
  registerCommand('tb-obj', () => ({ exitCode: 3, stdout: 'o\n', stderr: 'e\n' }));
  assert.equal((await sh('tb-str')).stdout, 'text\n');
  const r = await sh('tb-obj');
  assert.deepEqual([r.exitCode, r.stdout, r.stderr], [3, 'o\n', 'e\n']);
});

test('sessionCommands lists builtins and coreutils', () => {
  const names = sessionCommands();
  for (const name of ['cd', 'echo', 'ls', 'cat', 'grep', 'sed', 'awk', 'jq', 'find', 'xargs', 'diff']) assert.ok(names.includes(name), name);
  assert.equal(new Set(names).size, names.length);
});

test('stageCommand writes a runnable script under /workspace/.thebird/session', async () => {
  const path = stageCommand('echo staged; exit 3');
  assert.match(path, /^\/workspace\/\.thebird\/session\/cmd-\d+\.sh$/);
  assert.equal(fs.readFileSync(path, 'utf8'), 'echo staged; exit 3\n');
  const second = stageCommand('true');
  assert.notEqual(path, second);
  resetSession();
  const r = await runSessionLine(`sh ${path}`, '/workspace');
  assert.deepEqual([r.exitCode, r.stdout], [3, 'staged\n']);
});

test('history reads the stored command lines', async () => {
  const { out } = fresh();
  const store = new Map([['thebird.history', JSON.stringify(['ls', 'pwd'])]]);
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try {
    const text = await out('history');
    assert.match(text, /1\s+ls/);
    assert.match(text, /2\s+pwd/);
  } finally {
    delete globalThis.localStorage;
  }
});

test('stdin option feeds the first command', async () => {
  const { sh } = fresh();
  const r = await sh('cat', { stdin: 'piped in\n' });
  assert.equal(r.stdout, 'piped in\n');
});

test('which, type and command -v agree for registered page builtins', async () => {
  const { out } = fresh();
  registerCommand('git', () => 0);
  assert.equal(await out('which git'), 'git\n');
  assert.equal(await out('command -v git'), 'git\n');
  assert.match(await out('type git'), /git is a shell builtin/);
});

test('cancelSession on an idle default session is harmless', async () => {
  resetSession();
  cancelSession();
  const r = await runSessionLine('echo fine', '/workspace');
  assert.equal(r.stdout, 'fine\n');
});
