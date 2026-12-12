import { thebirdHub } from '../web/mcp-core.js';

const MAX_BODY = 256 * 1024;
const ENDPOINT = '/__thebird/mcp/thebird';
const STATE_PATH = '/__thebird/state';
const NO_STORE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

const sendJson = (res, status, value) => {
  res.writeHead(status, { ...NO_STORE, 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
};

const sendEmpty = (res, status) => {
  res.writeHead(status, NO_STORE);
  res.end();
};

const readBody = (req) => new Promise((resolve) => {
  const chunks = [];
  let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  });
  req.on('end', () => resolve({ tooLarge: size > MAX_BODY, text: Buffer.concat(chunks).toString('utf8') }));
  req.on('error', () => resolve({ tooLarge: false, text: '' }));
});

export function createThebirdMcp({ supervisor, now = () => Date.now(), staleMs = 5000 } = {}) {
  const hub = thebirdHub({ ports: async () => (supervisor ? supervisor.status() : []), now, staleMs });

  const rpc = async (req, res) => {
    const { tooLarge, text } = await readBody(req);
    if (tooLarge) return sendJson(res, 413, { error: 'request body too large' });
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return sendJson(res, 200, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
    }
    const reply = await hub.server.handle(message);
    if (reply === null) return sendEmpty(res, 202);
    return sendJson(res, 200, reply);
  };

  const state = async (req, res) => {
    const { tooLarge, text } = await readBody(req);
    if (tooLarge) return sendJson(res, 413, { error: 'state body too large' });
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      return sendJson(res, 400, { error: 'state body is not JSON' });
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return sendJson(res, 400, { error: 'state body must be an object' });
    hub.store(value);
    return sendEmpty(res, 204);
  };

  return {
    async handle(req, res, pathname) {
      if (pathname === STATE_PATH) {
        if (req.method === 'POST') await state(req, res);
        else sendJson(res, 405, { error: 'method not allowed' });
        return true;
      }
      if (pathname !== ENDPOINT) return false;
      if (req.method === 'GET') sendJson(res, 200, { version: 1, name: 'thebird', transport: 'json-rpc-post', endpoint: ENDPOINT, tools: hub.server.summary });
      else if (req.method === 'POST') await rpc(req, res);
      else sendJson(res, 405, { error: 'method not allowed' });
      return true;
    },
  };
}
