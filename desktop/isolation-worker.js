const ISOLATION = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
const DOCUMENTS = new Set(['document', 'iframe', 'worker', 'sharedworker']);
const OLD_CACHES = /^thebird-/;
const NAMED_BY_CONTENT = /\/(assets\/[^/]+-[\w-]{8}\.\w+|seed\/[0-9a-f]{16}\.\w+|opt\/[0-9a-f]{20}(\.\w+)?)$/;
const GUEST_INDEX = new URL('opt/index.json', registration.scope).href;
const UNREACHED = `<!doctype html><meta name="viewport" content="width=device-width"><title>thebird is offline</title>
<body style="display:grid;place-content:center;min-height:90vh;margin:0 1.5rem;font:1rem/1.5 system-ui;color-scheme:light dark">
<h1>thebird is offline</h1><p>The machine starts from this site, and the site cannot be reached.<br>Your files are still in this browser.</p><p><a href="">Try again</a></p>
<script>addEventListener('online', () => location.reload())</script>`;

const kept = async (request) => {
  const response = await fetch(request, { cache: 'force-cache' });
  return response.ok ? response : fetch(request, { cache: 'reload' });
};

const isolated = async (request) => {
  const page = request.destination === 'document';
  const asked = NAMED_BY_CONTENT.test(new URL(request.url).pathname) ? kept(request) : fetch(request, page ? { cache: 'no-cache' } : undefined);
  const response = await asked.catch((error) => {
    if (!page) throw error;
    return new Response(UNREACHED, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
  if (response.type === 'opaqueredirect') return response;
  const { status, statusText, body } = response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(ISOLATION)) headers.set(name, value);
  return new Response(body, { status, statusText, headers });
};

let guestIndex = null;

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil((async () => {
  await clients.claim();
  for (const name of await caches.keys()) if (OLD_CACHES.test(name)) await caches.delete(name);
})()));
addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.destination === 'document') guestIndex = fetch(GUEST_INDEX, { cache: 'no-cache' }).catch(() => null);
  if (DOCUMENTS.has(request.destination)) event.respondWith(isolated(request));
  else if (NAMED_BY_CONTENT.test(url.pathname)) event.respondWith(kept(request));
  else if (request.url === GUEST_INDEX && guestIndex) {
    const early = guestIndex;
    guestIndex = null;
    event.respondWith(early.then((response) => (response?.ok ? response : fetch(request))));
  }
});
