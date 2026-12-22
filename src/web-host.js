import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { CRAFT_APPS, craftFolder, ensureCraftApps, readCraftConfig, craftDescriptor, callCraft, appForFile, appForIntent, createSamples, craftStatus, craftRuntime, nativeTools, nativeCall } from './craft-registry.js';
import { proxyHttp, proxyUpgrade } from './port-proxy.js';
import { WISP_PATH, handleWispUpgrade } from './wisp.js';
import { createThebirdMcp } from './thebird-mcp.js';
import { IMAGE_PATH, imageKey, linuxImage } from './linux-image.js';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 4173;
export const DEFAULT_ROOT = '_site';
const PORT_PATH = /^\/__thebird\/port\/([1-9]\d{0,4})(?=\/|$)/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.br': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const json = (res, value, status = 200, isolated = true) => {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (isolated) { headers['cross-origin-opener-policy'] = 'same-origin'; headers['cross-origin-embedder-policy'] = 'require-corp'; }
  res.writeHead(status, headers); res.end(JSON.stringify(value));
};
const bodyJson = async (req) => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); };

const isolationHeaders = (isolated) => (isolated ? { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } : {});

export function resolveSiteRoot(root = DEFAULT_ROOT, cwd = process.cwd()) { return resolve(cwd, root); }
function requestPath(url) { try { return decodeURIComponent(new URL(url, 'http://localhost').pathname); } catch { return null; } }
function safePath(siteRoot, pathname) { const relative = normalize(pathname).replace(/^([/\\]|\.\.[/\\])+/, ''); const target = resolve(siteRoot, '.' + sep + relative); return target === siteRoot || target.startsWith(siteRoot + sep) ? target : null; }
async function findFile(siteRoot, pathname) { let target = safePath(siteRoot, pathname); if (!target) return null; try { const info = await stat(target); if (info.isDirectory()) target = join(target, 'index.html'); const file = await stat(target); return file.isFile() ? target : null; } catch { return null; } }
export const cacheControlFor = () => 'no-store';
export function contentType(file) { const name = file.endsWith('.js.br') || file.endsWith('.mjs.br') ? file.slice(0, -3) : file; return TYPES[extname(name)] ?? 'application/octet-stream'; }

const rangeOf = (header, size) => {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!first && !last) return null;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  return { start, end: first && last ? Math.min(Number(last), size - 1) : size - 1 };
};

async function sendResolvedFile(req, res, file, isolated) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' }); return res.end('method not allowed'); }
  const { size, mtimeMs } = await stat(file);
  const headers = { ...isolationHeaders(isolated), 'accept-ranges': 'bytes', 'cache-control': cacheControlFor(file), 'content-type': contentType(file), etag: `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`, 'x-content-type-options': 'nosniff' };
  const range = rangeOf(req.headers.range, size);
  if (range && range.start >= size) {
    res.writeHead(416, { ...headers, 'content-range': `bytes */${size}` });
    return res.end();
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  res.writeHead(range ? 206 : 200, { ...headers, 'content-length': end - start + 1, ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) });
  if (req.method === 'HEAD' || size === 0) return res.end();
  const stream = createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  return stream.pipe(res);
}

async function sendFile(req, res, siteRoot, pathname, isolated) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' }); return res.end('method not allowed'); }
  const file = await findFile(siteRoot, pathname);
  if (!file) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
  return sendResolvedFile(req, res, file, isolated);
}

