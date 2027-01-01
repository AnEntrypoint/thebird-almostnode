import { posix } from 'gm-lib';
import { flushFs, mkdirSync, peersApplied, statSync, writeFileSync } from '../shims/fs.js';
import { sandboxId } from '../shims/sandbox.js';
import { createSharing } from './shared.js';
import { page } from '../page-link.js';
import { desktopOffered } from '../freefall.js';
import { SHELL_NOTE_PATH, shellNote } from '../shell-notes.js';
import { LIVE_VARIABLE } from '../shell-live.js';
import { createFiles } from './files.js';
import { createProcesses, RIPGREP } from './processes.js';
import { asset, unpacked } from './assets.js';
import { relayBirdman } from './birdman-relay.js';
import { openScreen, screened } from './screen.js';
import { OPENCODE_SETTINGS_FILE, PROVIDERS } from '../providers.js';
import { claimTty } from '../tty.js';

const RELEVANT = /^(HOME|PATH|SHELL|USER|LANG|TMPDIR|XDG_\w+|OPENCODE_\w+|(AWS|GOOGLE|AZURE|CLOUDFLARE)_\w+|\w*(KEY|TOKEN|SECRET|URL|ENDPOINT|REGION|PROJECT|LOCATION)\w*)$/;
const USER = { uid: 1000, gid: 1000, name: 'user' };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const PREFERRED = PROVIDERS.map(({ id, model }) => ({ providerID: id, modelID: model }));
const running = { server: null };
let configured = {};
export const configureOpencode = (config) => {
  configured = config ?? {};
};
let offered;
let shell;
let sharing;

export const provideShell = (engine) => {
  shell = engine;
};

const runTool = async (line, { cwd, env = {}, stdin, signal }) => {
  const { THEBIRD_TERMINAL, [LIVE_VARIABLE]: live, ...own } = env;
  const engine = shell.fork({ cwd, env: own });
  await engine.ready();
  try {
    return await engine.exec(line, { stdin, signal });
  } finally {
    await flushFs();
  }
};

const shared = () => (sharing ??= createSharing({ name: `thebird-opencode:${sandboxId()}`, local: serverFor, settled: peersApplied }));

const serveFiles = (post) => {
  const files = createFiles();
  let held;

  const deliver = (shared) => {
    const state = new Int32Array(shared, 0, 2);
    const fits = held.length <= shared.byteLength - 8;
    if (fits) new Uint8Array(shared, 8).set(held);
    Atomics.store(state, 1, held.length);
    Atomics.store(state, 0, fits ? 1 : 2);
    Atomics.notify(state, 0);
    if (fits) held = undefined;
  };

  const packed = async (op, args, body) => {
    const { result, error, body: bytes } = await files(op, args, body);
    const head = encoder.encode(JSON.stringify({ result, error }));
    const reply = new Uint8Array(4 + head.length + bytes.length);
    new DataView(reply.buffer).setUint32(0, head.length, true);
    reply.set(head, 4);
    reply.set(bytes, 4 + head.length);
    return reply;
  };

  const sync = async ({ shared, op, args, body }) => {
    held = await packed(op, args, body);
    deliver(shared);
  };

  const instance = crypto.randomUUID();
  const requests = typeof SharedArrayBuffer === 'function' ? null : new BroadcastChannel(`thebird-opencode-fs:${instance}`);
  if (requests) {
    requests.onmessage = async ({ data: { id, call } }) => {
      if (!call) return;
      const length = new DataView(call.buffer, call.byteOffset).getUint32(0, true);
      const { op, args } = JSON.parse(decoder.decode(call.subarray(4, 4 + length)));
      requests.postMessage({ id, reply: await packed(op, args, call.subarray(4 + length)) });
    };
  }

  return {
    syncUrl: requests && new URL(`../__thebird/opencode-fs/${instance}`, self.location.href).href,
    close: () => requests?.close(),
    take: async (data) => {
      if (data.type === 'fs') {
        const reply = await files(data.op, data.args, data.body);
        post({ type: 'fs-reply', id: data.id, ...reply });
      } else if (data.type === 'fs-sync') await sync(data);
      else if (data.type === 'fs-held') deliver(data.shared);
      else return false;
      return true;
    },
  };
};

