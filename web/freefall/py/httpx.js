import { Dict, Exception, KW, KeyError, NotImplementedError, RuntimeError, TypeError as PyTypeError, UnicodeDecodeError, UnicodeEncodeError, ValueError, cls, iter, takeKw, tup } from './core.js';
import { dumps, loads } from './json.js';
import { agen, aiter, anext, fromPromise, iscoroutine, item, python, sleep } from './asyncio.js';

const VERSION = '0.29.0';
const LONGEST_DELAY_MS = 2147483647;
const MAX_URL_LENGTH = 65536;
const inNode = () => Boolean(globalThis.process?.versions?.node) && typeof globalThis.window === 'undefined';
const utf8 = new TextEncoder();
const show = (text) => `'${String(text).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const asText = (value) => (value instanceof Uint8Array ? Array.from(value, (b) => String.fromCharCode(b)).join('') : String(value));
const asBytes = (value) => (value instanceof Uint8Array ? value : utf8.encode(String(value)));
const options = (args, names) => {
  const named = { ...takeKw(args) };
  if (args.length > names.length) throw new PyTypeError(`expected at most ${names.length} positional arguments, got ${args.length}`);
  args.forEach((value, i) => {
    named[names[i]] = value;
  });
  return named;
};

export const InvalidURL = cls(class InvalidURL extends Exception {});
export const CookieConflict = cls(class CookieConflict extends Exception {});

export const HTTPError = cls(
  class HTTPError extends Exception {
    __init__(message, ...args) {
      const { request = null } = takeKw(args) ?? {};
      super.__init__(message);
      this._request = request;
    }
    get request() {
      if (this._request === null) throw new RuntimeError('The .request property has not been set.');
      return this._request;
    }
    set request(value) {
      this._request = value;
    }
  },
);
export const RequestError = cls(class RequestError extends HTTPError {});
export const TransportError = cls(class TransportError extends RequestError {});
export const TimeoutException = cls(class TimeoutException extends TransportError {});
export const ConnectTimeout = cls(class ConnectTimeout extends TimeoutException {});
export const ReadTimeout = cls(class ReadTimeout extends TimeoutException {});
export const WriteTimeout = cls(class WriteTimeout extends TimeoutException {});
export const PoolTimeout = cls(class PoolTimeout extends TimeoutException {});
export const NetworkError = cls(class NetworkError extends TransportError {});
export const ReadError = cls(class ReadError extends NetworkError {});
export const WriteError = cls(class WriteError extends NetworkError {});
export const ConnectError = cls(class ConnectError extends NetworkError {});
export const CloseError = cls(class CloseError extends NetworkError {});
export const ProxyError = cls(class ProxyError extends TransportError {});
export const UnsupportedProtocol = cls(class UnsupportedProtocol extends TransportError {});
export const ProtocolError = cls(class ProtocolError extends TransportError {});
export const LocalProtocolError = cls(class LocalProtocolError extends ProtocolError {});
export const RemoteProtocolError = cls(class RemoteProtocolError extends ProtocolError {});
export const DecodingError = cls(class DecodingError extends RequestError {});
export const TooManyRedirects = cls(class TooManyRedirects extends RequestError {});
export const HTTPStatusError = cls(
  class HTTPStatusError extends HTTPError {
    __init__(message, ...args) {
      const { request = null, response = null } = takeKw(args) ?? {};
      super.__init__(message, new KW({ request }));
      this.response = response;
    }
  },
);
export const StreamError = cls(class StreamError extends RuntimeError {});
export const StreamConsumed = cls(
  class StreamConsumed extends StreamError {
    __init__() {
      super.__init__('Attempted to read or stream some content, but the content has already been streamed.');
    }
  },
);
export const StreamClosed = cls(
  class StreamClosed extends StreamError {
    __init__() {
      super.__init__('Attempted to read or stream content, but the stream has been closed.');
    }
  },
);
export const ResponseNotRead = cls(
  class ResponseNotRead extends StreamError {
    __init__() {
      super.__init__('Attempted to access streaming response content, without having called `read()`.');
    }
  },
);
export const RequestNotRead = cls(
  class RequestNotRead extends StreamError {
    __init__() {
      super.__init__('Attempted to access streaming request content, without having called `read()`.');
    }
  },
);

const UNRESERVED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
const printable = (...excluded) => {
  let out = '';
  for (let i = 0x20; i < 0x7f; i++) if (!excluded.includes(String.fromCharCode(i))) out += String.fromCharCode(i);
  return out;
};
const FRAG_SAFE = printable(' ', '"', '<', '>', '`');
const QUERY_SAFE = printable(' ', '"', '#', '<', '>');
const PATH_SAFE = printable(' ', '"', '#', '<', '>', '?', '`', '{', '}');
const NAME_SAFE = printable(' ', '"', '#', '<', '>', '?', '`', '{', '}', '/', ':', ';', '=', '@', '[', '\\', ']', '^', '|');
const USERINFO_SAFE = printable(' ', '"', '#', '<', '>', '?', '`', '{', '}', '/', ';', '=', '@', '[', '\\', ']', '^', '|');
const HOST_SAFE = "!$&'()*+,;=\"`{}%|\\";

const escapeAll = (text, safe) => {
  let out = '';
  for (const char of text) {
    if (UNRESERVED.includes(char) || safe.includes(char)) out += char;
    else for (const byte of utf8.encode(char)) out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
};
const quote = (text, safe) =>
  text
    .split(/(%[A-Fa-f0-9]{2})/)
    .map((part, i) => (i % 2 ? part : escapeAll(part, safe)))
    .join('');
const unquote = (text) => text.replace(/(?:%[A-Fa-f0-9]{2})+/g, (run) => new TextDecoder().decode(Uint8Array.from(run.slice(1).split('%'), (hex) => parseInt(hex, 16))));
const quotePlus = (value) => escapeAll(value === true ? 'true' : value === false ? 'false' : value === null ? '' : asText(value), ' ').replaceAll(' ', '+');

const punycode = (input) => {
  const out = [];
  const basic = input.lastIndexOf('-');
  for (let i = 0; i < basic; i++) out.push(input.charCodeAt(i));
  let n = 128;
  let bias = 72;
  let i = 0;
  for (let at = basic < 0 ? 0 : basic + 1; at < input.length; ) {
    const before = i;
    for (let weight = 1, k = 36; ; k += 36) {
      const code = input.charCodeAt(at++);
      const digit = code >= 48 && code < 58 ? code - 22 : code >= 97 && code < 123 ? code - 97 : code >= 65 && code < 91 ? code - 65 : 36;
      if (digit >= 36) return null;
      i += digit * weight;
      const threshold = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < threshold) break;
      weight *= 36 - threshold;
    }
    const size = out.length + 1;
    let delta = before === 0 ? Math.floor((i - before) / 700) : (i - before) >> 1;
    delta += Math.floor(delta / size);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / size);
    i %= size;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
};

