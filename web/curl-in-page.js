import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { CURL_OPTIONS, CurlError, parseCurl, warning } from './curl-args.js';
import { CookieJar } from './curl-cookies.js';
import { expandUrl, fillName } from './curl-globs.js';
import { headerLines, inputReader, requestPlan, targetText, uploadBody } from './curl-request.js';
import { writeOut } from './curl-write-out.js';
import { decodeBytes, encodeText } from './byte-text.js';
import { fieldOf as field, inThisPage, joinBytes, talk } from './http-wire.js';
import { portOf } from './engine/shims/local-fetch.js';
import { reasonOf } from './shell-paths.js';

export const CORS_NOTE = 'the in-page shell reaches hosts that send CORS headers to this page, and localhost ports through the /__thebird/port/ proxy of this page';

const TRY_HELP = "curl: try 'curl --help' or 'curl --manual' for more information\n";
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const RETRIED = new Set([408, 429, 500, 502, 503, 504]);
const MAX_REDIRECTS = 50;
const DECODERS = { gzip: 'gzip', 'x-gzip': 'gzip', deflate: 'deflate' };

const portText = (url) => String(portOf(url));
const sleep = (seconds, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, seconds * 1000);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    resolve();
  }, { once: true });
});

const transcript = (merged) => {
  const parts = { stdout: [], stderr: [] };
  const add = (stream) => (text) => {
    if (text !== '') parts[merged ? 'stdout' : stream].push(text);
  };
  return { put: add('stdout'), say: add('stderr'), text: () => ({ stdout: parts.stdout.join(''), stderr: parts.stderr.join('') }) };
};

