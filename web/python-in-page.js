import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { pythonBundle } from './python-bundle.js';
import { link } from './rpc.js';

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
let synced = 0;

const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const inWorkspace = (path) => path.startsWith(`${WORKSPACE}/`) && !SKIPPED.test(path);
const isFile = (path) => fs.lstatSync(path, { throwIfNoEntry: false })?.isFile() === true;

function spawn(bundle) {
  if (python) return python;
  const worker = new Worker(new URL('./python-worker.js', import.meta.url), { type: 'module' });
  worker.onerror = (event) => stop(new Error(event.message || 'python worker failed'));
  python = link(worker);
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
  synced = 0;
}

async function request(op, payload, signal) {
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
  const candidates = (full ? fs.listFiles() : fs.changedSince(synced)).filter(inWorkspace);
  const put = [];
  const drops = [];
  for (const path of candidates) {
    if (isFile(path)) {
      const bytes = fs.readFileSync(path);
      if (!known.has(path) || !sameBytes(known.get(path), bytes)) put.push([path, bytes]);
      known.set(path, bytes);
    } else if (known.delete(path)) {
      drops.push(path);
    }
  }
  synced = fs.currentRevision();
  return { put, drops, keep: full ? candidates : null };
}

function inbound(writes, drops) {
  for (const [path, bytes] of writes) {
    if (SKIPPED.test(path)) continue;
    fs.mkdirSync(parentOf(path), { recursive: true });
    fs.writeFileSync(path, bytes);
    known.set(path, bytes);
  }
  for (const path of drops) {
    if (SKIPPED.test(path)) continue;
    fs.rmSync(path, { force: true });
    known.delete(path);
  }
}

async function runPython(payload, signal) {
  const { put, drops, keep } = outbound();
  let reply;
  try {
    reply = await request('run', { ...payload, put, drops, keep }, signal);
  } catch (err) {
    known.clear();
    synced = 0;
    throw err;
  }
  inbound(reply.writes, reply.drops);
  return reply;
}

function finish({ output, error }) {
  if (error === null) return output;
  throw new Error([output, error].filter(Boolean).join('\n').replace(/https?:\/\//g, ''));
}

const PYTHON_USAGE = 'usage: python3 [option] ... [-c cmd | file]\n-c cmd : run the program text cmd\nfile   : run the program in a file under /workspace\n-V, --version : print the Python version and exit\n-h, --help : print this help and exit\nnot available in the page: -m, -i, arguments after the file\n- : run the program piped on stdin; sys.stdin and input() read piped input and see end of input otherwise';

export async function pythonBuiltin(argv, signal, stdin = '', cwd = WORKSPACE) {
  const [first, ...rest] = argv;
  let source;
  let filename;
  if (first === '--version' || first === '-V') return `Python ${finish(await request('pythonVersion', {}, signal)).trim()}`;
  if (first === '-h' || first === '--help') return PYTHON_USAGE;
  if (first === '-c') {
    if (rest.length === 0) throw new UsageError('Argument expected for the -c option\n' + PYTHON_USAGE);
    source = rest.join(' ');
    filename = '<string>';
  } else if (first?.startsWith('-') && first !== '-') {
    throw new UsageError(`${first === '-m' ? 'python3: -m is not available in the page' : `Unknown option: ${first}`}\n${PYTHON_USAGE}`);
  } else if (first === '-') {
    if (stdin === '') throw new UsageError(`python3: - reads the program from stdin, and nothing was piped in\n${PYTHON_USAGE}`);
    source = stdin;
    filename = '<stdin>';
    stdin = '';
  } else if (first) {
    filename = posix.resolve(cwd, first);
    source = fs.readFileSync(filename, 'utf8');
  } else {
    throw new UsageError(PYTHON_USAGE);
  }
  return finish(await runPython({ source, filename, stdin, cwd }, signal));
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
