import { createPageFetch } from '../network/page-fetch.js';
import { spawn } from './shims/child_process.js';
import { KEYED, ZEN } from './words.js';

const SIGN_IN = new Set(['platform.claude.com', 'console.anthropic.com', 'chatgpt.com']);

const explain = ({ hostname, host }, refused) => {
  if (hostname === 'localhost') return refused;
  if (hostname === 'opencode.ai') return `thebird: ${ZEN}`;
  if (SIGN_IN.has(hostname)) return `thebird: no web page may sign in with an account at ${host}: use an API key. ${KEYED}.`;
  const key = hostname === 'api.openai.com' ? ' OpenAI also hides its refusal of a wrong key from web pages: check the key.' : '';
  return `thebird: the page may not reach ${host}: it does not allow web pages (CORS), or it did not answer.${key} ${KEYED}.`;
};

const quoted = (text) => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t')}"`;

const through = (request, body, signal) => new Promise((resolve, reject) => {
  const curl = spawn('curl', ['-sS', '-N', '-i', '--http1.1', '-K', '-'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const config = [`url = ${quoted(request.url)}`, `request = ${quoted(request.method)}`, 'header = "Expect:"', ...[...request.headers].map(([name, value]) => `header = ${quoted(`${name}: ${value}`)}`), ...(body ? [`data-binary = ${quoted(body)}`] : [])];
  let held = new Uint8Array();
  let errors = '';
  let controller;
  let answered = false;
  const stream = new ReadableStream({
    start: (value) => {
      controller = value;
    },
    cancel: () => curl.kill(),
  });
  const head = () => {
    for (let at = 3; at < held.length; at += 1) {
      if (held[at] !== 10 || held[at - 1] !== 13 || held[at - 2] !== 10 || held[at - 3] !== 13) continue;
      const lines = new TextDecoder().decode(held.subarray(0, at - 3)).split('\r\n');
      held = held.slice(at + 1);
      const status = Number(lines[0].split(' ')[1]);
      if (status < 200 || /connection established/i.test(lines[0])) return head();
      return { status, headers: lines.slice(1).map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]) };
    }
    return undefined;
  };
  curl.stderr.on('data', (chunk) => (errors += chunk));
  curl.stdout.on('data', (chunk) => {
    if (answered) return controller.enqueue(new Uint8Array(chunk));
    const joined = new Uint8Array(held.length + chunk.length);
    joined.set(held);
    joined.set(chunk, held.length);
    held = joined;
    const found = head();
    if (!found) return;
    answered = true;
    resolve(new Response([204, 304].includes(found.status) ? null : stream, { status: found.status, headers: found.headers }));
    if (held.length) controller.enqueue(held);
  });
  const abort = () => {
    curl.kill();
    if (answered) controller.error(signal.reason);
    else reject(signal.reason);
  };
  signal.addEventListener('abort', abort, { once: true });
  curl.on('error', reject);
  curl.on('close', (code) => {
    signal.removeEventListener('abort', abort);
    if (signal.aborted) return;
    if (!answered) return reject(new TypeError(`curl in the machine: ${errors.trim() || `ended with ${code}`}`));
    if (code) controller.error(new TypeError(errors.trim()));
    else controller.close();
  });
  curl.stdin.end(config.join('\n'));
});

export const createFetch = (native, { relayed }) => {
  const page = createPageFetch({ transport: native });
  const refused = new Set();

  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (!/^https?:$/.test(url.protocol) || url.origin === self.location.origin) return native(request);
    const body = request.body ? new Uint8Array(await request.arrayBuffer()) : undefined;
    const viaMachine = () => through(request, body && new TextDecoder().decode(body), request.signal);
    if (relayed && refused.has(url.host)) return viaMachine();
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
    if (blocked && relayed) {
      await chunks?.cancel();
      const answer = await viaMachine();
      refused.add(url.host);
      return answer;
    }
    if (blocked) {
      await chunks?.cancel();
      return Response.json({ type: 'error', error: { type: 'permission_error', message: explain(url, reply.statusText) } }, { status: 403 });
    }
    return new Response([101, 204, 205, 304].includes(reply.status) ? null : chunks, { status: reply.status, statusText: reply.statusText, headers: reply.headers });
  };
};
