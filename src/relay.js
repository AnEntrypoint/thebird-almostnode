import { createServer } from 'node:http';
import sirv from 'sirv';
import { serveWisp, WISP_PATH } from './wisp.js';

const ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };

export const startRelay = async ({ site, host = '127.0.0.1', port = 0 }) => {
  const files = sirv(site, { dev: true, setHeaders: (response) => response.setHeaders(new Map(Object.entries(ISOLATED))) });
  const server = createServer((request, response) => files(request, response, () => response.writeHead(404, ISOLATED).end('not found\n')));
  serveWisp(server);
  const sockets = new Set();
  server.on('connection', (socket) => sockets.add(socket.on('close', () => sockets.delete(socket))));
  server.on('upgrade', ({ url }, socket) => url.split('?')[0] === WISP_PATH || socket.destroy());
  await new Promise((ok, fail) => server.once('error', fail).listen(port, host, ok));
  return {
    url: `http://${host}:${server.address().port}/`,
    close() {
      for (const socket of sockets) socket.destroy();
      return new Promise((ok) => server.close(ok));
    },
  };
};
