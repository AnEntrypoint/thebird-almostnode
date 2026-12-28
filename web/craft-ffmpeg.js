const MANIFEST_URL = new URL('./vendor/ffmpeg/manifest.json', import.meta.url);
const CDN = (version) => `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${version}/dist/esm/`;
const CACHE = 'thebird-ffmpeg-core';
const MIME = { 'ffmpeg-core.js': 'text/javascript', 'ffmpeg-core.wasm': 'application/wasm' };
const CODECS = {
  h264: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'],
};
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

const digest = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const coreFile = async (name, manifest, scope) => {
  const cache = scope.caches ? await scope.caches.open(CACHE + '-' + manifest.core.version) : null;
  const url = CDN(manifest.core.version) + name;
  let response = await cache?.match(url);
  if (!response) {
    const fetched = await scope.fetch(url);
    if (!fetched.ok) throw new Error('fetching ' + name + ' from ' + url + ' answered HTTP ' + fetched.status);
    const bytes = new Uint8Array(await fetched.arrayBuffer());
    const got = await digest(bytes);
    if (got !== manifest.core.sha256[name]) throw new Error(name + ' from ' + url + ' does not match the pinned hash (' + got + ')');
    response = new Response(bytes, { headers: { 'content-type': MIME[name] } });
    await cache?.put(url, response.clone());
  }
  return scope.URL.createObjectURL(await response.blob());
};

let loading = null;

export const loadFfmpeg = (scope = globalThis) => {
  loading ??= (async () => {
    const manifest = await (await scope.fetch(MANIFEST_URL)).json();
    const { FFmpeg } = await import('./vendor/ffmpeg/index.js');
    const [coreURL, wasmURL] = await Promise.all([coreFile('ffmpeg-core.js', manifest, scope), coreFile('ffmpeg-core.wasm', manifest, scope)]);
    const ffmpeg = new FFmpeg();
    await ffmpeg.load({ coreURL, wasmURL });
    return ffmpeg;
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
};

export const encodeGif = async (gif, codec, { load = loadFfmpeg } = {}) => {
  if (!CODECS[codec]) throw new Error('no software encoder for ' + codec);
  const ffmpeg = await load();
  const input = 'in-' + codec + '.gif';
  const output = 'out-' + codec + '.mp4';
  await ffmpeg.writeFile(input, gif.slice());
  try {
    const code = await ffmpeg.exec(['-y', '-i', input, '-vf', EVEN, '-pix_fmt', 'yuv420p', ...CODECS[codec], '-movflags', '+faststart', output]);
    if (code !== 0) throw new Error('ffmpeg exited with ' + code + ' encoding ' + codec);
    const bytes = await ffmpeg.readFile(output);
    if (!bytes.length) throw new Error('ffmpeg wrote an empty ' + codec + ' file');
    return { bytes, codec };
  } finally {
    await ffmpeg.deleteFile(input).catch(() => {});
    await ffmpeg.deleteFile(output).catch(() => {});
  }
};
