import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jzBuiltin, jzNode, jzQjs, NODE_VERSION, runJz, resolveModules } from '../web/jz-in-page.js';

const memoryFs = (initial = {}) => {
  const files = new Map(Object.entries(initial));
  const dirs = new Set(['/', '/workspace']);
  const isDir = (path) => dirs.has(path) || [...files.keys()].some((key) => key.startsWith(`${path}/`));
  const missing = (path) => Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });
  return {
    files,
    existsSync: (path) => files.has(path) || isDir(path),
    readFileSync: (path, encoding) => {
      if (!files.has(path)) throw missing(path);
      const data = files.get(path);
      if (encoding) return typeof data === 'string' ? data : new TextDecoder().decode(data);
      return typeof data === 'string' ? new TextEncoder().encode(data) : data;
    },
    writeFileSync: (path, data) => {
      files.set(path, data);
    },
    readdirSync: (path) => [...new Set([...files.keys()].filter((key) => key.startsWith(`${path}/`)).map((key) => key.slice(path.length + 1).split('/')[0]))],
    mkdirSync: (path) => {
      dirs.add(path);
    },
    unlinkSync: (path) => {
      files.delete(path);
    },
    rmSync: (path) => {
      files.delete(path);
    },
    renameSync: (from, to) => {
      files.set(to, files.get(from));
      files.delete(from);
    },
    statSync: (path) => {
      const directory = !files.has(path) && isDir(path);
      if (!directory && !files.has(path)) throw missing(path);
      const data = files.get(path);
      return { isDirectory: () => directory, isFile: () => !directory, size: directory ? 0 : typeof data === 'string' ? data.length : data.byteLength, mtimeMs: 0 };
    },
  };
};

const run = (source, extra = {}) => runJz({ source, fs: memoryFs(), cwd: '/workspace', ...extra });

test('node -v prints a version', async () => {
  assert.equal(await jzNode(['-v'], '/workspace', { fs: memoryFs() }), NODE_VERSION);
});

test('node -e captures console.log on stdout and console.error on stderr', async () => {
  const reply = await run('console.log("out", 1 + 2, [1, "a"], { k: "v" }); console.error("err")');
  assert.equal(reply.stdout, "out 3 [ 1, 'a' ] { k: 'v' }\n");
  assert.equal(reply.stderr, 'err\n');
  assert.equal(reply.exitCode, 0);
});

test('node -e returns trimmed stdout', async () => {
  assert.equal(await jzNode(['-e', 'console.log("hello"); console.log("world")'], '/workspace', { fs: memoryFs() }), 'hello\nworld');
});

test('node -p prints the last expression value', async () => {
  assert.equal(await jzNode(['-p', '6 * 7'], '/workspace', { fs: memoryFs() }), '42');
});

test('node <file> runs a file with arguments through the injected fs', async () => {
  const fs = memoryFs({ '/workspace/app.js': 'import { argv } from "process"; const a = argv(); console.log(a.length, a[a.length - 1]);' });
  assert.equal(await jzNode(['app.js', 'one', 'two'], '/workspace', { fs }), '4 two');
});

test('node <file> finds a file without its extension', async () => {
  const fs = memoryFs({ '/workspace/app.js': 'console.log("found")' });
  assert.equal(await jzNode(['app'], '/workspace', { fs }), 'found');
});

test('a missing file exits 1 with a message', async () => {
  await assert.rejects(jzNode(['nope.js'], '/workspace', { fs: memoryFs() }), (error) => error.exitCode === 1 && /Cannot find module/.test(error.message) && error.stdout.endsWith('\n'));
});

test('an uncaught throw prints name and message and exits 1', async () => {
  const reply = await run('console.log("before"); throw new RangeError("boom")');
  assert.equal(reply.exitCode, 1);
  assert.equal(reply.stdout, 'before\n');
  assert.equal(reply.stderr, 'RangeError: boom\n');
});

test('a thrown non-error value is reported as uncaught', async () => {
  const reply = await run('throw "plain"');
  assert.equal(reply.exitCode, 1);
  assert.equal(reply.stderr, 'Uncaught plain\n');
});

test('non-zero exit throws an Error with exitCode and stdout like the edge builtins', async () => {
  await assert.rejects(jzNode(['-e', 'console.log("partial"); throw new Error("bad")'], '/workspace', { fs: memoryFs() }), (error) => {
    assert.equal(error.exitCode, 1);
    assert.equal(error.message, 'Error: bad');
    assert.equal(error.stdout, 'partial\nError: bad\n');
    return true;
  });
});

test('a non-zero exit with no output names the program', async () => {
  await assert.rejects(jzNode(['-e', 'import { exit } from "process"; exit(3)'], '/workspace', { fs: memoryFs() }), (error) => error.exitCode === 3 && error.message === 'node exited 3 with no output' && error.stdout === 'node exited 3 with no output\n');
});

test('process.exit stops the script and sets the exit code', async () => {
  const reply = await run('import { exit } from "process"; console.log("a"); exit(4); console.log("b");');
  assert.equal(reply.exitCode, 4);
  assert.equal(reply.stdout, 'a\n');
});

