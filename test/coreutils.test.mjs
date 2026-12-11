import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from '../web/shims/fs.js';
import { createSession } from '../web/session.js';

let counter = 0;

const fresh = (files = {}) => {
  const dir = `/cu-test-${process.pid}-${counter++}`;
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    const full = `${dir}/${name}`;
    fs.mkdirSync(full.slice(0, full.lastIndexOf('/')), { recursive: true });
    fs.writeFileSync(full, text);
  }
  const session = createSession({ cwd: dir });
  const sh = (command) => session.run(command);
  const out = async (command) => (await sh(command)).stdout;
  const read = (name) => fs.readFileSync(`${dir}/${name}`, 'utf8');
  return { dir, sh, out, read };
};

const PEOPLE = 'alice 30 NY\nbob 25 LA\ncarol 35 NY\n';

test('cat: files, stdin, -n, -A, missing file', async () => {
  const { out, sh } = fresh({ a: 'x\ny\n', b: 'z\n' });
  assert.equal(await out('cat a b'), 'x\ny\nz\n');
  assert.equal(await out('echo in | cat - a'), 'in\nx\ny\n');
  assert.equal(await out('cat -n a'), '     1\tx\n     2\ty\n');
  assert.equal(await out("printf 'a\\tb\\n' | cat -A"), 'a^Ib$\n');
  const r = await sh('cat missing a');
  assert.equal(r.exitCode, 1);
  assert.equal(r.stdout, 'x\ny\n');
  assert.equal(r.stderr, 'cat: missing: No such file or directory\n');
});

test('ls: plain, -a, -1, -l, -R, -h, directories, missing', async () => {
  const { out, sh } = fresh({ 'a.txt': 'hello', 'd/inner.txt': '', '.hid': '' });
  assert.equal(await out('ls'), 'a.txt\nd\n');
  assert.equal(await out('ls -1'), 'a.txt\nd\n');
  assert.equal(await out('ls -a'), '.\n..\n.hid\na.txt\nd\n');
  assert.equal(await out('ls -A'), '.hid\na.txt\nd\n');
  assert.equal(await out('ls -R'), '.:\na.txt\nd\n\n./d:\ninner.txt\n');
  const long = await out('ls -l a.txt');
  assert.match(long, /^-rw-r--r-- 1 \S+ \S+ +5 \w{3} [ \d]\d [\d: ]{5} a\.txt\n$/);
  assert.match(await out('ls -l'), /^total \d+\n-rw-r--r--.* a\.txt\ndrwxr-xr-x.* d\n$/);
  assert.match(await out('ls -lh a.txt'), / 5 /);
  assert.equal(await out('ls d'), 'inner.txt\n');
  assert.equal(await out('ls -d d'), 'd\n');
  assert.equal(await out('ls a.txt d'), 'a.txt\n\nd:\ninner.txt\n');
  const r = await sh('ls nope');
  assert.equal(r.exitCode, 2);
  assert.match(r.stderr, /ls: cannot access 'nope': No such file or directory/);
});

test('head and tail: -n, -c, +N, negative counts, multiple files', async () => {
  const { out } = fresh({ f: '1\n2\n3\n4\n5\n', g: 'a\nb\n' });
  assert.equal(await out('head -n 2 f'), '1\n2\n');
  assert.equal(await out('head -2 f'), '1\n2\n');
  assert.equal(await out('head -n -2 f'), '1\n2\n3\n');
  assert.equal(await out('head -c 3 f'), '1\n2');
  assert.equal(await out('tail -n 2 f'), '4\n5\n');
  assert.equal(await out('tail -2 f'), '4\n5\n');
  assert.equal(await out('tail -n +4 f'), '4\n5\n');
  assert.equal(await out('tail -c 4 f'), '\n4\n5\n'.slice(1));
  assert.equal(await out('head -n1 f g'), '==> f <==\n1\n\n==> g <==\na\n');
  assert.equal(await out('seq 20 | tail -n 3'), '18\n19\n20\n');
  assert.equal(await out('seq 20 | head -n 2'), '1\n2\n');
});

test('wc: lines, words, bytes, chars, max line, totals', async () => {
  const { out } = fresh({ f: 'one two\nthree\n', g: 'x\n' });
  assert.equal(await out('wc -l f'), '2 f\n');
  assert.equal(await out('wc -w f'), '3 f\n');
  assert.equal(await out('wc -c f'), '14 f\n');
  assert.equal(await out('wc -m f'), '14 f\n');
  assert.equal(await out('wc f'), ' 2  3 14 f\n');
  assert.equal(await out('wc -L f'), '7 f\n');
  assert.equal(await out('wc -l f g'), ' 2 f\n 1 g\n 3 total\n');
  assert.equal(await out('cat f | wc -l'), '2\n');
});

test('sort: -r -n -u -k -t -f -b -c -o', async () => {
  const { out, sh, read } = fresh({ p: PEOPLE, n: '10\n9\n100\n9\n', t: 'b,2\na,3\nc,1\n' });
  assert.equal(await out('sort p'), PEOPLE.split('\n').filter(Boolean).sort().join('\n') + '\n');
  assert.equal(await out('sort -r n'), '9\n9\n100\n10\n');
  assert.equal(await out('sort -n n'), '9\n9\n10\n100\n');
  assert.equal(await out('sort -nr n | head -1'), '100\n');
  assert.equal(await out('sort -nu n'), '9\n10\n100\n');
  assert.equal(await out('sort -u n'), '10\n100\n9\n');
  assert.equal(await out('sort -k2 -n p'), 'bob 25 LA\nalice 30 NY\ncarol 35 NY\n');
  assert.equal(await out('sort -k2,2nr p | head -1'), 'carol 35 NY\n');
  assert.equal(await out('sort -t, -k2 -n t'), 'c,1\nb,2\na,3\n');
  assert.equal(await out('sort -t, -k1,1 t'), 'a,3\nb,2\nc,1\n');
  assert.equal(await out('printf "B\\na\\nC\\n" | sort -f'), 'a\nB\nC\n');
  assert.equal((await sh('sort -c n')).exitCode, 1);
  await sh('sort -o sorted n');
  assert.equal(read('sorted'), '10\n100\n9\n9\n');
  assert.equal(await out('printf "a\\nb\\n" | sort -r'), 'b\na\n');
});

