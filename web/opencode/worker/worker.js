import { cachedAssets } from '../assets.js';
import { serveFetch } from '../tui/serve.js';
import { answered, attach, post, syncOverRequests } from './bridge.js';
import { createFetch } from './net.js';
import { process } from './shims/process.js';

const runs = new Map();
const screens = new Map();
let server;

const boot = ({ user, env: { OPENCODE_PAGE_RAW, ...env }, cwd, wasmUrl, directory, syncUrl, settingsFile, preferred }) => {
  if (syncUrl) syncOverRequests(syncUrl);
  process.user = user;
  process.directory = cwd;
  Object.assign(process.env, env);
  globalThis.fetch = createFetch(cachedAssets(globalThis.fetch.bind(globalThis)));
  server = import('./app.js').then(async (app) => ({ app, ...(await app.createServer({ wasmUrl, directory, content: process.env.OPENCODE_CONFIG_CONTENT, settingsFile, preferred })) }));
  server.then(() => post({ type: 'ready' }), (error) => post({ type: 'failed', message: error.message }));
  server.then(({ client }) => reportWorking(client)).catch((error) => console.warn('[opencode] running sessions are not reported:', error));
};

const reportWorking = async (client) => {
  const running = new Set();
  let reported = false;
  for await (const { type, data } of client.event.subscribe({})) {
    if (!type.startsWith('session.execution.')) continue;
    if (type === 'session.execution.started') running.add(data.sessionID);
    else running.delete(data.sessionID);
    if (reported === running.size > 0) continue;
    reported = running.size > 0;
    post({ type: 'working', on: reported });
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
    signal: stop.signal,
    out: (text) => post({ type: 'out', rid, stream: 0, text }),
    err: (text) => post({ type: 'out', rid, stream: 1, text }),
    waiting: () => {},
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
  else if (data.type === 'serve') screens.set(data.sid, server.then(async ({ fetch, ready }) => {
    await ready(data.cwd);
    return serveFetch(data.port, fetch);
  }));
  else if (data.type === 'unserve') {
    screens.get(data.sid)?.then((close) => close(), (error) => console.error('[opencode]', error));
    screens.delete(data.sid);
  }
  else if (data.type === 'chunk') runs.get(data.rid)?.take(data.chunk);
  else if (data.type === 'abort') runs.get(data.rid)?.stop.abort();
});
attach(self);
