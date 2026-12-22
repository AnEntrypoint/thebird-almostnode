import * as fs from './shims/fs.js';
import { pythonBundle } from './python-bundle.js';
import { link } from './rpc.js';
import { fetchLocalServer } from './engine/shims/http.js';
import { stdinBytes } from './shell-bytes.js';
import { inputText, isInputPath } from './shell-stdin.js';
import { codeOf, reasonOf } from './shell-paths.js';

const WORKSPACE = '/workspace';
const SKIPPED = /^\/workspace\/\.(thebird|git)(\/|$)/;
const PACKAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const CANCELLED = 'cancelled';
const PIP_USAGE = 'usage: pip install <package>...\n       pip --version\n       pip --help';

export class UsageError extends Error {
  exitCode = 2;
}

let python = null;
const known = new Map();
const knownDirs = new Set();
let synced = 0;
const shells = new Map();
let nextRun = 0;

const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const SHARED = /^\/(workspace|tmp)\//;
const shared = (path) => SHARED.test(path) && !SKIPPED.test(path);
const isFile = (path) => fs.lstatSync(path, { throwIfNoEntry: false })?.isFile() === true;
const isDir = (path) => fs.lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

function spawn(bundle) {
  if (python) return python;
  const worker = new Worker(new URL('./python-worker.js', import.meta.url), { type: 'module' });
  worker.onerror = (event) => stop(new Error(event.message || 'python worker failed'));
  python = link(worker, { exec: runChild, fetch: fetchForPython });
  python.load(bundle).catch(() => {});
  return python;
}

async function bundleFor(signal) {
  try {
    return await pythonBundle({ signal });
  } catch (err) {
    if (signal?.aborted) throw new Error(CANCELLED);
    throw err;
  }
}

function stop(reason) {
  python?.close(reason);
  python = null;
  known.clear();
  knownDirs.clear();
  synced = 0;
}

const DEAD = /Pyodide already exited|Pyodide has suffered a fatal error/;

async function request(op, payload, signal, retried = false) {
  try {
    return await send(op, payload, signal);
  } catch (err) {
    if (!DEAD.test(String(err?.message))) throw err;
    stop(err);
    if (retried || !/already exited/.test(err.message)) throw err;
    return request(op, payload, signal, true);
  }
}

async function send(op, payload, signal) {
  if (signal?.aborted) throw new Error(CANCELLED);
  const bundle = await bundleFor(signal);
  if (signal?.aborted) throw new Error(CANCELLED);
  const target = spawn(bundle);
  const onAbort = () => stop(new Error(CANCELLED));
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await target.call(op, [payload]);
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

function outbound() {
  const full = synced === 0;
  const candidates = (full ? [...fs.listDirs(), ...fs.listFiles()] : fs.changedSince(synced)).filter(shared);
  const put = [];
  const drops = [];
  const dirs = [];
  for (const path of candidates) {
    if (isFile(path)) {
      const bytes = fs.readFileSync(path);
      if (!known.has(path) || !sameBytes(known.get(path), bytes)) put.push([path, bytes]);
      known.set(path, bytes);
    } else if (isDir(path)) {
      if (!knownDirs.has(path)) dirs.push(path);
      knownDirs.add(path);
    } else if (known.delete(path) || knownDirs.delete(path)) {
      drops.push(path);
    }
  }
  synced = fs.currentRevision();
  return { put, drops, dirs, keep: full ? candidates.filter((path) => known.has(path)) : null };
}

function inbound(writes, drops, dirs = []) {
  for (const path of dirs) {
    if (SKIPPED.test(path)) continue;
    fs.mkdirSync(path, { recursive: true });
    knownDirs.add(path);
  }
  for (const [path, bytes] of writes) {
    if (SKIPPED.test(path)) continue;
    fs.mkdirSync(parentOf(path), { recursive: true });
    fs.writeFileSync(path, bytes);
    known.set(path, bytes);
  }
  for (const path of [...drops].sort().reverse()) {
    if (SKIPPED.test(path)) continue;
    if (isDir(path)) {
      if (fs.readdirSync(path).length === 0) fs.rmdirSync(path);
      knownDirs.delete(path);
    } else {
      fs.rmSync(path, { force: true });
      known.delete(path);
    }
  }
}

const toBase64 = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};

const BODILESS = new Set(['GET', 'HEAD']);
const FRAMING = new Set(['transfer-encoding', 'content-length', 'connection']);

export async function fetchForPython({ url, method, headers, body }) {
  const sent = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  const init = { method, headers, ...(BODILESS.has(method.toUpperCase()) || sent.length === 0 ? {} : { body: sent }) };
  let response;
  try {
    response = (await fetchLocalServer(url, init)) ?? (await fetch(url, init));
  } catch (error) {
    if (error?.cause?.code === 'ECONNREFUSED') return { refused: true };
    throw error;
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const shown = [];
  response.headers.forEach((value, key) => {
    if (!FRAMING.has(key)) shown.push([key, value]);
  });
  shown.push(['content-length', String(bytes.length)], ['connection', 'close']);
  return { status: response.status, reason: response.statusText, headers: shown, body: toBase64(bytes) };
}

async function runChild({ run, line, cwd, stdin, env, writes, drops, dirs }) {
  const shell = shells.get(run);
  if (!shell) return { stdout: '', stderr: 'subprocess: this Python program has no shell to run commands in\n', exitCode: 127, put: [], drops: [], dirs: [] };
  inbound(writes, drops, dirs);
  const result = await shell.exec(line, { cwd, env: env ?? shell.env, stdin });
  const changed = outbound();
  return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode, put: changed.put, drops: changed.drops, dirs: changed.dirs };
}