test('uniq: plain, -c, -d, -u, -i', async () => {
  const { out } = fresh({ u: 'a\na\nb\nc\nc\nc\n' });
  assert.equal(await out('uniq u'), 'a\nb\nc\n');
  assert.equal(await out('uniq -c u'), '      2 a\n      1 b\n      3 c\n');
  assert.equal(await out('uniq -d u'), 'a\nc\n');
  assert.equal(await out('uniq -u u'), 'b\n');
  assert.equal(await out('printf "A\\na\\n" | uniq -i'), 'A\n');
});

test('cut: -f -d -c -b and complement', async () => {
  const { out } = fresh({ c: 'a,b,c\nd,e,f\n' });
  assert.equal(await out('cut -d, -f2 c'), 'b\ne\n');
  assert.equal(await out('cut -d, -f1,3 c'), 'a,c\nd,f\n');
  assert.equal(await out('cut -d, -f2- c'), 'b,c\ne,f\n');
  assert.equal(await out('cut -c1-3 c'), 'a,b\nd,e\n');
  assert.equal(await out('cut -c2 c'), ',\n,\n');
  assert.equal(await out('cut -d, -f1 --complement c'), 'b,c\ne,f\n');
  assert.equal(await out('printf "a b\\n" | cut -f1'), 'a b\n');
  assert.equal(await out('printf "a\\tb\\n" | cut -f2'), 'b\n');
});

test('tr: ranges, -d, -s, -c, classes', async () => {
  const { out } = fresh();
  assert.equal(await out('echo hello | tr a-z A-Z'), 'HELLO\n');
  assert.equal(await out('echo hello | tr -d l'), 'heo\n');
  assert.equal(await out('echo "a   b" | tr -s " "'), 'a b\n');
  assert.equal(await out('echo abc | tr abc xyz'), 'xyz\n');
  assert.equal(await out("echo 'a1b2' | tr -d '[:digit:]'"), 'ab\n');
  assert.equal(await out("echo 'ab' | tr '[:lower:]' '[:upper:]'"), 'AB\n');
  assert.equal(await out("echo 'ab-c' | tr -cd 'a-z'"), 'abc');
  assert.equal(await out("printf 'a\\nb\\n' | tr '\\n' ' '"), 'a b ');
});

test('tee: writes, appends, passes through', async () => {
  const { out, read, sh } = fresh();
  assert.equal(await out('echo hi | tee t1 t2'), 'hi\n');
  assert.equal(read('t1'), 'hi\n');
  assert.equal(read('t2'), 'hi\n');
  await sh('echo more | tee -a t1 >/dev/null');
  assert.equal(read('t1'), 'hi\nmore\n');
});

test('grep: flags -i -v -n -c -r -E -F -l -L -w -o -q -A -B -C -h -H -e -x -m', async () => {
  const { out, sh } = fresh({ p: PEOPLE, 'd/q': 'NY here\nnothing\n', 'd/e/z': 'no match\n' });
  assert.equal(await out('grep alice p'), 'alice 30 NY\n');
  assert.equal(await out('grep -i ALICE p'), 'alice 30 NY\n');
  assert.equal(await out('grep -v NY p'), 'bob 25 LA\n');
  assert.equal(await out('grep -n NY p'), '1:alice 30 NY\n3:carol 35 NY\n');
  assert.equal(await out('grep -c NY p'), '2\n');
  assert.equal(await out("grep -E '^(a|b)' p"), 'alice 30 NY\nbob 25 LA\n');
  assert.equal(await out("grep -F '3.' p; echo $?"), '1\n');
  assert.equal(await out("grep -e bob -e carol p"), 'bob 25 LA\ncarol 35 NY\n');
  assert.equal(await out('grep -l NY p d/q d/e/z'), 'p\nd/q\n');
  assert.equal(await out('grep -L NY p d/e/z'), 'd/e/z\n');
  assert.equal(await out('grep -r NY d'), 'd/q:NY here\n');
  assert.equal(await out('grep -rl NY .'), './d/q\n./p\n');
  assert.equal(await out('grep -w bob p'), 'bob 25 LA\n');
  assert.equal(await out('grep -w ob p; echo $?'), '1\n');
  assert.equal(await out("grep -o '[0-9]*' p | head -2"), '30\n25\n');
  assert.equal(await out('grep -q bob p; echo $?'), '0\n');
  assert.equal(await out('grep -A1 alice p'), 'alice 30 NY\nbob 25 LA\n');
  assert.equal(await out('grep -B1 carol p'), 'bob 25 LA\ncarol 35 NY\n');
  assert.equal(await out('grep -C1 bob p'), PEOPLE);
  assert.equal(await out('grep -H bob p'), 'p:bob 25 LA\n');
  assert.equal(await out('grep -h NY p d/q'), 'alice 30 NY\ncarol 35 NY\nNY here\n');
  assert.equal(await out('grep NY p d/q'), 'p:alice 30 NY\np:carol 35 NY\nd/q:NY here\n');
  assert.equal(await out('grep -x "bob 25 LA" p'), 'bob 25 LA\n');
  assert.equal(await out('grep -m1 NY p'), 'alice 30 NY\n');
  assert.equal(await out('cat p | grep -c .'), '3\n');
  assert.equal(await out('grep "\\(a\\)lice" p'), 'alice 30 NY\n');
  assert.equal(await out("grep -E 'o{1}b' p"), 'bob 25 LA\n');
  assert.equal(await out("grep '[[:digit:]]\\{2\\} LA' p"), 'bob 25 LA\n');
  assert.equal((await sh('grep zzz p')).exitCode, 1);
  const missing = await sh('grep a nofile');
  assert.equal(missing.exitCode, 2);
  assert.match(missing.stderr, /grep: nofile: No such file or directory/);
});

