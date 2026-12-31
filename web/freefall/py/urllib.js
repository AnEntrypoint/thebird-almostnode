import { Dict, TypeError, ValueError, takeKw, tup } from './core.js';
import { environ } from './os.js';

const SCHEME = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-.';
const NETLOC_SCHEMES = new Set(['', 'ftp', 'http', 'gopher', 'nntp', 'telnet', 'imap', 'file', 'wais', 'https', 'shttp', 'mms', 'prospero', 'rtsp', 'rtspu', 'rsync', 'svn', 'svn+ssh', 'sftp', 'nfs', 'git', 'git+ssh', 'ws', 'wss']);

class SplitResult extends Array {
  static get [Symbol.species]() {
    return Array;
  }
  get scheme() {
    return this[0];
  }
  get netloc() {
    return this[1];
  }
  get path() {
    return this[2];
  }
  get query() {
    return this.length === 6 ? this[4] : this[3];
  }
  get fragment() {
    return this.length === 6 ? this[5] : this[4];
  }
  get params() {
    return this.length === 6 ? this[3] : '';
  }
  get userinfo() {
    const at = this.netloc.lastIndexOf('@');
    if (at < 0) return [null, null];
    const info = this.netloc.slice(0, at);
    const colon = info.indexOf(':');
    return colon < 0 ? [info, null] : [info.slice(0, colon), info.slice(colon + 1)];
  }
  get username() {
    return this.userinfo[0];
  }
  get password() {
    return this.userinfo[1];
  }
  get hostinfo() {
    const info = this.netloc.slice(this.netloc.lastIndexOf('@') + 1);
    const open = info.indexOf('[');
    if (open >= 0) {
      const bracketed = info.slice(open + 1);
      const close = bracketed.indexOf(']');
      const rest = bracketed.slice(close + 1);
      const colon = rest.indexOf(':');
      return [bracketed.slice(0, close), colon < 0 ? null : rest.slice(colon + 1)];
    }
    const colon = info.indexOf(':');
    return colon < 0 ? [info, null] : [info.slice(0, colon), info.slice(colon + 1)];
  }
  get hostname() {
    const [host] = this.hostinfo;
    if (!host) return null;
    const cut = host.indexOf('%');
    return cut < 0 ? host.toLowerCase() : host.slice(0, cut).toLowerCase() + host.slice(cut);
  }
  get port() {
    const [, port] = this.hostinfo;
    if (port === null || port === '') return null;
    if (!/^[0-9]+$/.test(port)) throw new ValueError(`Port could not be cast to integer value as '${port}'`);
    if (Number(port) > 65535) throw new ValueError('Port out of range 0-65535');
    return Number(port);
  }
  _replace(...args) {
    const named = takeKw(args) ?? {};
    const names = this.length === 6 ? ['scheme', 'netloc', 'path', 'params', 'query', 'fragment'] : ['scheme', 'netloc', 'path', 'query', 'fragment'];
    const out = new SplitResult();
    names.forEach((name, i) => out.push(name in named ? named[name] : this[i]));
    return out;
  }
  geturl() {
    return this.length === 6 ? urlunparse(this) : urlunsplit(this);
  }
}
const result = (...parts) => {
  const out = new SplitResult();
  for (const p of parts) out.push(p);
  return out;
};

