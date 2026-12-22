import { Decompress } from 'fzstd';

const root = registration.scope;
const TYPES = { css: 'text/css', html: 'text/html; charset=utf-8', ico: 'image/x-icon', js: 'text/javascript', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };
const ISOLATED = { 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
const progress = new BroadcastChannel('craft');
const downloads = new Map();
const updating = new Set();

const at = (path) => new URL(path, root).href;
const store = () => caches.open('craft');
const read = async (path) => (await (await store()).match(at(path)))?.json();
const write = async (path, value) => (await store()).put(at(path), Response.json(value));
const held = async ([name]) => (await store()).match(at(`store/${name}`));

const answer = async (path, options) => {
  const response = await fetch(at(path), options);
  if (!response.ok) throw new Error(`${response.url} answered ${response.status}`);
  return response;
};
const latest = async (app) => (await (await answer('index.json', { cache: 'no-cache' })).json())[app];

const unpackedAs = (path, body) => new Response(body, { headers: { ...ISOLATED, 'content-type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' } });

const download = async (app, path, [name, size], share) => {
  const { body } = await answer(`store/${name}`, { cache: 'no-store' });
  const whole = new Uint8Array(size);
  let filled = 0;
  const unpack = new Decompress((bytes) => {
    whole.set(bytes, filled);
    share(whole.subarray(filled, filled += bytes.length));
  });
  for await (const bytes of body) {
    progress.postMessage({ app, loaded: bytes.length });
    unpack.push(bytes);
  }
  unpack.push(new Uint8Array(0), true);
  if (filled !== size) throw new Error(`${path} ended after ${filled} of ${size} bytes`);
  return whole;
};

const begin = (app, path, file) => {
  const [name] = file;
  const going = downloads.get(name);
  if (going) return { kept: going.kept, response: going.whole.then((bytes) => unpackedAs(path, bytes)) };
  let output;
  const stream = new ReadableStream({ start: (controller) => (output = controller), cancel: () => (output = undefined) });
  const whole = download(app, path, file, (bytes) => output?.enqueue(bytes));
  whole.then(() => output?.close(), (error) => output?.error(error));
  const kept = whole.then(async (bytes) => (await store()).put(at(`store/${name}`), unpackedAs(path, bytes))).finally(() => downloads.delete(name));
  kept.catch((error) => console.warn(`${path} was not kept: ${error.message}`));
  downloads.set(name, { whole, kept });
  return { kept, response: unpackedAs(path, stream) };
};

const keep = async (app, path, file) => await held(file) ?? begin(app, path, file).kept;

const installed = async (app) => {
  const kept = await read(`${app}/`);
  if (kept) return kept;
  const next = await latest(app);
  await write(`${app}/${next.version}/`, next);
  await write(`${app}/`, next);
  return next;
};

const open = async (app, search) => {
  const { version, start, files } = await installed(app);
  const missing = await Promise.all(start.map(async (path) => (await held(files[path]) ? 0 : files[path][2])));
  progress.postMessage({ app, total: missing.reduce((sum, size) => sum + size, 0) });
  return new Response(null, { status: 302, headers: { ...ISOLATED, location: at(`${app}/${version}/${search}`) } });
};

const serve = async (app, version, path) => {
  const { files = {} } = await read(`${app}/${version}/`) ?? {};
  const file = files[path] ?? files[path.slice(path.indexOf('/snippets/') + 1)];
  if (!file) return new Response(`${app} ${version} has no ${path}`, { status: 404 });
  return await held(file) ?? begin(app, path, file).response;
};

const sweep = async () => {
  if (updating.size + downloads.size > 0) return;
  const cache = await store();
  const running = (await clients.matchAll({ includeUncontrolled: true })).map(({ url }) => url);
  const keys = (await cache.keys()).map(({ url }) => url);
  const used = new Set();
  for (const key of keys.filter((url) => url.endsWith('/'))) {
    const [app, version] = key.slice(root.length).split('/');
    const { files } = await read(key);
    if (version === '' || version === (await read(`${app}/`)).version || running.some((url) => url.startsWith(key))) for (const [name] of Object.values(files)) used.add(at(`store/${name}`));
    else await cache.delete(key);
  }
  for (const key of keys) if (key.startsWith(at('store/')) && !used.has(key)) await cache.delete(key);
};

const update = async (app) => {
  const next = await latest(app);
  if ((await installed(app)).version !== next.version) {
    updating.add(app);
    try {
      await write(`${app}/${next.version}/`, next);
      await Promise.all(next.start.map((path) => keep(app, path, next.files[path])));
      await write(`${app}/`, next);
    } finally {
      updating.delete(app);
    }
  }
  await sweep();
};

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil(clients.claim()));
addEventListener('fetch', (event) => {
  const { origin, pathname, search } = new URL(event.request.url);
  const [, app, version, path] = /^([a-z]+)\/(?:([^/]+)\/(.*))?$/.exec(`${origin}${pathname}`.replace(root, '')) ?? [];
  if (version !== undefined) event.respondWith(serve(app, version, path || 'index.html'));
  else if (app !== undefined) {
    const opened = open(app, search);
    event.respondWith(opened);
    event.waitUntil(opened.then(() => update(app)));
  }
});
