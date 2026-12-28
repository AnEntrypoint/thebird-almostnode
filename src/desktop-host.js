import { DESKTOP_TOOL } from 'gm-lib';
import { createNodeDesktop, loadNodeSettings } from 'gm-lib/node';

export const DESKTOP_PATH = '/__thebird/desktop';
const MAX_BODY = 256 * 1024;
const PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const NAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);
const OPS = new Set(DESKTOP_TOOL.properties.op.enum);

export const nodeDesktop = () => createNodeDesktop({ settings: () => loadNodeSettings() });

export const fromOwnPage = ({ method, headers, socket }) => {
  const own = `http://${headers.host}`;
  if (!PEERS.has(socket.remoteAddress) || !URL.canParse(own) || !NAMES.has(new URL(own).hostname)) return false;
  if (headers['sec-fetch-site'] !== undefined && headers['sec-fetch-site'] !== 'same-origin') return false;
  return headers.origin === own || (method === 'GET' && headers.origin === undefined);
};

const readText = async (req) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  return size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8');
};

export const createDesktopRoute = (desktop) => async (req, res, send) => {
  if (!fromOwnPage(req)) return send({ error: 'only the page this host serves may use the desktop' }, 403);
  if (req.method === 'GET') return send({ desktop: Boolean(desktop) }, 200);
  if (!desktop) return send({ error: 'this host was started without --desktop' }, 404);
  if (req.method !== 'POST') return send({ error: 'use GET or POST' }, 405);
  if (!String(req.headers['content-type']).startsWith('application/json')) return send({ error: 'send application/json' }, 415);
  const text = await readText(req);
  if (text === null) return send({ error: 'request body too large' }, 413);
  let call;
  try {
    call = JSON.parse(text);
  } catch {
    return send({ error: 'request body is not JSON' }, 400);
  }
  if (!OPS.has(call?.op)) return send({ error: 'unknown desktop op' }, 400);
  const gone = new AbortController();
  res.once('close', () => gone.abort());
  try {
    return send({ value: await desktop(call.op, call.args ?? {}, { signal: gone.signal }) }, 200);
  } catch (error) {
    return send({ error: String(error.message ?? error) }, 502);
  }
};