export async function createThebirdHandler({ projectRoot, isolated = true } = {}) {
  await ensureCraftApps(projectRoot);
  const thebirdMcp = createThebirdMcp();
  const api = async (req, res, pathname) => {
    const native = pathname.match(/^\/__thebird\/craft\/native\/([a-z]+)\/(tools|call)$/);
    if (native && req.method === (native[2] === 'tools' ? 'GET' : 'POST')) {
      try {
        const value = native[2] === 'tools' ? await nativeTools(projectRoot, native[1]) : await (async () => { const body = await bodyJson(req); return nativeCall(projectRoot, native[1], body.name, body.arguments ?? {}); })();
        json(res, value, 200, isolated);
      } catch (error) {
        json(res, { error: String(error.message ?? error) }, 503, isolated);
      }
      return true;
    }
    if (pathname === '/__thebird/craft' && req.method === 'GET') { json(res, { version: 1, lazy: true, status: await craftStatus(projectRoot), intent: { sheet: 'gridcraft', doc: 'wordcraft', pdf: 'pdfcraft' } }, 200, isolated); return true; }
    if (pathname === '/__thebird/craft/intent' && req.method === 'POST') { const body = await bodyJson(req); const app = appForIntent(body.text ?? body.file ?? ''); const suggestions = app ? [await craftDescriptor(projectRoot, app)] : []; json(res, { ok: Boolean(app), app: app?.id ?? null, descriptors: suggestions }, 200, isolated); return true; }
    if (pathname === '/__thebird/craft/task' && req.method === 'POST') { const body = await bodyJson(req); await createSamples(projectRoot); const app = appForIntent(body.text ?? body.file ?? '') ?? appForFile(body.file ?? ''); if (!app) { json(res, { error: 'no craft app for task' }, 400, isolated); return true; } const method = body.method ?? (app.kind === 'sheet' ? 'cat' : 'text'); const result = await callCraft(projectRoot, app.id, method, { file: body.file ? body.file.split('/').pop() : undefined }); json(res, { ok: result.ok, task: body.text ?? body.file, app: app.id, result }, 200, isolated); return true; }
    if (pathname === '/__thebird/craft/processes' && req.method === 'GET') { json(res, await craftRuntime(projectRoot), 200, isolated); return true; }
    if (pathname === '/__thebird/craft/samples' && req.method === 'POST') { json(res, { ok: true, samples: await createSamples(projectRoot) }, 200, isolated); return true; }
    if (pathname.startsWith('/__thebird/mcp/')) {
      const apps = await readCraftConfig(projectRoot);
      const id = pathname.slice('/__thebird/mcp/'.length);
      const app = Object.hasOwn(apps, id) ? apps[id] : null;
      if (!app) { json(res, { error: 'unknown craft app' }, 404, isolated); return true; }
      if (req.method === 'GET') { json(res, await craftDescriptor(projectRoot, app), 200, isolated); return true; }
      if (req.method === 'POST') { const body = await bodyJson(req); await createSamples(projectRoot); const result = await callCraft(projectRoot, app.id, body.method, body.params ?? {}); json(res, { ok: result.ok, result }, result.ok ? 200 : 500, isolated); return true; }
    }
    if (pathname.startsWith('/sites/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const [id, ...parts] = pathname.slice('/sites/'.length).split('/');
      const folder = Object.hasOwn(CRAFT_APPS, id) ? craftFolder(projectRoot, id) : null;
      for (const dir of folder ? [join(folder, 'public'), folder] : []) {
        const file = await findFile(dir, '/' + parts.join('/'));
        if (file) { await sendResolvedFile(req, res, file, isolated); return true; }
      }
      json(res, { error: 'not found' }, 404, isolated); return true;
    }
    return null;
  };
  const portProxy = (req, res, pathname) => {
    const match = PORT_PATH.exec(pathname);
    if (!match) return false;
    const port = Number(match[1]);
    if (port > 65535) { json(res, { error: 'invalid port' }, 400, isolated); return true; }
    proxyHttp(req, res, { port, basePath: '/__thebird/port/' + match[1], extraHeaders: isolationHeaders(isolated) });
    return true;
  };
  const route = async (req, res, pathname) => {
    if (await thebirdMcp.handle(req, res, pathname)) return true;
    if (portProxy(req, res, pathname)) return true;
    if (pathname === IMAGE_PATH) {
      const image = await linuxImage(projectRoot);
      if (image) await sendResolvedFile(req, res, image, isolated);
      else json(res, { error: `no Linux image ${imageKey()} is built or released: build it with npm run image` }, 404, isolated);
      return true;
    }
    return api(req, res, pathname);
  };
  const upgrade = async (req, socket, head) => {
    if (requestPath(req.url ?? '/').replace(/\/+$/, '') === WISP_PATH) return handleWispUpgrade(req, socket, head);
    const match = PORT_PATH.exec(requestPath(req.url ?? '/') ?? '');
    if (!match) return socket.destroy();
    const port = Number(match[1]);
    if (port > 65535) return socket.destroy();
    return proxyUpgrade(req, socket, head, { port, basePath: '/__thebird/port/' + match[1] });
  };
  return { route, upgrade };
}

export async function startWebHost({ host = DEFAULT_HOST, port = DEFAULT_PORT, root = DEFAULT_ROOT, cwd = process.cwd(), isolated = true, projectRoot = cwd } = {}) {
  const siteRoot = resolveSiteRoot(root, cwd);
  const info = await stat(siteRoot).catch(() => null);
  if (!info?.isDirectory()) throw new Error('site root is not a directory: ' + siteRoot);
  if (isolated) if (!(await stat(join(siteRoot, 'thebird-package.json')).catch(() => null))?.isFile()) throw new Error('canonical site is stale or incomplete: thebird-package.json is missing; run node scripts/build-pages.mjs');
  const handler = await createThebirdHandler({ projectRoot, isolated });
  const route = handler.route;
  const upgradeApp = handler.upgrade;
  const server = createServer((req, res) => {
    if (isolated) { res.setHeader('cross-origin-opener-policy', 'same-origin'); res.setHeader('cross-origin-embedder-policy', 'require-corp'); }
    const pathname = requestPath(req.url ?? '/'); if (!pathname) { res.writeHead(400); return res.end('bad request'); }
    route(req, res, pathname).then((handled) => { if (handled !== null) return; return sendFile(req, res, siteRoot, pathname, isolated); }).catch((error) => { console.error('thebird web host request', error); if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); if (!res.writableEnded) res.end(error.message); });
  });
  server.on('upgrade', (req, socket, head) => { upgradeApp(req, socket, head).catch(() => socket.destroy()); });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, host, ok); });
  const bound = server.address().port;
  return { host, port: bound, root: siteRoot, isolated, url: 'http://' + host + ':' + bound + '/', close: async () => { await new Promise((ok) => { server.closeAllConnections(); server.close(ok); }); } };
}

export const keepServing = (name) => {
  process.on('uncaughtException', (error) => console.error(`${name} uncaught`, error));
  process.on('unhandledRejection', (error) => console.error(`${name} rejection`, error));
};
