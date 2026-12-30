const API = 'https://api.github.com';
const RAW = 'https://raw.githubusercontent.com';
const NAME = /^[A-Za-z0-9_.-]+$/;

export const tokenOf = (env = {}) => env.GITHUB_TOKEN || env.GH_TOKEN || '';

export function parseRemoteUrl(url) {
  const fail = (why) => new Error(`'${url}' ${why}`);
  const only = 'is not a GitHub repository: the in-page git reaches only github.com, because other hosts do not let a browser page call them';
  const scp = /^(?:[\w.-]+@)?github\.com:(?!\/)(.+)$/i.exec(url);
  let path = scp?.[1];
  if (!scp) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw fail('is not a URL; use https://github.com/<owner>/<repository>');
    }
    if (!['https:', 'http:', 'ssh:', 'git:'].includes(parsed.protocol) || !/^(www\.)?github\.com$/i.test(parsed.hostname)) throw fail(only);
    if (parsed.password || (parsed.username && parsed.protocol.startsWith('http'))) throw new Error('a remote URL with credentials in it is refused, so that no token is stored in the repository; export GITHUB_TOKEN instead');
    path = parsed.pathname;
  }
  const parts = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '').split('/');
  if (parts.length !== 2 || !parts.every((part) => NAME.test(part) && part !== '.' && part !== '..')) throw fail('does not name a GitHub repository; use https://github.com/<owner>/<repository>');
  return { owner: parts[0], repo: parts[1] };
}

export class GithubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const clock = (seconds) => new Date(seconds * 1000).toISOString().slice(11, 16);

function explain(response, data, token, path) {
  const message = data?.message ?? response.statusText ?? '';
  const details = (data?.errors ?? []).map((item) => (typeof item === 'string' ? item : item.message ?? `${item.resource} ${item.field} ${item.code}`)).filter(Boolean);
  const text = [message, ...details].join(': ');
  const status = response.status;
  const spent = response.headers.get('x-ratelimit-remaining') === '0';
  if ((status === 403 || status === 429) && (spent || /rate limit/i.test(message))) {
    const reset = Number(response.headers.get('x-ratelimit-reset'));
    const wait = Number(response.headers.get('retry-after'));
    const when = spent && reset ? ` It resets at ${clock(reset)} UTC.` : wait ? ` Try again in ${wait} seconds.` : ' Try again in a while.';
    const limit = token ? 'GitHub rate limit reached for this token.' : 'GitHub rate limit reached: without a token GitHub allows 60 API requests an hour from your address.';
    return new GithubError(`${limit}${when}${token ? '' : ' Export GITHUB_TOKEN to get 5000 an hour.'}`, status);
  }
  if (status === 401) return new GithubError('GitHub rejected the token in GITHUB_TOKEN or GH_TOKEN (401 Bad credentials)', status);
  if (status === 404) return new GithubError(`GitHub found nothing at ${path} (404): it does not exist, or it is private and ${token ? 'this token cannot see it' : 'there is no token (export GITHUB_TOKEN)'}`, status);
  if (status === 403) return new GithubError(`GitHub refused the request (403): ${text}${token ? '. The token may lack a permission it needs (contents and pull requests, write)' : ''}`, status);
  return new GithubError(`GitHub answered ${status}: ${text}`, status);
}

const bytesOfBase64 = (text) => Uint8Array.from(atob(text.replace(/\s/g, '')), (char) => char.charCodeAt(0));

