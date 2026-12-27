import { answered, attach, post } from './bridge.js';
import { createFetch } from './net.js';
import { process } from './shims/process.js';

const runs = new Map();
const requests = new Map();
const activations = new Map();
let server;
let relayed = false;

const boot = ({ user, env: { OPENCODE_PAGE_RAW, ...env }, cwd, wasmUrl, directory, ...rest }) => {
  relayed = rest.relayed;
  process.user = user;
  process.directory = cwd;
  Object.assign(process.env, env);
  globalThis.fetch = createFetch(globalThis.fetch.bind(globalThis), { relayed });
  server = import('./app.js').then(async (app) => ({ app, ...(await app.createServer({ wasmUrl, directory, relayed, content: process.env.OPENCODE_CONFIG_CONTENT })) }));
  server.then(({ client }) => {
    watch(client).catch((error) => console.error('[opencode]', error));
    post({ type: 'ready' });
  }, (error) => post({ type: 'failed', message: error.message }));
};

const ENDED = new Set(['session.execution.succeeded', 'session.execution.failed', 'session.execution.interrupted']);

const watch = async (client) => {
  const running = new Set();
  const asking = new Set();
  let working = false;
  for await (const { type, data } of client.event.subscribe()) {
    if (type === 'session.execution.started') running.add(data.sessionID);
    else if (ENDED.has(type)) running.delete(data.sessionID);
    else if (type === 'permission.asked') asking.add(data.sessionID);
    else if (type === 'permission.replied') asking.delete(data.sessionID);
    else continue;
    const busy = [...running].some((id) => !asking.has(id));
    if (busy !== working) post({ type: 'working', working: (working = busy) });
  }
};

const activated = (ready, directory) => {
  if (!activations.has(directory)) activations.set(directory, ready(directory).catch((error) => {
    activations.delete(directory);
    throw error;
  }));
  return activations.get(directory);
};

const answer = async ({ hid, method, path, headers, body }) => {
  const stop = new AbortController();
  requests.set(hid, stop);
  try {
    const { fetch, ready } = await server;
    const url = new URL(path, 'http://opencode.local');
    const directory = url.searchParams.get('location[directory]');
    if (directory) await activated(ready, directory).catch((error) => console.warn('[opencode]', error));
    const response = await fetch(new Request(url, { method, headers, body, signal: stop.signal }));
    post({ type: 'http-head', hid, status: response.status, statusText: response.statusText, headers: [...response.headers] });
    const reader = response.body?.getReader();
    stop.signal.addEventListener('abort', () => reader?.cancel().catch(() => {}), { once: true });
    for (let next = await reader?.read(); next && !next.done; next = await reader.read()) {
      const chunk = next.value.slice();
      post({ type: 'http-data', hid, chunk }, [chunk.buffer]);
    }
    post({ type: 'http-end', hid });
  } catch (error) {
    post({ type: 'http-end', hid, error: String(error?.message ?? error) });
  } finally {
    requests.delete(hid);
  }
};

const run = async ({ rid, argv, env: { OPENCODE_PAGE_RAW, ...env }, cwd, tty, cols, raw }) => {
  const stop = new AbortController();
  let waiting;
  runs.set(rid, { stop, take: (chunk) => waiting?.(chunk) });
  const io = {
    argv,
    env,
    cwd,
    tty,
    cols,
    raw,
    relayed,
    signal: stop.signal,
    out: (text) => post({ type: 'out', rid, stream: 0, text }),
    err: (text) => post({ type: 'out', rid, stream: 1, text }),
    waiting: (on) => post({ type: 'waiting', rid, waiting: on }),
    read: () => new Promise((resolve) => {
      waiting = resolve;
      post({ type: 'pull', rid });
    }),
  };
  let code = 1;
  try {
    const { app, client, ready } = await server;
    Object.assign(process.env, env);
    code = await app.main(io, { client, ready });
  } catch (error) {
    console.error(error);
    io.err(`error: ${error.message}\n`);
  }
  runs.delete(rid);
  post({ type: 'exit', rid, code });
};

self.addEventListener('unhandledrejection', (event) => console.error('[opencode]', event.reason));
self.addEventListener('message', ({ data }) => {
  if (answered(data)) return;
  if (data.type === 'boot') boot(data);
  else if (data.type === 'run') run(data);
  else if (data.type === 'chunk') runs.get(data.rid)?.take(data.chunk);
  else if (data.type === 'abort') runs.get(data.rid)?.stop.abort();
  else if (data.type === 'activate') server.then(({ ready }) => activated(ready, data.directory)).catch((error) => console.warn('[opencode]', error));
  else if (data.type === 'http') answer(data);
  else if (data.type === 'http-abort') requests.get(data.hid)?.abort();
});
attach(self);
