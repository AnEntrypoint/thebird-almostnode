import { ClientRequest } from './http-client.js';
import { getServer } from './http-server.js';
import { LOCAL_HOSTS, connectionRefused } from './net.js';
import { Buffer } from './stream.js';

export const kRaw = Symbol.for('thebird.rawResponse');

const MAX_REDIRECTS = 20;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const BODILESS = new Set([101, 204, 205, 304]);
const BODY_READERS = ['text', 'json', 'arrayBuffer', 'blob', 'formData', 'bytes'];
const DECODERS = { gzip: 'gzip', 'x-gzip': 'gzip', deflate: 'deflate' };
export const NODE_FETCH_HEADERS = { accept: '*/*', 'accept-language': '*', 'sec-fetch-mode': 'cors', 'user-agent': 'node', 'accept-encoding': 'gzip, deflate', connection: 'keep-alive' };

const bare = (hostname) => hostname.replace(/^\[(.*)\]$/, '$1');
export const bareHost = (url) => bare(url.hostname);
export const isLocalHost = (hostname) => LOCAL_HOSTS.has(hostname);
export const portOf = (url) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

export const isPageOrigin = (url) => {
  const page = typeof location === 'undefined' ? null : location;
  return Boolean(page) && LOCAL_HOSTS.has(page.hostname) && String(page.port || (page.protocol === 'https:' ? 443 : 80)) === String(portOf(url));
};

const otherSideClosed = () => Object.assign(new Error('other side closed'), { name: 'SocketError', code: 'UND_ERR_SOCKET' });
const failure = (cause) => new TypeError('fetch failed', { cause: cause?.code === 'ECONNRESET' ? otherSideClosed() : cause });

const bytesOf = async (source) => {
  if (source === null || source === undefined) return null;
  if (typeof source === 'string') return Buffer.from(source);
  if (source instanceof ArrayBuffer) return Buffer.from(new Uint8Array(source));
  if (ArrayBuffer.isView(source)) return Buffer.from(new Uint8Array(source.buffer, source.byteOffset, source.byteLength));
  return Buffer.from(new Uint8Array(await new Response(source).arrayBuffer()));
};

const exchange = (url, { method, headers, body, signal }) => new Promise((resolve, reject) => {
  const request = new ClientRequest({ host: bare(url.hostname), port: portOf(url), path: `${url.pathname}${url.search}`, method, headers, agent: false });
  if (!('connection' in headers)) request.removeHeader('connection');
  let settle;
  const finished = new Promise((done) => {
    settle = done;
  });
  let controller = null;
  const aborted = () => {
    const reason = signal.reason ?? new DOMException('This operation was aborted', 'AbortError');
    if (controller) {
      controller.error(reason);
      controller = null;
    }
    reject(reason);
    settle();
    request.destroy();
  };
  signal?.addEventListener('abort', aborted, { once: true });
  const over = () => {
    signal?.removeEventListener('abort', aborted);
    settle();
  };
  request.on('error', (error) => {
    reject(failure(error));
    over();
  });
  request.on('response', (message) => {
    const stream = new ReadableStream({
      start(control) {
        controller = control;
      },
      cancel() {
        controller = null;
        request.destroy();
        over();
      },
    });
    message.on('data', (chunk) => controller?.enqueue(new Uint8Array(chunk)));
    message.on('end', () => {
      controller?.close();
      controller = null;
      over();
    });
    message.on('error', () => {
      controller?.error(new TypeError('terminated', { cause: otherSideClosed() }));
      controller = null;
      over();
    });
    resolve({ message, stream, finished });
  });
  request.end(body ?? undefined);
});

const dressed = (response, { message, finished, url, redirected, headers, signal }) => {
  const values = { url, redirected, headers, type: 'basic', _thebirdFinished: finished, [kRaw]: { rawHeaders: message.rawHeaders, httpVersion: message.httpVersion, statusMessage: message.statusMessage } };
  for (const key of Reflect.ownKeys(values)) Object.defineProperty(response, key, { configurable: true, value: values[key] });
  const { clone } = response;
  Object.defineProperty(response, 'clone', { configurable: true, value: () => dressed(clone.call(response), { message, finished, url, redirected, headers: new Headers(headers), signal }) });
  if (signal) for (const name of BODY_READERS) {
    const read = response[name];
    if (typeof read === 'function') Object.defineProperty(response, name, { configurable: true, value: (...args) => read.apply(response, args).catch((error) => {
      throw signal.aborted ? signal.reason : error;
    }) });
  }
  return response;
};