export function base64Of(bytes) {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

export function createGithub({ env = {}, signal } = {}) {
  const base = (env.GITHUB_API_URL || API).replace(/\/+$/, '');
  const raw = env.GITHUB_RAW_URL ? env.GITHUB_RAW_URL.replace(/\/+$/, '') : env.GITHUB_API_URL ? null : RAW;
  const token = tokenOf(env);

  const send = async (url, init) => {
    try {
      return await fetch(url, { ...init, signal, cache: 'no-store' });
    } catch (error) {
      if (signal?.aborted) throw new GithubError('cancelled', 130);
      throw new GithubError(`could not reach ${new URL(url).host}: ${error.message}`, 0);
    }
  };

  const api = async (method, path, { body, missing = [] } = {}) => {
    const headers = { Accept: 'application/vnd.github+json', ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) };
    const response = await send(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (response.ok) {
      if (data === null) throw new GithubError(`GitHub answered ${response.status} without JSON for ${path}`, response.status);
      return data;
    }
    if (missing.includes(response.status)) return undefined;
    throw explain(response, data, token, path);
  };

  const rawFile = async (owner, repo, commit, path) => {
    if (!raw) return null;
    const response = await send(`${raw}/${owner}/${repo}/${commit}/${path.split('/').map(encodeURIComponent).join('/')}`, {});
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  };

  const blob = async (owner, repo, sha) => bytesOfBase64((await api('GET', `/repos/${owner}/${repo}/git/blobs/${sha}`)).content);

  return { api, rawFile, blob, token, host: new URL(base).host };
}

export function commitInfo(data) {
  const commit = data.commit ?? data;
  return {
    sha: data.sha,
    tree: commit.tree.sha,
    parents: data.parents.map((parent) => parent.sha),
    author: commit.author,
    committer: commit.committer,
    message: commit.message,
    signature: commit.verification?.signature ?? null,
    payload: commit.verification?.payload ?? null,
  };
}

const HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10, -11, -12];
const PARTIAL = [330, 345, 210, 270, 390, 570, 630, 525, 765, -210, -150, -570];
const ZONES = [...HOURS.map((hour) => hour * 60), ...PARTIAL];

const zoneText = (minutes) => {
  if (typeof minutes === 'string') return minutes;
  const value = Math.abs(minutes);
  return `${minutes < 0 ? '-' : '+'}${String(Math.floor(value / 60)).padStart(2, '0')}${String(value % 60).padStart(2, '0')}`;
};

export const zoneOfDate = (date) => {
  const match = /([+-])(\d\d):?(\d\d)$/.exec(date);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : null;
};

const encoder = new TextEncoder();

export async function commitSha(text) {
  const body = encoder.encode(text);
  const head = encoder.encode(`commit ${body.length}\0`);
  const framed = new Uint8Array(head.length + body.length);
  framed.set(head);
  framed.set(body, head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', framed))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const signedText = (info, signature) => {
  const end = info.payload.indexOf('\n\n') + 1;
  return `${info.payload.slice(0, end)}gpgsig ${signature.split('\n').join('\n ')}\n${info.payload.slice(end)}`;
};

const commitHead = (info) => [`tree ${info.tree}`, ...info.parents.map((parent) => `parent ${parent}`)].join('\n');

const seconds = (date) => Math.floor(Date.parse(date) / 1000);

const unsignedText = (info, authorZone, committerZone, message) => {
  const person = (kind, who, zone) => `${kind} ${who.name} <${who.email}> ${seconds(who.date)} ${zoneText(zone)}`;
  return `${commitHead(info)}\n${person('author', info.author, authorZone)}\n${person('committer', info.committer, committerZone)}\n\n${message}`;
};

const zonePairs = function* (hint) {
  if (hint) yield hint;
  const zones = [0, '-0000', ...ZONES.slice(1)];
  for (const zone of zones) yield [zone, zone];
  for (const author of zones) for (const committer of zones) if (author !== committer) yield [author, committer];
};

export function createCommitRebuilder() {
  let hint = null;
  return async function rebuild(info) {
    if (info.signature && info.payload) {
      for (const signature of new Set([info.signature.replace(/\n+$/, ''), info.signature.replace(/\n$/, ''), info.signature])) {
        const text = signedText(info, signature);
        if ((await commitSha(text)) === info.sha) return text;
      }
    }
    const body = info.message.replace(/\n+$/, '');
    const messages = [...new Set([`${body}\n`, info.message, body])];
    const known = [zoneOfDate(info.author.date), zoneOfDate(info.committer.date)];
    for (const zones of zonePairs(known.every((zone) => zone !== null) ? known : hint)) {
      for (const message of messages) {
        const text = unsignedText(info, zones[0], zones[1], message);
        if ((await commitSha(text)) === info.sha) {
          hint = zones;
          return text;
        }
      }
    }
    return null;
  };
}

export function isoWithZone(timestamp, timezoneOffset) {
  const east = -timezoneOffset;
  return `${new Date((timestamp + east * 60) * 1000).toISOString().slice(0, 19)}${zoneText(east || 0).replace(/(\d\d)$/, ':$1')}`;
}
