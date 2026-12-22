import * as fs from './shims/fs.js';
import { fetchLocalServer } from './engine/shims/http.js';
import { posix } from 'gm-lib';
import { decodeBytes } from './byte-text.js';
import { asStdin, stdinBytes, textBytes } from './shell-bytes.js';
import { inputText, isInputPath } from './shell-stdin.js';

const CORS_NOTE = 'the in-page shell reaches hosts that send CORS headers to this page, and localhost ports through the /__thebird/port/ proxy of this page';

const NO_FORMS = 'the page shell sends no multipart forms; send a body with -d, --data-binary or --json and headers with -H';
const ADVICE = {
  F: NO_FORMS,
  form: NO_FORMS,
  T: 'uploading a file is not supported; send it with --data-binary @<file>',
  'upload-file': 'uploading a file is not supported; send it with --data-binary @<file>',
  v: 'the page shell has no connection trace; see the response headers with -i or -D -',
  verbose: 'the page shell has no connection trace; see the response headers with -i or -D -',
  r: 'recursive download is not supported; fetch each URL with wget -O <file> <url>',
  recursive: 'recursive download is not supported; fetch each URL with wget -O <file> <url>',
  c: 'resume is not supported; fetch the whole file with wget -O <file> <url>',
  continue: 'resume is not supported; fetch the whole file with wget -O <file> <url>',
};

const SPEC = {
  curl: {
    usage: 'curl [-sSfLkiIOG] [-X method] [-H header] [-d data] [--json data] [-u user:password] [-A agent] [-e referer] [-b cookie] [-w format] [-D file] [-m seconds] [-o file|-] <http(s) URL>',
    shortFlags: { s: 'silent', S: 'showError', f: 'fail', L: 'location', k: 'insecure', O: 'remoteName', i: 'include', I: 'head', G: 'get' },
    shortValues: { o: 'output', m: 'maxTime', X: 'method', H: 'header', d: 'data', w: 'writeOut', D: 'dumpHeader', A: 'userAgent', e: 'referer', b: 'cookie', u: 'user' },
    longFlags: { '--silent': 'silent', '--show-error': 'showError', '--fail': 'fail', '--fail-with-body': 'failWithBody', '--location': 'location', '--insecure': 'insecure', '--compressed': 'compressed', '--remote-name': 'remoteName', '--include': 'include', '--head': 'head', '--get': 'get', '--no-progress-meter': 'silent' },
    longValues: { '--output': 'output', '--max-time': 'maxTime', '--connect-timeout': 'maxTime', '--request': 'method', '--header': 'header', '--data': 'data', '--data-ascii': 'data', '--data-raw': 'dataRaw', '--data-binary': 'dataBinary', '--data-urlencode': 'dataUrlencode', '--json': 'json', '--write-out': 'writeOut', '--dump-header': 'dumpHeader', '--user-agent': 'userAgent', '--referer': 'referer', '--cookie': 'cookie', '--user': 'user' },
    repeated: new Set(['header', 'data', 'dataRaw', 'dataBinary', 'dataUrlencode', 'json']),
  },
  wget: {
    usage: 'wget [-q] [-T seconds] [-O file|-] <http(s) URL>',
    shortFlags: { q: 'quiet' },
    shortValues: { O: 'output', T: 'maxTime' },
    longFlags: { '--quiet': 'quiet', '--no-verbose': 'quiet' },
    longValues: { '--output-document': 'output', '--timeout': 'maxTime' },
    repeated: new Set(),
  },
};

const DATA_KINDS = new Set(['data', 'dataRaw', 'dataBinary', 'dataUrlencode', 'json']);