const answered = ({ message, stream, finished }, { method, url, redirected, signal }) => {
  const headers = new Headers();
  for (let i = 0; i < message.rawHeaders.length; i += 2) headers.append(message.rawHeaders[i], message.rawHeaders[i + 1]);
  const bodiless = method === 'HEAD' || BODILESS.has(message.statusCode);
  const decoder = DECODERS[headers.get('content-encoding')?.trim().toLowerCase()];
  if (bodiless) message.resume();
  const body = bodiless ? null : decoder ? stream.pipeThrough(new DecompressionStream(decoder)) : stream;
  return dressed(new Response(body, { status: message.statusCode, statusText: message.statusMessage, headers }), { message, finished, url: url.href, redirected, headers, signal });
};

export async function fetchLocalServer(input, init = {}, { refuse = true, defaults = {}, redirect: mode } = {}) {
  const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  let url;
  try {
    url = new URL(request ? request.url : String(input));
  } catch {
    return null;
  }
  const isLocal = (target) => (target.protocol === 'http:' || target.protocol === 'https:') && LOCAL_HOSTS.has(target.hostname) && (getServer(portOf(target)) !== undefined || (refuse && !isPageOrigin(target)));
  if (!isLocal(url)) return null;
  const settings = init ?? {};
  let method = (settings.method ?? request?.method ?? 'GET').toUpperCase();
  const given = new Headers(settings.headers ?? request?.headers ?? {});
  const source = settings.body ?? (request && method !== 'GET' && method !== 'HEAD' ? await request.arrayBuffer() : null);
  if (!given.has('content-type')) {
    if (typeof source === 'string') given.set('content-type', 'text/plain;charset=UTF-8');
    else if (source instanceof URLSearchParams) given.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8');
    else if (source !== null && typeof source === 'object') {
      const type = source instanceof Blob ? source.type : source instanceof FormData ? null : '';
      if (type) given.set('content-type', type);
    }
  }
  let body;
  if (typeof FormData !== 'undefined' && source instanceof FormData) {
    const encoded = new Response(source);
    if (!given.has('content-type')) given.set('content-type', encoded.headers.get('content-type'));
    body = Buffer.from(new Uint8Array(await encoded.arrayBuffer()));
  } else body = await bytesOf(source);
  const signal = settings.signal ?? request?.signal ?? null;
  const redirect = mode ?? settings.redirect ?? request?.redirect ?? 'follow';
  for (let hops = 0; ; hops++) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('This operation was aborted', 'AbortError');
    const port = portOf(url);
    if (!getServer(port)) throw failure(connectionRefused(bare(url.hostname), port));
    const { connection, ...others } = defaults;
    const headers = connection === undefined ? Object.fromEntries(given) : { host: url.host, connection, ...Object.fromEntries(given) };
    for (const [name, value] of Object.entries(others)) headers[name] ??= value;
    if (body !== null || method === 'POST' || method === 'PUT' || method === 'PATCH') headers['content-length'] = String(body?.length ?? 0);
    const reply = await exchange(url, { method, headers, body, signal });
    const { statusCode, headers: sent } = reply.message;
    if (!REDIRECTS.has(statusCode) || redirect === 'manual' || sent.location === undefined) return answered(reply, { method, url, redirected: hops > 0, signal });
    reply.stream.cancel();
    if (redirect === 'error') throw failure(new Error('unexpected redirect'));
    if (hops >= MAX_REDIRECTS) throw failure(new Error('redirect count exceeded'));
    url = new URL(sent.location, url);
    if ((statusCode === 303 && method !== 'GET' && method !== 'HEAD') || ((statusCode === 301 || statusCode === 302) && method === 'POST')) {
      method = 'GET';
      body = null;
      for (const name of ['content-type', 'content-length', 'content-encoding', 'content-language', 'content-location']) given.delete(name);
    }
    if (!isLocal(url)) return globalThis.fetch(url, { method, headers: given, body: body ?? undefined, signal: signal ?? undefined, redirect });
  }
}
