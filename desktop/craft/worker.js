import { ZSTDDecoder } from 'zstddec';
import { CHUNK } from './apps.js';

const root = registration.scope;
const TYPES = { css: 'text/css', html: 'text/html; charset=utf-8', ico: 'image/x-icon', js: 'text/javascript', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };
const ISOLATED = { 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
const AHEAD = 2;
const progress = new BroadcastChannel('craft');
const downloads = new Map();
const updating = new Set();
let decoding;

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

const packedPart = async (app, part) => {
  const { body } = await answer(`store/${part}`, { cache: 'no-store' });
  const pieces = [];
  for await (const piece of body) {
    progress.postMessage({ app, loaded: piece.length });
    pieces.push(piece);
  }
  return new Uint8Array(await new Blob(pieces).arrayBuffer());
};

const unpack = async (app, path, [, , , parts], whole, grew) => {
  const decoder = new ZSTDDecoder();
  await (decoding ??= decoder.init());
  const coming = [];
  let filled = 0;
  for (let number = 0; number < parts.length; number++) {
    while (coming.length < Math.min(parts.length, number + AHEAD)) {
      const part = packedPart(app, parts[coming.length]);
      part.catch(() => {});
      coming.push(part);
    }
    const size = Math.min(CHUNK, whole.length - filled);
    const bytes = decoder.decode(await coming[number], size);
    coming[number] = undefined;
    if (bytes.length !== size) throw new Error(`${path} has a damaged part`);
    whole.set(bytes, filled);
    grew(filled += size);
  }
  if (filled !== whole.length) throw new Error(`${path} ended after ${filled} of ${whole.length} bytes`);
};

const begin = (app, path, file) => {
  const [name, size] = file;
  if (downloads.has(name)) return downloads.get(name);
  const whole = new Uint8Array(size);
  const waiting = [];
  let filled = 0;
  let failure;
  const tell = () => waiting.splice(0).forEach((resume) => resume());
  const done = unpack(app, path, file, whole, (now) => {
    filled = now;
    tell();
  }).catch((error) => {
    failure = error;
    tell();
    throw error;
  });
  const follow = () => {
    let sent = 0;
    return new ReadableStream({
      async pull(controller) {
        while (sent === filled && sent < size && !failure) await new Promise((resume) => waiting.push(resume));
        if (failure) throw failure;
        if (sent < filled) controller.enqueue(whole.subarray(sent, sent = filled));
        if (sent === size) controller.close();
      },
    });
  };
  const kept = done.then(async () => (await store()).put(at(`store/${name}`), unpackedAs(path, whole))).finally(() => downloads.delete(name));
  kept.catch((error) => console.warn(`${path} was not kept: ${error.message}`));
  const going = { follow, kept };
  downloads.set(name, going);
  return going;
};

const inParts = ({ files }) => Object.values(files).every(([, , , parts]) => parts);
const startHeld = async ({ start, files }) => (await Promise.all(start.map((path) => held(files[path])))).every(Boolean);

const installed = async (app) => {
  const kept = await read(`${app}/`);
  if (kept && inParts(kept)) return kept;
  try {
    const next = await latest(app);
    await write(`${app}/${next.version}/`, next);
    await write(`${app}/`, next);
    return next;
  } catch (error) {
    if (kept && await startHeld(kept)) return kept;
    throw error;
  }
};

const fetching = async (app, { start, files }) => {
  const missing = (await Promise.all(start.map(async (path) => (await held(files[path]) ? undefined : path)))).filter(Boolean);
  progress.postMessage({ app, total: missing.reduce((sum, path) => sum + files[path][2], 0) });
  return missing.map((path) => begin(app, path, files[path]).kept);
};

const open = async (app, search) => {
  const build = await installed(app);
  const going = await fetching(app, build);
  return { response: new Response(null, { status: 302, headers: { ...ISOLATED, location: at(`${app}/${build.version}/${search}`) } }), going };
};

const listed = async (app, version, path) => {
  const { files = {} } = await read(`${app}/${version}/`) ?? {};
  return files[path] ?? files[path.slice(path.indexOf('/snippets/') + 1)];
};

const serve = async (event, app, version, path) => {
  let file = await listed(app, version, path);
  if (file && !file[3] && !await held(file)) {
    await installed(app).catch(() => {});
    file = await listed(app, version, path);
  }
  if (!file) return new Response(`${app} ${version} has no ${path}`, { status: 404 });
  const kept = await held(file);
  if (kept) return kept;
  if (!file[3]) return new Response(`${app} ${version} cannot get ${path} now`, { status: 503 });
  const going = begin(app, path, file);
  event.waitUntil(going.kept.catch(() => {}));
  return unpackedAs(path, going.follow());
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
      await Promise.all(next.start.map(async (path) => (await held(next.files[path])) ?? begin(app, path, next.files[path]).kept));
      await write(`${app}/`, next);
      progress.postMessage({ app, updated: true });
    } finally {
      updating.delete(app);
    }
  }
  await sweep();
};

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil(clients.claim()));
addEventListener('message', (event) => {
  const { prefetch, check } = event.data ?? {};
  if (prefetch) event.waitUntil(installed(prefetch).then((build) => fetching(prefetch, build)).then((going) => Promise.allSettled(going)));
  if (check) event.waitUntil(update(check));
});
addEventListener('fetch', (event) => {
  const { origin, pathname, search } = new URL(event.request.url);
  const [, app, version, path] = /^([a-z]+)\/(?:([^/]+)\/(.*))?$/.exec(`${origin}${pathname}`.replace(root, '')) ?? [];
  if (version !== undefined) event.respondWith(serve(event, app, version, path || 'index.html'));
  else if (app !== undefined) {
    const opened = open(app, search);
    event.respondWith(opened.then(({ response }) => response));
    event.waitUntil(opened.then(async ({ going }) => {
      await Promise.allSettled(going);
      await update(app);
    }));
  }
});
