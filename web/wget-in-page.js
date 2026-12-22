import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { decodeBytes, encodeText } from './byte-text.js';
import { inputReader } from './curl-request.js';
import { CORS_NOTE } from './curl-in-page.js';
import { fieldOf, inThisPage, joinBytes, talk } from './http-wire.js';
import { portOf } from './engine/shims/local-fetch.js';
import { reasonOf } from './shell-paths.js';

const VERSION = '1.21.4';
const USAGE = "Usage: wget [OPTION]... [URL]...\n\nTry `wget --help' for more options.\n";
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const FLAGS = { quiet: 'q', verbose: 'v', 'no-verbose': 'nv', 'server-response': 'S', spider: '', 'no-clobber': 'nc', continue: 'c', timestamping: 'N', 'content-on-error': '', 'force-directories': 'x', 'no-directories': 'nd', 'retry-connrefused': '', 'content-disposition': '', 'trust-server-names': '', 'auth-no-challenge': '' };
const ACCEPTED = { 'no-check-certificate': '', 'inet4-only': '4', 'inet6-only': '6', 'no-proxy': '', 'no-cache': '', 'no-cookies': '', 'show-progress': '', 'no-hsts': '', 'no-http-keep-alive': '', 'no-config': '', 'no-dns-cache': '', 'no-use-server-timestamps': '', 'https-only': '', 'no-host-directories': 'nH', 'no-iri': '', 'keep-session-cookies': '', debug: 'd' };
const VALUES = { 'output-document': 'O', 'output-file': 'o', 'append-output': 'a', 'directory-prefix': 'P', timeout: 'T', 'connect-timeout': '', 'read-timeout': '', tries: 't', 'user-agent': 'U', header: '', 'post-data': '', 'post-file': '', method: '', 'body-data': '', 'body-file': '', user: '', password: '', 'http-user': '', 'http-password': '', 'input-file': 'i', 'max-redirect': '', referer: '', waitretry: '' };
const ACCEPTED_VALUES = { 'dns-timeout': '', wait: 'w', 'limit-rate': '', progress: '', 'secure-protocol': '', 'ca-certificate': '', 'ca-directory': '', 'local-encoding': '', 'remote-encoding': '', execute: 'e', 'prefer-family': '', compression: '', 'restrict-file-names': '' };
const CRAWLING = { recursive: 'r', mirror: 'm', 'page-requisites': 'p', 'convert-links': 'k', 'span-hosts': 'H', 'no-parent': 'np', level: 'l', accept: 'A', reject: 'R', 'adjust-extension': 'E' };
const TIMES = new Set(['timeout', 'connect-timeout', 'read-timeout', 'waitretry']);

const LONG = new Map();
const SHORT = new Map();
for (const [kind, table] of [['flag', FLAGS], ['accepted', ACCEPTED], ['value', VALUES], ['accepted-value', ACCEPTED_VALUES], ['crawling', CRAWLING]]) for (const [name, letters] of Object.entries(table)) {
  LONG.set(name, { kind, name });
  if (letters) SHORT.set(letters, { kind, name });
}

class WgetError extends Error {
  constructor(exitCode, message, { retry = false } = {}) {
    super(message);
    Object.assign(this, { exitCode, retry });
  }
}

const usage = (message, exitCode = 2) => new WgetError(exitCode, `wget: ${message}\n${USAGE}`);
const quoted = (text) => `\u2018${text}\u2019`;
const pad = (number) => String(number).padStart(2, '0');
const stamp = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
const human = (size) => {
  let value = size;
  for (const unit of ['', 'K', 'M', 'G']) {
    if (value < 1024 || unit === 'G') return unit === '' ? String(size) : `${value < 10 ? value.toFixed(1) : Math.round(value)}${unit}`;
    value /= 1024;
  }
  return String(size);
};
const rate = (size, seconds) => {
  let value = size / Math.max(seconds, 1e-6);
  for (const unit of ['B', 'KB', 'MB', 'GB']) {
    if (value < 1024 || unit === 'GB') return `${value < 10 ? value.toFixed(2) : value < 100 ? value.toFixed(1) : Math.round(value)} ${unit}/s`;
    value /= 1024;
  }
  return '';
};

