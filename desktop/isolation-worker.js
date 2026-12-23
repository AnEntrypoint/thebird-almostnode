const ISOLATION = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
const DOCUMENTS = new Set(['document', 'iframe', 'worker', 'sharedworker']);
const OLD_CACHES = /^thebird-/;
const UNREACHED = `<!doctype html><meta name="viewport" content="width=device-width"><title>thebird is offline</title>
<body style="display:grid;place-content:center;min-height:90vh;margin:0 1.5rem;font:1rem/1.5 system-ui;color-scheme:light dark">
<h1>thebird is offline</h1><p>The machine starts from this site, and the site cannot be reached.<br>Your files are still in this browser.</p><p><a href="">Try again</a></p>
<script>addEventListener('online', () => location.reload())</script>`;

const isolated = async (request) => {
  const page = request.destination === 'document';
  const response = await fetch(request, page ? { cache: 'no-cache' } : undefined).catch((error) => {
    if (!page) throw error;
    return new Response(UNREACHED, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
  if (response.type === 'opaqueredirect') return response;
  const { status, statusText, body } = response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(ISOLATION)) headers.set(name, value);
  return new Response(body, { status, statusText, headers });
};

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil((async () => {
  await clients.claim();
  for (const name of await caches.keys()) if (OLD_CACHES.test(name)) await caches.delete(name);
})()));
addEventListener('fetch', (event) => {
  const { request } = event;
  if (DOCUMENTS.has(request.destination) && new URL(request.url).origin === location.origin) event.respondWith(isolated(request));
});