export function parseFetchArgs(name, argv) {
  const spec = SPEC[name];
  const opts = { order: [] };
  const refuse = (flag) => {
    const advice = ADVICE[flag.replace(/^-+/, '')] ?? `not supported in the in-page shell; usage: ${spec.usage}`;
    throw new Error(`${flag}: ${advice}`);
  };
  const set = (key, value) => {
    if (!spec.repeated.has(key)) {
      opts[key] = value;
      return;
    }
    (opts[key] ??= []).push(value);
    if (DATA_KINDS.has(key)) opts.order.push([key, value]);
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('-')) {
      if (opts.url) throw new Error('one URL per call');
      const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(arg)?.[1].toLowerCase();
      if (scheme !== undefined && scheme !== 'http' && scheme !== 'https') throw Object.assign(new Error(`${name === 'curl' ? `curl: (1) Protocol "${scheme}" not supported` : `${arg}: Unsupported scheme.`}`), { exitCode: 1 });
      opts.url = scheme === undefined ? `http://${arg}` : arg;
    } else if (arg.startsWith('--')) {
      const equals = arg.indexOf('=');
      const long = equals === -1 ? arg : arg.slice(0, equals);
      if (Object.hasOwn(spec.longFlags, long)) opts[spec.longFlags[long]] = true;
      else if (Object.hasOwn(spec.longValues, long)) {
        const value = equals === -1 ? argv[++i] : arg.slice(equals + 1);
        if (value === undefined) throw new Error(`${long} needs a value`);
        set(spec.longValues[long], value);
      } else refuse(long);
    } else if (arg.length > 1 && arg.startsWith('-')) {
      for (let j = 1; j < arg.length; j++) {
        const letter = arg[j];
        if (Object.hasOwn(spec.shortFlags, letter)) opts[spec.shortFlags[letter]] = true;
        else if (Object.hasOwn(spec.shortValues, letter)) {
          const value = j + 1 < arg.length ? arg.slice(j + 1) : argv[++i];
          if (value === undefined) throw new Error(`-${letter} needs a value`);
          set(spec.shortValues[letter], value);
          break;
        } else refuse(`-${letter}`);
      }
    }
  }
  if (!opts.url) throw new Error(`usage: ${spec.usage}`);
  const seconds = opts.maxTime === undefined ? undefined : Number(opts.maxTime);
  if (seconds !== undefined && !(seconds > 0)) throw new Error(`${opts.maxTime}: the timeout must be a positive number of seconds`);
  const timeoutMs = seconds === undefined ? undefined : Math.round(seconds * 1000);
  const remoteName = posix.basename(new URL(opts.url).pathname) || 'index.html';
  const shared = { url: opts.url, headers: opts.header ?? [], data: opts.order, timeoutMs };
  if (name === 'wget') return { ...shared, output: opts.output ?? remoteName, fail: true };
  return {
    ...shared,
    method: opts.method,
    get: opts.get === true,
    head: opts.head === true,
    include: opts.include === true,
    writeOut: opts.writeOut,
    dumpHeader: opts.dumpHeader,
    userAgent: opts.userAgent,
    referer: opts.referer,
    cookie: opts.cookie,
    user: opts.user,
    output: opts.output ?? (opts.remoteName ? remoteName : undefined),
    fail: opts.fail === true || opts.failWithBody === true,
    failWithBody: opts.failWithBody === true,
    silent: opts.silent === true,
    showError: opts.showError === true,
  };
}

const failure = (message, exitCode = 1) => Object.assign(new Error(message), { exitCode, stdout: '', stderr: `${message}\n` });
const curlFailure = (opts, message, exitCode, facts) => Object.assign(new Error(message), { exitCode, stdout: opts.writeOut === undefined ? '' : writeOut(opts.writeOut, facts), stderr: opts.silent && !opts.showError ? '' : `${message}\n` });

const formEncode = (text) => encodeURIComponent(text).replace(/%20/g, '+');

const readData = (cwd, kind, value, stdin) => {
  const file = (path) => (path === '-' || isInputPath(path) ? stdin?.() ?? '' : asStdin(new Uint8Array(fs.readFileSync(posix.resolve(cwd, path)))));
  if (kind === 'dataUrlencode') {
    const at = value.indexOf('=');
    if (at === -1) return formEncode(value.startsWith('@') ? inputText(file(value.slice(1))) : value);
    return `${textBytes(value.slice(0, at))}=${formEncode(value.slice(at + 1))}`;
  }
  if (kind === 'dataRaw' || !value.startsWith('@')) return textBytes(value);
  const text = file(value.slice(1));
  return kind === 'dataBinary' || kind === 'json' ? text : text.replace(/[\r\n]/g, '');
};

const requestOf = (opts, cwd, stdin) => {
  const headers = new Headers();
  for (const line of opts.headers) {
    const at = line.indexOf(':');
    if (at === -1) continue;
    const value = line.slice(at + 1).trim();
    if (value === '') headers.delete(line.slice(0, at).trim());
    else headers.set(line.slice(0, at).trim(), value);
  }
  for (const [option, header] of [['userAgent', 'user-agent'], ['referer', 'referer'], ['cookie', 'cookie']]) {
    if (opts[option] !== undefined) headers.set(header, opts[option]);
  }
  if (opts.user !== undefined) headers.set('authorization', `Basic ${btoa(opts.user)}`);
  const json = opts.data.some(([kind]) => kind === 'json');
  const body = opts.data.length ? opts.data.map(([kind, value]) => readData(cwd, kind, value, stdin)).join(json ? '' : '&') : null;
  const query = body !== null && opts.get;
  const url = query ? `${opts.url}${opts.url.includes('?') ? '&' : '?'}${inputText(body)}` : opts.url;
  const sent = query || body === null ? null : stdinBytes(body);
  const method = (opts.method ?? (opts.head ? 'HEAD' : sent !== null ? 'POST' : 'GET')).toUpperCase();
  if (sent !== null && !headers.has('content-type')) headers.set('content-type', json ? 'application/json' : 'application/x-www-form-urlencoded');
  if (json && !headers.has('accept')) headers.set('accept', 'application/json');
  return { url, init: { method, headers, ...(sent !== null ? { body: sent } : {}) } };
};

