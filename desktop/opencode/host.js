import { keepAwake } from '../rest.js';
import { PORT, serveHttp } from './http.js';
import { createFiles, createProcesses } from './machine.js';

const RELEVANT = /^(HOME|PATH|SHELL|USER|LANG|TMPDIR|XDG_\w+|OPENCODE_\w+|(AWS|GOOGLE|AZURE|CLOUDFLARE)_\w+|\w*(KEY|TOKEN|SECRET|URL|ENDPOINT|REGION|PROJECT|LOCATION)\w*)$/;
const ENDED = { code: 'EIO', errno: 5 };
const encoder = new TextEncoder();
const servers = new Map();
const doors = new Map();
let last = 0;

const assets = async () => {
  const base = new URL(`${import.meta.env.BASE_URL}opt/`, location.href);
  const list = await (await fetch(new URL('index.json', base), { cache: 'no-cache' })).json();
  const url = (path) => {
    const found = list.find(([each]) => each === path);
    if (!found) throw new Error(`this site was built without ${path}`);
    return new URL(found[3], base).href;
  };
  return { packed: url('opencode/worker.gzip'), wasm: url('opencode/sqlite3.wasm') };
};

const unzipped = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'content-type': 'text/javascript' } }).blob());
};

const firstLine = async (reader) => {
  let text = '';
  while (!text.includes('\n')) {
    const { done, value } = await reader.read();
    if (done) break;
    text += new TextDecoder().decode(value);
  }
  return text.split('\n')[0];
};