const namedOption = (word) => {
  if (LONG.has(word)) return LONG.get(word);
  const near = [...LONG.keys()].filter((name) => name.startsWith(word));
  if (near.length === 1) return LONG.get(near[0]);
  throw usage(near.length === 0 ? `unrecognized option '--${word}'` : `option '--${word}' is ambiguous; possibilities: ${near.map((name) => `'--${name}'`).join(' ')}`);
};

export const parseWget = (argv) => {
  const opts = { urls: [], headers: [] };
  const take = (option, value) => {
    if (option.kind === 'crawling') throw new WgetError(2, `wget: ${option.name}: following links is not supported in the in-page shell; name each URL\n`);
    if (option.kind === 'flag') opts[option.name] = true;
    if (option.kind !== 'value') return;
    if (TIMES.has(option.name) && !/^\d*\.?\d+[smhd]?$/.test(value)) throw new WgetError(2, `wget: --${option.name}: Invalid time period ${quoted(value)}\n`);
    if ((option.name === 'tries' || option.name === 'max-redirect') && !/^(?:\d+|inf)$/.test(value)) throw new WgetError(2, `wget: --${option.name}: Invalid number ${quoted(value)}.\n`);
    if (option.name === 'header') opts.headers.push(value);
    else opts[option.name] = value;
  };
  const valued = ({ kind, name }) => kind === 'value' || kind === 'accepted-value' || ['level', 'accept', 'reject'].includes(name);
  let plain = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (plain || !arg.startsWith('-') || arg === '-') opts.urls.push(arg);
    else if (arg === '--') plain = true;
    else if (arg.startsWith('--')) {
      const [, word, , given] = /^--([^=]*)(=([^]*))?$/.exec(arg);
      const option = namedOption(word);
      if (!valued(option)) {
        if (given !== undefined) throw usage(`option '--${option.name}' doesn't allow an argument`);
        take(option);
      } else if (given === undefined && i + 1 >= argv.length) throw usage(`option '--${option.name}' requires an argument`);
      else take(option, given ?? argv[++i]);
    } else {
      for (let j = 1; j < arg.length; j++) {
        const pair = SHORT.has(arg.slice(j, j + 2)) && arg.length > j + 1;
        const letters = pair ? arg.slice(j, j + 2) : arg[j];
        const option = SHORT.get(letters);
        if (!option) throw usage(`invalid option -- '${arg[j]}'`);
        j += letters.length - 1;
        if (!valued(option)) take(option);
        else {
          if (j + 1 >= arg.length && i + 1 >= argv.length) throw usage(`option requires an argument -- '${letters}'`);
          take(option, j + 1 < arg.length ? arg.slice(j + 1) : argv[++i]);
          break;
        }
      }
    }
  }
  return opts;
};

const secondsOf = (text) => (text === undefined ? undefined : Number.parseFloat(text) * ({ m: 60, h: 3600, d: 86400 }[text.at(-1)] ?? 1));