test('process.exit inside try/catch is not undone by the script swallowing it', async () => {
  const reply = await run('import { exit } from "process"; try { exit(5) } catch (e) { console.log("swallowed") }');
  assert.equal(reply.exitCode, 5);
  assert.equal(reply.stdout, '');
});

test('a compile error goes to stderr with exit 1', async () => {
  const reply = await run('let = = 1');
  assert.equal(reply.exitCode, 1);
  assert.match(reply.stderr, /SyntaxError: Unexpected token/);
});

test('unsupported features report a compile error', async () => {
  const reply = await run('console.log(eval("1 + 1"))');
  assert.equal(reply.exitCode, 1);
  assert.match(reply.stderr, /eval/);
});

test('require is not defined', async () => {
  const reply = await run('const fs = require("fs")');
  assert.equal(reply.exitCode, 1);
  assert.match(reply.stderr, /require is not defined/);
});

test('host imports: the injected fs reads, writes and lists', async () => {
  const fs = memoryFs({ '/workspace/in.txt': 'hello file' });
  const reply = await runJz({
    fs,
    cwd: '/workspace',
    source: [
      'import { readFileSync, writeFileSync, existsSync, readdirSync, fileSize } from "fs";',
      'const text = readFileSync("in.txt", "utf8");',
      'writeFileSync("out.txt", text.toUpperCase());',
      'console.log(text.length, existsSync("in.txt"), existsSync("missing.txt"), fileSize("in.txt"));',
      'console.log(readdirSync(".").join(","));',
    ].join('\n'),
  });
  assert.equal(reply.stderr, '');
  assert.equal(reply.stdout, '10 true false 10\nin.txt,out.txt\n');
  assert.equal(fs.files.get('/workspace/out.txt'), 'HELLO FILE');
});

test('host imports: fs errors are catchable and keep their message', async () => {
  const reply = await run('import { readFileSync } from "node:fs"; try { readFileSync("gone.txt", "utf8") } catch (e) { console.log("caught", e.message) }');
  assert.match(reply.stdout, /^caught ENOENT/);
});

test('host imports: user functions, sync and async', async () => {
  const seen = [];
  const reply = await runJz({
    fs: memoryFs(),
    cwd: '/workspace',
    imports: { host: { add: (a, b) => a + b, note: (text) => seen.push(text), later: async (n) => n * 10 } },
    source: [
      'import { add, note, later } from "host";',
      'console.log(add(2, 3));',
      'note("sync");',
      'const go = async () => { const v = await later(4); console.log("async", v) };',
      'go();',
    ].join('\n'),
  });
  assert.equal(reply.stderr, '');
  assert.equal(reply.stdout, '5\nasync 40\n');
  assert.deepEqual(seen, ['sync']);
});

test('host imports: a string a host function returns prints as a string', async () => {
  const reply = await runJz({ fs: memoryFs(), cwd: '/workspace', imports: { host: { greet: (name) => `hi ${name}` } }, source: 'import { greet } from "host"; console.log(greet("bob")); console.log(greet("al") + "!")' });
  assert.equal(reply.stdout, 'hi bob\nhi al!\n');
});

test('an exported main runs and its result is returned', async () => {
  const reply = await run('export const main = () => { console.log("in main"); return 7 }');
  assert.equal(reply.stdout, 'in main\n');
  assert.equal(reply.result, 7);
});

test('an async main is awaited', async () => {
  const reply = await run('export const main = async () => { await 1; console.log("awaited"); return 8 }');
  assert.equal(reply.stdout, 'awaited\n');
  assert.equal(reply.result, 8);
});

test('timers armed by the script fire before the run ends', async () => {
  const reply = await run('setTimeout(() => console.log("late"), 5); console.log("early")');
  assert.equal(reply.stdout, 'early\nlate\n');
});

test('relative imports are bundled through the injected fs', async () => {
  const fs = memoryFs({
    '/workspace/main.js': 'import { add } from "./lib/math.js"; console.log(add(1, 2))',
    '/workspace/lib/math.js': 'import { two } from "./two.js"; export const add = (a, b) => a + b + two - 2',
    '/workspace/lib/two.js': 'export const two = 2',
  });
  assert.equal(await jzNode(['main.js'], '/workspace', { fs }), '3');
  assert.deepEqual(Object.keys(resolveModules(fs.files.get('/workspace/main.js'), '/workspace', fs)).sort(), ['./lib/math.js', './two.js']);
});

test('a missing relative import is a clear error', async () => {
  const fs = memoryFs({ '/workspace/main.js': 'import { x } from "./gone.js"; console.log(x)' });
  await assert.rejects(jzNode(['main.js'], '/workspace', { fs }), /Cannot find module '.\/gone.js'/);
});