test('sed: substitute, flags, addresses, -n, -i, -e, -E, y, a/i/c, hold space', async () => {
  const { out, read, sh } = fresh({ f: 'one\ntwo\nthree\nfour\n' });
  assert.equal(await out("sed 's/o/0/' f"), '0ne\ntw0\nthree\nf0ur\n');
  assert.equal(await out("sed 's/o/0/g' f | head -1"), '0ne\n');
  assert.equal(await out("echo aaa | sed 's/a/b/2'"), 'aba\n');
  assert.equal(await out("echo aaa | sed 's/a/b/2g'"), 'abb\n');
  assert.equal(await out("echo Hello | sed 's/h/J/I'"), 'Jello\n');
  assert.equal(await out("echo abc | sed 's/b/[&]/'"), 'a[b]c\n');
  assert.equal(await out("echo abc | sed 's#b#/#'"), 'a/c\n');
  assert.equal(await out("echo 'a b' | sed -E 's/(a) (b)/\\2 \\1/'"), 'b a\n');
  assert.equal(await out("echo 'a b' | sed 's/\\(a\\) \\(b\\)/\\2 \\1/'"), 'b a\n');
  assert.equal(await out("sed -n '2p' f"), 'two\n');
  assert.equal(await out("sed -n '2,3p' f"), 'two\nthree\n');
  assert.equal(await out("sed -n '$p' f"), 'four\n');
  assert.equal(await out("sed -n '/tw/p' f"), 'two\n');
  assert.equal(await out("sed '1d' f"), 'two\nthree\nfour\n');
  assert.equal(await out("sed '2,3d' f"), 'one\nfour\n');
  assert.equal(await out("sed '/two/d' f"), 'one\nthree\nfour\n');
  assert.equal(await out("sed '$d' f"), 'one\ntwo\nthree\n');
  assert.equal(await out("sed -n '1~2p' f"), 'one\nthree\n');
  assert.equal(await out("sed -n '/two/,/three/p' f"), 'two\nthree\n');
  assert.equal(await out("sed '2!d' f"), 'two\n');
  assert.equal(await out("sed -e 's/one/1/' -e 's/two/2/' f | head -2"), '1\n2\n');
  assert.equal(await out("sed 's/e/E/;s/o/O/' f | head -1"), 'OnE\n');
  assert.equal(await out("sed '1i\\header' f | head -2"), 'header\none\n');
  assert.equal(await out("sed '1a\\after' f | head -2"), 'one\nafter\n');
  assert.equal(await out("sed '2c\\changed' f | head -3"), 'one\nchanged\nthree\n');
  assert.equal(await out("echo abc | sed 'y/abc/xyz/'"), 'xyz\n');
  assert.equal(await out("sed -n '$=' f"), '4\n');
  assert.equal(await out("sed 2q f"), 'one\ntwo\n');
  assert.equal(await out("sed -n 'x;p' f | head -2"), '\none\n');
  assert.equal(await out("sed 'N;s/\\n/+/' f"), 'one+two\nthree+four\n');
  assert.equal(await out("printf 'a\\nb\\n' | sed ':a;N;$!ba;s/\\n/,/g'"), 'a,b\n');
  assert.equal(await out("sed '/two/{s/two/2/;p}' f | head -3"), 'one\n2\n2\n');
  await sh("sed -i 's/one/ONE/' f");
  assert.equal(read('f').split('\n')[0], 'ONE');
  await sh("sed -i.bak 's/ONE/uno/' f");
  assert.equal(read('f').split('\n')[0], 'uno');
  assert.equal(read('f.bak').split('\n')[0], 'ONE');
  assert.equal((await sh('sed -n "p" nofile')).exitCode, 2);
});

