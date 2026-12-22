import { link } from './rpc.js';
import { thebirdHub } from './mcp-core.js';

const NO_STORE = { 'cache-control': 'no-store' };
const HOLDER_WAIT_MS = 15000;
const PORT_PATH = /^__thebird\/port\/([1-9]\d{0,4})(?=\/|$)/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);
const BODILESS = new Set([101, 103, 204, 205, 304]);
const FRAMING = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'set-cookie']);
const hub = thebirdHub();
const previews = new Map();

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...NO_STORE, 'content-type': 'application/json; charset=utf-8' } });

const parseBody = (text) => {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return null;
  }
};

const scopePath = () => new URL(self.registration.scope).pathname;

const sitePath = (href) => {
  if (!href) return null;
  const url = new URL(href);
  return url.origin === self.location.origin && url.pathname.startsWith(scopePath()) ? url.pathname.slice(scopePath().length) : null;
};

const portOfPath = (path) => Number(PORT_PATH.exec(path ?? '')?.[1] ?? 0) || null;

export const previewPath = (port, rest) => `${scopePath()}__thebird/port/${port}${rest}`;

export const previewedFrom = (href) => portOfPath(sitePath(href));

export const knownPreview = (id) => previews.get(id);

export const previewOf = async (id) => {
  if (!id) return null;
  if (!previews.has(id)) {
    const client = await self.clients.get(id);
    if (!client) return null;
    previews.set(id, previewedFrom(client.url));
  }
  return previews.get(id);
};

export const markPreview = (id, port) => {
  if (id) previews.set(id, port);
};

const relocated = (value, port) => {
  if (value.startsWith('/') && !value.startsWith('//')) return previewPath(port, value);
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::(\d+))?(\/[^]*)?$/i.exec(value);
  return local ? previewPath(local[2] ?? 80, local[3] ?? '/') : value;
};

const holderOf = async (holds) => {
  const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((client) => previewedFrom(client.url) === null);
  const asked = windows.map((client) => {
    const channel = new MessageChannel();
    const peer = link(channel.port1);
    client.postMessage({}, [channel.port2]);
    return { client, peer };
  });
  const holding = asked.map(async (one) => {
    if (!(await holds(one.peer))) throw new Error('not this page');
    return one;
  });
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, HOLDER_WAIT_MS, null);
  });
  const holder = await Promise.race([Promise.any(holding).catch(() => null), late]);
  clearTimeout(timer);
  for (const one of asked) if (one !== holder) one.peer.close();
  return holder;
};

export const joinMachine = async (sandbox, port) => {
  const holder = await holderOf((peer) => peer.owns(sandbox));
  if (!holder) return link(port).post.ready({ error: 'another tab holds this Linux machine but does not answer: close that tab and reload this one' });
  holder.peer.close();
  return holder.client.postMessage({ join: sandbox }, [port]);
};

const bodyOf = (peer, id) => new ReadableStream({
  async pull(control) {
    const bytes = await peer.bridgeRead(id);
    if (bytes !== null) {
      control.enqueue(bytes);
      return;
    }
    control.close();
    peer.close();
  },
  cancel: () => peer.bridgeCancel(id).finally(() => peer.close()),
});

export const servePort = async (port, request, path) => {
  const sending = request.method !== 'GET' && request.method !== 'HEAD';
  const body = sending ? new Uint8Array(await request.arrayBuffer()) : null;
  const peer = (await holderOf((candidate) => candidate.serves(port)))?.peer;
  if (!peer) return json({ error: `no open page has a server listening on port ${port}` }, 502);
  const from = sitePath(request.referrer);
  const headers = [...[...request.headers].filter(([name]) => !['host', 'origin', 'referer'].includes(name)), ['host', `localhost:${port}`]];
  if (sending) headers.push(['origin', `http://localhost:${port}`]);
  if (portOfPath(from) !== null) headers.push(['referer', `http://localhost:${from.replace('__thebird/port/', '')}`]);
  let head;
  try {
    head = await peer.bridge({ port, method: request.method, path, headers, body });
  } catch (error) {
    peer.close();
    return json({ error: error.message }, 502);
  }
  const shown = new Headers();
  for (const [name, value] of head.headers) if (!FRAMING.has(name.toLowerCase())) shown.append(name, name.toLowerCase() === 'location' ? relocated(value, port) : value);
  if (head.stream === null || BODILESS.has(head.status)) {
    if (head.stream !== null) await peer.bridgeCancel(head.stream);
    peer.close();
    return new Response(null, { status: head.status, statusText: head.statusText, headers: shown });
  }
  return new Response(bodyOf(peer, head.stream), { status: head.status, statusText: head.statusText, headers: shown });
};

export const isLocalServer = (url) => /^https?:$/.test(url.protocol) && LOCAL_HOSTS.has(url.hostname);

export const serveLocal = async (event, url) => {
  if ((await previewOf(event.clientId)) === null) return fetch(event.request);
  const spare = event.request.clone();
  const reply = await servePort(Number(url.port || (url.protocol === 'https:' ? 443 : 80)), event.request, url.pathname + url.search);
  return reply.status === 502 ? fetch(spare) : reply;
};

const elsewhere = async (request, otherwise) => {
  const reply = await fetch(request).catch(() => null);
  return reply?.ok ? reply : otherwise;
};

const mirror = (url, method, text) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: text }).catch(() => {});

export async function serveThebird(event, path, mirrored) {
  const { request } = event;
  const port = portOfPath(`__thebird/${path}`);
  if (port !== null) {
    const { search } = new URL(request.url);
    const rest = path.replace(/^port\/\d+/, '');
    if (rest === '') return Response.redirect(new URL(previewPath(port, `/${search}`), self.location.origin).href, 307);
    markPreview(event.resultingClientId, port);
    const spare = request.clone();
    const reply = await servePort(port, request, rest + search);
    return reply.status === 502 ? elsewhere(spare, reply) : reply;
  }
  const write = request.method !== 'GET' && request.method !== 'HEAD';
  const text = write ? await request.text() : '';
  const body = write ? parseBody(text) : null;
  if (write && body === null) return json({ error: 'request body is not JSON' }, 400);
  if (path === 'state') {
    if (request.method === 'GET') return json(hub.latest ?? {});
    hub.store(body);
    if (mirrored) mirror(request.url, request.method, text);
    return json({ ok: true });
  }
  if (path === 'mcp/thebird') {
    if (request.method === 'GET') return json({ version: 1, name: 'thebird', transport: 'json-rpc-post', endpoint: '__thebird/mcp/thebird', tools: hub.server.summary });
    if (request.method === 'POST') {
      const reply = await hub.server.handle(body);
      return reply === null ? new Response(null, { status: 202, headers: NO_STORE }) : json(reply);
    }
  }
  return elsewhere(new Request(request.url, { method: request.method, headers: request.headers, ...(write ? { body: text } : {}) }), json({ error: `not available in the Pages build: ${path}` }, 501));
}
