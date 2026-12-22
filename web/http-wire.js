import { getServer } from './engine/shims/http-server.js';
import { MessageParser } from './engine/shims/http-parser.js';
import { isListening, createConnection } from './engine/shims/net.js';
import { bareHost, isPageOrigin, portOf, isLocalHost } from './engine/shims/local-fetch.js';
import { encodeText } from './byte-text.js';

const PAGE_HEADERS = new Set(['host', 'content-length', 'accept-encoding', 'connection']);

export const fieldOf = (headers, name) => headers.find(([key]) => key.toLowerCase() === name)?.[1];

export const joinBytes = (parts) => {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
};

export const inThisPage = (url) => /^https?:$/.test(url.protocol) && isLocalHost(url.hostname) && (getServer(portOf(url)) !== undefined || isListening(portOf(url)) || !isPageOrigin(url));

const converse = (url, { method, path, version = '1.1', headers, body, bodiless, signal, onConnect, onHead, onBody }) => new Promise((resolve, reject) => {
  const socket = createConnection({ host: bareHost(url), port: portOf(url) });
  const reply = { heads: [], complete: false, expected: null, received: 0, failure: null };
  let settled = false;
  const settle = (failure) => {
    if (settled) return;
    settled = true;
    reply.failure = failure;
    signal?.removeEventListener('abort', aborted);
    socket.on('error', () => {});
    socket.destroy();
    resolve(reply);
  };
  const aborted = () => settle('aborted');
  const guarded = (task) => {
    try {
      task();
    } catch (error) {
      settled = true;
      socket.on('error', () => {});
      socket.destroy();
      reject(error);
    }
  };
  const parser = new MessageParser('response', {
    head: ({ statusCode, statusMessage, major, minor, headers: fields }) => {
      const pairs = [];
      for (let i = 0; i < fields.length; i += 2) pairs.push([fields[i], fields[i + 1]]);
      const head = { status: statusCode, message: statusMessage, version: `${major}.${minor}`, headers: pairs };
      const interim = statusCode < 200 && statusCode !== 101;
      reply.interim = interim;
      if (!interim) reply.expected = Number(pairs.find(([name]) => name.toLowerCase() === 'content-length')?.[1] ?? NaN);
      reply.heads.push(head);
      guarded(() => onHead?.(head));
      return interim || bodiless ? 'no-body' : undefined;
    },
    body: (bytes) => {
      reply.received += bytes.length;
      guarded(() => onBody?.(new Uint8Array(bytes)));
    },
    end: () => {
      if (reply.interim) return;
      reply.complete = true;
      settle(null);
    },
    upgrade: () => settle(null),
  }, { maxHeaderSize: 262144 });
  signal?.addEventListener('abort', aborted, { once: true });
  if (signal?.aborted) {
    aborted();
    return;
  }
  socket.on('connect', () => {
    guarded(() => onConnect?.(socket));
    if (settled) return;
    socket.write(encodeText(`${method} ${path} HTTP/${version}\r\n${headers.map(([name, value]) => `${name}:${value === '' ? '' : ` ${value}`}\r\n`).join('')}\r\n`));
    if (body?.length > 0) socket.write(headers.some(([name, value]) => name.toLowerCase() === 'transfer-encoding' && value === 'chunked') ? joinBytes([encodeText(`${body.length.toString(16)}\r\n`), body, encodeText('\r\n0\r\n\r\n')]) : body);
  });
  socket.on('data', (bytes) => {
    if (!settled && parser.feed(bytes)) settle('malformed');
  });
  const over = () => {
    if (settled) return;
    parser.finish();
    settle(reply.heads.length === 0 ? 'empty' : 'cut');
  };
  socket.on('end', over);
  socket.on('error', (error) => settle(error.code === 'ECONNREFUSED' ? 'refused' : 'reset'));
  socket.on('close', over);
});

const throughPage = async (url, { method, headers, body, signal, onHead, onBody }) => {
  const sent = new Headers();
  for (const [name, value] of headers) if (!PAGE_HEADERS.has(name.toLowerCase()) && !/^user-agent: (?:curl|Wget)\//i.test(`${name}: ${value}`)) sent.append(name, value);
  let response;
  try {
    response = await fetch(url, { method, headers: sent, signal, redirect: 'follow', ...(body !== null && method !== 'GET' && method !== 'HEAD' ? { body } : {}) });
  } catch (error) {
    return { heads: [], received: 0, failure: signal.aborted ? 'aborted' : 'unreachable', error };
  }
  const head = { status: response.status, message: response.statusText, version: '1.1', headers: [...response.headers], url: response.url };
  const reply = { heads: [head], received: 0, expected: Number(response.headers.get('content-length') ?? NaN), complete: false, failure: null };
  onHead(head);
  const reader = response.body?.getReader();
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      reply.received += value.length;
      onBody(value);
    }
    reply.complete = true;
  } catch (error) {
    if (!(error instanceof TypeError) && !signal.aborted) throw error;
    reply.failure = signal.aborted ? 'aborted' : 'cut';
  }
  return reply;
};

export const talk = (url, request) => (inThisPage(url) ? converse : throughPage)(url, request);