test('closures, classes, regex, Map and JSON work', async () => {
  const reply = await run([
    'const counter = () => { let n = 0; return () => ++n };',
    'const c = counter(); c(); console.log(c());',
    'class A { constructor(x) { this.x = x } double() { return this.x * 2 } }',
    'class B extends A { double() { return super.double() + 1 } }',
    'console.log(new B(5).double());',
    'console.log("a1b22".replace(/\\d+/g, "#"));',
    'const m = new Map([[1, "a"]]); m.set(2, "b"); console.log(m.get(2), m.size);',
    'console.log(JSON.stringify({ a: [1, 2], b: "x" }));',
  ].join('\n'));
  assert.equal(reply.stderr, '');
  assert.equal(reply.stdout, '2\n11\na#b#\nb 2\n{"a":[1,2],"b":"x"}\n');
});

test('qjs -e prints the last expression unless undefined', async () => {
  const fs = memoryFs();
  assert.equal(await jzQjs(['-e', 'const x = 2; x * 21'], '/workspace', { fs }), '42');
  assert.equal(await jzQjs(['-e', 'const x = 1; undefined'], '/workspace', { fs }), '');
  assert.equal(await jzQjs(['-e', '"a" + "b"'], '/workspace', { fs }), 'ab');
});

test('qjs -e reports an uncaught error as name: message on stderr with exit 1', async () => {
  await assert.rejects(jzQjs(['-e', 'throw new TypeError("nope")'], '/workspace', { fs: memoryFs() }), (error) => error.exitCode === 1 && error.message === 'TypeError: nope');
});

test('qjs rejects any other usage', () => {
  assert.throws(() => jzQjs(['file.js'], '/workspace'), /usage: qjs -e <code>/);
});

test('jz <file> compiles and runs', async () => {
  const fs = memoryFs({ '/workspace/hello.js': 'console.log("from jz")' });
  assert.equal(await jzBuiltin(['hello.js'], '/workspace', { fs }), 'from jz');
});

test('jz <file> -o out.wasm writes a valid wasm module', async () => {
  const fs = memoryFs({ '/workspace/k.js': 'export const sq = (x) => x * x' });
  const message = await jzBuiltin(['k.js', '-o', 'out.wasm'], '/workspace', { fs });
  assert.match(message, /^k\.js → out\.wasm \(\d+ bytes\)$/);
  const bytes = fs.files.get('/workspace/out.wasm');
  assert.deepEqual([...bytes.slice(0, 4)], [0, 97, 115, 109]);
  assert.equal(WebAssembly.validate(bytes), true);
  const { instance } = await WebAssembly.instantiate(bytes);
  assert.equal(instance.exports.sq(9), 81);
});

test('jz <file> --wat writes text beside the source', async () => {
  const fs = memoryFs({ '/workspace/k.js': 'export const sq = (x) => x * x' });
  const message = await jzBuiltin(['k.js', '--wat'], '/workspace', { fs });
  assert.match(message, /^k\.js → k\.wat \(\d+ chars\)$/);
  assert.match(fs.files.get('/workspace/k.wat'), /^\(module/);
});

test('jz <file> --wat -o - prints the text', async () => {
  const fs = memoryFs({ '/workspace/k.js': 'export const sq = (x) => x * x' });
  assert.match(await jzBuiltin(['k.js', '--wat', '-o', '-'], '/workspace', { fs }), /^\(module/);
});

test('jz compile errors exit 1', async () => {
  const fs = memoryFs({ '/workspace/bad.js': 'let = = 1' });
  await assert.rejects(jzBuiltin(['bad.js', '-o', 'bad.wasm'], '/workspace', { fs }), (error) => error.exitCode === 1 && /SyntaxError/.test(error.message));
  assert.equal(fs.files.has('/workspace/bad.wasm'), false);
});

test('jz without a file prints usage', async () => {
  await assert.rejects(jzBuiltin([], '/workspace', { fs: memoryFs() }), /usage: jz/);
});

test('an aborted signal cancels with exit 130', async () => {
  const controller = new AbortController();
  controller.abort();
  const reply = await run('console.log("never")', { signal: controller.signal });
  assert.equal(reply.exitCode, 130);
  assert.equal(reply.stdout, '');
  await assert.rejects(jzNode(['-e', 'console.log(1)'], '/workspace', { fs: memoryFs(), signal: controller.signal }), (error) => error.exitCode === 130 && error.message === 'cancelled' && error.stdout === 'cancelled\n');
});

test('an abort during a timer wait stops the run', async () => {
  const controller = new AbortController();
  const pending = run('setTimeout(() => console.log("late"), 60000); console.log("armed")', { signal: controller.signal });
  setTimeout(() => controller.abort(), 20);
  const reply = await pending;
  assert.equal(reply.exitCode, 130);
  assert.equal(reply.stdout, 'armed\n');
});

test('concurrent runs do not mix their output', async () => {
  const [a, b] = await Promise.all([run('setTimeout(() => console.log("A"), 15); console.log("a")'), run('console.log("b")')]);
  assert.equal(a.stdout, 'a\nA\n');
  assert.equal(b.stdout, 'b\n');
});

test('console.log applies printf-style tokens', async () => {
  const reply = await run('console.log("%s is %d%%", "x", 5, "extra")');
  assert.equal(reply.stdout, 'x is 5% extra\n');
});
