export class CurlError extends Error {
  constructor(exitCode, message, { usage = false, bare = false } = {}) {
    super(message);
    Object.assign(this, { exitCode, usage, bare });
  }
}

const named = (text) => text.split(' ').map((entry) => entry.split('/'));

const FLAGS = named('silent/s show-error/S fail/f fail-with-body location/L location-trusted include/i head/I get/G verbose/v remote-name/O remote-name-all remote-header-name/J compressed create-dirs fail-early retry-connrefused retry-all-errors globoff/g path-as-is http1.0/0 append/a junk-session-cookies/j');
const ACCEPTED = named('insecure/k buffer ipv4/4 ipv6/6 http1.1 http2 http2-prior-knowledge http3 http3-only progress-bar/# progress-meter keepalive tcp-nodelay tcp-fastopen tlsv1/1 tlsv1.0 tlsv1.1 tlsv1.2 tlsv1.3 sslv2/2 sslv3/3 ssl ssl-reqd ssl-no-revoke basic anyauth disable/q parallel/Z parallel-immediate remote-time/R styled-output sessionid alpn tr-encoding raw post301 post302 post303 xattr');
const VALUES = named('output/o max-time/m connect-timeout request/X header/H data/d data-ascii data-raw data-binary data-urlencode json write-out/w dump-header/D user-agent/A referer/e cookie/b cookie-jar/c user/u form/F form-string upload-file/T range/r continue-at/C retry retry-delay retry-max-time max-redirs max-filesize output-dir url oauth2-bearer url-query');
const ACCEPTED_VALUES = named('cacert capath cert/E cert-type key key-type pass ciphers tls13-ciphers proxy/x preproxy proxy-user/U noproxy resolve connect-to interface limit-rate speed-limit/Y speed-time/y keepalive-time proto proto-redir proto-default tls-max expect100-timeout dns-servers happy-eyeballs-timeout-ms local-port rate parallel-max stderr trace trace-ascii');
const NUMBERS = new Set(['max-time', 'connect-timeout', 'retry', 'retry-delay', 'retry-max-time', 'max-redirs', 'max-filesize']);
const DATA = new Set(['data', 'data-ascii', 'data-raw', 'data-binary', 'data-urlencode', 'json']);

const LONG = new Map();
const SHORT = new Map([['N', { kind: 'accepted', name: 'no-buffer' }]]);
for (const [kind, list] of [['flag', FLAGS], ['accepted', ACCEPTED], ['value', VALUES], ['accepted-value', ACCEPTED_VALUES]]) for (const [name, letter] of list) {
  LONG.set(name, { kind, name });
  if (letter) SHORT.set(letter, { kind, name });
}

export const CURL_OPTIONS = { FLAGS, ACCEPTED, VALUES, ACCEPTED_VALUES };

const ASKED = { data: 'POST (-d, --data)', head: 'HEAD (-I, --head)', form: 'multipart formpost (-F, --form)', upload: 'PUT (-T, --upload-file)' };

export const warning = (text) => {
  const lines = [];
  let left = text;
  while (left.length > 70) {
    const cut = left.lastIndexOf(' ', 69);
    lines.push(left.slice(0, cut + 1));
    left = left.slice(cut + 1);
  }
  return [...lines, left].map((line) => `Warning: ${line}\n`).join('');
};

const longOption = (word) => {
  if (LONG.has(word)) return LONG.get(word);
  const near = [...LONG.keys()].filter((name) => name.startsWith(word));
  if (near.length > 1) throw usageError(`option --${word}: is ambiguous`);
  return LONG.get(near[0]);
};

const usageError = (message) => new CurlError(2, message, { usage: true, bare: true });

const takeValue = (opts, name, value, flag) => {
  if (NUMBERS.has(name) && !/^\d*\.?\d+$/.test(value) && !(name === 'max-redirs' && value === '-1')) throw usageError(`option ${flag}: expected a ${/^-\d/.test(value) ? 'positive' : 'proper'} numerical parameter`);
  const asked = DATA.has(name) ? 'data' : name === 'upload-file' ? 'upload' : name.startsWith('form') ? 'form' : null;
  if (asked) opts.asked.add(asked);
  if (DATA.has(name)) opts.data.push([name, value, flag]);
  else if (name === 'output') opts.outputs.push(value);
  else if (name === 'upload-file') opts.uploads.push(value);
  else if (name === 'header') opts.headers.push([value, flag]);
  else if (name === 'cookie') opts.cookies.push(value);
  else if (name === 'form' || name === 'form-string') opts.forms.push([name === 'form-string', value, flag]);
  else if (name === 'url') opts.urls.push(value);
  else if (name === 'url-query') opts.queries.push(value);
  else opts[name] = NUMBERS.has(name) ? Number(value) : value;
};

const takeFlag = (opts, name, on) => {
  if (name === 'remote-name') {
    if (on) opts.outputs.push(null);
    return;
  }
  if (name === 'head' && on) opts.asked.add('head');
  opts[name] = on;
};

export const parseCurl = (argv) => {
  const opts = { data: [], outputs: [], uploads: [], headers: [], cookies: [], forms: [], urls: [], queries: [], asked: new Set() };
  let plain = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = (flag) => {
      if (i + 1 >= argv.length) throw usageError(`option ${flag}: requires parameter`);
      return argv[++i];
    };
    if (plain || !arg.startsWith('-') || arg === '-') opts.urls.push(arg);
    else if (arg === '--') plain = true;
    else if (arg.startsWith('--')) {
      const equals = arg.indexOf('=');
      const word = arg.slice(2, equals === -1 ? undefined : equals);
      const negated = word.startsWith('no-') && ['flag', 'accepted'].includes(LONG.get(word.slice(3))?.kind);
      const option = longOption(negated ? word.slice(3) : word);
      if (!option) throw usageError(`option --${word}: is unknown`);
      if (option.kind === 'flag') takeFlag(opts, option.name, !negated);
      else if (option.kind !== 'accepted') {
        const value = equals === -1 ? next(arg) : arg.slice(equals + 1);
        if (option.kind === 'value') takeValue(opts, option.name, value, `--${word}`);
      }
    } else {
      for (let j = 1; j < arg.length; j++) {
        const flag = `-${arg[j]}`;
        const option = SHORT.get(arg[j]);
        if (!option) throw usageError(`option ${flag}: is unknown`);
        if (option.kind === 'flag') takeFlag(opts, option.name, true);
        else if (option.kind !== 'accepted') {
          const value = j + 1 < arg.length ? arg.slice(j + 1) : next(flag);
          if (option.kind === 'value') takeValue(opts, option.name, value, flag);
          break;
        }
      }
    }
  }
  if (opts['fail-with-body'] && opts.fail) throw usageError('You must select either --fail or --fail-with-body, not both.');
  if (opts.urls.length === 0) throw new CurlError(2, '', { usage: true, bare: true });
  const [first, second] = [...opts.asked].filter((kind) => kind !== 'data' || !opts.get);
  if (second) throw Object.assign(new CurlError(2, ''), { warning: `You can only select one HTTP request method! You asked for both ${ASKED[first]} and ${ASKED[second]}.`, silent: opts.silent });
  return opts;
};
