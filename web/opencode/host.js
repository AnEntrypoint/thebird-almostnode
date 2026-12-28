import { flushFs, mkdirSync, writeFileSync } from '../shims/fs.js';
import { sandboxId } from '../shims/sandbox.js';
import { page } from '../page-link.js';
import { createFiles } from './files.js';
import { createProcesses, RIPGREP } from './processes.js';

const RELEVANT = /^(HOME|PATH|SHELL|USER|LANG|TMPDIR|XDG_\w+|OPENCODE_\w+|(AWS|GOOGLE|AZURE|CLOUDFLARE)_\w+|\w*(KEY|TOKEN|SECRET|URL|ENDPOINT|REGION|PROJECT|LOCATION)\w*)$/;
const USER = { uid: 1000, gid: 1000, name: 'user' };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const running = { server: null, typed: null };

const asset = (name) => new URL(`vendor/opencode/${name}`, self.location.href).href;

const unpacked = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`this site was built without opencode (${url} answered ${response.status})`);
  return URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'content-type': 'text/javascript' } }).blob());
};

const boot = (key, { env, cwd }) => {
  const runs = new Map();
  const files = createFiles();
  let worker;
  let exec;
  let held;
  let next = 0;
  let failure;

  const post = (message, transfer) => worker.postMessage(message, transfer);
  const processes = createProcesses(() => exec, post);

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

  const stop = (message) => {
    failure = message;
    if (running.server === server) running.server = null;
    worker?.terminate();
    requests?.close();
    processes.stop();
    for (const run of runs.values()) run.end(1, message);
  };

  const ready = unpacked(asset('worker.gzip')).then((script) => new Promise((resolve, reject) => {
    worker = new Worker(script, { type: 'module', name: asset('worker.gzip') });
    worker.onerror = (event) => {
      const message = event.message || 'the opencode worker could not be loaded';
      reject(new Error(message));
      stop(message);
    };
    worker.onmessage = async ({ data }) => {
      const { type, rid } = data;
      if (type === 'ready') resolve(URL.revokeObjectURL(script));
      else if (type === 'failed') {
        reject(new Error(data.message));
        stop(data.message);
      } else if (type === 'fs') {
        const reply = await files(data.op, data.args, data.body);
        post({ type: 'fs-reply', id: data.id, ...reply });
      } else if (type === 'fs-sync') await sync(data);
      else if (type === 'fs-held') deliver(data.shared);
      else if (type === 'out') runs.get(rid)?.write(data.stream, data.text);
      else if (type === 'pull') runs.get(rid)?.pull();
      else if (type === 'exit') runs.get(rid)?.end(data.code);
      else processes[type]?.(data);
    };
    post({ type: 'boot', user: USER, env, cwd, wasmUrl: asset('sqlite3.wasm'), directory: `/thebird-opencode/${sandboxId()}`, syncUrl: requests && new URL(`../__thebird/opencode-fs/${instance}`, self.location.href).href });
  }));
  ready.catch((error) => stop(error.message));

  const run = async (invocation) => {
    const rid = ++next;
    exec = invocation.exec;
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

  const server = { key, run, busy: () => runs.size > 0 };
  server.stop = () => stop('opencode restarted');
  return server;
};

const serverFor = (invocation) => {
  const key = JSON.stringify(Object.keys(invocation.env).filter((name) => RELEVANT.test(name)).sort().map((name) => [name, invocation.env[name]]));
  if (running.server && running.server.key !== key && !running.server.busy()) running.server.stop();
  running.server ??= boot(key, invocation);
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

export const type = (text) => running.typed?.type(text);

export const runOpencode = async (argv, { cwd, env, stdin, signal, exec }) => {
  mkdirSync('/tmp', { recursive: true });
  mkdirSync('/opt/thebird', { recursive: true });
  writeFileSync(RIPGREP, '');
  await flushFs();
  const terminal = interactive(argv, stdin, env);
  const collected = ['', ''];
  const keys = terminal ? keyboard() : null;
  let piped = stdin ? encoder.encode(stdin) : null;
  const invocation = {
    argv,
    cwd,
    env: { ...env, HOME: env.HOME ?? '/workspace', TERM: env.TERM ?? 'xterm-256color', OPENCODE_RIPGREP_PATH: RIPGREP },
    exec,
    signal,
    tty: { stdin: terminal, stdout: terminal },
    cols: Number(env.COLUMNS) || 80,
    raw: terminal,
    write: (stream, text) => {
      if (terminal) page.post.output(text);
      else collected[stream] += text;
    },
    read: async () => {
      if (keys) return keys.read();
      const chunk = piped;
      piped = null;
      return chunk;
    },
  };
  if (terminal) {
    running.typed = keys;
    page.post.raw(true);
  }
  try {
    const exitCode = await serverFor(invocation).run(invocation);
    return { stdout: collected[0], stderr: collected[1], exitCode };
  } finally {
    if (terminal) {
      running.typed = null;
      page.post.raw(false);
    }
  }
};
