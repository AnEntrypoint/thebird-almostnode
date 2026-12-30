export const asset = (name) => new URL(`vendor/opencode/${name}`, self.location.href).href;

const DIRECTORY = '/vendor/opencode/';
const PREFIX = 'thebird-opencode-';
const LIST = `${PREFIX}list`;

const lists = new Map();

const readList = async (base, network) => {
  const url = `${base}files.json`;
  const kept = await caches.open(LIST);
  const fresh = await network(url, { cache: 'no-cache' }).catch(() => null);
  if (fresh?.ok) {
    await kept.put(url, fresh.clone());
    return fresh.json();
  }
  return (await kept.match(url))?.json() ?? null;
};

export const assetList = (base, network) => {
  let list = lists.get(base);
  if (!list) {
    list = readList(base, network);
    lists.set(base, list);
    list.then((found) => found ?? lists.delete(base), () => lists.delete(base));
  }
  return list;
};

const versionCache = (version) => caches.open(`${PREFIX}${version}`);

export const cachedAssets = (network) => {
  if (network.keepsAssets || !globalThis.caches) return network;
  const through = async (input, init) => {
    const url = String(input?.url ?? input);
    const method = init?.method ?? input?.method ?? 'GET';
    const at = url.indexOf(DIRECTORY);
    if (at === -1 || method !== 'GET' || url.endsWith('/files.json')) return network(input, init);
    const list = await assetList(url.slice(0, at + DIRECTORY.length), network);
    if (!list) return network(input, init);
    const cache = await versionCache(list.version);
    const kept = await cache.match(url);
    if (kept) return kept;
    const response = await network(input, init);
    if (response.ok) await cache.put(url, response.clone()).catch((quota) => console.warn(`opencode: ${url} is not kept for offline use: ${quota.message}`));
    return response;
  };
  through.keepsAssets = true;
  return through;
};

export const keepFirstStart = async (base, network) => {
  const list = await assetList(base, network);
  if (!list) return false;
  const read = cachedAssets(network);
  for (const name of list.first) {
    const response = await read(`${base}${name}`, { priority: 'low' });
    if (!response.ok) throw new Error(`${base}${name} answered ${response.status}`);
    await response.arrayBuffer();
  }
  const current = new Set([LIST, `${PREFIX}${list.version}`]);
  await Promise.all((await caches.keys()).filter((key) => key.startsWith(PREFIX) && !current.has(key)).map((key) => caches.delete(key)));
  return true;
};

export const unpacked = async (url, read = cachedAssets((input, init) => fetch(input, init))) => {
  const unreadable = (error) => {
    throw new Error(`could not load ${url} (${error.message || error.name}). Check the connection and the free disk space, then run opencode again.`);
  };
  const response = await read(url).catch(unreadable);
  if (!response.ok) throw new Error(`this site was built without opencode (${url} answered ${response.status})`);
  const script = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().catch(unreadable);
  return URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
};