async function runPython(payload, signal, shell) {
  const { put, drops, dirs, keep } = outbound();
  const run = ++nextRun;
  if (shell?.exec) shells.set(run, shell);
  let reply;
  try {
    reply = await request('run', { ...payload, put, drops, dirs, keep, run }, signal);
  } catch (err) {
    known.clear();
    knownDirs.clear();
    synced = 0;
    throw err;
  } finally {
    shells.delete(run);
  }
  inbound(reply.writes, reply.drops, reply.dirs);
  return reply;
}

function finish({ stdout, stderr, error }) {
  const output = `${stdout}${stderr}`.replace(/\n$/, '');
  if (error === null) return output;
  throw new Error([output, error].filter(Boolean).join('\n').replace(/https?:\/\//g, ''));
}

function exited({ stdout, stderr, status, error }) {
  if (error !== null) return finish({ stdout, stderr, error });
  return { stdout, stderr, exitCode: status };
}

const ERRNO = { EACCES: 13, ELOOP: 40, ENAMETOOLONG: 36, ENOENT: 2, ENOTDIR: 20 };

const unopened = (path, error) => {
  const code = codeOf(error);
  if (code === 'EISDIR') return { stdout: '', stderr: `python3: can't find '__main__' module in '${path}'\n`, exitCode: 1 };
  return { stdout: '', stderr: `python3: can't open file '${path}': [Errno ${ERRNO[code] ?? 5}] ${reasonOf(error)}\n`, exitCode: 2 };
};

const PYTHON_USAGE = 'usage: python3 [option] ... [-c cmd | -m mod | file | -] [arg] ...\n-c cmd : run the program text cmd\n-m mod : run library module as a script (-m pip runs the in-page pip)\nfile   : run the program in a file under /workspace or /tmp\n-V, --version : print the Python version and exit\n-h, --help : print this help and exit\nnot available in the page: -i\n- : run the program piped on stdin; sys.stdin and input() read piped input and see end of input otherwise\narg ...: arguments passed to the program in sys.argv[1:]';

export async function pythonBuiltin(argv, signal, stdin = () => '', cwd = WORKSPACE, shell = null) {
  const [first, ...rest] = argv;
  let input = stdin;
  let source;
  let filename;
  let args;
  if (first === '--version' || first === '-V') return `Python ${finish(await request('pythonVersion', {}, signal)).trim()}`;
  if (first === '-h' || first === '--help') return PYTHON_USAGE;
  if (first === '-c') {
    if (rest.length === 0) throw new UsageError('Argument expected for the -c option\n' + PYTHON_USAGE);
    [source, ...args] = rest;
    filename = '<string>';
    args = ['-c', ...args];
  } else if (first === '-m') {
    const [module, ...moduleArgs] = rest;
    if (!module) throw new UsageError('Argument expected for the -m option\n' + PYTHON_USAGE);
    if (module === 'pip') return pipBuiltin(moduleArgs, signal);
    source = `import runpy\nrunpy._run_module_as_main(${JSON.stringify(module)})\n`;
    filename = '<run_module>';
    args = ['-m', ...moduleArgs];
  } else if (first?.startsWith('-') && first !== '-') {
    throw new UsageError(`Unknown option: ${first}\n${PYTHON_USAGE}`);
  } else if (first === '-' || isInputPath(first)) {
    source = inputText(stdin());
    if (source === '') throw new UsageError(`python3: - reads the program from stdin, and nothing was piped in\n${PYTHON_USAGE}`);
    filename = '<stdin>';
    args = [first, ...rest];
    input = null;
  } else if (first) {
    filename = fs.pathFrom(cwd, first);
    try {
      source = fs.readFileSync(filename, 'utf8');
    } catch (error) {
      return unopened(filename, error);
    }
    args = [first, ...rest];
  } else {
    throw new UsageError(PYTHON_USAGE);
  }
  const piped = input === null ? '' : input();
  const reply = await runPython({ source, filename, argv: args, stdin: stdinBytes(piped), cwd, env: shell?.env ?? null }, signal, shell);
  const outcome = exited(reply);
  return typeof outcome === 'string' ? outcome : { ...outcome, internalStdinConsumed: input === null ? undefined : reply.stdinRead ? piped.length : 0 };
}

export async function pipBuiltin(argv, signal) {
  const [verb, ...names] = argv;
  if (verb === undefined) throw new UsageError(PIP_USAGE);
  if (verb === '--help' || verb === '-h' || verb === 'help') return PIP_USAGE;
  if (verb === '--version' || verb === '-V') return `pip ${finish(await request('version', {}, signal)).trim()} (micropip, in-page)`;
  if (verb !== 'install') throw new UsageError(`unknown command '${verb}'\n${PIP_USAGE}`);
  if (names.length === 0) throw new UsageError(`install needs at least one package name\n${PIP_USAGE}`);
  const bad = names.find((name) => !PACKAGE_NAME.test(name));
  if (bad) throw new UsageError(`${bad} is not a package name (version specifiers and URLs are not supported)`);
  return finish(await request('install', { names }, signal));
}
