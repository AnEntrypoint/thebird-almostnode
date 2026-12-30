import { cachedAssets, unpacked } from '../assets.js';
import { answered, attach, post, syncOverRequests } from '../worker/bridge.js';
import { createFetch } from '../worker/net.js';
import { attach as attachNative } from './ffi.js';
import { remoteFetch, ORIGIN } from './remote-fetch.js';
import { openTty } from './tty.js';
import { wasiImports } from './wasi.js';

let tty;

const loadOpenTui = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const module = await WebAssembly.compile(bytes);
  const table = new WebAssembly.Table({ element: 'anyfunc', initial: 8192 });
  let instance;
  const imports = wasiImports(module, () => instance.exports.memory);
  (imports.env ??= {}).__indirect_function_table = table;
  instance = await WebAssembly.instantiate(module, imports);
  instance.exports._initialize();
  attachNative(instance, table);
};

const HIGHLIGHTER_LOAD_MS = 5000;
let highlighterLoaded = Promise.resolve();
let leaving;

const leaveChildWorkersToDieWithThisOne = () => {
  const Child = globalThis.Worker;
  if (!Child) return;
  globalThis.Worker = class extends Child {
    constructor(url, options) {
      super(url, options);
      highlighterLoaded = new Promise((resolve) => {
        this.addEventListener('message', ({ data }) => data?.type === 'INIT_RESPONSE' && resolve());
        this.addEventListener('error', resolve);
      });
    }
    terminate() {}
  };
};

const leave = (result) => {
  leaving ??= Promise.race([highlighterLoaded, new Promise((resolve) => setTimeout(resolve, HIGHLIGHTER_LOAD_MS))]).then(() => {
    post({ type: 'exit', ...result });
    self.close();
  });
};

const boot = async ({ user, env, cwd, syncUrl, wasmUrl, port, cols, rows, words }) => {
  if (syncUrl) syncOverRequests(syncUrl);
  process.user = user;
  process.directory = cwd;
  Object.assign(process.env, env, { OTUI_USE_CONSOLE: 'false' });
  process.exit = (code) => {
    leave({ code: code ?? 0 });
    throw new Error('opencode has closed');
  };
  const fetchAssets = cachedAssets(globalThis.fetch.bind(globalThis));
  globalThis.fetch = remoteFetch(port, createFetch(fetchAssets));
  tty = openTty({ cols, rows, output: (data) => post({ type: 'out', data }) });
  process.env.OTUI_TREE_SITTER_WORKER_PATH = await unpacked(new URL('parser.gzip', self.name).href, fetchAssets);
  leaveChildWorkersToDieWithThisOne();
  await loadOpenTui(wasmUrl);
  const app = await import('./app.js');
  await app.open({ words, url: ORIGIN, environment: env });
};

self.addEventListener('unhandledrejection', (event) => console.error('[opencode-tui]', event.reason));
self.addEventListener('message', ({ data }) => {
  if (answered(data)) return;
  if (data.type === 'boot') {
    boot(data).then(
      () => leave({ code: 0 }),
      (error) => {
        console.error('[opencode-tui]', error);
        leave({ code: 1, message: error.message });
      },
    );
  } else if (data.type === 'keys') tty?.type(data.data);
  else if (data.type === 'resize') tty?.resize(data.cols, data.rows);
});
attach(self);
