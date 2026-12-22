import { createReplyStreams } from './reply-streams.js';
import { utf8 } from '../../guest/network/bytes.js';

const SIMPLE = new Set(['accept', 'accept-language', 'content-language', 'content-type', 'range']);
const DROPPED = /^(host|connection|keep-alive|te|trailer|transfer-encoding|upgrade|expect|content-length|user-agent|accept-encoding|cookie|origin|referer|dnt|date|via|sec-.*|proxy-.*|npm-.*|pacote-.*|x-stainless-.*)$/;
const BODILESS = new Set(['GET', 'HEAD']);
const SIMPLE_TYPE = /^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)\b/i;

const simple = ([name, value]) => SIMPLE.has(name) && (name !== 'content-type' || SIMPLE_TYPE.test(value));

export const refusal = (url) => {
  const { host, hostname } = new URL(url);
  return hostname === 'localhost'
    ? `thebird: no program on your computer answered at ${host}, or it does not allow this page (CORS): let it accept the origin ${location.origin} (Ollama: OLLAMA_ORIGINS, LM Studio: Enable CORS).`
    : `thebird: the browser may not reach ${host}: the site does not allow pages of other origins (CORS), or it did not answer. ${hostname.endsWith('.debian.org') ? 'Get the program from conda-forge: conda install -y <name>. Otherwise, a' : 'A'} Wisp server in the settings, or thebird served by its own relay, gives the machine a full network.`;
};

const framed = (method, { type, status, headers }) => {
  const unpacked = headers.has('content-encoding') || (type === 'cors' && status !== 206 && method !== 'HEAD');
  return new Headers([...headers].filter(([name]) => name !== 'content-encoding' && !(unpacked && name === 'content-length')));
};

export const createPageFetch = ({ transport = (...args) => globalThis.fetch(...args) } = {}) => {
  const plainOnly = new Set();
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

  const answer = async (request, signal) => {
    const { hostname } = new URL(request.url);
    const wanted = request.headers.filter(([name]) => !DROPPED.test(name));
    const bare = wanted.filter(simple);
    const optional = BODILESS.has(request.method) && !wanted.some(([name]) => name === 'authorization') && bare.length < wanted.length;
    try {
      if (optional && plainOnly.has(hostname)) return await attempt(request, bare, signal);
      try {
        return await attempt(request, wanted, signal);
      } catch (error) {
        if (signal.aborted || !optional) throw error;
        const response = await attempt(request, bare, signal);
        plainOnly.add(hostname);
        return response;
      }
    } catch (error) {
      if (signal.aborted) throw error;
      const reason = refusal(request.url);
      return new Response(utf8(`${reason}\n`), { status: 502, statusText: reason, headers: { 'content-type': 'text/plain; charset=utf-8' } });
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