const addressOf = (text) => {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1].toLowerCase();
  if (scheme !== undefined && scheme !== 'http' && scheme !== 'https') throw new WgetError(1, `${text}: Unsupported scheme.\n`);
  const whole = scheme === undefined ? `http://${text}` : text;
  if (/^https?:\/\/(?:[/?#]|$)/i.test(whole)) throw new WgetError(1, `${whole}: Invalid host name.\n`);
  try {
    return new URL(whole);
  } catch {
    throw new WgetError(1, `${whole}: ${/:\d*[^\d/?#@][^/?#@]*(?:[/?#]|$)|:\d{6,}/.test(whole.slice(8)) ? 'Bad port number' : 'Invalid host name'}.\n`);
  }
};

const bodyOf = (opts, read) => {
  const text = opts['post-data'] ?? opts['body-data'];
  if (text !== undefined) return encodeText(text);
  const file = opts['post-file'] ?? opts['body-file'];
  if (file === undefined) return null;
  try {
    return read(file);
  } catch (error) {
    throw new WgetError(3, `BODY data file ${quoted(file)} missing: ${reasonOf(error)}\n`);
  }
};

const requestHeaders = (opts, { url, body, authority }) => {
  const lines = [['Host', url.host], ['User-Agent', opts['user-agent'] ?? `Wget/${VERSION}`], ['Accept', '*/*'], ['Accept-Encoding', 'identity']];
  if (opts.resumed > 0) lines.push(['Range', `bytes=${opts.resumed}-`]);
  if (opts.referer) lines.push(['Referer', opts.referer]);
  if (authority) lines.push(['Authorization', authority]);
  lines.push(['Connection', 'Keep-Alive']);
  if (body) lines.push(['Content-Type', 'application/x-www-form-urlencoded'], ['Content-Length', String(body.length)]);
  for (const header of opts.headers) {
    const at = header.indexOf(':');
    if (at < 1) throw new WgetError(2, `wget: --header: Invalid header ${quoted(header)}.\n`);
    const [name, value] = [header.slice(0, at).trim(), header.slice(at + 1).trim()];
    const known = lines.find(([key]) => key.toLowerCase() === name.toLowerCase());
    if (known) known[1] = value;
    else lines.push([name, value]);
  }
  return lines.filter(([name, value]) => name !== 'User-Agent' || value !== '');
};

const pause = (seconds, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, seconds * 1000);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    resolve();
  }, { once: true });
});

class Download {
  constructor(session, text) {
    const { opts } = session;
    Object.assign(this, { session, opts, asked: text, url: addressOf(text) });
    this.body = bodyOf(opts, session.read);
    this.method = opts.method?.toUpperCase() ?? (opts['post-data'] !== undefined || opts['post-file'] !== undefined ? 'POST' : opts.spider ? 'HEAD' : 'GET');
    const user = opts['http-user'] ?? opts.user ?? decodeURIComponent(this.url.username);
    const password = opts['http-password'] ?? opts.password ?? decodeURIComponent(this.url.password);
    this.credentials = user ? `Basic ${btoa(String.fromCharCode(...encodeText(`${user}:${password}`)))}` : null;
  }

  say(text) {
    if (!this.opts.quiet && !this.opts['no-verbose']) this.session.log(text);
  }

  brief(text) {
    if (!this.opts.quiet) this.session.log(text);
  }

  shown() {
    const url = new URL(this.url);
    Object.assign(url, { username: '', password: url.password ? '*password*' : '', hash: '' });
    return url.href;
  }