const headerBlock = (response) => {
  const lines = [`HTTP/1.1 ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`];
  response.headers.forEach((value, key) => lines.push(`${key}: ${value}`));
  return `${lines.join('\r\n')}\r\n\r\n`;
};

const WRITE_OUT = {
  http_code: ({ response }) => String(response?.status ?? 0).padStart(3, '0'),
  response_code: ({ response }) => String(response?.status ?? 0).padStart(3, '0'),
  content_type: ({ response }) => response?.headers.get('content-type') ?? '',
  size_download: ({ bytes }) => String(bytes?.length ?? 0),
  url_effective: ({ response, url }) => response?.url || url,
  method: ({ method }) => method,
  time_total: () => '0.000000',
  time_connect: () => '0.000000',
  time_starttransfer: () => '0.000000',
};

const ESCAPES = { n: '\n', t: '\t', r: '\r', '\\': '\\' };

const writeOut = (format, facts) => format
  .replace(/\\([ntr\\])/g, (whole, letter) => ESCAPES[letter])
  .replace(/%\{(\w+)\}/g, (whole, name) => (Object.hasOwn(WRITE_OUT, name) ? WRITE_OUT[name](facts) : whole));

const raceDeadline = (work, deadline) => (deadline ? Promise.race([work, new Promise((resolve, reject) => {
  if (deadline.aborted) reject(deadline.reason);
  deadline.addEventListener('abort', () => reject(deadline.reason), { once: true });
})]) : work);

const refused = (name, opts, target, facts) => {
  const port = target.port || (target.protocol === 'https:' ? '443' : '80');
  return name === 'wget'
    ? failure(`Connecting to ${target.hostname}:${port}... failed: Connection refused.`, 4)
    : curlFailure(opts, `curl: (7) Failed to connect to ${target.hostname} port ${port} after 0 ms: Couldn't connect to server`, 7, facts);
};

export async function curlBuiltin(name, argv, cwd, signal, stdin) {
  const opts = parseFetchArgs(name, argv);
  const { url, init } = requestOf(opts, cwd, stdin);
  const target = new URL(url);
  const deadline = opts.timeoutMs === undefined ? null : AbortSignal.timeout(opts.timeoutMs);
  const stopped = deadline ? (signal ? AbortSignal.any([signal, deadline]) : deadline) : signal;
  let response;
  let bytes;
  try {
    response = await raceDeadline(fetchLocalServer(url, init), stopped);
    response ??= await fetch(url, { ...init, signal: stopped, redirect: 'follow' });
    bytes = new Uint8Array(await raceDeadline(response.arrayBuffer(), stopped));
  } catch (error) {
    if (error?.cause?.code === 'ECONNREFUSED') throw refused(name, opts, target, { url, method: init.method });
    if (signal?.aborted) throw Object.assign(new Error('cancelled'), { exitCode: 143, stdout: '', stderr: '' });
    if (deadline?.aborted) throw name === 'wget' ? failure(`wget: timed out after ${opts.timeoutMs / 1000}s reading from ${target.host}`, 4) : curlFailure(opts, `curl: (28) Operation timed out after ${opts.timeoutMs} milliseconds`, 28, { url, method: init.method });
    throw failure(`could not fetch from ${target.host}: ${CORS_NOTE} (${error.message})`, 6);
  }
  const failed = opts.fail && response.status >= 400;
  if (failed && name === 'wget') throw failure(`ERROR ${response.status}: server returned an error response from ${target.host}`, 8);
  const failNote = `curl: (22) The requested URL returned error: ${response.status}`;
  if (failed && !opts.failWithBody) throw curlFailure(opts, failNote, 22, { response, bytes, url, method: init.method });
  const headers = name === 'curl' ? headerBlock(response) : '';
  if (opts.dumpHeader !== undefined && opts.dumpHeader !== '-') fs.writeFileSync(posix.resolve(cwd, opts.dumpHeader), headers);
  const body = init.method === 'HEAD' ? new Uint8Array() : bytes;
  const shown = opts.dumpHeader === '-' || opts.include || opts.head ? headers : '';
  const tail = opts.writeOut === undefined ? '' : writeOut(opts.writeOut, { response, bytes, url, method: init.method });
  const toStdout = opts.output === undefined || opts.output === '-';
  if (!toStdout && opts.output !== '/dev/null') fs.writeFileSync(posix.resolve(cwd, opts.output), opts.include ? new Uint8Array([...new TextEncoder().encode(headers), ...body]) : body);
  const stdout = toStdout ? shown + decodeBytes(body) + tail : (opts.dumpHeader === '-' ? headers : '') + tail;
  if (failed) return { stdout, stderr: opts.silent && !opts.showError ? '' : `${failNote}\n`, exitCode: 22 };
  return stdout;
}