test('awk: fields, patterns, variables, arrays, functions, printf, getline, begin/end', async () => {
  const { out, sh } = fresh({ p: PEOPLE });
  assert.equal(await out("awk '{print $1}' p"), 'alice\nbob\ncarol\n');
  assert.equal(await out("awk '{print $2*2, $1}' p | head -1"), '60 alice\n');
  assert.equal(await out("awk '{s+=$2} END {print s}' p"), '90\n');
  assert.equal(await out("awk '/NY/' p"), 'alice 30 NY\ncarol 35 NY\n');
  assert.equal(await out("awk '/NY/ {c++} END {print c}' p"), '2\n');
  assert.equal(await out("awk '$2 > 28 {print $1}' p"), 'alice\ncarol\n');
  assert.equal(await out("awk 'NR==2' p"), 'bob 25 LA\n');
  assert.equal(await out("awk 'NR>1 && NR<3 {print NR\": \"$1}' p"), '2: bob\n');
  assert.equal(await out("awk -F: '{print $2}' <<< 'a:b:c'"), 'b\n');
  assert.equal(await out("awk -F: -v OFS=- '{print $1,$3}' <<< 'a:b:c'"), 'a-c\n');
  assert.equal(await out("awk -v t=26 '$2>t {print $1}' p"), 'alice\ncarol\n');
  assert.equal(await out("awk '{print NF}' <<< 'a b c'"), '3\n');
  assert.equal(await out("awk '{print $NF}' p | head -1"), 'NY\n');
  assert.equal(await out("awk 'BEGIN{print 1+2*3, 7%3, 2^10, 10/4}'"), '7 1 1024 2.5\n');
  assert.equal(await out("awk 'BEGIN{printf \"%d-%s-%.2f|%5s|%-5s|\\n\", 3, \"x\", 3.14159, \"ab\", \"cd\"}'"), '3-x-3.14|   ab|cd   |\n');
  assert.equal(await out("awk '{a[$3]+=$2} END {for (k in a) print k, a[k]}' p | sort"), 'LA 25\nNY 65\n');
  assert.equal(await out("awk 'function f(x){return x*x} BEGIN{print f(4)}'"), '16\n');
  assert.equal(await out("awk '{print length($1), toupper(substr($1,1,1)) substr($1,2)}' p | head -1"), '5 Alice\n');
  assert.equal(await out("awk '{n=split($0, p, \" \"); print n, p[3]}' p | head -1"), '3 NY\n');
  assert.equal(await out("awk '{gsub(/o/,\"0\"); print}' p | sed -n 2p"), 'b0b 25 LA\n');
  assert.equal(await out("awk '{sub(/a/,\"A\")} 1' p | head -1"), 'Alice 30 NY\n');
  assert.equal(await out("awk '$1 ~ /^c/ {print $1}' p"), 'carol\n');
  assert.equal(await out("awk '$1 !~ /^c/' p | wc -l"), '2\n');
  assert.equal(await out("awk 'BEGIN{while(i<3){printf i++ \",\"}; print \"\"}'"), '0,1,2,\n');
  assert.equal(await out("awk 'BEGIN{for(i=0;i<3;i++) s=s i; print s}'"), '012\n');
  assert.equal(await out("awk '{ if ($2 > 28) print \"old\"; else print \"young\" }' p"), 'old\nyoung\nold\n');
  assert.equal(await out("awk 'END{print NR, $0}' p"), '3 carol 35 NY\n');
  assert.equal(await out("awk 'BEGIN { \"echo hi\" | getline x; print x }'"), 'hi\n');
  assert.equal(await out("awk 'BEGIN{x=\"A\"; print index(\"hello\",\"ll\"), sprintf(\"%03d\", 7), int(3.9), sqrt(16)}'"), '3 007 3 4\n');
  assert.equal(await out("awk '/alice/,/bob/' p"), 'alice 30 NY\nbob 25 LA\n');
  assert.equal(await out("awk 'NR==FNR{a[$1]=1; next} ($1 in a)' p p | wc -l"), '3\n');
  assert.equal(await out("awk '{$2=\"X\"; print}' p | head -1"), 'alice X NY\n');
  assert.equal(await out("awk 'BEGIN{OFS=\"-\"} {$1=$1; print}' p | head -1"), 'alice-30-NY\n');
  assert.equal(await out("echo 'a b' | awk '{print $2, $1}'"), 'b a\n');
  assert.equal(await out("awk 'BEGIN{exit 3} END{print \"end\"}'; echo $?"), 'end\n3\n');
  await sh("awk '{print $1 > \"outfile\"}' p");
  assert.equal(await out('cat outfile'), 'alice\nbob\ncarol\n');
  assert.equal(await out("awk 'BEGIN{print substr(\"hello\", 2, 3), tolower(\"ABC\"), length(\"xyz\")}'"), 'ell abc 3\n');
  assert.equal(await out("awk 'BEGIN { print (1 < 2) ? \"y\" : \"n\" }'"), 'y\n');
  assert.equal(await out("awk 'BEGIN { print length() }' </dev/null"), '0\n');
  assert.equal((await sh("awk '{' p")).exitCode, 2);
});

test('find: -name -type -maxdepth -mindepth -path -print -exec -delete -empty -size, expressions', async () => {
  const { out, sh } = fresh({ 'a.txt': 'hi', 'b.md': '', 'd/c.txt': 'x', 'd/e/f.txt': 'y', 'd/e/g.log': '' });
  assert.equal(await out('find . -name "*.txt" | sort'), './a.txt\n./d/c.txt\n./d/e/f.txt\n');
  assert.equal(await out('find d -type f | sort'), 'd/c.txt\nd/e/f.txt\nd/e/g.log\n');
  assert.equal(await out('find . -type d | sort'), '.\n./d\n./d/e\n');
  assert.equal(await out('find . -maxdepth 1 | sort'), '.\n./a.txt\n./b.md\n./d\n');
  assert.equal(await out('find . -mindepth 2 -name "*.txt" | sort'), './d/c.txt\n./d/e/f.txt\n');
  assert.equal(await out('find . -path "./d/e/*" | sort'), './d/e/f.txt\n./d/e/g.log\n');
  assert.equal(await out('find . -name "*.txt" -print | wc -l'), '3\n');
  assert.equal(await out('find . -name "*.txt" -exec echo F {} \\; | sort | head -1'), 'F ./a.txt\n');
  assert.equal((await out('find . -name "*.txt" -exec cat {} +')).length, 4);
  assert.equal(await out('find . -empty -type f | sort'), './b.md\n./d/e/g.log\n');
  assert.equal(await out('find . -name "*.txt" -o -name "*.md" | sort'), './a.txt\n./b.md\n./d/c.txt\n./d/e/f.txt\n');
  assert.equal(await out('find . -type f -not -name "*.txt" | sort'), './b.md\n./d/e/g.log\n');
  assert.equal(await out('find . -type f ! -name "*.txt" | sort'), './b.md\n./d/e/g.log\n');
  assert.equal(await out('find . -iname "A.TXT"'), './a.txt\n');
  assert.equal(await out('find . -type f -size -1c | sort'), './b.md\n./d/e/g.log\n');
  await sh('find d -name "*.log" -delete');
  assert.equal(await out('ls d/e'), 'f.txt\n');
  const r = await sh('find nodir');
  assert.equal(r.exitCode, 1);
  assert.match(r.stderr, /find: 'nodir': No such file or directory/);
});