const boot = (key, { env, cwd }) => {
  const runs = new Map();
  const screens = new Map();
  let worker;
  let relayed;
  let next = 0;
  let failure;

  const post = (message, transfer) => worker.postMessage(message, transfer);
  const processes = createProcesses(() => runTool, post);
  const files = serveFiles(post);

  const stop = (message) => {
    failure = message;
    if (running.server === server) running.server = null;
    relayed?.();
    worker?.terminate();
    files.close();
    processes.stop();
    for (const run of runs.values()) run.end(1, message);
    for (const fail of screens.values()) fail(message);
    page.post.working('opencode', false);
  };

  const ready = unpacked(asset('worker.gzip')).then((script) => new Promise((resolve, reject) => {
    worker = new Worker(script, { type: 'module', name: asset('worker.gzip') });
    relayed = relayBirdman(worker);
    worker.onerror = (event) => {
      const message = event.message || 'the opencode worker could not be loaded';
      reject(new Error(message));
      stop(message);
    };
    worker.onmessage = async ({ data }) => {
      const { type, rid } = data;
      if (await files.take(data)) return;
      if (type === 'ready') resolve(URL.revokeObjectURL(script));
      else if (type === 'failed') {
        reject(new Error(data.message));
        stop(data.message);
      } else if (type === 'out') runs.get(rid)?.write(data.stream, data.text);
      else if (type === 'pull') runs.get(rid)?.pull();
      else if (type === 'exit') runs.get(rid)?.end(data.code);
      else if (type === 'working') page.post.working('opencode', data.on);
      else processes[type]?.(data);
    };
    post({ type: 'boot', user: USER, env, cwd, wasmUrl: asset('sqlite3.wasm'), directory: `/thebird-opencode/${sandboxId()}`, syncUrl: files.syncUrl, settingsFile: OPENCODE_SETTINGS_FILE, preferred: PREFERRED });
  }));
  ready.catch((error) => stop(error.message));

  const run = async (invocation) => {
    const rid = ++next;
    let settle;
    const ended = new Promise((resolve) => (settle = resolve));
    const abort = () => post({ type: 'abort', rid });
    runs.set(rid, {
      write: invocation.write,
      pull: async () => {
        const chunk = await invocation.read();
        if (runs.has(rid)) post({ type: 'chunk', rid, chunk });
      },
      end: (code, message) => {
        runs.delete(rid);
        if (message) invocation.write(1, `opencode: ${message}\n`);
        invocation.signal?.removeEventListener('abort', abort);
        settle(code);
      },
    });
    try {
      await ready;
    } catch (error) {
      runs.get(rid)?.end(1, failure ?? error.message);
      return ended;
    }
    invocation.signal?.addEventListener('abort', abort, { once: true });
    if (invocation.signal?.aborted) abort();
    post({ type: 'run', rid, argv: invocation.argv, env: invocation.env, cwd: invocation.cwd, tty: invocation.tty, cols: invocation.cols, raw: invocation.raw });
    return ended;
  };

  const connect = (port, cwd, fail) => {
    const sid = (next += 1);
    screens.set(sid, fail);
    ready.then(() => screens.has(sid) && post({ type: 'serve', sid, cwd, port }, [port]), (error) => fail(failure ?? error.message));
    return () => {
      if (screens.delete(sid) && !failure) post({ type: 'unserve', sid });
    };
  };

  const server = { key, run, connect, busy: () => runs.size > 0 || screens.size > 0 };
  server.stop = () => stop('opencode restarted');
  return server;
};

const serverFor = (invocation) => {
  const names = Object.keys(invocation.env).filter((name) => RELEVANT.test(name)).sort();
  const fingerprint = (chosen) => JSON.stringify([configured, ...chosen.map((name) => [name, invocation.env[name]])]);
  const key = fingerprint(names);
  const settings = fingerprint(names.filter((name) => name !== 'PATH'));
  if (running.server && running.server.key !== key) {
    if (!running.server.busy()) running.server.stop();
    else if (running.server.settings !== settings) invocation.write?.(1, 'opencode: it is already running with other settings, which apply here too until it is closed everywhere\n');
  }
  running.server ??= Object.assign(boot(key, invocation), { settings });
  return running.server;
};