const parsedUrl = (text) => {
  if (text === '') throw new CurlError(3, 'URL rejected: Malformed input to a URL function');
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1].toLowerCase();
  if (scheme !== undefined && scheme !== 'http' && scheme !== 'https') throw new CurlError(1, `Protocol "${scheme}" not supported or disabled in libcurl`);
  const whole = scheme === undefined ? `http://${text}` : text;
  if (/^https?:\/\/(?:[/?#]|$)/i.test(whole)) throw new CurlError(3, 'URL rejected: No host part in the URL');
  if (/[\0-\x20\x7f]/.test(whole)) throw new CurlError(3, 'URL rejected: Malformed input to a URL function');
  try {
    return new URL(whole);
  } catch {
    const port = /:([^:\]]*)$/.exec(/^https?:\/\/([^/?#]*)/i.exec(whole)[1])?.[1] ?? '';
    throw new CurlError(3, /\D/.test(port) || Number(port) > 65535 ? 'URL rejected: Port number was not a decimal number between 0 and 65535' : 'URL rejected: Bad hostname');
  }
};

const withQueries = (query, queries) => (queries.length === 0 ? query : `?${[query.slice(1), ...queries].filter(Boolean).join('&')}`);

const authorityOf = (opts, url) => {
  if (opts['oauth2-bearer'] !== undefined) return `Bearer ${opts['oauth2-bearer']}`;
  const user = opts.user ?? (url.username || url.password ? `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}` : undefined);
  if (user === undefined) return null;
  return `Basic ${btoa(String.fromCharCode(...encodeText(user.includes(':') ? user : `${user}:`)))}`;
};

const headText = ({ version, status, message, headers }) => `HTTP/${version} ${status}${message === '' ? '' : ` ${message}`}\r\n${headers.map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`;

const decoded = async (bytes, encoding) => {
  const format = DECODERS[encoding?.trim().toLowerCase()];
  if (!format || bytes.length === 0) return bytes;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer());
};

const cutProblem = ({ expected, received }) => (Number.isNaN(expected) ? 'transfer closed with outstanding read data remaining' : `transfer closed with ${expected - received} bytes remaining to read`);

class Transfer {
  constructor(session, target, number) {
    const { opts, plan } = session;
    Object.assign(this, { session, target, number, opts, plan });
    this.asked = target.url;
    this.url = parsedUrl(target.url);
    const { host, path, query } = targetText(target.url, opts['path-as-is']);
    const named = target.upload !== undefined && target.upload !== '-' && query === '' && path.endsWith('/') ? `${path}${encodeURIComponent(posix.basename(target.upload))}` : path;
    this.path = `${named}${withQueries(query, plan.queries)}`;
    this.hostText = `${host}${this.url.port ? `:${this.url.port}` : ''}`;
    this.begun = performance.now();
    this.facts = { asked: target.url, number, url: '', status: 0, headers: [], headerSize: 0, requestSize: 0, uploaded: 0, connects: 0, redirects: 0, redirected: 0, connected: 0, started: 0, elapsed: 0, size: 0, method: '', scheme: '', exitCode: 0 };
    this.shown = [];
    this.kept = [];
  }

  since() {
    return (performance.now() - this.begun) / 1000;
  }

  note(line) {
    if (this.opts.verbose) this.session.log.say(`* ${line}\n`);
  }

  async run() {
    const { opts, facts, session } = this;
    const upload = this.target.upload;
    let { body, type } = this.plan;
    let method = this.plan.standard;
    if (upload !== undefined) {
      method = 'PUT';
      body = uploadBody(session.read, upload);
    }
    const [, sourceReferer = '', auto] = /^([^]*?)(;auto)?$/.exec(opts.referer ?? '');
    let referer = sourceReferer;
    const { origin } = this.url;
    const limit = opts['max-redirs'] ?? MAX_REDIRECTS;
    const follow = opts.location || opts['location-trusted'];
    for (;;) {
      const trusted = this.url.origin === origin || opts['location-trusted'];
      const sent = opts.request ?? method;
      const reply = await this.exchange({ method: sent, body, type, referer, authority: trusted ? authorityOf(opts, this.url) : null });
      const head = reply.heads.at(-1);
      const next = this.nextUrl(head);
      facts.redirectUrl = next && !follow ? next.href : '';
      if (!next || !follow || reply.failure !== null) {
        await this.finish(reply);
        return;
      }
      if (facts.redirects >= limit && limit !== -1) throw new CurlError(47, `Maximum (${limit}) redirects followed`);
      facts.redirects += 1;
      facts.redirected = this.since();
      this.note(`Issue another request to this URL: '${next.href}'`);
      if (auto) {
        const from = new URL(this.url);
        Object.assign(from, { username: '', password: '', hash: '' });
        referer = from.href;
      }
      this.url = next;
      Object.assign(this, { path: `${next.pathname}${next.search}`, hostText: next.host });
      this.kept = [];
      if ((head.status === 303 && method !== 'HEAD') || (head.status < 303 && method === 'POST')) {
        method = 'GET';
        body = null;
        type = null;
      }
    }
  }

  nextUrl(head) {
    const to = head && REDIRECTS.has(head.status) ? field(head.headers, 'location') : undefined;
    return to === undefined ? null : new URL(to, this.url);
  }

  async exchange({ method, body, type, referer, authority }) {
    const { opts, session, facts, url } = this;
    const { log, jar, signal } = session;
    const here = inThisPage(url);
    const cookies = [jar.forUrl(url), session.cookies.join(';')].filter(Boolean).join('; ');
    const headers = headerLines(opts, { hostText: this.hostText, custom: this.plan.custom, authority, cookies, body, type, referer, range: this.range() });
    const { path } = this;
    const version = opts['http1.0'] ? '1.0' : '1.1';
    Object.assign(facts, { url: this.effective(), method, referer, scheme: url.protocol.slice(0, -1).toUpperCase(), address: /^\[?::1\]?$/.test(url.hostname) ? '::1' : '127.0.0.1', port: portText(url) });
    const asked = () => {
      facts.connects += 1;
      facts.connected ||= this.since();
      const text = `${method} ${path} HTTP/${version}\r\n${headers.map(([name, value]) => `${name}:${value === '' ? '' : ` ${value}`}\r\n`).join('')}\r\n`;
      facts.requestSize += text.length;
      facts.uploaded = body?.length ?? 0;
      if (!opts.verbose) return;
      if (here) this.note(`Connected to ${url.hostname} (${facts.address}) port ${facts.port}`);
      log.say(text.replace(/[^\n]*\n/g, '> $&'));
      if (body?.length > 0) log.say(`} [${body.length} bytes data]\n`);
    };
    if (here && opts.verbose) {
      this.note(`Host ${url.hostname}:${facts.port} was resolved.`);
      this.note('IPv6: ::1');
      this.note('IPv4: 127.0.0.1');
      log.say(`*   Trying ${facts.address}:${facts.port}...\n`);
    } else if (!here) {
      this.note(`Fetching ${url.host} through the page`);
      asked();
    }
    let told = false;
    const onHead = (head) => {
      facts.started = this.since();
      const text = headText(head);
      Object.assign(facts, { status: head.status, version: head.version, headers: head.headers, headerSize: facts.headerSize + text.length, type: field(head.headers, 'content-type') });
      if (head.url && head.url !== this.url.href) {
        const arrived = new URL(head.url);
        Object.assign(this, { url: arrived, path: `${arrived.pathname}${arrived.search}`, hostText: arrived.host });
      }
      facts.url = this.effective();
      this.shown.push(text);
      this.following = Boolean(opts.location || opts['location-trusted']) && this.nextUrl(head) !== null;
      if (opts.verbose) log.say(`< HTTP/${head.version} ${head.status}${head.message === '' ? '' : ` ${head.message}`}\r\n`);
      for (const [name, value] of head.headers) {
        const cookie = name.toLowerCase() === 'set-cookie' && session.keeping ? jar.take(value, url) : null;
        if (cookie) this.note(`Added cookie ${cookie.name}="${cookie.value}" for domain ${cookie.domain}, path ${cookie.path}, expire ${cookie.expires}`);
        if (opts.verbose) log.say(`< ${name}: ${value}\r\n`);
      }
      if (opts.verbose) log.say('< \r\n');
      const length = Number(field(head.headers, 'content-length') ?? NaN);
      const from = Number(/^\d+/.exec(this.range() ?? '')?.[0] ?? 0);
      this.whole = opts['continue-at'] !== undefined && from > 0 && head.status === 200;
      if (this.whole && length !== from) throw new CurlError(33, "HTTP server doesn't seem to support byte ranges. Cannot resume.");
      if (opts['max-filesize'] !== undefined && length > opts['max-filesize']) throw new CurlError(63, 'Maximum file size exceeded');
    };
    const onBody = (bytes) => {
      if (opts.verbose && !told) log.say(this.following ? '* Ignoring the response-body\n' : `{ [${bytes.length} bytes data]\n`);
      told = true;
      this.kept.push(bytes);
    };
    const reply = await talk(url, { method, path, version, headers, body, bodiless: opts.head === true, signal, onConnect: asked, onHead, onBody });
    if (reply.complete && here) this.note(`Connection #${session.connections++} to host ${url.hostname} left intact`);
    return reply;
  }

  effective() {
    return `${this.url.protocol}//${this.hostText}${this.path}`;
  }

  range() {
    const { range } = this.opts;
    const from = this.opts['continue-at'];
    if (from === undefined) return range;
    if (from !== '-') return `${from}-`;
    const size = this.resumed();
    return size > 0 ? `${size}-` : undefined;
  }

  resumed() {
    const file = this.file();
    if (file === null) return 0;
    try {
      return fs.statSync(fs.pathFrom(this.session.cwd, file)).size;
    } catch {
      return 0;
    }
  }

  file() {
    const { output } = this.target;
    if (output === undefined || output === '-') return null;
    const { opts } = this;
    let name = output === null ? posix.basename(new URL(this.asked.includes('://') ? this.asked : `http://${this.asked}`).pathname) : fillName(output, this.target.picks);
    if (output === null && opts['remote-header-name']) name = /filename="?([^";]+)/i.exec(field(this.facts.headers, 'content-disposition') ?? '')?.[1].split('/').at(-1) ?? name;
    if (name === '') throw Object.assign(new CurlError(23, 'Failed writing received data to disk/application'), { before: 'Remote file name has no length' });
    return opts['output-dir'] === undefined ? name : posix.join(opts['output-dir'], name);
  }

  async finish(reply) {
    const { opts, session, facts } = this;
    const { log } = session;
    const failing = facts.status >= 400 && (opts.fail || opts['fail-with-body']);
    const heads = this.shown.join('');
    if (opts['dump-header'] !== undefined && this.shown.length > 0) {
      if (opts['dump-header'] === '-') log.put(heads);
      else session.save(opts['dump-header'], encodeText(heads), session.dumped);
      session.dumped = true;
    }
    const problem = this.problem(reply);
    const encoding = field(facts.headers, 'content-encoding');
    const bytes = failing && opts.fail ? new Uint8Array() : await decoded(joinBytes(this.kept), opts.compressed && inThisPage(this.url) ? encoding : undefined);
    facts.size = bytes.length;
    const front = (opts.include || opts.head) && !(failing && opts.fail) && heads !== '' ? encodeText(heads) : new Uint8Array();
    if (reply.heads.length > 0 && !this.whole) this.deliver(joinBytes([front, bytes]));
    if (problem) {
      if (reply.failure === 'refused') this.note(`connect to ${facts.address} port ${facts.port} failed: Connection refused`);
      this.note(problem.message);
      this.note('Closing connection');
      throw problem;
    }
    if (failing) throw new CurlError(22, `The requested URL returned error: ${facts.status}`);
  }

  deliver(bytes) {
    const { session, facts } = this;
    const file = this.file();
    facts.file = file ?? '';
    if (file === null) session.log.put(decodeBytes(bytes));
    else if (file !== '/dev/null') session.save(file, bytes, this.opts['continue-at'] !== undefined && facts.status === 206, this.opts['create-dirs']);
  }

  problem(reply) {
    const { url, session } = this;
    const after = `after ${Math.round(this.since() * 1000)}`;
    switch (reply.failure) {
      case null: return null;
      case 'refused': return new CurlError(7, `Failed to connect to ${url.hostname} port ${portText(url)} ${after} ms: Couldn't connect to server`);
      case 'empty': return new CurlError(52, 'Empty reply from server');
      case 'cut': return new CurlError(18, cutProblem(reply));
      case 'reset': return new CurlError(56, 'Recv failure: Connection reset by peer');
      case 'malformed': return new CurlError(reply.heads.length === 0 ? 1 : 56, reply.heads.length === 0 ? 'Received HTTP/0.9 when not allowed' : 'Malformed encoding found in chunked-encoding');
      case 'unreachable': return new CurlError(6, `could not fetch from ${url.host}: ${CORS_NOTE} (${reply.error?.message})`);
      default: return session.cancelled() ? new CurlError(143, 'cancelled') : new CurlError(28, `Operation timed out ${after} milliseconds with ${reply.received}${reply.expected > 0 ? ` out of ${reply.expected}` : ''} bytes received`);
    }
  }
}

const mayRetry = (opts, error, status) => {
  if (opts['retry-all-errors'] && error) return 'any error';
  if (error?.exitCode === 28) return 'timeout';
  if (error?.exitCode === 7 && opts['retry-connrefused']) return 'connection refused';
  if (RETRIED.has(status) && (!error || error.exitCode === 22)) return 'HTTP error';
  return null;
};

const targetsOf = (opts) => {
  const outputs = [...opts.outputs];
  const uploads = [...opts.uploads];
  return opts.urls.flatMap((text) => {
    const output = outputs.length > 0 ? outputs.shift() : opts['remote-name-all'] ? null : undefined;
    const upload = uploads.shift();
    return (opts.globoff ? [{ url: text, picks: [] }] : expandUrl(text)).map((each) => ({ ...each, output, upload }));
  });
};

const sessionOf = (opts, { cwd, signal, stdin, merged }) => {
  const log = transcript(merged);
  const read = inputReader(cwd, stdin);
  const jar = new CookieJar();
  const cookies = [];
  for (const value of opts.cookies) {
    if (value.includes('=')) cookies.push(value);
    else if (value !== '') {
      try {
        jar.load(new TextDecoder().decode(read(value)));
      } catch {
        continue;
      }
    }
  }
  if (opts['junk-session-cookies']) jar.cookies = jar.cookies.filter(({ expires }) => expires !== 0);
  const save = (name, bytes, append = false, folders = false) => {
    const path = fs.pathFrom(cwd, name);
    try {
      if (folders) fs.mkdirSync(posix.dirname(path), { recursive: true });
      fs.writeFileSync(path, bytes, { flag: append ? 'a' : 'w' });
    } catch (error) {
      throw Object.assign(new CurlError(23, 'Failure writing output to destination'), { warning: `Failed to open the file ${name}: ${reasonOf(error)}` });
    }
  };
  return { opts, cwd, log, read, jar, cookies, save, connections: 0, dumped: false, keeping: opts.cookies.length > 0 || opts['cookie-jar'] !== undefined, plan: requestPlan(opts, read), cancelled: () => signal?.aborted === true };
};

const timed = (signal, seconds) => {
  const deadline = seconds > 0 ? AbortSignal.timeout(Math.round(seconds * 1000)) : null;
  const signals = [signal, deadline].filter(Boolean);
  return signals.length === 1 ? signals[0] : AbortSignal.any(signals);
};

const tell = (log, opts, error) => {
  if (error.before && (!opts.silent || opts['show-error'])) log.say(`curl: ${error.before}\n${error.exitCode === 26 ? TRY_HELP : ''}`);
  if (error.warning && !opts.silent) log.say(warning(error.warning));
  if (!opts.silent || opts['show-error']) log.say(`curl: (${error.exitCode}) ${error.message}\n`);
};

const attempt = async (session, target, number, signal) => {
  const { opts, log } = session;
  let tries = opts.retry ?? 0;
  let delay = opts['retry-delay'] || 1;
  for (;;) {
    session.signal = timed(signal, opts['max-time'] ?? opts['connect-timeout']);
    let transfer = null;
    let error = null;
    try {
      transfer = new Transfer(session, target, number);
      await transfer.run();
    } catch (thrown) {
      if (!(thrown instanceof CurlError)) throw thrown;
      error = thrown;
    }
    if (session.cancelled()) return 143;
    const { facts } = transfer ?? { facts: null };
    if (error) tell(log, opts, error);
    const why = tries > 0 ? mayRetry(opts, error, facts?.status) : null;
    if (why === null) {
      if (opts['write-out'] !== undefined && facts) {
        Object.assign(facts, { exitCode: error?.exitCode ?? 0, problem: error?.message, elapsed: transfer.since() });
        const format = opts['write-out'].startsWith('@') ? new TextDecoder().decode(session.read(opts['write-out'].slice(1))) : opts['write-out'];
        writeOut(format, facts, log);
      }
      return error?.exitCode ?? 0;
    }
    if (!opts.silent) log.say(`Warning: Problem : ${why}. Will retry in ${delay} seconds. ${tries} retries left.\n`);
    await sleep(delay, signal);
    if (session.cancelled()) return 143;
    tries -= 1;
    if (!opts['retry-delay']) delay = Math.min(delay * 2, 600);
  }
};

const helpText = (category) => {
  if (category === undefined) return `Usage: curl [options...] <url>\n -d, --data <data>          HTTP POST data\n -f, --fail                 Fail fast with no output on HTTP errors\n -h, --help <category>      Get help for commands\n -i, --include              Include protocol response headers in the output\n -o, --output <file>        Write to file instead of stdout\n -O, --remote-name          Write output to a file named as the remote file\n -s, --silent               Silent mode\n -T, --upload-file <file>   Transfer local FILE to destination\n -u, --user <user:password> Server user and password\n -A, --user-agent <name>    Send User-Agent <name> to server\n -v, --verbose              Make the operation more talkative\n -V, --version              Show version number and quit\n\nUse "--help all" for every option this curl knows.\n`;
  const { FLAGS, ACCEPTED, VALUES, ACCEPTED_VALUES } = CURL_OPTIONS;
  const line = (value) => ([name, letter]) => ({ name, text: `${letter ? ` -${letter},` : '    '} --${name}${value}\n` });
  const known = [...FLAGS.map(line('')), ...VALUES.map(line(' <value>'))];
  const ignored = [...ACCEPTED.map(line('')), ...ACCEPTED_VALUES.map(line(' <value>'))];
  const listed = (lines) => lines.sort((one, two) => (one.name < two.name ? -1 : 1)).map(({ text }) => text).join('');
  return `Usage: curl [options...] <url>\n${listed(known)}\nAccepted, without effect in a page:\n${listed(ignored)}`;
};

export async function curlBuiltin(argv, { cwd, signal, stdin, merged }) {
  if (['-h', '--help'].includes(argv.at(-1)) || ['-h', '--help'].includes(argv[0])) return { stdout: helpText(argv[argv.findIndex((arg) => arg === '-h' || arg === '--help') + 1]), stderr: '', exitCode: 0 };
  let opts;
  let session;
  let targets;
  try {
    opts = parseCurl(argv);
    session = sessionOf(opts, { cwd, signal, stdin, merged });
    targets = targetsOf(opts);
  } catch (error) {
    if (!(error instanceof CurlError)) throw error;
    const quiet = !error.usage && opts?.silent && !opts['show-error'];
    const label = error.bare ? 'curl: ' : `curl: (${error.exitCode}) `;
    const warned = error.warning && !error.silent ? warning(error.warning) : '';
    const text = quiet ? '' : `${warned}${error.message === '' ? '' : `${label}${error.message}\n`}${error.usage ? TRY_HELP : ''}`;
    return { stdout: merged ? text : '', stderr: merged ? '' : text, exitCode: error.exitCode };
  }
  let exitCode = 0;
  for (const [number, target] of targets.entries()) {
    exitCode = await attempt(session, target, number, signal);
    if (session.cancelled() || (exitCode !== 0 && opts['fail-early'])) break;
  }
  if (opts['cookie-jar'] === '-') session.log.put(session.jar.text());
  else if (opts['cookie-jar'] !== undefined && !session.cancelled()) {
    try {
      session.save(opts['cookie-jar'], encodeText(session.jar.text()));
    } catch (error) {
      if (!opts.silent) session.log.say(warning(error.warning));
    }
  }
  const { stdout, stderr } = session.log.text();
  if (session.cancelled()) throw Object.assign(new Error('cancelled'), { exitCode: 143, stdout, stderr });
  return { stdout, stderr, exitCode };
}
