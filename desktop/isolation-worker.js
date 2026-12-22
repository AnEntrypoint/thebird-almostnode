const ISOLATION = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
const DOCUMENTS = new Set(['document', 'iframe', 'worker', 'sharedworker']);
const OLD_CACHES = /^thebird-site-/;

const isolated = async (request) => {
  const response = await fetch(request);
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
