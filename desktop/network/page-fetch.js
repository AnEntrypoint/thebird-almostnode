import { createReplyStreams } from './reply-streams.js';
import { utf8 } from '../../guest/network/bytes.js';

const SIMPLE = new Set(['accept', 'accept-language', 'content-language', 'content-type', 'range']);
const NEEDED = new Set([...SIMPLE, 'authorization', 'x-api-key', 'x-goog-api-key', 'anthropic-version', 'anthropic-beta', 'anthropic-dangerous-direct-browser-access', 'openai-beta', 'openai-organization', 'openai-project']);
const PROBED = new Set([...SIMPLE, 'anthropic-version', 'anthropic-beta', 'anthropic-dangerous-direct-browser-access']);
const CREDENTIALS = new Set(['authorization', 'x-api-key', 'x-goog-api-key']);
const ADDED = new Map([['api.anthropic.com', [['anthropic-dangerous-direct-browser-access', 'true']]]]);
const DROPPED = /^(host|connection|keep-alive|te|trailer|transfer-encoding|upgrade|expect|content-length|user-agent|accept-encoding|cookie|origin|referer|dnt|date|via|sec-.*|proxy-.*|npm-.*|pacote-.*|x-stainless-.*|b3|traceparent|tracestate|x-opencode-(client|project|session|session-id|request))$/;
const BODILESS = new Set(['GET', 'HEAD']);
const SIMPLE_TYPE = /^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)\b/i;

const simple = ([name, value]) => SIMPLE.has(name) && (name !== 'content-type' || SIMPLE_TYPE.test(value));

const RELAY = 'run `npx --yes github:AnEntrypoint/thebird-almostnode --pair` on your computer and open the link it prints';
const CLAUDE_SIGN_IN = 'no web page may sign in with a Claude account (an API key in ANTHROPIC_API_KEY works)';
const NEVER = new Map([
  ['opencode.ai', 'opencode Zen and Go let no web page call their models'],
  ['platform.claude.com', CLAUDE_SIGN_IN],
  ['console.anthropic.com', CLAUDE_SIGN_IN],
  ['chatgpt.com', 'no web page may use a ChatGPT account (an API key in OPENAI_API_KEY works)'],
]);

const never = (url, method) => (BODILESS.has(method) ? undefined : NEVER.get(new URL(url).hostname));

export const refusal = (url, method = 'GET') => {
  const { host, hostname } = new URL(url);
  if (hostname === 'localhost') return `thebird: no program on your computer answered at ${host}, or it does not allow this page (CORS): let it accept the origin ${location.origin} (Ollama: OLLAMA_ORIGINS, LM Studio: Enable CORS).`;
  if (never(url, method)) return `thebird: ${never(url, method)}. For a full network, ${RELAY}.`;
  const key = hostname === 'api.openai.com' && !BODILESS.has(method) ? ' It also hides its refusal of a wrong key from web pages: check the key.' : '';
  return `thebird: the browser may not reach ${host}: the site does not allow pages of other origins (CORS), or it did not answer.${key} ${hostname.endsWith('.debian.org') ? 'Get the program from conda-forge: conda install -y <name>. Otherwise, name' : 'Name'} a Wisp server in the settings, or ${RELAY}.`;
};

const refused = ({ url, method }) => {
  const reason = refusal(url, method);
  const [status, type, text] = never(url, method)
    ? [403, 'application/json', JSON.stringify({ type: 'error', error: { type: 'permission_error', message: reason } })]
    : [502, 'text/plain; charset=utf-8', reason];
  return new Response(utf8(`${text}\n`), { status, statusText: reason, headers: { 'content-type': type } });
};

const framed = (method, { type, status, headers }) => {
  const unpacked = headers.has('content-encoding') || (type === 'cors' && status !== 206 && method !== 'HEAD');
  return new Headers([...headers].filter(([name]) => name !== 'content-encoding' && !(unpacked && name === 'content-length')));
};

export const createPageFetch = ({ transport = (...args) => globalThis.fetch(...args) } = {}) => {
  const learned = new Set();
  const streams = createReplyStreams();

  const attempt = ({ url, method, body }, headers, signal) => transport(url, {
    method,
    headers,
    body: BODILESS.has(method) || !body?.length ? undefined : body,
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'follow',
  });

  const readable = (url, headers, signal) => attempt({ url, method: 'GET' }, headers.map(([name, value]) => [name, PROBED.has(name) ? value : 'probe']), signal)
    .then((response) => {
      response.body?.cancel().catch(() => {});
      return true;
    }, () => false);

  const answer = async (request, signal) => {
    const { hostname } = new URL(request.url);
    const kept = request.headers.filter(([name]) => !DROPPED.test(name));
    const wanted = [...kept, ...(ADDED.get(hostname) ?? []).filter(([name]) => !kept.some(([held]) => held === name))];
    const safe = BODILESS.has(request.method);
    const bare = safe && !wanted.some(([name]) => CREDENTIALS.has(name));
    const fewer = wanted.filter((header) => (bare ? simple(header) : NEEDED.has(header[0])));
    const optional = fewer.length < wanted.length;
    const way = `${bare ? 'bare' : 'needed'} ${hostname}`;
    const unsent = async () => !(await readable(request.url, wanted, signal)) && readable(request.url, fewer, signal);
    try {
      if (optional && learned.has(way)) return await attempt(request, fewer, signal);
      try {
        return await attempt(request, wanted, signal);
      } catch (error) {
        if (signal.aborted || !optional || !(safe || await unsent())) throw error;
        const response = await attempt(request, fewer, signal);
        learned.add(way);
        return response;
      }
    } catch (error) {
      if (signal.aborted) throw error;
      return refused(request);
    }
  };

  return {
    async fetch(request) {
      const response = await answer(request, this.signal);
      const { status, statusText, body } = response;
      return streams.hold({ status, statusText, headers: framed(request.method, response), body });
    },
    read: streams.read,
    cancel: streams.cancel,
    close: streams.close,
  };
};