  fileName() {
    const { opts } = this;
    const plain = opts['trust-server-names'] ? this.url : addressOf(this.asked);
    const last = plain.pathname.split('/').at(-1);
    let name;
    try {
      name = decodeURIComponent(last);
    } catch {
      name = last;
    }
    name = `${name || 'index.html'}${plain.search}`.replaceAll('/', '%2F');
    const given = opts['content-disposition'] ? /filename="?([^";]+)/i.exec(fieldOf(this.head.headers, 'content-disposition') ?? '')?.[1].split('/').at(-1) : undefined;
    const folders = opts['force-directories'] ? posix.join(plain.host.replace(':', '+'), posix.dirname(plain.pathname)) : '';
    return posix.join(opts['directory-prefix'] ?? '', folders, given ?? name);
  }

  exists(name) {
    return fs.existsSync(fs.pathFrom(this.session.cwd, name));
  }

  freeName(name) {
    if (!this.exists(name) || this.opts.continue || this.opts.timestamping) return name;
    let count = 1;
    while (this.exists(`${name}.${count}`)) count += 1;
    return `${name}.${count}`;
  }

  async run() {
    const { opts, session } = this;
    const wanted = opts['output-document'] === undefined ? this.fileName.call({ ...this, opts, asked: this.asked, url: this.url, head: { headers: [] } }) : null;
    if (wanted !== null && opts['no-clobber'] && this.exists(wanted)) {
      this.say(`File ${quoted(wanted)} already there; not retrieving.\n\n`);
      return;
    }
    if (opts.continue && wanted !== null && this.exists(wanted)) opts.resumed = fs.statSync(fs.pathFrom(session.cwd, wanted)).size;
    if (opts.spider) this.say('Spider mode enabled. Check if remote file exists.\n');
    const tries = opts.tries === undefined ? 20 : opts.tries === '0' || opts.tries === 'inf' ? Infinity : Number(opts.tries);
    for (let count = 1; ; count += 1) {
      try {
        await this.follow(count);
        return;
      } catch (error) {
        if (!(error instanceof WgetError)) throw error;
        const last = !error.retry || count >= tries;
        this.say(`${error.message}${error.retry ? `${last ? 'Giving up' : 'Retrying'}.\n\n` : ''}`);
        if (last) throw new WgetError(error.exitCode, '');
        await pause(Math.min(count, secondsOf(opts.waitretry) ?? 10), session.signal);
        if (session.signal?.aborted) throw new WgetError(143, '');
      }
    }
  }

  async follow(count) {
    const { opts } = this;
    const limit = Number(opts['max-redirect'] ?? 20);
    let challenged = false;
    for (let hops = 0; ;) {
      const reply = await this.exchange(count, challenged);
      const { head } = this;
      const to = REDIRECTS.has(head.status) ? fieldOf(head.headers, 'location') : undefined;
      if (head.status === 401 && this.credentials && !challenged && /^\s*basic/i.test(fieldOf(head.headers, 'www-authenticate') ?? '')) {
        challenged = true;
        this.say(`Authentication selected: ${fieldOf(head.headers, 'www-authenticate')}\n`);
      } else if (to === undefined) {
        this.finish(reply);
        return;
      } else {
        this.say(`Location: ${to}${hops >= limit ? '' : ' [following]'}\n`);
        if (hops >= limit) throw new WgetError(8, `${limit} redirections exceeded.\n`);
        hops += 1;
        this.url = new URL(to, this.url);
        if (head.status < 304 && this.method === 'POST') Object.assign(this, { method: 'GET', body: null });
      }
    }
  }

  async exchange(count, challenged) {
    const { opts, session, url, method, body } = this;
    const { hostname, host } = url;
    const port = portOf(url);
    const here = inThisPage(url);
    const limit = secondsOf(opts.timeout ?? opts['read-timeout'] ?? opts['connect-timeout']);
    const deadline = limit > 0 ? AbortSignal.timeout(Math.round(limit * 1000)) : null;
    const signal = AbortSignal.any([session.signal, deadline].filter(Boolean));
    const [day, time] = stamp().split(' ');
    this.say(`--${day} ${time}--  ${count > 1 ? `(try:${String(count).padStart(2)})  ` : ''}${this.shown()}\n`);
    if (here && !session.reached.has(host)) this.say(`Resolving ${hostname} (${hostname})... 127.0.0.1\nConnecting to ${hostname} (${hostname})|127.0.0.1|:${port}... `);
    else this.say(here ? `Reusing existing connection to ${hostname}:${port}.\n` : `Fetching ${host} through the page... `);
    let begun = performance.now();
    const kept = [];
    const awaiting = () => {
      if (here && !session.reached.has(host)) this.say('connected.\n');
      if (here) session.reached.add(host);
      this.say('HTTP request sent, awaiting response... ');
    };
    const reply = await talk(url, {
      method,
      path: `${url.pathname}${url.search}`,
      headers: requestHeaders(opts, { url, body, authority: challenged || (this.credentials && opts['auth-no-challenge']) ? this.credentials : null }),
      body,
      bodiless: method === 'HEAD',
      signal,
      onConnect: awaiting,
      onHead: (head) => {
        this.head = head;
        if (head.url) this.url = new URL(head.url);
        const line = `${head.status}${head.message === '' ? '' : ` ${head.message}`}`;
        if (opts['server-response']) this.brief(`${opts['no-verbose'] ? '' : '\n'}${[`HTTP/${head.version} ${line}`, ...head.headers.map(([name, value]) => `${name}: ${value}`)].map((text) => `  ${text}\n`).join('')}`);
        else this.say(`${line}\n`);
        begun = performance.now();
      },
      onBody: (bytes) => kept.push(bytes),
    });
    if (session.signal?.aborted) throw new WgetError(143, '');
    const told = reply.heads.length > 0;
    if (reply.failure === 'refused') throw new WgetError(4, 'failed: Connection refused.\n', { retry: opts['retry-connrefused'] === true });
    if (reply.failure === 'unreachable') throw new WgetError(4, `failed: could not fetch from ${host}: ${CORS_NOTE} (${reply.error?.message}).\n`);
    if (!told) throw new WgetError(4, reply.failure === 'aborted' ? 'Read error (Connection timed out) in headers.\n' : reply.failure === 'empty' ? 'No data received.\n' : 'Read error (Connection reset by peer) in headers.\n', { retry: true });
    return { ...reply, bytes: joinBytes(kept), seconds: (performance.now() - begun) / 1000 };
  }

  finish(reply) {
    const { opts, session, head, url } = this;
    const { status, message, headers } = head;
    const type = fieldOf(headers, 'content-type')?.split(';')[0];
    const { expected } = reply;
    if (status >= 400 || status < 200 || (status >= 300 && status !== 304)) {
      if (opts.spider && status === 404) {
        this.say('Remote file does not exist -- broken link!!!\n\n');
        if (opts['no-verbose']) this.brief(`${this.shown()}:\nRemote file does not exist -- broken link!!!\n`);
      } else {
        if (opts['no-verbose']) this.brief(`${this.shown()}:\n`);
        this.brief(`${stamp()} ERROR ${status}: ${message || '(no description)'}.\n`);
        this.say('\n');
      }
      if (opts['content-on-error']) this.save(reply);
      throw new WgetError(8, '');
    }
    if (status === 416 || (opts.resumed > 0 && status !== 206 && expected === opts.resumed)) {
      this.say('\n    The file is already fully retrieved; nothing to do.\n\n');
      return;
    }
    const size = expected > 0 || (expected === 0 && !opts.spider) ? `${expected}${expected >= 1024 ? ` (${human(expected)})` : ''}` : 'unspecified';
    if (status !== 204) this.say(`Length: ${size}${type ? ` [${type}]` : ''}\n`);
    if (opts.spider) {
      this.say(!type || type === 'text/html' ? 'Remote file exists and could contain further links,\nbut recursion is disabled -- not retrieving.\n\n' : 'Remote file exists.\n\n');
      if (opts['no-verbose']) this.brief(`${stamp()} URL: ${url.href} ${status} ${message}\n`);
      return;
    }
    const name = this.save(reply);
    const took = `${stamp()} (${rate(reply.received, reply.seconds)}) - `;
    if (reply.failure === 'cut' || reply.failure === 'aborted') throw new WgetError(4, `\n${took}${reply.failure === 'cut' ? `Connection closed at byte ${reply.received}. ` : `Read error at byte ${reply.received}${expected > 0 ? `/${expected}` : ''} (Connection timed out). `}`, { retry: true });
    const count = `[${reply.received}${expected >= 0 ? `/${expected}` : ''}]`;
    this.say(`\n${took}${name === '-' ? 'written to stdout' : `${quoted(name)} saved`} ${count}\n\n`);
    if (opts['no-verbose']) this.brief(`${stamp()} URL:${url.href} ${count} -> "${name}" [1]\n`);
    session.files += 1;
    session.bytes += reply.received;
  }

  save({ bytes }) {
    const { opts, session, head } = this;
    const document = opts['output-document'];
    const more = opts.resumed > 0 && head.status === 206;
    const name = document ?? (this.saved ??= this.freeName(this.fileName()));
    this.say(`Saving to: ${quoted(name === '-' ? 'STDOUT' : name)}\n`);
    if (name === '-') {
      session.put(decodeBytes(bytes));
      return name;
    }
    const path = fs.pathFrom(session.cwd, name);
    try {
      if (document === undefined) fs.mkdirSync(posix.dirname(path), { recursive: true });
      if (name !== '/dev/null') fs.writeFileSync(path, bytes, { flag: more || document !== undefined ? 'a' : 'w' });
    } catch (error) {
      throw new WgetError(3, `${name}: ${reasonOf(error)}\n\nCannot write to ${quoted(name)} (${reasonOf(error)}).\n`);
    }
    return name;
  }
}