test('xargs: -n, -I, -0, -r, default echo, with find', async () => {
  const { out } = fresh({ 'a.txt': 'A', 'b.txt': 'B' });
  assert.equal(await out('echo a b c | xargs'), 'a b c\n');
  assert.equal(await out('echo a b c | xargs -n1'), 'a\nb\nc\n'.replace(/\n$/, '\n'));
  assert.equal(await out('echo 1 2 3 | xargs -n2 echo'), '1 2\n3\n');
  assert.equal(await out('echo x | xargs -I{} echo "<{}>"'), '<x>\n');
  assert.equal(await out("printf 'a\\0b\\0' | xargs -0 -n1 echo"), 'a\nb\n');
  assert.equal(await out('echo | xargs -r echo none'), '');
  assert.equal(await out('find . -name "*.txt" | sort | xargs cat'), 'AB');
  assert.equal(await out('printf "a\\nb\\n" | xargs -I{} sh -c "echo got {}"'), 'got a\ngot b\n');
  assert.equal(await out('echo a | xargs echo pre'), 'pre a\n');
});

test('mkdir, rmdir, rm, cp, mv, ln, touch', async () => {
  const { out, sh, read, dir } = fresh({ src: 'data\n' });
  await sh('mkdir -p a/b/c; mkdir plain');
  assert.equal(await out('ls a/b'), 'c\n');
  assert.equal((await sh('mkdir plain')).exitCode, 1);
  assert.match((await sh('mkdir plain')).stderr, /cannot create directory 'plain': File exists/);
  assert.equal((await sh('mkdir nodir/x')).exitCode, 1);
  await sh('cp src copy; cp src plain/; cp -r a a2');
  assert.equal(read('copy'), 'data\n');
  assert.equal(read('plain/src'), 'data\n');
  assert.equal(await out('ls a2/b'), 'c\n');
  assert.match((await sh('cp a a3')).stderr, /omitting directory 'a'/);
  await sh('mv copy moved; mv moved plain/');
  assert.equal(read('plain/moved'), 'data\n');
  assert.equal(fs.existsSync(`${dir}/copy`), false);
  await sh('mv a2 a4');
  assert.equal(fs.existsSync(`${dir}/a4/b/c`), true);
  await sh('ln -s src soft; ln src hard');
  assert.equal(await out('readlink soft'), 'src\n');
  assert.equal(await out('cat soft hard'), 'data\ndata\n');
  await sh('touch new; touch -c nonexist');
  assert.equal(fs.existsSync(`${dir}/new`), true);
  assert.equal(fs.existsSync(`${dir}/nonexist`), false);
  assert.equal((await sh('rmdir a4')).exitCode, 1);
  assert.match((await sh('rmdir a4')).stderr, /Directory not empty/);
  await sh('rmdir plain/../a/b/c; rm new; rm -r a4; rm -rf a plain nonexistent');
  assert.equal(await out('ls'), 'hard\nsoft\nsrc\n');
  assert.match((await sh('rm nothere')).stderr, /cannot remove 'nothere': No such file or directory/);
  assert.equal((await sh('rm -f nothere')).exitCode, 0);
  await sh('mkdir dd');
  assert.match((await sh('rm dd')).stderr, /Is a directory/);
});

test('chmod, stat, du, df', async () => {
  const { out, sh } = fresh({ f: 'hello\n', 'd/g': 'x'.repeat(5000) });
  await sh('chmod 755 f');
  assert.match(await out('ls -l f'), /^-rwxr-xr-x/);
  await sh('chmod 644 f; chmod u-x,g+w f');
  assert.match(await out('ls -l f'), /^-rw-rw-r--/);
  await sh('chmod -R 600 d');
  assert.match(await out('ls -l d'), /-rw-------/);
  assert.equal(await out('stat -c "%s %n" f'), '6 f\n');
  assert.equal(await out('stat -c %a f'), '664\n');
  assert.match(await out('stat f'), /Size: 6/);
  assert.match(await out('du -sh d'), /^\d+(\.\d)?[KMG]?\s+d\n$/);
  assert.match(await out('du -s d'), /^\d+\s+d\n$/);
  assert.match(await out('du -a d'), /g\n/);
  assert.match(await out('df'), /^Filesystem/);
  assert.match(await out('df -h'), /Size/);
});

test('date, sleep, seq, yes', async () => {
  const { out, sh } = fresh();
  assert.equal(await out('date -u -d @0 +%Y-%m-%d'), '1970-01-01\n');
  assert.equal(await out("date -u -d '2020-01-02 03:04:05' '+%F %T'"), '2020-01-02 03:04:05\n');
  assert.equal(await out('date -u -d @86400 +%A,%B,%j'), 'Friday,January,002\n');
  assert.match(await out('date +%s'), /^\d{10}\n$/);
  assert.match(await out('date'), /^\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \w+ \d{4}\n$/);
  assert.equal((await sh('date -d garbage')).exitCode, 1);
  const started = Date.now();
  assert.equal((await sh('sleep 0.05')).exitCode, 0);
  assert.ok(Date.now() - started >= 40);
  assert.equal((await sh('sleep abc')).exitCode, 1);
  assert.equal(await out('seq 3'), '1\n2\n3\n');
  assert.equal(await out('seq 2 4'), '2\n3\n4\n');
  assert.equal(await out('seq 1 2 7'), '1\n3\n5\n7\n');
  assert.equal(await out('seq 3 -1 1'), '3\n2\n1\n');
  assert.equal(await out('seq -s, 3'), '1,2,3\n');
  assert.equal(await out('seq -w 8 10'), '08\n09\n10\n');
  assert.equal(await out('seq 0.5 0.5 2'), '0.5\n1.0\n1.5\n2.0\n');
  assert.equal(await out('yes | head -3'), 'y\ny\ny\n');
  assert.equal(await out('yes no | head -2'), 'no\nno\n');
});

