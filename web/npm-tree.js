import { maxSatisfying, satisfies, validRange } from './npm-semver.js';
import { classifySpec } from './npm-spec.js';

export const PLATFORM = { os: 'linux', cpu: 'wasm32' };

const PREFETCH_LIMIT = 12;
const OPTIONAL_TYPES = new Set(['optional', 'peerOptional']);

const listAllows = (list, value) => {
  if (!Array.isArray(list) || list.length === 0) return true;
  const denied = list.filter((entry) => entry.startsWith('!')).map((entry) => entry.slice(1));
  if (denied.includes(value)) return false;
  const allowed = list.filter((entry) => !entry.startsWith('!'));
  return allowed.length === 0 || allowed.includes(value);
};

export const platformSupported = (manifest, platform = PLATFORM) => listAllows(manifest.os, platform.os) && listAllows(manifest.cpu, platform.cpu);

const failure = (code, message) => Object.assign(new Error(message), { code });

export const locationOf = (parent, name) => (parent?.location ? `${parent.location}/node_modules/${name}` : `node_modules/${name}`);

export const createNode = ({ name, manifest, parent, source, specKey }) => ({
  name,
  manifest,
  version: manifest.version,
  parent,
  source,
  specKey,
  location: parent ? locationOf(parent, name) : '',
  isRoot: !parent,
  children: new Map(),
});

export const lookup = (from, name) => {
  for (let node = from; node; node = node.parent) {
    const found = node.children.get(name);
    if (found) return found;
  }
  return null;
};

const bundledNames = (manifest) => {
  for (const key of ['bundleDependencies', 'bundledDependencies']) {
    const value = manifest[key];
    if (Array.isArray(value)) return new Set(value);
    if (value === true) return new Set(Object.keys(manifest.dependencies ?? {}));
  }
  return new Set();
};

export const edgesOf = (node, { includeDev = false, legacyPeers = false } = {}) => {
  const manifest = node.manifest;
  const skip = bundledNames(manifest);
  const edges = [];
  const seen = new Set();
  const add = (map, type) => {
    for (const [name, spec] of Object.entries(map ?? {})) {
      if (seen.has(name) || skip.has(name)) continue;
      seen.add(name);
      edges.push({ from: node, name, spec: String(spec), type });
    }
  };
  add(manifest.optionalDependencies, 'optional');
  add(manifest.dependencies, 'prod');
  if (includeDev && node.isRoot) add(manifest.devDependencies, 'dev');
  if (!legacyPeers) {
    const meta = manifest.peerDependenciesMeta ?? {};
    for (const [name, spec] of Object.entries(manifest.peerDependencies ?? {})) {
      if (seen.has(name)) continue;
      seen.add(name);
      edges.push({ from: node, name, spec: String(spec), type: meta[name]?.optional ? 'peerOptional' : 'peer' });
    }
  }
  return edges;
};

export const nodeSatisfies = (node, spec) => {
  const kind = classifySpec(spec);
  if (kind.type === 'registry') {
    if (node.source.kind !== 'registry' && node.source.kind !== 'actual') return false;
    return validRange(kind.range) === null ? true : satisfies(node.version, kind.range);
  }
  if (kind.type === 'alias') {
    if (node.manifest.name !== kind.target) return false;
    return validRange(kind.range) === null ? true : satisfies(node.version, kind.range);
  }
  return node.specKey === spec;
};

export const pickManifest = (packument, range, name) => {
  const tags = packument['dist-tags'] ?? {};
  const versions = packument.versions;
  if (tags[range] && versions[tags[range]]) return versions[tags[range]];
  if (validRange(range) === null) throw failure('ETARGET', `No matching version found for ${name}@${range}.`);
  const latest = tags.latest;
  if (latest && versions[latest] && !versions[latest].deprecated && satisfies(latest, range)) return versions[latest];
  const all = Object.keys(versions);
  const live = all.filter((version) => !versions[version].deprecated);
  const best = maxSatisfying(live, range) ?? maxSatisfying(all, range);
  if (!best) throw failure('ETARGET', `No matching version found for ${name}@${range}.`);
  return versions[best];
};

const isRegistryLike = (kind) => kind.type === 'registry' || kind.type === 'alias';

const registryNameOf = (name, kind) => (kind.type === 'alias' ? kind.target : name);

const registrySource = (manifest) => ({
  kind: 'registry',
  tarball: manifest.dist?.tarball,
  integrity: manifest.dist?.integrity,
  shasum: manifest.dist?.shasum,
});

