import { readConfig } from 'unkernel-page/config.ts';
import { dataStores, runDataJob } from 'unkernel-page/data.ts';
import { decodeSnapshot, opfsAvailable } from 'unkernel-page/sdk.ts';
import { sessionInfo, sessionMismatch } from 'unkernel-page/session.ts';
import { DATA_DISK_NAME, dataDiskStore } from 'unkernel-page/../../js/web/disk.ts';
import { CHUNK, chunkUrl, fetchPieces, WARM } from './image-pieces.js';
import { DEFAULT } from './sandbox.js';
import { relayReached } from './sdk.js';

const BLOCK = 4096;
const PUT_AT_ONCE = 512;
const RUN_CHUNKS = 16;
const AT_ONCE = 4;
const ONCE_KEYS = ['kw-inline-once', 'kw-cpus-once', 'kw-up-once'];
const base = new URL(import.meta.env.BASE_URL, location.href);
const folder = new URL('seed/', base);

const unpacked = ({ file, ...part }, loaded, signal) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./unpack.js', import.meta.url), { type: 'module' });
  const end = (settle, value) => {
    worker.terminate();
    settle(value);
  };
  signal.addEventListener('abort', () => end(reject, signal.reason), { once: true });
  worker.onerror = (event) => end(reject, new Error(event.message || `${file} could not be unpacked`));
  worker.onmessage = ({ data }) => {
    if (data.loaded !== undefined) loaded(data.loaded);
    else if (data.error) end(reject, new Error(data.error));
    else end(resolve, data.bytes);
  };
  worker.postMessage({ url: new URL(file, folder).href, ...part });
});

let show = () => {};

const variant = (cpus, relay) => `${cpus}${relay ? '-net' : ''}`;

const download = async (name, fits, signal) => {
  const answer = await fetch(new URL(`${name}.json`, folder), { cache: 'no-cache' });
  if (!answer.ok) return null;
  const list = await answer.json();
  if (signal.aborted || !fits(list.meta)) return null;
  fetch(new URL(list.meta.kernelUrl, base)).then((kernel) => kernel.arrayBuffer()).catch(() => {});
  const total = list.parts.reduce((sum, part) => sum + part.packed, 0);
  let loaded = 0;
  const parts = list.parts.map((part) => unpacked(part, (more) => show(loaded += more, total), signal));
  for (const part of parts) part.catch(() => {});
  return { ...list, parts };
};

const started = (name, fits) => {
  const stop = new AbortController();
  const seed = download(name, fits, stop.signal);
  seed.catch(() => {});
  return { name, seed, stop };
};

const enough = (config, meta) => config.memMiB >= meta.memoryMiB;

const saving = () => navigator.connection?.saveData;

const canStart = () => typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function';

const openElsewhere = async () => (await navigator.locks?.query())?.held.some(({ name }) => name === `kwdisk:${DATA_DISK_NAME}`);

const guessed = async (config) => {
  const relay = relayReached(config.wisp);
  const [{ idb, opfs }, session, elsewhere] = await Promise.all([dataStores(), sessionInfo(), openElsewhere()]);
  if (idb.exists || opfs.exists || session || elsewhere) return null;
  return started(variant(config.cpus, await relay), (meta) => enough(config, meta));
};

let early;
let asked = false;

export const seedEarly = async () => {
  if (asked || !canStart() || saving() || ONCE_KEYS.some((key) => sessionStorage.getItem(key) !== null)) return;
  const config = readConfig();
  if (!config.data || !config.net || config.tailscaleParam) return;
  early = guessed(config);
  await (await early)?.seed;
};

export const dropSeed = () => {
  asked = true;
  early?.then((guess) => guess?.stop.abort(), () => {});
  early = undefined;
};

const noSeed = () => {
  dropSeed();
  return null;
};

const keepDisk = async ({ identity: saved, gen }, blocks, bytes, inFiles) => {
  const { store, identity } = dataDiskStore(Number(/ size=(\d+) /.exec(saved)[1]));
  for (let at = 0; at < blocks.length; at += PUT_AT_ONCE) await store.save(blocks.slice(at, at + PUT_AT_ONCE).map((block, number) => [block, bytes.slice((at + number) * BLOCK, (at + number + 1) * BLOCK)]));
  await store.putMeta({ identity, uid: / uid=(\w+)$/.exec(saved)[1], gen, initialized: true });
  await store.close();
  if (inFiles) await runDataJob({ op: 'migrate' });
};

const joined = (parts) => {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => {
    bytes.set(part, at);
    return at + part.length;
  }, 0);
  return bytes;
};

export const seeded = async ({ config, kernelUrl, distro, devices, progress }) => {
  asked = true;
  if (saving() || !devices.net || config.tailscaleParam) return noSeed();
  const [{ idb, opfs }, session, inFiles] = await Promise.all([dataStores(), sessionInfo(), config.datastore === 'opfs' && opfsAvailable()]);
  if (idb.exists || opfs.exists || session) return noSeed();
  show = progress;
  const name = variant(config.cpus, await relayReached(config.wisp));
  const fits = (meta) => enough(config, meta) && !sessionMismatch(meta, kernelUrl, devices, distro);
  const guess = await early?.catch(() => null);
  const taken = guess?.name === name ? guess : started(name, fits);
  if (taken !== guess) guess?.stop.abort();
  early = undefined;
  const seed = await taken.seed;
  if (!seed || !fits(seed.meta)) {
    taken.stop.abort();
    return null;
  }
  const { parts, blocks, meta } = seed;

  const [head, ...rest] = await Promise.all(parts);
  const disks = JSON.parse(JSON.stringify(meta.disks).replaceAll(`thebird-${DEFAULT}-`, `${DATA_DISK_NAME}-`));
  const kept = keepDisk(disks.at(-1), blocks, head, inFiles);
  const snapshot = { ...decodeSnapshot(joined(rest)), disks };
  await kept;
  return { snapshot, meta: { ...meta, disks, saved: Date.now() } };
};

const runsOf = (numbers) => numbers.reduce((runs, number) => {
  const run = runs.at(-1);
  if (run && number === run.at(-1) + 1 && run.length < RUN_CHUNKS) run.push(number);
  else runs.push([number]);
  return runs;
}, []);

export const warmImage = async () => {
  if (!globalThis.caches || navigator.connection?.saveData) return;
  const answer = await fetch(new URL('warm.json', folder), { cache: 'no-cache' });
  if (!answer.ok) return;
  const { image, size, chunks } = await answer.json();
  for (const name of await caches.keys()) if (name.startsWith(WARM) && name !== WARM + image) await caches.delete(name);
  const cache = await caches.open(WARM + image);
  const disk = new URL(`distros/${image}`, base).href;
  const held = new Set((await cache.keys()).map(({ url }) => url));
  const runs = runsOf(chunks.filter((number) => !held.has(chunkUrl(disk, number))));
  const next = async () => {
    for (let run = runs.shift(); run; run = runs.shift()) {
      const range = `bytes=${run[0] * CHUNK}-${Math.min(size, (run.at(-1) + 1) * CHUNK) - 1}`;
      const bytes = new Uint8Array(await (await fetchPieces(disk, { headers: { range }, priority: 'low' })).arrayBuffer());
      await Promise.all(run.map((number, at) => cache.put(chunkUrl(disk, number), new Response(bytes.subarray(at * CHUNK, (at + 1) * CHUNK)))));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
};
