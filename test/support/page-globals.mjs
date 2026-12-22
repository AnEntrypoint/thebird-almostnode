import { readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
globalThis.Buffer = (await import('../../web/shims/buffer.js')).Buffer;
const realFetch = globalThis.fetch;
const typeOf = (url) => (url.endsWith('.wasm') ? 'application/wasm' : 'text/plain');
globalThis.fetch = async (url, options) => (String(url).startsWith('file:') ? new Response(readFileSync(new URL(url)), { headers: { 'content-type': typeOf(String(url)) } }) : realFetch(url, options));