const boot = (vm, call, user, key, relayed) => {
  const runs = new Map();
  const replies = new Map();
  const attached = new Map();
  let prompting;
  let worker;
  let files;
  let processes;
  let held;

  const post = (message, transfer) => worker.postMessage(message, transfer);
  const request = (op, args, body) => files.request(op, args, body).catch((error) => ({ error: { ...ENDED, message: error.message }, body: new Uint8Array() }));

  const deliver = (shared) => {
    const state = new Int32Array(shared, 0, 2);
    const fits = held.length <= shared.byteLength - 8;
    if (fits) new Uint8Array(shared, 8).set(held);
    Atomics.store(state, 1, held.length);
    Atomics.store(state, 0, fits ? 1 : 2);
    Atomics.notify(state, 0);
    if (fits) held = undefined;
  };

  const sync = async ({ shared, op, args, body }) => {
    const { result, error, body: bytes } = await request(op, args, body);
    const head = encoder.encode(JSON.stringify({ result, error }));
    held = new Uint8Array(4 + head.length + bytes.length);
    new DataView(held.buffer).setUint32(0, head.length, true);
    held.set(head, 4);
    held.set(bytes, 4 + head.length);
    deliver(shared);
  };

  const answered = ({ type, hid, status, statusText, headers, chunk, error }) => {
    const reply = replies.get(hid);
    if (!reply) return;
    if (type === 'http-head') reply.resolve(new Response([101, 204, 205, 304].includes(status) ? null : reply.body, { status, statusText, headers }));
    else if (type === 'http-data') reply.controller.enqueue(chunk);
    else {
      replies.delete(hid);
      if (error) {
        reply.reject(new Error(error));
        reply.controller.error(new Error(error));
      } else reply.controller.close();
    }
  };

  const fetch = async ({ method, path, headers, body }, signal) => {
    await ready;
    return new Promise((resolve, reject) => {
      const hid = ++last;
      const reply = { resolve, reject };
      const drop = () => {
        if (!replies.delete(hid)) return;
        post({ type: 'http-abort', hid });
        reject(new Error('the client left'));
      };
      reply.body = new ReadableStream({ start: (controller) => (reply.controller = controller), cancel: drop });
      replies.set(hid, reply);
      signal.addEventListener('abort', drop, { once: true });
      post({ type: 'http', hid, method, path, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body });
    });
  };

  const stop = (message) => {
    if (servers.get(call.uid) === server) servers.delete(call.uid);
    for (const [door, leave] of attached) {
      doors.delete(door);
      leave();
    }
    prompting?.();
    for (const reply of replies.values()) {
      const error = new Error(message ?? 'opencode stopped');
      reply.reject(error);
      reply.controller.error(error);
    }
    replies.clear();
    worker?.terminate();
    processes?.stop();
    files?.stop();
    for (const run of runs.values()) run.end(1, message);
  };

  const launch = (script, packed, wasm) => new Promise((resolve, reject) => {
    worker = new Worker(script, { type: 'module', name: packed });
    files = createFiles(vm, user);
    processes = createProcesses(vm, post);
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
        const reply = await request(data.op, data.args, data.body);
        post({ type: 'fs-reply', id: data.id, ...reply }, [reply.body.buffer]);
      } else if (type === 'fs-sync') await sync(data);
      else if (type === 'fs-held') deliver(data.shared);
      else if (type === 'out') runs.get(rid)?.write(data.stream, data.text);
      else if (type === 'pull') runs.get(rid)?.pull();
      else if (type === 'waiting') runs.get(rid)?.waiting(data.waiting);
      else if (type === 'exit') runs.get(rid)?.end(data.code);
      else if (type.startsWith('http-')) answered(data);
      else if (type === 'working') {
        prompting?.();
        prompting = data.working ? keepAwake(vm) : undefined;
      } else processes[type](data);
    };
    post({ type: 'boot', user: { uid: call.uid, gid: call.gid, name: user }, env: call.env, cwd: call.cwd, wasmUrl: wasm, directory: `/thebird-opencode/${globalThis.THEBIRD_SANDBOX ?? 'default'}/${call.uid}`, relayed });
  });
  const ready = assets().then(async ({ packed, wasm }) => launch(await unzipped(packed), packed, wasm));
  ready.catch(() => stop());

  const run = async (invocation) => {
    const rid = ++last;
    const writers = [invocation.stdout.getWriter(), invocation.stderr.getWriter()];
    let written = Promise.resolve();
    let reader;
    let settle;
    const ended = new Promise((resolve) => (settle = resolve));
    const abort = () => post({ type: 'abort', rid });
    let release = keepAwake(vm);
    runs.set(rid, {
      waiting: (waiting) => {
        release();
        if (!waiting) release = keepAwake(vm);
      },
      write: (stream, text) => {
        written = writers[stream].write(encoder.encode(text)).catch(() => {});
      },
      pull: async () => {
        reader ??= invocation.stdin.getReader();
        const { value, done } = await reader.read().catch(() => ({ done: true }));
        if (runs.has(rid)) post({ type: 'chunk', rid, chunk: done ? null : value });
      },
      end: (code, message) => {
        runs.delete(rid);
        release();
        if (message) written = writers[1].write(encoder.encode(`opencode: ${message}\n`)).catch(() => {});
        invocation.signal.removeEventListener('abort', abort);
        written.then(() => {
          reader?.releaseLock();
          for (const writer of writers) writer.releaseLock();
          settle(code);
        });
      },
    });
    try {
      await ready;
    } catch (error) {
      runs.get(rid)?.end(1, error.message);
      return ended;
    }
    invocation.signal.addEventListener('abort', abort, { once: true });
    if (invocation.signal.aborted) abort();
    post({ type: 'run', rid, argv: invocation.args, env: invocation.env, cwd: invocation.cwd, tty: invocation.isTTY, cols: invocation.cols || 80, raw: invocation.env.OPENCODE_PAGE_RAW === '1' });
    return ended;
  };

  const attach = async (invocation) => {
    const writers = [invocation.stdout.getWriter(), invocation.stderr.getWriter()];
    const stdin = invocation.stdin.getReader();
    const leave = () => stdin.cancel().catch(() => {});
    invocation.signal.addEventListener('abort', leave, { once: true });
    let door;
    try {
      const password = await firstLine(stdin);
      door = `Basic ${btoa(`opencode:${password}`)}`;
      attached.set(door, leave);
      doors.set(door, server);
      await ready;
      post({ type: 'activate', directory: invocation.cwd });
      await writers[0].write(encoder.encode(`${PORT}\n`));
      for (let next = await stdin.read(); !next.done; next = await stdin.read());
      return 0;
    } catch (error) {
      await writers[1].write(encoder.encode(`opencode: ${error.message}\n`)).catch(() => {});
      return 1;
    } finally {
      attached.delete(door);
      doors.delete(door);
      invocation.signal.removeEventListener('abort', leave);
      stdin.releaseLock();
      for (const writer of writers) writer.releaseLock();
    }
  };

  const server = { key, run, attach, fetch, stop, busy: () => runs.size > 0 || attached.size > 0 || replies.size > 0 };
  return server;
};

const serverFor = (vm, call, relayed) => {
  const user = call.uid === 0 ? 'root' : call.uid === 1000 ? 'user' : call.env.USER;
  const key = JSON.stringify(Object.keys(call.env).filter((name) => RELEVANT.test(name)).sort().map((name) => [name, call.env[name]]));
  let server = servers.get(call.uid);
  if (server && server.key !== key && !server.busy()) {
    server.stop();
    server = undefined;
  }
  if (!server) {
    server = boot(vm, call, user, key, relayed);
    servers.set(call.uid, server);
  }
  return server;
};

export const run = (vm, call, { relayed }) => {
  const server = serverFor(vm, call, relayed);
  return call.args[0] === '__attach' ? server.attach(call) : server.run(call);
};

export const connected = (connection) => serveHttp(connection, async (request, signal) => {
  const server = doors.get(request.header('authorization'));
  return server ? server.fetch(request, signal) : new Response(null, { status: 401, headers: { 'www-authenticate': 'Basic realm="opencode"' } });
});