const validIPv4 = (host) => host.split('.').every((part) => Number(part) <= 255 && (part === '0' || part[0] !== '0'));
const whatwgHost = (authority) => {
  try {
    return new globalThis.URL(`http://${authority}`).hostname;
  } catch {
    return null;
  }
};
const encodeHost = (host) => {
  if (!host) return '';
  if (/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/.test(host)) {
    if (!validIPv4(host)) throw new InvalidURL(`Invalid IPv4 address: ${show(host)}`);
    return host;
  }
  if (/^\[.*\]$/.test(host)) {
    if (whatwgHost(host) === null) throw new InvalidURL(`Invalid IPv6 address: ${show(host)}`);
    return host.slice(1, -1);
  }
  if (/^[\x00-\x7f]*$/.test(host)) return quote(host.toLowerCase(), HOST_SAFE);
  const encoded = whatwgHost(host.toLowerCase());
  if (encoded === null) throw new InvalidURL(`Invalid IDNA hostname: ${show(host)}`);
  return encoded;
};
const DEFAULT_PORTS = { ftp: 21, http: 80, https: 443, ws: 80, wss: 443 };
const normalizePort = (port, scheme) => {
  if (port === null || port === undefined || port === '') return null;
  if (!/^\s*[+-]?\d+(_\d+)*\s*$/.test(String(port))) throw new InvalidURL(`Invalid port: ${show(port)}`);
  const number = Number(String(port).replaceAll('_', ''));
  return number === DEFAULT_PORTS[scheme] ? null : number;
};
const normalizePath = (path) => {
  const components = path.split('/');
  if (!components.includes('.') && !components.includes('..')) return path;
  const out = [];
  for (const component of components) {
    if (component === '..') {
      if (out.length && !(out.length === 1 && out[0] === '')) out.pop();
    } else if (component !== '.') out.push(component);
  }
  return out.join('/');
};
const COMPONENTS = {
  scheme: /^([a-zA-Z][a-zA-Z0-9+.-]*)?$/,
  authority: /^[^/?#]*$/,
  path: /^[^?#]*$/,
  query: /^[^#]*$/,
  fragment: /^[^\n]*$/,
  userinfo: /^[^@]*$/,
  host: /^(\[.*\]|[^:]*)$/,
  port: /^[^\n]*$/,
};
const checkPrintable = (text, where) => {
  const found = /[\x00-\x1f\x7f]/.exec(text);
  if (found) throw new InvalidURL(`Invalid non-printable ASCII character in URL${where}, '\\x${found[0].charCodeAt(0).toString(16).padStart(2, '0')}' at position ${found.index}.`);
};
const parseUrl = (url, given = {}) => {
  if (url.length > MAX_URL_LENGTH) throw new InvalidURL('URL too long');
  checkPrintable(url, '');
  for (const [key, value] of Object.entries(given)) {
    if (value === null) continue;
    if (value.length > MAX_URL_LENGTH) throw new InvalidURL(`URL component '${key}' too long`);
    checkPrintable(value, ` ${key} component`);
    if (!COMPONENTS[key].test(value)) throw new InvalidURL(`Invalid URL component '${key}'`);
  }
  const found = /^(?:([a-zA-Z][a-zA-Z0-9+.-]*)?:)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#([^\n]*))?/.exec(url);
  const pick = (key, fallback) => (key in given ? given[key] : fallback);
  const scheme = pick('scheme', found[1]) ?? '';
  const authority = pick('authority', found[2]) ?? '';
  let path = pick('path', found[3]) ?? '';
  const query = pick('query', found[4]) ?? null;
  const fragment = pick('fragment', found[5]) ?? null;
  const parts = /^(?:([^\n]*)@)?(\[[^\n]*\]|[^:@]*):?([^\n]*)?/.exec(authority);
  const out = {
    scheme: scheme.toLowerCase(),
    userinfo: quote(pick('userinfo', parts[1]) ?? '', USERINFO_SAFE),
    host: encodeHost(pick('host', parts[2]) ?? ''),
    port: normalizePort(pick('port', parts[3]), scheme),
  };
  const hasAuthority = out.userinfo !== '' || out.host !== '' || out.port !== null;
  if (hasAuthority && path && !path.startsWith('/')) throw new InvalidURL("For absolute URLs, path must be empty or begin with '/'");
  if (!out.scheme && !hasAuthority) {
    if (path.startsWith('//')) throw new InvalidURL("Relative URLs cannot have a path starting with '//'");
    if (path.startsWith(':')) throw new InvalidURL("Relative URLs cannot have a path starting with ':'");
  }
  if (out.scheme || hasAuthority) path = normalizePath(path);
  out.path = quote(path, PATH_SAFE);
  out.query = query === null ? null : quote(query, QUERY_SAFE);
  out.fragment = fragment === null ? null : quote(fragment, FRAG_SAFE);
  return out;
};
const netlocOf = (parts) => `${parts.host.includes(':') ? `[${parts.host}]` : parts.host}${parts.port === null ? '' : `:${parts.port}`}`;
const authorityOf = (parts) => `${parts.userinfo ? `${parts.userinfo}@` : ''}${netlocOf(parts)}`;
const unparse = (parts) => {
  const authority = authorityOf(parts);
  return `${parts.scheme ? `${parts.scheme}:` : ''}${authority ? `//${authority}` : ''}${parts.path}${parts.query === null ? '' : `?${parts.query}`}${parts.fragment === null ? '' : `#${parts.fragment}`}`;
};

const pairsOf = (value) => {
  if (value === null || value === undefined) return [];
  if (typeof value.multi_items === 'function') return value.multi_items();
  if (value instanceof Dict) return value.items();
  if (Array.isArray(value)) return value;
  return Object.entries(value);
};
const formPairs = (value) => pairsOf(value).flatMap(([key, entry]) => (Array.isArray(entry) ? entry.map((one) => [key, one]) : [[key, entry]]));
const urlencode = (value) =>
  formPairs(value)
    .map(([key, entry]) => `${quotePlus(key)}=${quotePlus(entry)}`)
    .join('&');

const RELATIVE = new Set(['', 'ftp', 'http', 'file', 'https', 'ws', 'wss']);
const splitReference = (url, fallbackScheme) => {
  const found = /^(?:([a-zA-Z][a-zA-Z0-9+.-]*):)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#([^\n]*))?/.exec(url);
  return { scheme: found[1]?.toLowerCase() ?? fallbackScheme, netloc: found[2] ?? '', path: found[3], query: found[4] ?? '', fragment: found[5] ?? '' };
};
const joinReference = ({ scheme, netloc, path, query, fragment }) => {
  let out = netloc || path.startsWith('//') ? `//${netloc}${path && !path.startsWith('/') ? '/' : ''}${path}` : path;
  if (scheme) out = `${scheme}:${out}`;
  return `${out}${query ? `?${query}` : ''}${fragment ? `#${fragment}` : ''}`;
};
const urljoin = (base, url) => {
  if (!base) return url;
  if (!url) return base;
  const from = splitReference(base, '');
  const to = splitReference(url, from.scheme);
  if (to.scheme !== from.scheme || !RELATIVE.has(to.scheme)) return url;
  if (to.netloc) return joinReference(to);
  to.netloc = from.netloc;
  if (!to.path) return joinReference({ ...to, path: from.path, query: to.query || from.query });
  const baseParts = from.path.split('/');
  if (baseParts[baseParts.length - 1] !== '') baseParts.pop();
  let segments;
  if (to.path.startsWith('/')) segments = to.path.split('/');
  else {
    segments = [...baseParts, ...to.path.split('/')];
    segments = segments.filter((segment, i) => segment || i === 0 || i === segments.length - 1);
  }
  const resolved = [];
  for (const segment of segments) {
    if (segment === '..') resolved.pop();
    else if (segment !== '.') resolved.push(segment);
  }
  if (['.', '..'].includes(segments[segments.length - 1])) resolved.push('');
  return joinReference({ ...to, path: resolved.join('/') || '/' });
};

const URL_KEYS = ['scheme', 'username', 'password', 'userinfo', 'host', 'port', 'netloc', 'path', 'query', 'raw_path', 'fragment', 'params'];
const components = (named) => {
  const given = {};
  for (const [key, value] of Object.entries(named)) {
    if (!URL_KEYS.includes(key)) throw new PyTypeError(`${show(key)} is an invalid keyword argument for URL()`);
    given[key] = value instanceof Uint8Array ? asText(value) : value;
  }
  if ('params' in given) {
    const params = given.params;
    delete given.params;
    given.query = pairsOf(params).length ? urlencode(params) : null;
  }
  if ('port' in given && typeof given.port === 'number') given.port = String(given.port);
  if ('netloc' in given) {
    const netloc = given.netloc ?? '';
    delete given.netloc;
    const at = netloc.indexOf(':');
    given.host = at < 0 ? netloc : netloc.slice(0, at);
    given.port = at < 0 ? '' : netloc.slice(at + 1);
  }
  if ('username' in given || 'password' in given) {
    const username = quote(given.username ?? '', NAME_SAFE);
    const password = quote(given.password ?? '', NAME_SAFE);
    delete given.username;
    delete given.password;
    given.userinfo = password ? `${username}:${password}` : username;
  }
  if ('raw_path' in given) {
    const raw = given.raw_path ?? '';
    delete given.raw_path;
    const at = raw.indexOf('?');
    given.path = at < 0 ? raw : raw.slice(0, at);
    given.query = at < 0 ? null : raw.slice(at + 1);
  }
  if (given.host && given.host.includes(':') && !(given.host.startsWith('[') && given.host.endsWith(']'))) given.host = `[${given.host}]`;
  return given;
};

const HttpxURL = python(class URL {
  constructor(url = '', ...args) {
    const named = takeKw(args);
    if (url instanceof KW) {
      this._parts = parseUrl('', components(url.o));
      return;
    }
    if (url instanceof URL) this._parts = url._parts;
    else if (typeof url === 'string' || url instanceof String) this._parts = parseUrl(String(url));
    else throw new PyTypeError(`Invalid type for url.  Expected str or httpx.URL, got ${url?.constructor?.name ?? url}: ${url}`);
    if (named) this._parts = this._with(named)._parts;
  }
  _with(named) {
    const { userinfo, host, port, path, query, fragment, scheme } = this._parts;
    const authority = authorityOf({ userinfo, host, port });
    const out = new URL('');
    out._parts = parseUrl('', { scheme, authority, path, query, fragment, ...components(named) });
    return out;
  }
  get scheme() {
    return this._parts.scheme;
  }
  get raw_scheme() {
    return utf8.encode(this._parts.scheme);
  }
  get userinfo() {
    return utf8.encode(this._parts.userinfo);
  }
  get username() {
    return unquote(this._parts.userinfo.split(':')[0]);
  }
  get password() {
    const at = this._parts.userinfo.indexOf(':');
    return at < 0 ? '' : unquote(this._parts.userinfo.slice(at + 1));
  }
  get host() {
    const host = this._parts.host;
    if (!host.startsWith('xn--')) return host;
    return host
      .split('.')
      .map((label) => (label.startsWith('xn--') ? (punycode(label.slice(4)) ?? label) : label))
      .join('.');
  }
  get raw_host() {
    return utf8.encode(this._parts.host);
  }
  get port() {
    return this._parts.port;
  }
  get netloc() {
    return utf8.encode(netlocOf(this._parts));
  }
  get path() {
    return unquote(this._parts.path || '/');
  }
  get query() {
    return utf8.encode(this._parts.query ?? '');
  }
  get raw_path() {
    return utf8.encode(this._rawPath());
  }
  get params() {
    const out = new Dict();
    for (const [key, value] of new URLSearchParams(this._parts.query ?? '')) if (!out.has(key)) out.set(key, value);
    return out;
  }
  _rawPath() {
    return `${this._parts.path || '/'}${this._parts.query === null ? '' : `?${this._parts.query}`}`;
  }
  get fragment() {
    return unquote(this._parts.fragment ?? '');
  }
  get is_absolute_url() {
    return Boolean(this._parts.scheme && this._parts.host);
  }
  get is_relative_url() {
    return !this.is_absolute_url;
  }
  copy_with(...args) {
    return this._with(takeKw(args) ?? {});
  }
  join(url) {
    return new URL(urljoin(String(this), String(new URL(url))));
  }
  __str__() {
    return unparse(this._parts);
  }
  toString() {
    return this.__str__();
  }
  __repr__() {
    const userinfo = this._parts.userinfo.includes(':') ? `${this._parts.userinfo.split(':')[0]}:[secure]` : this._parts.userinfo;
    return `URL(${show(unparse({ ...this._parts, userinfo }))})`;
  }
  __eq__(other) {
    return (other instanceof URL || typeof other === 'string') && String(this) === String(new URL(other));
  }
  __hashkey__() {
    return String(this);
  }
});

const titled = (name) => name.replace(/(^|-)([a-z])/g, (_, dash, letter) => dash + letter.toUpperCase());
const headerText = (value) => {
  if (value instanceof Uint8Array) return asText(value);
  if (typeof value !== 'string' && !(value instanceof String)) throw new PyTypeError(`Header value must be str or bytes, not ${value === null ? 'NoneType' : typeof value}`);
  const text = String(value);
  const at = text.search(/[^\x00-\x7f]/);
  if (at >= 0) throw new UnicodeEncodeError(`'ascii' codec can't encode character in position ${at}: ordinal not in range(128)`);
  return text;
};

const HttpxHeaders = python(class Headers {
  constructor(headers = null) {
    this._list = pairsOf(headers).map(([key, value]) => [headerText(key).toLowerCase(), headerText(value)]);
  }
  get_list(key, ...args) {
    const { split_commas = false } = options(args, ['split_commas']);
    const name = asText(key).toLowerCase();
    const values = this._list.filter(([other]) => other === name).map(([, value]) => value);
    return split_commas ? values.flatMap((value) => value.split(',').map((part) => part.trim())) : values;
  }
  get(key, ...rest) {
    const named = takeKw(rest);
    const values = this.get_list(key);
    if (values.length) return values.join(', ');
    return rest.length ? rest[0] : (named?.default ?? null);
  }
  _merged() {
    const out = new Map();
    for (const [key, value] of this._list) out.set(key, out.has(key) ? `${out.get(key)}, ${value}` : value);
    return out;
  }
  keys() {
    return [...this._merged().keys()];
  }
  values() {
    return [...this._merged().values()];
  }
  items() {
    return [...this._merged()].map(([key, value]) => tup(key, value));
  }
  multi_items() {
    return this._list.map(([key, value]) => tup(key, value));
  }
  __getitem__(key) {
    const value = this.get(key);
    if (value === null) throw new KeyError(key);
    return value;
  }
  __setitem__(key, value) {
    const name = headerText(key).toLowerCase();
    const at = this._list.findIndex(([other]) => other === name);
    this._list = this._list.filter(([other]) => other !== name);
    this._list.splice(at < 0 ? this._list.length : at, 0, [name, headerText(value)]);
  }
  __delitem__(key) {
    const name = asText(key).toLowerCase();
    const kept = this._list.filter(([other]) => other !== name);
    if (kept.length === this._list.length) throw new KeyError(key);
    this._list = kept;
  }
  __contains__(key) {
    return this.get_list(key).length > 0;
  }
  __len__() {
    return this._list.length;
  }
  [Symbol.iterator]() {
    return this.keys()[Symbol.iterator]();
  }
  pop(key, ...rest) {
    const named = takeKw(rest);
    const value = this.get(key);
    if (value !== null) {
      this.__delitem__(key);
      return value;
    }
    if (rest.length) return rest[0];
    if (named && 'default' in named) return named.default;
    throw new KeyError(key);
  }
  setdefault(key, value = '') {
    if (!this.__contains__(key)) this.__setitem__(key, value);
    return this.get(key);
  }
  update(headers = null) {
    const added = new Headers(headers)._list;
    const names = new Set(added.map(([key]) => key));
    this._list = [...this._list.filter(([key]) => !names.has(key)), ...added];
  }
  copy() {
    return new Headers(this);
  }
  __eq__(other) {
    const canon = (headers) => JSON.stringify([...headers._list].sort());
    return canon(this) === canon(new Headers(other));
  }
  __repr__() {
    return `Headers({${[...this._merged()].map(([key, value]) => `${show(key)}: ${show(/^(authorization|proxy-authorization)$/.test(key) ? '[secure]' : value)}`).join(', ')}})`;
  }
});

const UNSET = Symbol('unset');
const seconds = (value) => (value === null ? 'None' : Number.isInteger(value) ? `${value}.0` : String(value));

const HttpxTimeout = python(class Timeout {
  constructor(...args) {
    const { timeout = UNSET, connect = UNSET, read = UNSET, write = UNSET, pool = UNSET } = options(args, ['timeout']);
    const given = { connect, read, write, pool };
    if (timeout instanceof Timeout) Object.assign(this, { connect: timeout.connect, read: timeout.read, write: timeout.write, pool: timeout.pool });
    else if (Array.isArray(timeout)) [this.connect, this.read, this.write = null, this.pool = null] = timeout;
    else {
      if (timeout === UNSET && Object.values(given).includes(UNSET)) throw new ValueError('httpx.Timeout must either include a default, or set all four parameters explicitly.');
      for (const [key, value] of Object.entries(given)) this[key] = value === UNSET ? timeout : value;
    }
  }
  as_dict() {
    return new Dict([['connect', this.connect], ['read', this.read], ['write', this.write], ['pool', this.pool]]);
  }
  __eq__(other) {
    return other instanceof Timeout && ['connect', 'read', 'write', 'pool'].every((key) => this[key] === other[key]);
  }
  __repr__() {
    const all = [this.connect, this.read, this.write, this.pool];
    if (all.every((value) => value === all[0])) return `Timeout(timeout=${seconds(this.connect)})`;
    return `Timeout(connect=${seconds(this.connect)}, read=${seconds(this.read)}, write=${seconds(this.write)}, pool=${seconds(this.pool)})`;
  }
});

const HttpxLimits = python(class Limits {
  constructor(...args) {
    const { max_connections = null, max_keepalive_connections = null, keepalive_expiry = 5.0 } = options(args, []);
    Object.assign(this, { max_connections, max_keepalive_connections, keepalive_expiry });
  }
});

const MIME = { wav: 'audio/x-wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', webm: 'video/webm', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', json: 'application/json', txt: 'text/plain', pdf: 'application/pdf' };
const formName = (value) => asText(value).replace(/[\x00-\x1a\x1c-\x1f"\\]/g, (c) => (c === '\\' ? '\\\\' : `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`));
const concat = (chunks) => {
  const out = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
};
const fieldBytes = (value) => asBytes(value === true ? 'true' : value === false ? 'false' : value === null ? '' : value);
const multipart = (data, files) => {
  const boundary = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const chunks = [];
  const part = (head, body) => chunks.push(utf8.encode(`--${boundary}\r\n${head}\r\n\r\n`), body, utf8.encode('\r\n'));
  for (const [name, value] of formPairs(data)) part(`Content-Disposition: form-data; name="${formName(name)}"`, fieldBytes(value));
  for (const [name, spec] of pairsOf(files)) {
    let [filename, content, type = null] = Array.isArray(spec) ? spec : ['upload', spec];
    if (typeof content?.read === 'function') content = content.read();
    const extension = filename === null ? '' : asText(filename).split('.').pop().toLowerCase();
    type ??= filename === null ? null : (MIME[extension] ?? 'application/octet-stream');
    const head = `Content-Disposition: form-data; name="${formName(name)}"${filename ? `; filename="${formName(filename)}"` : ''}`;
    part(type === null ? head : `${head}\r\nContent-Type: ${type}`, asBytes(content));
  }
  chunks.push(utf8.encode(`--${boundary}--\r\n`));
  return { body: concat(chunks), type: `multipart/form-data; boundary=${boundary}` };
};
const encodeBody = ({ content = null, data = null, files = null, json = null }) => {
  if (content !== null) return { body: asBytes(content), type: null };
  if (data !== null && (typeof data === 'string' || data instanceof Uint8Array)) return { body: asBytes(data), type: null };
  if (files !== null && pairsOf(files).length) return multipart(data, files);
  if (data !== null && pairsOf(data).length) return { body: utf8.encode(urlencode(data)), type: 'application/x-www-form-urlencoded' };
  if (json !== null) return { body: utf8.encode(dumps(json, new KW({ ensure_ascii: false, separators: [',', ':'] }))), type: 'application/json' };
  return { body: null, type: null };
};

const HttpxRequest = python(class Request {
  constructor(method, url, ...args) {
    const named = options(args, []);
    this.method = asText(method).toUpperCase();
    this.url = new HttpxURL(url);
    if (named.params !== null && named.params !== undefined) this.url = this.url.copy_with(new KW({ query: pairsOf(named.params).length ? utf8.encode(urlencode(named.params)) : null }));
    this.headers = new HttpxHeaders(named.headers ?? null);
    this.extensions = named.extensions ?? new Dict();
    const { body, type } = encodeBody(named);
    this._content = body ?? new Uint8Array(0);
    const automatic = [];
    if (!this.headers.__contains__('host') && this.url._parts.host) automatic.push(['Host', asText(this.url.netloc)]);
    if (body !== null) automatic.push(['Content-Length', String(body.length)]);
    else if (['POST', 'PUT', 'PATCH'].includes(this.method)) automatic.push(['Content-Length', '0']);
    if (type !== null) automatic.push(['Content-Type', type]);
    for (const [key, value] of automatic) this.headers.setdefault(key, value);
    this._timeout = new HttpxTimeout(null);
    this._follow = false;
  }
  get content() {
    return this._content;
  }
  read() {
    return this._content;
  }
  *aread() {
    return this._content;
  }
  __repr__() {
    return `<Request(${show(this.method)}, ${show(this.url)})>`;
  }
});

const REASONS = {
  100: 'Continue', 101: 'Switching Protocols', 200: 'OK', 201: 'Created', 202: 'Accepted', 203: 'Non-Authoritative Information', 204: 'No Content', 205: 'Reset Content', 206: 'Partial Content',
  300: 'Multiple Choices', 301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 406: 'Not Acceptable', 407: 'Proxy Authentication Required',
  408: 'Request Timeout', 409: 'Conflict', 410: 'Gone', 411: 'Length Required', 412: 'Precondition Failed', 413: 'Request Entity Too Large', 414: 'Request-URI Too Long', 415: 'Unsupported Media Type',
  416: 'Requested Range Not Satisfiable', 417: 'Expectation Failed', 421: 'Misdirected Request', 422: 'Unprocessable Entity', 423: 'Locked', 424: 'Failed Dependency', 426: 'Upgrade Required',
  428: 'Precondition Required', 429: 'Too Many Requests', 431: 'Request Header Fields Too Large', 451: 'Unavailable For Legal Reasons', 500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway',
  503: 'Service Unavailable', 504: 'Gateway Timeout', 505: 'HTTP Version Not Supported', 507: 'Insufficient Storage', 511: 'Network Authentication Required',
};

const CONNECT_CODES = /^(ECONNREFUSED|ENOTFOUND|EAI_|ENETUNREACH|EHOSTUNREACH|EADDRNOTAVAIL|CERT_|ERR_TLS|ERR_SSL|UNABLE_TO_|DEPTH_ZERO|SELF_SIGNED)/;
const transportError = (error, phase, request) => {
  const cause = error?.cause ?? error;
  const code = String(cause?.code ?? '');
  const detail = String(cause?.message || error?.message || error);
  const message = code && !detail.includes(code) ? `${code}: ${detail}` : detail;
  const make = (Kind, text = message) => Object.assign(new Kind(text, new KW({ request })), { js: error });
  if (code === 'UND_ERR_CONNECT_TIMEOUT' || (code === 'ETIMEDOUT' && phase === 'connect')) return make(ConnectTimeout);
  if (code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT') return make(ReadTimeout);
  if (CONNECT_CODES.test(code)) return make(ConnectError);
  if (code.startsWith('HPE_')) return make(RemoteProtocolError);
  if (code === 'UND_ERR_SOCKET' || /other side closed/.test(detail)) {
    return make(RemoteProtocolError, phase === 'connect' ? 'Server disconnected without sending a response.' : 'peer closed connection without sending complete message body (incomplete chunked read)');
  }
  if (code === 'ECONNRESET' || code === 'EPIPE') return make(ReadError);
  return make(phase === 'connect' ? ConnectError : ReadError);
};

const MAX_REDIRECTS = 20;
const within = (promise, limit, controller, expired) =>
  new Promise((resolve, reject) => {
    const timer =
      limit === null
        ? null
        : setTimeout(() => {
            reject(expired());
            controller.abort();
          }, Math.min(LONGEST_DELAY_MS, Math.max(0, limit * 1000)));
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

function* abortable(promise, controller) {
  try {
    return yield* fromPromise(promise, () => controller.abort());
  } catch (error) {
    controller.abort();
    throw error;
  }
}

const NEWLINE = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;
const NEWLINE_END = /[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]$/;
class LineDecoder {
  constructor() {
    this.buffer = '';
    this.trailingCr = false;
  }
  decode(chunk) {
    let text = this.trailingCr ? `\r${chunk}` : chunk;
    this.trailingCr = text.endsWith('\r');
    if (this.trailingCr) text = text.slice(0, -1);
    if (!text) return [];
    const terminated = NEWLINE_END.test(text);
    const lines = text.split(NEWLINE);
    if (terminated) lines.pop();
    if (lines.length === 1 && !terminated) {
      this.buffer += lines[0];
      return [];
    }
    lines[0] = this.buffer + lines[0];
    this.buffer = terminated ? '' : lines.pop();
    return lines;
  }
  flush() {
    if (!this.buffer && !this.trailingCr) return [];
    const lines = [this.buffer];
    this.buffer = '';
    this.trailingCr = false;
    return lines;
  }
}

const chunked = (content, size) => {
  if (size === null) return content.length ? [content] : [];
  const out = [];
  for (let at = 0; at < content.length; at += size) out.push(content.subarray(at, at + size));
  return out;
};

const HttpxResponse = python(class Response {
  constructor(status_code, ...args) {
    const named = options(args, []);
    this.status_code = status_code;
    this.headers = new HttpxHeaders(named.headers ?? null);
    this._request = named.request ?? null;
    this.extensions = named.extensions ?? new Dict();
    this.history = [];
    this.http_version = 'HTTP/1.1';
    this._reason = null;
    this._content = null;
    this._reader = null;
    this._controller = null;
    this._release = null;
    this.is_closed = false;
    this.is_stream_consumed = false;
    this.default_encoding = 'utf-8';
    this._encoding = null;
    this._stream = null;
    if (named.stream) {
      if (named.stream !== true) this._stream = named.stream;
      return;
    }
    let body = named.content ?? null;
    let type = null;
    if (body !== null && typeof body === 'object' && !(body instanceof Uint8Array) && (body.__aiter__ || body[Symbol.iterator])) {
      this._stream = body;
      return;
    }
    if (named.text !== null && named.text !== undefined) [body, type] = [named.text, 'text/plain; charset=utf-8'];
    else if (named.html !== null && named.html !== undefined) [body, type] = [named.html, 'text/html; charset=utf-8'];
    else if (named.json !== null && named.json !== undefined) [body, type] = [dumps(named.json, new KW({ ensure_ascii: false, separators: [',', ':'] })), 'application/json'];
    this._content = body === null ? new Uint8Array(0) : asBytes(body);
    if (body !== null) this.headers.setdefault('Content-Length', String(this._content.length));
    if (type !== null) this.headers.setdefault('Content-Type', type);
    this.is_closed = true;
    this.is_stream_consumed = true;
  }
  get request() {
    if (this._request === null) throw new RuntimeError('The request instance has not been set on this response.');
    return this._request;
  }
  set request(value) {
    this._request = value;
  }
  get url() {
    return this._url ?? this.request.url;
  }
  get reason_phrase() {
    return this._reason || (REASONS[this.status_code] ?? '');
  }
  get content() {
    if (this._content === null) throw new ResponseNotRead();
    return this._content;
  }
  get charset_encoding() {
    const found = /;\s*charset\s*=\s*"?([^";\s]+)/i.exec(this.headers.get('content-type', ''));
    return found ? found[1] : null;
  }
  get encoding() {
    return this._encoding ?? this.charset_encoding ?? this.default_encoding;
  }
  set encoding(value) {
    this._encoding = value;
  }
  _decoder() {
    try {
      return new TextDecoder(this.encoding, { ignoreBOM: true });
    } catch {
      return new TextDecoder('utf-8', { ignoreBOM: true });
    }
  }
  get text() {
    return this._decoder().decode(this.content);
  }
  json(...args) {
    const bytes = this.content;
    const wide = bytes.length >= 2;
    let encoding = 'utf-8';
    if ((bytes[0] === 0xfe && bytes[1] === 0xff) || (wide && bytes[0] === 0 && bytes[1] !== 0)) encoding = 'utf-16be';
    else if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (wide && bytes[0] !== 0 && bytes[1] === 0)) encoding = 'utf-16le';
    let text;
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      throw new UnicodeDecodeError(`'${encoding}' codec can't decode the response body`);
    }
    return loads(text, ...args);
  }
  get is_informational() {
    return this.status_code >= 100 && this.status_code < 200;
  }
  get is_success() {
    return this.status_code >= 200 && this.status_code < 300;
  }
  get is_redirect() {
    return this.status_code >= 300 && this.status_code < 400;
  }
  get is_client_error() {
    return this.status_code >= 400 && this.status_code < 500;
  }
  get is_server_error() {
    return this.status_code >= 500 && this.status_code < 600;
  }
  get is_error() {
    return this.status_code >= 400 && this.status_code < 600;
  }
  get has_redirect_location() {
    return [301, 302, 303, 307, 308].includes(this.status_code) && this.headers.__contains__('location');
  }
  raise_for_status() {
    const request = this.request;
    if (this.is_success) return this;
    const kind = { 1: 'Informational response', 3: 'Redirect response', 4: 'Client error', 5: 'Server error' }[Math.floor(this.status_code / 100)] ?? 'Invalid status code';
    let message = `${kind} '${this.status_code} ${this.reason_phrase}' for url '${this.url}'\n`;
    if (this.has_redirect_location) message += `Redirect location: '${this.headers.get('location')}'\n`;
    message += `For more information check: https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/${this.status_code}`;
    throw new HTTPStatusError(message, new KW({ request, response: this }));
  }
  read() {
    if (this._content === null && this._stream !== null && !this._stream.__aiter__) {
      this._source();
      this._content = concat([...iter(this._stream)].map(asBytes));
    }
    if (this._content === null) throw new NotImplementedError('synchronous reads of a network response cannot block in this runtime; use aread()');
    return this._content;
  }
  iter_bytes(chunkSize = null) {
    const size = chunkSize instanceof KW ? chunkSize.o.chunk_size : chunkSize;
    if (this._content !== null || size !== null || this._stream === null || this._stream.__aiter__) return chunked(this.read(), size);
    this._source();
    const stream = this._stream;
    return (function* () {
      for (const piece of iter(stream)) yield asBytes(piece);
    })();
  }
  iter_raw(chunkSize = null) {
    return this.iter_bytes(chunkSize);
  }
  iter_text() {
    const text = this._decoder().decode(this.read());
    return text ? [text] : [];
  }
  iter_lines() {
    const decoder = new LineDecoder();
    return [...this.iter_text().flatMap((text) => decoder.decode(text)), ...decoder.flush()];
  }
  *_pull() {
    const request = this._request;
    const read = within(
      this._reader.read().catch((error) => {
        throw transportError(error, 'read', request);
      }),
      request._timeout.read,
      this._controller,
      () => new ReadTimeout('timed out', new KW({ request })),
    );
    const step = yield* abortable(read, this._controller);
    if (this.is_closed) throw new StreamClosed();
    return step.done ? null : step.value;
  }
  _finish(complete) {
    if (this.is_closed) return;
    this.is_closed = true;
    if (!complete) this._controller?.abort();
    this._release?.();
    this._release = null;
    this._reader = null;
  }
  _source() {
    if (this.is_stream_consumed) throw new StreamConsumed();
    if (this.is_closed) throw new StreamClosed();
    this.is_stream_consumed = true;
  }
  aiter_bytes(...args) {
    const { chunk_size = null } = options(args, ['chunk_size']);
    const self = this;
    return agen(
      (function* () {
        if (self._content !== null) {
          for (const chunk of chunked(self._content, chunk_size)) yield item(chunk);
          return;
        }
        self._source();
        let held = new Uint8Array(0);
        const given = self._stream === null ? null : self._stream.__aiter__ ? aiter(self._stream) : self._stream[Symbol.iterator]();
        while (self._reader !== null || given !== null) {
          const step = given === null ? null : self._stream.__aiter__ ? yield* anext(given) : given.next();
          if (step?.done) break;
          if (step !== null && self.is_closed) throw new StreamClosed();
          const chunk = step === null ? yield* self._pull() : asBytes(step.value);
          if (chunk === null) break;
          if (chunk_size === null) {
            if (chunk.length) yield item(chunk);
            continue;
          }
          held = concat([held, chunk]);
          while (held.length >= chunk_size) {
            yield item(held.slice(0, chunk_size));
            held = held.slice(chunk_size);
          }
        }
        self._finish(true);
        if (held.length) yield item(held);
      })(),
    );
  }
  aiter_raw(...args) {
    return this.aiter_bytes(...args);
  }
  aiter_text() {
    const self = this;
    return agen(
      (function* () {
        const decoder = self._decoder();
        const chunks = self.aiter_bytes();
        for (;;) {
          const step = yield* anext(chunks);
          if (step.done) break;
          const text = decoder.decode(step.value, { stream: true });
          if (text) yield item(text);
        }
        const rest = decoder.decode();
        if (rest) yield item(rest);
      })(),
    );
  }
  aiter_lines() {
    const self = this;
    return agen(
      (function* () {
        const decoder = new LineDecoder();
        const texts = aiter(self.aiter_text());
        for (;;) {
          const step = yield* anext(texts);
          if (step.done) break;
          for (const line of decoder.decode(step.value)) yield item(line);
        }
        for (const line of decoder.flush()) yield item(line);
      })(),
    );
  }
  *aread() {
    if (this._content !== null) return this._content;
    const chunks = [];
    const source = this.aiter_bytes();
    for (;;) {
      const step = yield* anext(source);
      if (step.done) break;
      chunks.push(step.value);
    }
    this._content = concat(chunks);
    return this._content;
  }
  *aclose() {
    const stream = this.is_closed ? null : this._stream;
    this._finish(false);
    if (stream?.aclose) yield* stream.aclose();
    else stream?.close?.();
    return null;
  }
  close() {
    const stream = this.is_closed ? null : this._stream;
    this._finish(false);
    stream?.close?.();
    return null;
  }
  __repr__() {
    return `<Response [${this.status_code} ${this.reason_phrase}]>`;
  }
});

const MANAGED = ['host', 'content-length', 'connection', 'accept-encoding', 'transfer-encoding', 'keep-alive', 'upgrade', 'expect'];
const asTimeout = (value) => (value instanceof HttpxTimeout ? value : new HttpxTimeout(value));
const trailingSlash = (url) => {
  const raw = asText(url.raw_path);
  return raw.endsWith('/') ? url : url.copy_with(new KW({ raw_path: utf8.encode(`${raw}/`) }));
};

const HttpxBaseTransport = python(class BaseTransport {
  constructor(...args) {
    this.__init__?.(...args);
  }
  handle_request() {
    throw new NotImplementedError();
  }
  close() {
    return null;
  }
  __enter__() {
    return this;
  }
  __exit__() {
    this.close();
    return null;
  }
});
const HttpxAsyncBaseTransport = python(class AsyncBaseTransport {
  constructor(...args) {
    this.__init__?.(...args);
  }
  *handle_async_request() {
    throw new NotImplementedError();
  }
  *aclose() {
    return null;
  }
  *__aenter__() {
    return this;
  }
  *__aexit__() {
    yield* this.aclose();
    return null;
  }
});
const HttpxSyncByteStream = python(class SyncByteStream {
  constructor(...args) {
    this.__init__?.(...args);
  }
  close() {
    return null;
  }
});
const HttpxAsyncByteStream = python(class AsyncByteStream {
  constructor(...args) {
    this.__init__?.(...args);
  }
  *aclose() {
    return null;
  }
});
const HttpxMockTransport = python(class MockTransport {
  constructor(handler) {
    this.handler = handler;
  }
  handle_request(request) {
    request.read();
    const response = this.handler(request);
    if (iscoroutine(response)) throw new PyTypeError('Cannot use an async handler in a sync Client');
    return response;
  }
  *handle_async_request(request) {
    yield* request.aread();
    let response = this.handler(request);
    if (iscoroutine(response)) response = yield* response;
    return response;
  }
  close() {
    return null;
  }
  *aclose() {
    return null;
  }
});

const BaseClient = python(class BaseClient {
  constructor(...args) {
    const { base_url = '', headers = null, params = null, timeout = UNSET, follow_redirects = false, auth = null, trust_env = true, transport = null } = options(args, []);
    this._transport = transport;
    this._baseUrl = trailingSlash(new HttpxURL(base_url));
    this._headers = new HttpxHeaders([
      ['Accept', '*/*'],
      ['Accept-Encoding', 'gzip, deflate'],
      ['Connection', 'keep-alive'],
      ['User-Agent', `python-httpx/${VERSION}`],
    ]);
    this._headers.update(headers);
    this.params = params;
    this._timeout = asTimeout(timeout === UNSET ? 5.0 : timeout);
    this.follow_redirects = follow_redirects;
    this.auth = auth;
    this.trust_env = trust_env;
    this._state = 'unopened';
    this._active = new Set();
  }
  get is_closed() {
    return this._state === 'closed';
  }
  get base_url() {
    return this._baseUrl;
  }
  set base_url(value) {
    this._baseUrl = trailingSlash(new HttpxURL(value));
  }
  get headers() {
    return this._headers;
  }
  set headers(value) {
    this._headers = new HttpxHeaders(value);
  }
  get timeout() {
    return this._timeout;
  }
  set timeout(value) {
    this._timeout = asTimeout(value);
  }
  _merge(url) {
    const target = new HttpxURL(url);
    if (target.is_absolute_url || !String(this._baseUrl.scheme)) return target;
    return this._baseUrl.copy_with(new KW({ raw_path: utf8.encode(asText(this._baseUrl.raw_path) + asText(target.raw_path).replace(/^\/+/, '')) }));
  }
  build_request(method, url, ...args) {
    const named = options(args, []);
    const headers = new HttpxHeaders(this._headers);
    headers.update(named.headers ?? null);
    let params = named.params ?? null;
    if (this.params !== null) params = [...formPairs(this.params), ...formPairs(params)];
    const request = new HttpxRequest(method, this._merge(url), new KW({ ...named, headers, params }));
    request._timeout = 'timeout' in named ? asTimeout(named.timeout) : this._timeout;
    request.extensions.set('timeout', request._timeout.as_dict());
    return request;
  }
  _prepare(request) {
    const url = request.url;
    if (url.scheme !== 'http' && url.scheme !== 'https') {
      throw new UnsupportedProtocol(url.scheme ? `Request URL has an unsupported protocol '${url.scheme}://'.` : "Request URL is missing an 'http://' or 'https://' protocol.", new KW({ request }));
    }
    if (!url._parts.host || /[\\%]/.test(url._parts.host)) throw new ConnectError('[Errno -2] Name or service not known', new KW({ request }));
    const node = inNode();
    const headers = [];
    for (const [key, value] of request.headers.multi_items()) {
      if (MANAGED.includes(key) || (!node && key === 'user-agent')) continue;
      if (/[\r\n\0]/.test(value)) throw new LocalProtocolError(`Illegal header value for ${show(key)}`, new KW({ request }));
      headers.push([key, value]);
    }
    if (url._parts.userinfo && !request.headers.__contains__('authorization')) headers.push(['authorization', `Basic ${globalThis.btoa(String.fromCharCode(...utf8.encode(`${url.username}:${url.password}`)))}`]);
    const target = unparse({ ...url._parts, userinfo: '', fragment: null });
    const init = { method: request.method, headers, redirect: request._follow ? 'follow' : 'manual' };
    if (request.content.length && request.method !== 'GET' && request.method !== 'HEAD') init.body = request.content;
    else if (request.content.length) throw new LocalProtocolError(`a ${request.method} request cannot carry a body in this runtime`, new KW({ request }));
    return { target, init };
  }
  *send(request, ...args) {
    const { stream = false, follow_redirects = null } = options(args, []);
    if (this._state === 'closed') throw new RuntimeError('Cannot send a request, as the client has been closed.');
    this._state = 'opened';
    request._follow = follow_redirects ?? this.follow_redirects;
    if (this._transport !== null) return yield* this._handle(request, stream);
    const { target, init } = this._prepare(request);
    yield* sleep(0);
    const controller = new AbortController();
    this._active.add(controller);
    const release = () => this._active.delete(controller);
    let response;
    try {
      const { connect, read } = request._timeout;
      const raw = yield* abortable(
        within(
          globalThis.fetch(target, { ...init, signal: controller.signal }).catch((error) => {
            throw transportError(error, 'connect', request);
          }),
          read === null ? null : Math.max(read, connect ?? 0),
          controller,
          () => new ReadTimeout('timed out', new KW({ request })),
        ),
        controller,
      );
      response = this._wrap(raw, request, controller, release);
      if (!stream) yield* response.aread();
      return response;
    } catch (error) {
      controller.abort();
      release();
      response?.close();
      throw error;
    }
  }
  *_handle(request, stream) {
    this._prepare(request);
    let current = request;
    const history = [];
    for (;;) {
      let response;
      try {
        response = yield* this._transport.handle_async_request(current);
      } catch (error) {
        if (error instanceof RequestError && error._request === null) error._request = current;
        throw error;
      }
      response._request = current;
      response.history = [...history];
      if (request._follow && response.has_redirect_location) {
        if (history.length >= MAX_REDIRECTS) throw new TooManyRedirects('Exceeded maximum allowed redirects.', new KW({ request: current }));
        yield* response.aread();
        history.push(response);
        current = this._redirect(current, response);
        continue;
      }
      if (!stream) {
        try {
          yield* response.aread();
        } finally {
          yield* response.aclose();
        }
      }
      return response;
    }
  }
  _redirect(request, response) {
    let method = request.method;
    if ((response.status_code === 303 && method !== 'HEAD') || ((response.status_code === 301 || response.status_code === 302) && method === 'POST')) method = 'GET';
    const location = new HttpxURL(response.headers.get('location'));
    const url = location.is_absolute_url ? location : request.url.join(location);
    const headers = new HttpxHeaders(request.headers);
    headers.pop('host', null);
    if (String(url.netloc) !== String(request.url.netloc)) headers.pop('authorization', null);
    if (method !== request.method) for (const name of ['content-length', 'content-type', 'transfer-encoding']) headers.pop(name, null);
    const next = new HttpxRequest(method, url, new KW({ headers, content: method === request.method && request.content.length ? request.content : null, extensions: request.extensions }));
    next._timeout = request._timeout;
    next._follow = request._follow;
    return next;
  }
  _wrap(raw, request, controller, release) {
    const opaque = raw.type === 'opaqueredirect';
    const response = new HttpxResponse(opaque ? 302 : raw.status, new KW({ headers: [...raw.headers], request, stream: true }));
    response._reason = raw.statusText;
    if (raw.redirected) response._url = new HttpxURL(raw.url);
    response._controller = controller;
    response._release = release;
    response._reader = raw.body?.getReader() ?? null;
    if (response._reader === null) {
      response._content = new Uint8Array(0);
      response.is_stream_consumed = true;
      response._finish(true);
    }
    return response;
  }
  *request(method, url, ...args) {
    const named = takeKw(args) ?? {};
    const { follow_redirects = null, auth = null, ...rest } = named;
    return yield* this.send(this.build_request(method, url, ...args, new KW(rest)), new KW({ follow_redirects }));
  }
  get(url, ...args) {
    return this.request('GET', url, ...args);
  }
  head(url, ...args) {
    return this.request('HEAD', url, ...args);
  }
  options(url, ...args) {
    return this.request('OPTIONS', url, ...args);
  }
  delete(url, ...args) {
    return this.request('DELETE', url, ...args);
  }
  post(url, ...args) {
    return this.request('POST', url, ...args);
  }
  put(url, ...args) {
    return this.request('PUT', url, ...args);
  }
  patch(url, ...args) {
    return this.request('PATCH', url, ...args);
  }
  _shut() {
    this._state = 'closed';
    for (const controller of this._active) controller.abort();
    this._active.clear();
  }
  _open() {
    if (this._state !== 'unopened') throw new RuntimeError(this._state === 'opened' ? 'Cannot open a client instance more than once.' : 'Cannot reopen a client instance, once it has been closed.');
    this._state = 'opened';
  }
});

const HttpxAsyncClient = python(class AsyncClient extends BaseClient {
  stream(method, url, ...args) {
    const client = this;
    let response = null;
    return {
      *__aenter__() {
        const { follow_redirects = null, auth = null, ...rest } = takeKw(args) ?? {};
        response = yield* client.send(client.build_request(method, url, ...args, new KW(rest)), new KW({ stream: true, follow_redirects }));
        return response;
      },
      *__aexit__() {
        yield* response.aclose();
        return null;
      },
    };
  }
  *aclose() {
    this._shut();
    return null;
  }
  *__aenter__() {
    this._open();
    return this;
  }
  *__aexit__() {
    this._shut();
    return null;
  }
});

const blocking = () => new NotImplementedError('synchronous httpx.Client requests cannot block in this runtime; use httpx.AsyncClient');

const HttpxClient = python(class Client extends BaseClient {
  send(request, ...args) {
    const { stream = false } = options(args, []);
    if (this._transport === null) throw blocking();
    if (this._state === 'closed') throw new RuntimeError('Cannot send a request, as the client has been closed.');
    this._state = 'opened';
    this._prepare(request);
    let response;
    try {
      response = this._transport.handle_request(request);
    } catch (error) {
      if (error instanceof RequestError && error._request === null) error._request = request;
      throw error;
    }
    response._request = request;
    if (!stream) {
      try {
        response.read();
      } finally {
        response.close();
      }
    }
    return response;
  }
  request(method, url, ...args) {
    if (this._transport === null) throw blocking();
    const { follow_redirects = null, auth = null, ...rest } = takeKw(args) ?? {};
    return this.send(this.build_request(method, url, ...args, new KW(rest)), new KW({ follow_redirects }));
  }
  stream(method, url, ...args) {
    const client = this;
    let response = null;
    return {
      __enter__() {
        const { follow_redirects = null, auth = null, ...rest } = takeKw(args) ?? {};
        response = client.send(client.build_request(method, url, ...args, new KW(rest)), new KW({ stream: true, follow_redirects }));
        return response;
      },
      __exit__() {
        response?.close();
        return null;
      },
    };
  }
  close() {
    this._shut();
    return null;
  }
  __enter__() {
    this._open();
    return this;
  }
  __exit__() {
    this._shut();
    return null;
  }
});

export { HttpxAsyncBaseTransport as AsyncBaseTransport, HttpxAsyncByteStream as AsyncByteStream, HttpxBaseTransport as BaseTransport, HttpxMockTransport as MockTransport, HttpxSyncByteStream as SyncByteStream, HttpxAsyncClient as AsyncClient, HttpxClient as Client, HttpxHeaders as Headers, HttpxLimits as Limits, HttpxRequest as Request, HttpxResponse as Response, HttpxTimeout as Timeout, HttpxURL as URL };

export const __version__ = VERSION;