const listed = (read, name) => {
  try {
    return new TextDecoder().decode(read(name)).split(/\s*\n\s*/).map((line) => line.trim()).filter(Boolean);
  } catch (error) {
    throw new WgetError(1, `${name}: ${reasonOf(error)}\nNo URLs found in ${name}.\n`);
  }
};

const worse = (one, two) => (one === 0 ? two : two === 0 ? one : one === 1 || two === 1 ? Math.max(one, two) : Math.min(one, two));

export async function wgetBuiltin(argv, { cwd, signal, stdin, merged }) {
  const parts = { stdout: [], stderr: [] };
  let logged = null;
  const session = {
    cwd,
    signal,
    reached: new Set(),
    files: 0,
    bytes: 0,
    read: inputReader(cwd, stdin),
    put: (text) => parts.stdout.push(text),
    log: (text) => (logged ? logged.push(text) : parts[merged ? 'stdout' : 'stderr'].push(text)),
  };
  const done = (exitCode) => ({ stdout: parts.stdout.join(''), stderr: parts.stderr.join(''), exitCode });
  if (['--version', '-V'].includes(argv[0])) return { stdout: `GNU Wget ${VERSION} built on linux-gnu.\n`, stderr: '', exitCode: 0 };
  if (['--help', '-h'].includes(argv[0])) return { stdout: `GNU Wget ${VERSION}, a non-interactive network retriever.\nUsage: wget [OPTION]... [URL]...\n`, stderr: '', exitCode: 0 };
  let exitCode = 0;
  let logFile = null;
  let opts;
  const begun = performance.now();
  const fail = (error) => {
    if (!(error instanceof WgetError)) throw error;
    session.log(error.message);
    exitCode = worse(exitCode, error.exitCode);
  };
  try {
    opts = parseWget(argv);
    session.opts = opts;
    if (opts['input-file'] !== undefined) opts.urls.push(...listed(session.read, opts['input-file']));
    if (opts.urls.length === 0) throw usage('missing URL', 1);
    if (opts['output-file'] !== undefined || opts['append-output'] !== undefined) {
      logFile = fs.pathFrom(cwd, opts['output-file'] ?? opts['append-output']);
      logged = [];
    }
    const document = opts['output-document'];
    if (document !== undefined && document !== '-' && document !== '/dev/null') {
      try {
        fs.writeFileSync(fs.pathFrom(cwd, document), '', { flag: opts.continue ? 'a' : 'w' });
      } catch (error) {
        throw new WgetError(1, `${document}: ${reasonOf(error)}\n`);
      }
    }
  } catch (error) {
    fail(error);
    return done(exitCode);
  }
  for (const text of opts.urls) {
    opts.resumed = 0;
    try {
      await new Download(session, text).run();
    } catch (error) {
      fail(error);
    }
    if (signal?.aborted) break;
  }
  if (opts.urls.length > 1 && !opts.quiet && session.files > 0) {
    const seconds = (performance.now() - begun) / 1000;
    session.log(`FINISHED --${stamp().replace(' ', ' ')}--\nTotal wall clock time: ${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s\nDownloaded: ${session.files} files, ${human(session.bytes)} in ${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s (${rate(session.bytes, seconds)})\n`);
  }
  if (logFile !== null) fs.writeFileSync(logFile, logged.join(''), { flag: opts['append-output'] === undefined ? 'w' : 'a' });
  if (signal?.aborted) throw Object.assign(new Error('cancelled'), { ...done(143) });
  return done(exitCode);
}