const overrideTarget = (name) => (name.startsWith('@') ? name.replace(/^(@[^/]+\/[^@]+).*$/, '$1') : name.replace(/@.*$/, ''));

export const normalizeOverrides = (raw, rootDependencies = {}) => {
  const table = new Map();
  for (const [name, value] of Object.entries(raw ?? {})) {
    const plain = typeof value === 'string' ? value : value && typeof value === 'object' && typeof value['.'] === 'string' ? value['.'] : null;
    if (plain === null) continue;
    const resolved = plain.startsWith('$') ? rootDependencies[plain.slice(1)] ?? plain : plain;
    table.set(overrideTarget(name), resolved);
  }
  return table;
};

const overrideFor = (overrides, name, spec) => overrides.get(name) ?? spec;

const shadowsNeeds = (target, name, candidate) => {
  const visit = (node) => {
    if (node.children.has(name)) return false;
    for (const edge of edgesOf(node, { includeDev: node.isRoot })) {
      if (edge.name === name && !OPTIONAL_TYPES.has(edge.type) && !nodeSatisfies(candidate, edge.spec)) return true;
    }
    for (const child of node.children.values()) if (visit(child)) return true;
    return false;
  };
  return visit(target);
};

const place = (origin, name, node) => {
  const chain = [];
  for (let current = origin; current; current = current.parent) {
    if (current.children.has(name)) break;
    chain.push(current);
  }
  const candidate = { version: node.manifest.version, manifest: node.manifest, source: node.source, specKey: node.specKey };
  let target = chain[0] ?? origin;
  for (let index = chain.length - 1; index > 0; index--) {
    if (!shadowsNeeds(chain[index], name, candidate)) {
      target = chain[index];
      break;
    }
  }
  const replaced = target.children.get(name) ?? null;
  const placed = createNode({ name, manifest: node.manifest, parent: target, source: node.source, specKey: node.specKey });
  target.children.set(name, placed);
  return { placed, replaced };
};

const sameNode = (existing, resolved) => existing.version === resolved.manifest.version && existing.manifest.name === resolved.manifest.name && (existing.specKey ?? null) === (resolved.specKey ?? null);

const originOf = (edge) => (edge.type.startsWith('peer') ? edge.from.parent ?? edge.from : edge.from);

