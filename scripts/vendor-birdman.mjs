import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'web', 'vendor', 'birdman');
const LATEST_RELEASE = 'https://api.github.com/repos/AnEntrypoint/birdman/releases/latest';
const TIMEOUT_MS = 30000;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const get = async (url, init = {}) => {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
  return response;
};

const fromRelease = async () => {
  const release = await (await get(LATEST_RELEASE, { headers: { accept: 'application/vnd.github+json' } })).json();
  const asset = release.assets.find(({ name }) => name === 'birdman-client.js');
  if (!asset) throw new Error(`Birdman ${release.tag_name} attaches no birdman-client.js`);
  return { text: await (await get(asset.browser_download_url)).text(), release: release.tag_name, source: asset.browser_download_url };
};

const fromFile = (path) => ({ text: readFileSync(path, 'utf8'), release: null, source: path });

const WINDOW_SHIM = "const pageWindow = globalThis.window ?? { location: globalThis.location, addEventListener: globalThis.addEventListener.bind(globalThis), removeEventListener: globalThis.removeEventListener.bind(globalThis), postMessage: (message) => globalThis.postMessage(message) };";

const toWorkerClient = (upstream) => {
  const client = upstream
    .replace("const CHANNEL = 'birdman';", `${WINDOW_SHIM}\nconst CHANNEL = 'birdman';`)
    .replace(/#targetOrigin = window\.location\.origin === 'null' \? '\*' : window\.location\.origin;/, "#targetOrigin = pageWindow.location.origin === 'null' ? '*' : pageWindow.location.origin;")
    .replace(/window\.addEventListener\(/g, 'pageWindow.addEventListener(')
    .replace(/window\.postMessage\(/g, 'pageWindow.postMessage(')
    .replace(/if \(event\.source !== window\) return;/, 'if (globalThis.window && event.source !== pageWindow) return;')
    .replace(/window\.removeEventListener\(/g, 'pageWindow.removeEventListener(');
  if (client.includes('window.')) throw new Error('the Birdman client still references window directly');
  return client;
};

export async function vendorBirdman({ localClient = process.env.BIRDMAN_CLIENT } = {}) {
  const upstream = localClient ? fromFile(localClient) : await fromRelease();
  const client = toWorkerClient(upstream.text);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'client.js'), client);
  const manifest = {
    generator: 'scripts/vendor-birdman.mjs',
    source: upstream.source,
    release: upstream.release,
    client: { name: 'client.js', sha256: sha256(client) },
  };
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest = await vendorBirdman();
  console.log(`birdman ${manifest.release ?? 'local'} vendored to ${out}: ${manifest.client.sha256.slice(0, 12)}`);
}