test('basename, dirname, realpath, readlink', async () => {
  const { out, dir, sh } = fresh({ 'a/b.txt': '' });
  assert.equal(await out('basename /x/y/z.txt'), 'z.txt\n');
  assert.equal(await out('basename /x/y/z.txt .txt'), 'z\n');
  assert.equal(await out('basename -s .txt a/b.txt'), 'b\n');
  assert.equal(await out('dirname /x/y/z.txt'), '/x/y\n');
  assert.equal(await out('dirname z'), '.\n');
  assert.equal(await out('realpath a/../a/b.txt'), `${dir}/a/b.txt\n`);
  await sh('ln -s a/b.txt l');
  assert.equal(await out('readlink l'), 'a/b.txt\n');
  assert.equal(await out('readlink -f l'), `${dir}/a/b.txt\n`);
});

test('env, printenv, expr, true, false, uname, whoami, hostname, clear, id', async () => {
  const { out, sh } = fresh();
  assert.match(await out('env'), /HOME=\/workspace/);
  assert.equal(await out('FOO=bar env | grep FOO'), 'FOO=bar\n');
  assert.equal(await out('FOO=bar printenv FOO'), 'bar\n');
  assert.equal(await out('printenv NOPE_NOT_SET; echo $?'), '1\n');
  assert.equal(await out('env -i A=1 env'), 'A=1\n');
  assert.equal(await out('env FOO=x sh -c "echo \\$FOO"'), 'x\n');
  assert.equal(await out('expr 2 + 3'), '5\n');
  assert.equal(await out('expr 7 / 2; expr 7 % 4; expr 6 \\* 7; expr 2 - 5'), '3\n3\n42\n-3\n');
  assert.equal(await out('expr length hello; expr substr hello 2 3; expr hello : "h\\(.*\\)o"'), '5\nell\nell\n');
  assert.equal(await out('expr 3 \\> 2; expr 1 = 2; echo $?'), '1\n0\n1\n');
  assert.equal((await sh('expr 0')).exitCode, 1);
  assert.equal((await sh('expr 1 / 0')).exitCode, 2);
  assert.equal((await sh('true')).exitCode, 0);
  assert.equal((await sh('false')).exitCode, 1);
  assert.match(await out('uname'), /^Linux\n$/);
  assert.match(await out('uname -a'), /^Linux \S+ \S+ .* x86_64/);
  assert.equal(await out('whoami'), 'user\n');
  assert.equal(await out('hostname'), 'thebird\n');
  assert.match(await out('clear'), /\x1b\[/);
  assert.match(await out('id'), /^uid=\d+\(user\)/);
});

test('diff: normal, unified, context lines, identical, recursive, -q, -i, -w', async () => {
  const { out, sh } = fresh({
    a: '1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n',
    b: '1\n2\nx\n4\n5\n6\n7\n8\n9\n10\n11\n',
    same: '1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n',
    'd1/f': 'one\n',
    'd2/f': 'two\n',
    'd2/only': 'x\n',
    case1: 'Hello\n',
    case2: 'hello\n',
    sp1: 'a  b\n',
    sp2: 'a b\n',
  });
  assert.equal(await out('diff a b'), '3c3\n< 3\n---\n> x\n10a11\n> 11\n');
  assert.equal((await sh('diff a b')).exitCode, 1);
  assert.equal((await sh('diff a same')).exitCode, 0);
  assert.equal(await out('diff a same'), '');
  assert.equal(await out('diff -s a same'), 'Files a and same are identical\n');
  const unified = await out('diff -u a b');
  assert.match(unified, /^--- a\t.*\n\+\+\+ b\t.*\n@@ -1,6 \+1,6 @@\n 1\n 2\n-3\n\+x\n 4\n 5\n 6\n@@ -8,3 \+8,4 @@\n 8\n 9\n 10\n\+11\n$/);
  assert.match(await out('diff -U0 a b'), /@@ -3 \+3 @@\n-3\n\+x\n@@ -10,0 \+11 @@\n\+11\n$/);
  assert.equal(await out('diff -q a b'), 'Files a and b differ\n');
  assert.equal(await out('diff -i case1 case2'), '');
  assert.equal(await out('diff -w sp1 sp2'), '');
  assert.equal(await out('diff -b sp1 sp2'), '');
  assert.equal((await sh('diff case1 case2')).exitCode, 1);
  assert.equal(await out('diff -r d1 d2'), 'diff -r d1/f d2/f\n1c1\n< one\n---\n> two\nOnly in d2: only\n');
  assert.equal(await out('diff d1 d2'), 'diff d1/f d2/f\n1c1\n< one\n---\n> two\nOnly in d2: only\n');
  assert.equal(await out('diff <(echo a) <(echo b)'), '1c1\n< a\n---\n> b\n');
  assert.equal(await out('echo x | diff - a | head -1'), '1c1,10\n');
  const missing = await sh('diff a nope');
  assert.equal(missing.exitCode, 2);
  assert.match(missing.stderr, /diff: nope: No such file or directory/);
});

test('cmp: identical, differing byte, silent, EOF', async () => {
  const { out, sh } = fresh({ a: 'abc\n', b: 'abd\n', c: 'abc\nmore\n' });
  assert.equal((await sh('cmp a a')).exitCode, 0);
  assert.equal(await out('cmp a b'), 'a b differ: byte 3, line 1\n');
  assert.equal((await sh('cmp -s a b')).exitCode, 1);
  assert.equal((await sh('cmp a c')).exitCode, 1);
  assert.match((await sh('cmp a c')).stderr, /EOF on a after byte 4/);
  assert.equal(await out('cmp -l a b'), '3 143 144\n');
});

test('md5sum, sha1sum, sha256sum, sha512sum, -c', async () => {
  const { out, sh } = fresh({ f: 'abc' });
  assert.equal(await out('md5sum f'), '900150983cd24fb0d6963f7d28e17f72  f\n');
  assert.equal(await out('sha1sum f'), 'a9993e364706816aba3e25717850c26c9cd0d89d  f\n');
  assert.equal(await out('sha256sum f'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  f\n');
  assert.match(await out('sha512sum f'), /^ddaf35a193617aba/);
  assert.equal(await out('printf abc | md5sum'), '900150983cd24fb0d6963f7d28e17f72  -\n');
  await sh('md5sum f > sums');
  assert.equal(await out('md5sum -c sums'), 'f: OK\n');
  await sh('echo changed > f');
  const bad = await sh('md5sum -c sums');
  assert.equal(bad.exitCode, 1);
  assert.match(bad.stdout, /f: FAILED/);
});

test('base64, od, hexdump', async () => {
  const { out } = fresh();
  assert.equal(await out('printf hello | base64'), 'aGVsbG8=\n');
  assert.equal(await out('echo aGVsbG8= | base64 -d'), 'hello');
  assert.equal(await out('printf hello | base64 -w 4'), 'aGVs\nbG8=\n');
  assert.equal(await out('printf "ab" | od -c'), '0000000   a   b\n0000002\n');
  assert.equal(await out('printf "ab" | od -An -tx1'), ' 61 62\n');
  assert.equal(await out('printf "hi\\n" | hexdump -C'), '00000000  68 69 0a                                          |hi.|\n00000003\n');
});

test('jq: paths, pipes, select, map, keys, length, flags, builtins, assignment', async () => {
  const { out, sh } = fresh({ 'j.json': '{"a":[1,2,{"b":3}],"c":"x","d":null}' });
  assert.equal(await out('jq ".a[2].b" j.json'), '3\n');
  assert.equal(await out('jq -c ".a" j.json'), '[1,2,{"b":3}]\n');
  assert.equal(await out('jq -r .c j.json'), 'x\n');
  assert.equal(await out('jq .c j.json'), '"x"\n');
  assert.equal(await out('cat j.json | jq -c "keys"'), '["a","c","d"]\n');
  assert.equal(await out('jq ".a | length" j.json'), '3\n');
  assert.equal(await out('echo "[1,2,3]" | jq -c "map(. * 2)"'), '[2,4,6]\n');
  assert.equal(await out('echo "[1,2,3]" | jq -c "[.[] | select(. > 1)]"'), '[2,3]\n');
  assert.equal(await out('echo "[1,2,3]" | jq add'), '6\n');
  assert.equal(await out('echo "[3,1,2]" | jq -c "sort, reverse, min, max, first, last"'), '[1,2,3]\n[2,1,3]\n1\n3\n3\n2\n');
  assert.equal(await out('echo "{\\"a\\":1,\\"b\\":2}" | jq -c "to_entries"'), '[{"key":"a","value":1},{"key":"b","value":2}]\n');
  assert.equal(await out('echo "{\\"a\\":1}" | jq -r "to_entries[] | \\"\\(.key)=\\(.value)\\""'), 'a=1\n');
  assert.equal(await out('echo "{\\"a\\":1}" | jq -c "with_entries(.value += 1)"'), '{"a":2}\n');
  assert.equal(await out('echo "{\\"a\\":{\\"b\\":1}}" | jq -c ".a.b = 5, (.a.c |= 7), del(.a.b)"'), '{"a":{"b":5}}\n{"a":{"b":1,"c":7}}\n{"a":{}}\n');
  assert.equal(await out('echo null | jq ".x // \\"dflt\\""'), '"dflt"\n');
  assert.equal(await out('jq -n "[range(5)] | map(select(. % 2 == 0))" -c'), '[0,2,4]\n');
  assert.equal(await out('jq -n --arg v 1 \'$v + "x"\''), '"1x"\n');
  assert.equal(await out('jq -n --argjson v \'{"k":2}\' \'$v.k\''), '2\n');
  assert.equal(await out('echo "[1,2]" | jq -s -c .'), '[[1,2]]\n');
  assert.equal(await out('echo "1 2 3" | jq -s -c .'), '[1,2,3]\n');
  assert.equal(await out('printf "a\\nb\\n" | jq -R .'), '"a"\n"b"\n');
  assert.equal(await out('printf "a\\nb\\n" | jq -Rs .'), '"a\\nb\\n"\n');
  assert.equal(await out('echo "{\\"b\\":1,\\"a\\":2}" | jq -S -c .'), '{"a":2,"b":1}\n');
  assert.equal(await out('echo "[1]" | jq .'), '[\n  1\n]\n');
  assert.equal(await out('echo "[1]" | jq --tab .'), '[\n\t1\n]\n');
  assert.equal(await out('echo "[1,2]" | jq -j ".[]"'), '12');
  assert.equal(await out('echo "[\\"a\\",\\"b\\"]" | jq -r "join(\\",\\")"'), 'a,b\n');
  assert.equal(await out('echo "\\"a-b\\"" | jq -c "split(\\"-\\"), test(\\"b\\"), ascii_upcase, ltrimstr(\\"a\\"), sub(\\"-\\"; \\"+\\")"'), '["a","b"]\ntrue\n"A-B"\n"-b"\n"a+b"\n');
  assert.equal(await out('echo "[{\\"n\\":\\"a\\",\\"v\\":2},{\\"n\\":\\"b\\",\\"v\\":1}]" | jq -c "sort_by(.v) | map(.n), (group_by(.v) | length), (map(.v) | add), (.[] | select(.v > 1))"'), '["b","a"]\n2\n3\n{"n":"a","v":2}\n');
  assert.equal(await out(`echo '{"a":[1,2]}' | jq -c '[.a[] as $x | $x * 10], (reduce .a[] as $x (0; . + $x)), (if .a | length > 1 then "many" else "few" end)'`), '[10,20]\n3\n"many"\n');
  assert.equal(await out('echo "[1,[2,[3]]]" | jq -c "flatten, (.. | numbers)"'), '[1,2,3]\n1\n2\n3\n');
  assert.equal(await out('echo "{\\"a\\":1}" | jq -c "has(\\"a\\"), has(\\"z\\"), (. + {b:2}), (.a | tostring), ([.[]] | length), map_values(. + 1), (to_entries | from_entries)"'), 'true\nfalse\n{"a":1,"b":2}\n"1"\n1\n{"a":2}\n{"a":1}\n');
  assert.equal(await out('jq -n "def f(x): x * 2; f(21)"'), '42\n');
  assert.equal(await out('jq -n "try error(\\"boom\\") catch ."'), '"boom"\n');
  assert.equal(await out('jq -n "[limit(3; range(10))], [first(range(5))], (\\"abc\\" | .[1:])" -c'), '[0,1,2]\n[0]\n"bc"\n');
  assert.equal(await out('echo "[1,2,3]" | jq -c ".[1:], .[-1], .[:2]"'), '[2,3]\n3\n[1,2]\n');
  assert.equal(await out('echo "{\\"a\\":\\"x y\\"}" | jq -r ".a | @sh, @uri, @base64, @json"'), "'x y'\nx%20y\neCB5\n\"x y\"\n");
  assert.equal(await out('echo "[[1,2],[3]]" | jq -r ".[] | @csv"'), '1,2\n3\n');
  assert.equal(await out('jq -n "[1,2] | .[2] = 3 | length"'), '3\n');
  assert.equal(await out('jq -n "{a:1} | has(\\"a\\") and (.a == 1)"'), 'true\n');
  assert.equal(await out('echo "[1,null,2]" | jq -c "map(values), map(select(. != null))"'), '[1,2]\n[1,2]\n');
  assert.equal(await out('jq -e ".d" j.json; echo $?'), 'null\n1\n');
  assert.equal(await out('jq -n "\\"x\\" | ascii_downcase | length"'), '1\n');
  assert.equal(await out('jq -n "[paths]" -c <<< "null"'), '[]\n');
  const bad = await sh('echo "{" | jq .');
  assert.equal(bad.exitCode, 2);
  assert.match(bad.stderr, /jq: error/);
  const compile = await sh('jq "foo(" j.json');
  assert.equal(compile.exitCode, 3);
  const rt = await sh('echo 1 | jq ".a"');
  assert.equal(rt.exitCode, 5);
  assert.match(rt.stderr, /Cannot index number with "a"/);
  const nofile = await sh('jq . nofile.json');
  assert.equal(nofile.exitCode, 2);
});

test('printf, nl, rev, tac, paste, comm, column, mktemp, shuf, fold, expand', async () => {
  const { out, sh } = fresh({ a: 'a\nb\n', b: 'a\nc\n', t: 'x\ty\n' });
  assert.equal(await out('printf "%s=%d\\n" k 5'), 'k=5\n');
  assert.equal(await out('nl a'), '     1\ta\n     2\tb\n');
  assert.equal(await out('nl -ba -s: a'), '     1:a\n     2:b\n');
  assert.equal(await out('echo abc | rev'), 'cba\n');
  assert.equal(await out('tac a'), 'b\na\n');
  assert.equal(await out('paste a b'), 'a\ta\nb\tc\n');
  assert.equal(await out('paste -d, a b'), 'a,a\nb,c\n');
  assert.equal(await out('paste -s -d+ a'), 'a+b\n');
  assert.equal(await out('comm a b'), '\t\ta\nb\n\tc\n');
  assert.equal(await out('comm -12 a b'), 'a\n');
  assert.equal(await out('comm -23 a b'), 'b\n');
  assert.equal(await out('printf "a b\\nccc d\\n" | column -t'), 'a    b\nccc  d\n');
  const tmp = (await sh('mktemp')).stdout.trim();
  assert.match(tmp, /^\/tmp\/tmp\./);
  assert.equal(fs.existsSync(tmp), true);
  const tdir = (await sh('mktemp -d')).stdout.trim();
  assert.equal(fs.statSync(tdir).isDirectory(), true);
  assert.equal(await out('seq 5 | shuf | sort | tr "\\n" " "'), '1 2 3 4 5 ');
  assert.equal(await out('echo abcdef | fold -w 3'), 'abc\ndef\n');
  assert.equal(await out('expand t'), 'x       y\n');
});

test('realistic pipelines combine many commands', async () => {
  const { out } = fresh({ 'log.txt': 'GET /a 200\nGET /b 404\nGET /a 200\nPOST /c 500\nGET /a 404\n' });
  assert.equal(await out("awk '{print $2}' log.txt | sort | uniq -c | sort -rn | head -1 | awk '{print $2}'"), '/a\n');
  assert.equal(await out("grep -c '^GET' log.txt"), '4\n');
  assert.equal(await out("cut -d' ' -f3 log.txt | sort -u | tr '\\n' ','"), '200,404,500,');
  assert.equal(await out("sed -n 's/^GET \\(.*\\) 404$/\\1/p' log.txt"), '/b\n/a\n');
  assert.equal(await out("sort log.txt | uniq | wc -l"), '4\n');
  assert.equal(await out('for f in log.txt; do wc -l < $f; done'), '5\n');
  assert.equal(await out('while read m p c; do [ "$c" = 500 ] && echo "$m $p"; done < log.txt'), 'POST /c\n');
  assert.equal(await out("cat log.txt | tail -n 2 | head -n 1"), 'POST /c 500\n');
});

test('large inputs stay responsive', async () => {
  const { out } = fresh();
  assert.equal(await out('seq 1 20000 | wc -l'), '20000\n');
  assert.equal(await out('seq 1 20000 | sort -n | tail -1'), '20000\n');
  assert.equal(await out("seq 1 5000 | awk '{s+=$1} END {print s}'"), '12502500\n');
});