const interactive = (argv, stdin, env) => {
  const words = argv.filter((word) => !word.startsWith('-'));
  if (argv.includes('--help') || argv.includes('-h') || argv.includes('--version')) return false;
  if (stdin || env.THEBIRD_TERMINAL !== '1') return false;
  return words.length === 0 || words[0] === 'chat' || (words[0] === 'auth' && words[1] === 'login');
};

const keyboard = () => {
  const queued = [];
  let waiting;
  return {
    type(text) {
      const bytes = encoder.encode(text);
      if (!waiting) return queued.push(bytes);
      waiting(bytes);
      waiting = null;
    },
    read: () => new Promise((resolve) => {
      if (queued.length) return resolve(queued.shift());
      waiting = resolve;
    }),
  };
};

const prepared = async (env) => {
  mkdirSync('/tmp', { recursive: true });
  mkdirSync('/opt/thebird', { recursive: true });
  writeFileSync(RIPGREP, '');
  writeFileSync(OPENCODE_SETTINGS_FILE, `${JSON.stringify(configured, null, 2)}\n`);
  offered ??= desktopOffered();
  writeFileSync(SHELL_NOTE_PATH, shellNote(await offered));
  await flushFs();
  return { ...env, HOME: env.HOME ?? '/workspace', TERM: env.TERM ?? 'xterm-256color', OPENCODE_RIPGREP_PATH: RIPGREP };
};

export const serveOpencode = async (port, { cwd, env, fail }) => {
  const invocation = { argv: [], cwd, env: await prepared(env), tty: {}, cols: 80, raw: false, write: (stream, text) => console.warn(text) };
  return (await shared().link()).connect(port, invocation, fail);
};

export const runOpencode = async (argv, { cwd, env: { [LIVE_VARIABLE]: live, ...env }, stdin, signal, exec }) => {
  const opencodeEnv = await prepared(env);
  const screen = screened(argv, stdin, env);
  const directory = screen && posix.resolve(cwd, screen.directory ?? '.');
  if (screen && statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    const shown = { argv: screen.words, cwd: directory, env: opencodeEnv, exec, signal, output: (text) => page.post.output(text) };
    let release;
    try {
      const link = await shared().link();
      const channel = new MessageChannel();
      const listen = (handlers) => {
        release = claimTty(handlers);
      };
      const opened = openScreen({ ...shown, listen }, { user: USER, port: channel.port2, serveFiles, createProcesses });
      const disconnect = link.connect(channel.port1, shown, opened.fail);
      return { stdout: '', ...(await opened.ended.finally(disconnect)) };
    } finally {
      release?.();
    }
  }
  const terminal = interactive(argv, stdin, env);
  const collected = ['', ''];
  const streamed = env.THEBIRD_TERMINAL === '1' ? { all: [0, 1], out: [0] }[live] ?? [] : [];
  const keys = terminal ? keyboard() : null;
  let piped = stdin ? encoder.encode(stdin) : null;
  const invocation = {
    argv,
    cwd,
    env: opencodeEnv,
    exec,
    signal,
    tty: { stdin: terminal, stdout: terminal || streamed.length === 2 },
    cols: Number(env.COLUMNS) || 80,
    raw: terminal,
    write: (stream, text) => {
      if (terminal || streamed.includes(stream)) page.post.output(text);
      else collected[stream] += text;
    },
    read: async () => {
      if (keys) return keys.read();
      const chunk = piped;
      piped = null;
      return chunk;
    },
  };
  const release = terminal ? claimTty(keys) : null;
  try {
    const exitCode = await (await shared().link()).run(invocation);
    return { stdout: collected[0], stderr: collected[1], exitCode };
  } finally {
    release?.();
  }
};