const urlsplit = (url, scheme = '', allow_fragments = true) => {
  if (url === null || url === undefined) url = '';
  if (typeof url !== 'string') throw new TypeError('urlsplit expects a str');
  let rest = url.replace(/^[\u0000- ]+/, '').replace(/[\t\r\n]/g, '');
  scheme = String(scheme).replace(/^[\u0000- ]+|[\u0000- ]+$/g, '').replace(/[\t\r\n]/g, '');
  let netloc = '';
  let query = '';
  let fragment = '';
  const colon = rest.indexOf(':');
  if (colon > 0 && /^[a-zA-Z]/.test(rest) && [...rest.slice(0, colon)].every((c) => SCHEME.includes(c))) {
    scheme = rest.slice(0, colon).toLowerCase();
    rest = rest.slice(colon + 1);
  }
  if (rest.startsWith('//')) {
    let end = rest.length;
    for (const c of '/?#') {
      const at = rest.indexOf(c, 2);
      if (at >= 0 && at < end) end = at;
    }
    netloc = rest.slice(2, end);
    rest = rest.slice(end);
    if (netloc.includes('[') !== netloc.includes(']')) throw new ValueError('Invalid IPv6 URL');
    if (netloc.includes('[')) {
      const host = netloc.slice(netloc.lastIndexOf('@') + 1);
      const inner = /^\[([^\]]*)\](:.*)?$/.exec(host);
      if (!inner) throw new ValueError('Invalid IPv6 URL');
      if (!/^[vV]/.test(inner[1]) && !/^[0-9a-fA-F:.]+(%.*)?$/.test(inner[1])) throw new ValueError(`${inner[1]} does not appear to be an IPv4 or IPv6 address`);
    }
  }
  if (allow_fragments && rest.includes('#')) {
    fragment = rest.slice(rest.indexOf('#') + 1);
    rest = rest.slice(0, rest.indexOf('#'));
  }
  if (rest.includes('?')) {
    query = rest.slice(rest.indexOf('?') + 1);
    rest = rest.slice(0, rest.indexOf('?'));
  }
  if (netloc && !/^[\x00-\x7f]*$/.test(netloc)) {
    const bare = netloc.replace(/[@:#?]/g, '');
    const folded = bare.normalize('NFKC');
    if (bare !== folded && /[/?#@:]/.test(folded)) throw new ValueError(`netloc '${netloc}' contains invalid characters under NFKC normalization`);
  }
  return result(scheme, netloc, rest, query, fragment);
};
const urlparse = (url, scheme = '', allow_fragments = true) => {
  const s = urlsplit(url, scheme, allow_fragments);
  let path = s.path;
  let params = '';
  if (path.includes(';')) {
    const slash = path.lastIndexOf('/');
    const at = path.indexOf(';', slash < 0 ? 0 : slash);
    if (at >= 0) {
      params = path.slice(at + 1);
      path = path.slice(0, at);
    }
  }
  return result(s.scheme, s.netloc, path, params, s.query, s.fragment);
};
const urlunsplit = (parts) => {
  let [scheme, netloc, url, query, fragment] = parts;
  if (netloc || (scheme && NETLOC_SCHEMES.has(scheme) && url.slice(0, 2) !== '//')) {
    if (url && url[0] !== '/') url = `/${url}`;
    url = `//${netloc || ''}${url}`;
  }
  if (scheme) url = `${scheme}:${url}`;
  if (query) url = `${url}?${query}`;
  if (fragment) url = `${url}#${fragment}`;
  return url;
};
const urlunparse = (parts) => {
  const [scheme, netloc, path, params, query, fragment] = parts;
  return urlunsplit([scheme, netloc, params ? `${path};${params}` : path, query, fragment]);
};
const encoder = new TextEncoder();
const quote = (text, ...args) => {
  const named = takeKw(args) ?? {};
  const safe = args[0] ?? named.safe ?? '/';
  const bytes = text instanceof Uint8Array ? text : encoder.encode(text);
  let out = '';
  for (const b of bytes) {
    const c = String.fromCharCode(b);
    out += /[A-Za-z0-9_.\-~]/.test(c) || safe.includes(c) ? c : `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
};
const quote_plus = (text, ...args) => {
  const named = takeKw(args) ?? {};
  const safe = args[0] ?? named.safe ?? '';
  return quote(text, `${safe} `).replaceAll(' ', '+');
};
const unquote = (text) =>
  text.replace(/(%[0-9a-fA-F]{2})+/g, (run) => new TextDecoder('utf-8').decode(Uint8Array.from(run.split('%').slice(1), (h) => parseInt(h, 16))));
const unquote_plus = (text) => unquote(text.replaceAll('+', ' '));
const parse_qsl = (query, ...args) => {
  const named = takeKw(args) ?? {};
  const keep = args[0] ?? named.keep_blank_values ?? false;
  const out = [];
  for (const pair of String(query).split('&')) {
    if (!pair) continue;
    const at = pair.indexOf('=');
    const key = at < 0 ? pair : pair.slice(0, at);
    const value = at < 0 ? '' : pair.slice(at + 1);
    if (value || keep) out.push(tup(unquote_plus(key), unquote_plus(value)));
  }
  return out;
};
const parse_qs = (query, ...args) => {
  const out = new Dict();
  for (const [k, v] of parse_qsl(query, ...args)) {
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(v);
  }
  return out;
};
const urlencode = (query) => {
  const pairs = query instanceof Dict ? query.items() : [...query];
  return pairs.map(([k, v]) => `${quote_plus(String(k))}=${quote_plus(String(v))}`).join('&');
};
const urljoin = (base, url) => new URL(url, base).href;

export const parse = { urlsplit, urlparse, urlunsplit, urlunparse, quote, quote_plus, unquote, unquote_plus, parse_qs, parse_qsl, urlencode, urljoin, SplitResult, ParseResult: SplitResult };
const getproxies_environment = () => {
  const found = [...environ.items()].filter(([name]) => name.length > 5 && name.at(-6) === '_' && name.slice(-5).toLowerCase() === 'proxy').map(([name, value]) => [name, value, name.slice(0, -6).toLowerCase()]);
  const proxies = new Dict();
  for (const [, value, kind] of found) if (value) proxies.set(kind, value);
  if (environ.has('REQUEST_METHOD')) proxies.pop('http', null);
  for (const [name, value, kind] of found) {
    if (name.slice(-6) !== '_proxy') continue;
    if (value) proxies.set(kind, value);
    else proxies.pop(kind, null);
  }
  return proxies;
};
const proxy_bypass_environment = (host, proxies = null) => {
  const known = proxies ?? getproxies_environment();
  if (!known.has('no')) return false;
  const excluded = known.get('no');
  if (excluded === '*') return true;
  const wanted = host.toLowerCase();
  const bare = /^(.*):([0-9]*)$/s.exec(wanted)?.[1] ?? wanted;
  return excluded.split(',').some((entry) => {
    const name = entry.trim().replace(/^\.+/, '').toLowerCase();
    return name !== '' && (bare === name || wanted === name || bare.endsWith(`.${name}`) || wanted.endsWith(`.${name}`));
  });
};
export const request = { getproxies: getproxies_environment, getproxies_environment, proxy_bypass: proxy_bypass_environment, proxy_bypass_environment };
