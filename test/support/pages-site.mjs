import { createServer } from 'node:http';
import sirv from 'sirv';

export const servePages = async (folder, base, gate = () => true) => {
  let answers = 0;
  const files = sirv(folder, { dev: true, setHeaders: (response) => response.setHeader('etag', `"${answers += 1}"`).setHeader('cache-control', 'max-age=600') });
  const missing = (response) => response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>404</h1>');
  const server = createServer(async (request, response) => {
    if (!await gate(request.url)) return request.socket.destroy();
    if (!request.url.startsWith(base)) return missing(response);
    request.url = request.url.slice(base.length - 1);
    if (request.headers['if-range']) delete request.headers.range;
    return files(request, response, () => missing(response));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}${base}`,
    close() {
      server.closeAllConnections();
      return new Promise((ok) => server.close(ok));
    },
  };
};
