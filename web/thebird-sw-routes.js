import { link } from './rpc.js';
import { thebirdHub } from './mcp-core.js';
const NO_STORE = { 'cache-control': 'no-store' };
const hub = thebirdHub();

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...NO_STORE, 'content-type': 'application/json; charset=utf-8' } });

const parseBody = (text) => {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return null;
  }
};

const answer = async (client, port, request, rest) => {
  const channel = new MessageChannel();
  const peer = link(channel.port1);
  client.postMessage({ bridge: port }, [channel.port2]);
  try {
    const response = await peer.bridge({ port, method: request.method, path: '/' + rest + new URL(request.url).search, headers: Object.fromEntries(request.headers) });
    return new Response(response.body ?? '', { status: response.status ?? 200, headers: response.headers ?? {} });
  } finally {
    peer.close();
  }
};

const bridge = async (port, request, rest) => {
  let failure = 'no page is open to serve this port';
  for (const client of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
    try {
      return await answer(client, port, request.clone(), rest);
    } catch (error) {
      failure = error.message;
    }
  }
  return json({ error: failure }, 502);
};

const opencodeFile = async (request, instance) => {
  const call = new Uint8Array(await request.arrayBuffer());
  const channel = new BroadcastChannel(`thebird-opencode-fs:${instance}`);
  const id = crypto.randomUUID();
  const reply = await new Promise((resolve) => {
    channel.onmessage = ({ data }) => data.id === id && data.reply && resolve(data.reply);
    channel.postMessage({ id, call });
  });
  channel.close();
  return new Response(reply, { headers: { ...NO_STORE, 'content-type': 'application/octet-stream' } });
};

const mirror = (url, method, text) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: text }).catch(() => {});

export async function serveThebird(request, path, mirrored) {
  if (path.startsWith('opencode-fs/')) return opencodeFile(request, path.slice('opencode-fs/'.length));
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
  const [head, port, ...rest] = path.split('/');
  if (head === 'port' && /^[1-9]\d{0,4}$/.test(port) && request.method === 'GET') return bridge(Number(port), request, rest.join('/'));
  return json({ error: `not available in the Pages build: ${path}` }, 501);
}
