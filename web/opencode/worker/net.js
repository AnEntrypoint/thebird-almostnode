import { throughBirdman } from './birdman-fetch.js';
import { createPageFetch } from './network/page-fetch.js';
import { KEYED } from './words.js';

const SIGN_IN = new Set(['platform.claude.com', 'console.anthropic.com', 'chatgpt.com']);
const REFUSES_PAGES = new Set(['opencode.ai']);
const READS = new Set(['GET', 'HEAD']);

const explain = ({ hostname, host }, refused) => {
  if (hostname === 'localhost') return refused;
  if (SIGN_IN.has(hostname)) return `thebird: no web page may sign in with an account at ${host}: use an API key. ${KEYED}.`;
  const key = hostname === 'api.openai.com' ? ' OpenAI also hides its refusal of a wrong key from web pages: check the key.' : '';
  return `thebird: the page may not reach ${host}: it does not allow web pages (CORS), or it did not answer.${key} ${KEYED}.`;
};

export const createFetch = (native) => {
  const page = createPageFetch({ transport: native });

  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (!/^https?:$/.test(url.protocol) || url.origin === self.location.origin) return native(request);
    if (REFUSES_PAGES.has(url.hostname) && !READS.has(request.method)) return throughBirdman(request, init?.headers);
    const body = request.body ? new Uint8Array(await request.arrayBuffer()) : undefined;
    const reply = await page.fetch.call({ signal: request.signal }, { url: request.url, method: request.method, headers: [...request.headers], body });
    const chunks = reply.stream === null ? null : new ReadableStream({
      pull: async (controller) => {
        const value = await page.read(reply.stream);
        if (value === null) controller.close();
        else controller.enqueue(value);
      },
      cancel: () => page.cancel(reply.stream),
    });
    const blocked = reply.statusText.startsWith('thebird:');
    if (blocked) {
      await chunks?.cancel();
      return Response.json({ type: 'error', error: { type: 'permission_error', message: explain(url, reply.statusText) } }, { status: 403 });
    }
    return new Response([101, 204, 205, 304].includes(reply.status) ? null : chunks, { status: reply.status, statusText: reply.statusText, headers: reply.headers });
  };
};
