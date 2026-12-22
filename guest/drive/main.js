import { readFileSync } from 'node:fs';

const { createServer } = process.getBuiltinModule('node:http');
const PORT = 7270;
const PAGES = { '/': ['index.html', 'text/html'], '/page.js': ['page.js', 'text/javascript'], '/words.js': ['words.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };

export const serve = (service) => createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (!PAGES[pathname]) return (await service).answer(pathname, request, response);
  const [file, type] = PAGES[pathname];
  return response.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-cache' }).end(readFileSync(new URL(file, import.meta.url)));
});

if (import.meta.main) {
  const service = Promise.withResolvers();
  serve(service.promise).listen(PORT, '127.0.0.1', async () => {
    const { startService } = await import('./service.js');
    service.resolve(startService());
  });
}
