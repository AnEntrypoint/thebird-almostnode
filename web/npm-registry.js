export const DEFAULT_REGISTRY = 'https://registry.npmjs.org';

const ABBREVIATED = 'application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8, */*';
const ATTEMPTS = 3;
const RETRY_MS = 250;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const parseNpmrc = (text) => {
  const entries = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const at = line.indexOf('=');
    if (at === -1) continue;
    entries[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return entries;
};

const withoutSlash = (url) => url.replace(/\/+$/, '');

const expand = (value) => String(value).replace(/\$\{([^}]+)\}/g, (_, key) => globalThis.process?.env?.[key] ?? '');

export const registryConfig = (npmrc = {}, flags = {}) => {
  const scopes = {};
  const tokens = {};
  for (const [key, raw] of Object.entries(npmrc)) {
    const value = expand(raw);
    const scope = /^(@[^:]+):registry$/.exec(key);
    if (scope) scopes[scope[1]] = withoutSlash(value);
    const token = /^(\/\/.+\/):_authToken$/.exec(key);
    if (token) tokens[token[1]] = value;
  }
  return { registry: withoutSlash(flags.registry ?? (npmrc.registry ? expand(npmrc.registry) : DEFAULT_REGISTRY)), scopes, tokens };
};

const packumentPath = (name) => name.replace('/', '%2f');

const registryFor = (config, name) => {
  const scope = name.startsWith('@') ? name.slice(0, name.indexOf('/')) : null;
  return scope && config.scopes[scope] ? config.scopes[scope] : config.registry;
};

const authFor = (config, url) => {
  const bare = url.replace(/^https?:/, '');
  const prefix = Object.keys(config.tokens).filter((key) => bare.startsWith(key)).sort((a, b) => b.length - a.length)[0];
  return prefix ? { authorization: `Bearer ${config.tokens[prefix]}` } : {};
};

const describeFailure = (response, url, name) => {
  const error = new Error(response.status === 404 ? `404 Not Found - GET ${url} - ${name} is not in this registry` : `${response.status} ${response.statusText || 'request failed'} - GET ${url}`);
  error.code = response.status === 404 ? 'E404' : `E${response.status}`;
  return error;
};

const retryable = (status) => status === 429 || (status >= 500 && status !== 501);

export const createRegistry = (config = registryConfig(), transport = (...args) => globalThis.fetch(...args)) => {
  const packuments = new Map();
  const pending = new Map();

  const request = async (url, headers, name, read = (response) => response) => {
    let failure = null;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const response = await transport(url, { headers: { ...headers, ...authFor(config, url) } });
        if (response.ok) return await read(response);
        failure = describeFailure(response, url, name);
        if (!retryable(response.status)) throw failure;
      } catch (error) {
        if (error === failure) throw error;
        failure = Object.assign(new Error(`network request failed - GET ${url} (${error?.message ?? error}); the registry may block browser requests (CORS)`), { code: 'ENETWORK' });
      }
      await sleep(RETRY_MS * attempt);
    }
    throw failure;
  };

  const load = async (name) => {
    const url = `${registryFor(config, name)}/${packumentPath(name)}`;
    const document = await request(url, { accept: ABBREVIATED }, name, (response) => response.json());
    if (!document?.versions) throw Object.assign(new Error(`${name}: the registry answered without versions`), { code: 'E404' });
    return document;
  };

  const packument = (name) => {
    if (packuments.has(name)) return Promise.resolve(packuments.get(name));
    if (!pending.has(name)) {
      pending.set(name, load(name).then((document) => {
        packuments.set(name, document);
        pending.delete(name);
        return document;
      }, (error) => {
        pending.delete(name);
        throw error;
      }));
    }
    return pending.get(name);
  };

  const tarball = (url, name) => request(url, {}, name, async (response) => new Uint8Array(await response.arrayBuffer()));

  const document = async (name) => {
    const url = `${registryFor(config, name)}/${packumentPath(name)}`;
    return request(url, { accept: 'application/json' }, name, (response) => response.json());
  };

  return { packument, tarball, document, config };
};