export const reachable = (root, { skip = [], skipRootDev = false, legacyPeers = false } = {}) => {
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const node = queue.shift();
    for (const edge of edgesOf(node, { includeDev: node.isRoot && !skipRootDev, legacyPeers })) {
      if (skip.includes(edge.type)) continue;
      const target = lookup(originOf(edge), edge.name);
      if (target && !seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return seen;
};

export const walkNodes = (root) => {
  const nodes = [];
  const visit = (node) => {
    for (const child of [...node.children.values()].sort((a, b) => (a.name < b.name ? -1 : 1))) {
      nodes.push(child);
      visit(child);
    }
  };
  visit(root);
  return nodes;
};

export const markFlags = (root, options = {}) => {
  const everything = reachable(root, options);
  const production = reachable(root, { ...options, skipRootDev: true });
  const required = reachable(root, { ...options, skip: ['optional', 'peerOptional'] });
  for (const node of walkNodes(root)) {
    node.dev = everything.has(node) && !production.has(node);
    node.optional = production.has(node) && !required.has(node);
  }
};

const prefetchAll = async (edges, ctx) => {
  const names = new Set();
  for (const edge of edges) {
    const spec = overrideFor(ctx.overrides, edge.name, edge.spec);
    const kind = classifySpec(spec);
    if (!isRegistryLike(kind)) continue;
    const held = lookup(originOf(edge), edge.name);
    if (held && !edge.explicit && nodeSatisfies(held, spec)) continue;
    names.add(registryNameOf(edge.name, kind));
  }
  const list = [...names];
  for (let index = 0; index < list.length; index += PREFETCH_LIMIT) {
    await Promise.all(list.slice(index, index + PREFETCH_LIMIT).map((name) => ctx.registry.packument(name).catch(() => null)));
  }
};

const resolveSource = async (name, spec, kind, ctx) => {
  if (isRegistryLike(kind)) {
    const registryName = registryNameOf(name, kind);
    const packument = await ctx.registry.packument(registryName);
    const manifest = pickManifest(packument, kind.range, registryName);
    return { manifest, source: registrySource(manifest), specKey: kind.type === 'alias' ? spec : undefined };
  }
  return ctx.special(kind, name, spec);
};

const solve = async (edge, ctx) => {
  const origin = originOf(edge);
  const spec = overrideFor(ctx.overrides, edge.name, edge.spec);
  const kind = classifySpec(spec);
  const held = lookup(origin, edge.name);
  if (edge.type === 'peerOptional' && !held) return null;
  if (held && edge.type.startsWith('peer') && !nodeSatisfies(held, spec)) return null;
  const tagRequest = edge.explicit && kind.type === 'registry' && validRange(kind.range) === null;
  if (held && !tagRequest && nodeSatisfies(held, spec)) return null;
  const resolved = await resolveSource(edge.name, spec, kind, ctx);
  if (held && sameNode(held, resolved)) return null;
  if (!platformSupported(resolved.manifest, ctx.platform) && OPTIONAL_TYPES.has(edge.type)) {
    throw failure('EBADPLATFORM', `${edge.name}@${resolved.manifest.version} does not support this platform`);
  }
  const { placed, replaced } = place(origin, edge.name, resolved);
  if (replaced) ctx.removed.push(replaced);
  if (resolved.manifest.deprecated) ctx.deprecated.push(`${edge.name}@${resolved.manifest.version}: ${resolved.manifest.deprecated}`);
  return placed;
};

const requestEdges = (root, requests) => requests.map((request) => {
  const field = { prod: 'dependencies', dev: 'devDependencies', optional: 'optionalDependencies' }[request.type ?? 'prod'];
  for (const other of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    if (other !== field && root.manifest[other]?.[request.name]) {
      const { [request.name]: dropped, ...rest } = root.manifest[other];
      root.manifest[other] = rest;
    }
  }
  const spec = request.spec || 'latest';
  root.manifest[field] = { ...(root.manifest[field] ?? {}), [request.name]: spec };
  return { from: root, name: request.name, spec, type: request.type ?? 'prod', explicit: Boolean(request.spec) };
});

const sweepUnreachable = (root, keep) => {
  const pruned = [];
  const sweep = (node) => {
    for (const [name, child] of [...node.children]) {
      if (keep.has(child)) sweep(child);
      else {
        node.children.delete(name);
        pruned.push(child);
      }
    }
  };
  sweep(root);
  return pruned;
};

export const buildIdealTree = async ({ root, requests = [], registry, special, platform = PLATFORM, includeDev = true, legacyPeers = false, onProgress, overrides = new Map() }) => {
  const ctx = { registry, special, platform, overrides, removed: [], deprecated: [], skipped: [] };
  const options = { includeDev, legacyPeers };
  const explicit = requestEdges(root, requests);
  const explicitNames = new Set(explicit.map((edge) => edge.name));
  let layer = [...explicit, ...edgesOf(root, options).filter((edge) => !explicitNames.has(edge.name))];
  const live = reachable(root, { legacyPeers, skipRootDev: !includeDev });
  for (const node of walkNodes(root)) {
    if (!live.has(node)) continue;
    for (const edge of edgesOf(node, options)) if (!OPTIONAL_TYPES.has(edge.type)) layer.push(edge);
  }
  const visited = new Set();
  while (layer.length) {
    layer.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    await prefetchAll(layer, ctx);
    const next = [];
    for (const edge of layer) {
      const key = `${edge.from.location}\0${edge.name}\0${edge.spec}\0${edge.type}`;
      if (visited.has(key)) continue;
      visited.add(key);
      try {
        const placed = await solve(edge, ctx);
        if (placed) {
          onProgress?.(`resolved ${placed.name}@${placed.version}`);
          next.push(...edgesOf(placed, options));
        }
      } catch (error) {
        if (error.code === 'EBADPLATFORM') continue;
        if (OPTIONAL_TYPES.has(edge.type) || edge.type === 'peer') {
          ctx.skipped.push(`${edge.type === 'peer' ? 'peer ' : ''}${edge.name}@${edge.spec}: ${error.message}`);
          continue;
        }
        const owner = edge.from.isRoot ? 'the project' : `${edge.from.name}@${edge.from.version}`;
        throw Object.assign(error, { code: error.code ?? 'EINSTALL', message: `${error.message} (required by ${owner})` });
      }
    }
    layer = next;
  }
  const pruned = sweepUnreachable(root, reachable(root, { legacyPeers, skipRootDev: !includeDev }));
  markFlags(root, { legacyPeers });
  return { root, removed: ctx.removed, pruned, deprecated: ctx.deprecated, skipped: ctx.skipped };
};
