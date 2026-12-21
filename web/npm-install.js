import * as fs from './shims/fs.js';
import { buildIdealTree, createNode, locationOf, nodeSatisfies, normalizeOverrides, walkNodes } from './npm-tree.js';
import { extractFiles, readTarEntries, verifyIntegrity } from './npm-tar.js';
import { classifySpec, tarballUrlFor } from './npm-spec.js';
import { valid, validRange } from './npm-semver.js';

const CONCURRENCY = 6;
const LOCKFILE = 'package-lock.json';
const HIDDEN_LOCK = 'node_modules/.package-lock.json';

const join = (...parts) => parts.join('/').replace(/\/+/g, '/');

const readJson = (path) => {
  try {
    return JSON.parse(fs.readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const writeJson = (path, value) => fs.writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

const isDirectory = (path) => {
  try {
    return fs.statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const isLink = (path) => {
  try {
    return fs.lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

const resolveFrom = (cwd, path) => (path.startsWith('/') ? path : join(cwd, path)).replace(/\/\.\//g, '/').replace(/\/[^/]+\/\.\.(?=\/|$)/g, '');

const ensureDir = (path) => fs.mkdirSync(path, { recursive: true });

const binMap = (name, bin) => {
  if (!bin) return {};
  if (typeof bin === 'string') return { [name.split('/').pop()]: bin };
  return bin;
};

const copyTree = (from, to) => {
  ensureDir(to);
  for (const entry of fs.readdirSync(from)) {
    if (entry === 'node_modules' || entry === '.git') continue;
    const source = join(from, entry);
    const target = join(to, entry);
    if (isDirectory(source)) copyTree(source, target);
    else fs.writeFileSync(target, fs.readFileSync(source));
  }
};

const readPackages = (dir, parent, hidden) => {
  const modules = join(dir, 'node_modules');
  if (!fs.existsSync(modules)) return;
  const add = (name, path) => {
    const link = isLink(path);
    const manifest = readJson(join(path, 'package.json'));
    if (!manifest) return;
    const location = locationOf(parent, name);
    const meta = hidden?.packages?.[location];
    const source = link ? { kind: 'link', installed: true } : meta?.resolved ? { kind: 'registry', tarball: meta.resolved, integrity: meta.integrity, installed: true } : { kind: 'actual', installed: true };
    const node = createNode({ name, manifest: meta?.thebirdManifest ? { ...manifest, ...meta.thebirdManifest } : manifest, parent, source, specKey: meta?.thebirdSpec });
    parent.children.set(name, node);
    if (!link) readPackages(path, node, hidden);
  };
  for (const entry of fs.readdirSync(modules)) {
    if (entry.startsWith('.')) continue;
    if (entry.startsWith('@')) for (const inner of fs.readdirSync(join(modules, entry))) add(`${entry}/${inner}`, join(modules, entry, inner));
    else add(entry, join(modules, entry));
  }
};

export const createRoot = (cwd, manifest) => createNode({ name: manifest.name ?? cwd.split('/').pop(), manifest: { ...manifest }, parent: null, source: { kind: 'root', dir: cwd } });

export const loadActual = (cwd, manifest) => {
  const root = createRoot(cwd, manifest);
  const hidden = readJson(join(cwd, HIDDEN_LOCK));
  readPackages(cwd, root, hidden);
  return root;
};

export const indexOf = (root) => new Map(walkNodes(root).map((node) => [node.location, { version: node.version, name: node.name, specKey: node.specKey, node }]));

const lockManifest = (entry, name) => ({
  name: entry.name ?? name,
  version: entry.version,
  dependencies: entry.dependencies,
  optionalDependencies: entry.optionalDependencies,
  peerDependencies: entry.peerDependencies,
  peerDependenciesMeta: entry.peerDependenciesMeta,
  bin: entry.bin,
  os: entry.os,
  cpu: entry.cpu,
  engines: entry.engines,
  dist: { tarball: entry.resolved, integrity: entry.integrity },
});

export const treeFromLock = (cwd, manifest, lock) => {
  const root = createRoot(cwd, manifest);
  const entries = Object.entries(lock.packages ?? {}).filter(([path]) => path !== '').sort((a, b) => a[0].split('/node_modules/').length - b[0].split('/node_modules/').length);
  for (const [path, entry] of entries) {
    const segments = path.split(/(?:^|\/)node_modules\//).filter(Boolean);
    const name = segments.pop();
    let parent = root;
    for (const segment of segments) parent = parent.children.get(segment) ?? parent;
    const source = entry.link ? { kind: 'link' } : { kind: 'registry', tarball: entry.resolved, integrity: entry.integrity };
    const node = createNode({ name, manifest: lockManifest(entry, name), parent, source, specKey: entry.thebirdSpec });
    node.dev = Boolean(entry.dev);
    node.optional = Boolean(entry.optional);
    parent.children.set(name, node);
  }
  return root;
};

const lockMatches = (root, manifest) => {
  const wanted = { ...manifest.dependencies, ...manifest.devDependencies };
  const optional = manifest.optionalDependencies ?? {};
  return Object.entries(wanted).every(([name, spec]) => {
    const node = root.children.get(name);
    return node ? nodeSatisfies(node, spec) : name in optional;
  });
};

const specialFor = ({ cwd, registry }) => async (kind, name, spec) => {
  if (kind.type === 'file' || kind.type === 'link') {
    const path = resolveFrom(cwd, kind.path);
    if (isDirectory(path)) {
      const manifest = readJson(join(path, 'package.json'));
      if (!manifest) throw Object.assign(new Error(`${spec}: no package.json in ${path}`), { code: 'ENOENT' });
      return { manifest, source: { kind: kind.type === 'link' ? 'link' : 'copy', dir: path }, specKey: spec };
    }
    if (!fs.existsSync(path)) throw Object.assign(new Error(`${spec}: ${path} does not exist`), { code: 'ENOENT' });
    const files = await readTarEntries(new Uint8Array(fs.readFileSync(path)));
    return tarballResult(files, spec);
  }
  const url = kind.type === 'git' ? tarballUrlFor(kind) : kind.url;
  const files = await readTarEntries(await registry.tarball(url, name));
  return tarballResult(files, spec);
};

const tarballResult = (files, spec) => {
  const manifestFile = files.find((file) => file.path === 'package.json');
  if (!manifestFile) throw Object.assign(new Error(`${spec}: the tarball has no package.json`), { code: 'EINVALIDPACKAGE' });
  return { manifest: JSON.parse(new TextDecoder().decode(manifestFile.data)), source: { kind: 'tarball', files }, specKey: spec };
};

const lockEntry = (node) => {
  const manifest = node.manifest;
  const entry = {
    name: node.manifest.name !== node.name ? node.manifest.name : undefined,
    version: node.version,
    resolved: node.source.tarball ?? (node.source.kind === 'link' ? undefined : node.source.dir),
    integrity: node.source.integrity,
    link: node.source.kind === 'link' ? true : undefined,
    dev: node.dev || undefined,
    optional: node.optional || undefined,
    dependencies: manifest.dependencies,
    optionalDependencies: manifest.optionalDependencies,
    peerDependencies: manifest.peerDependencies,
    peerDependenciesMeta: manifest.peerDependenciesMeta,
    bin: manifest.bin,
    os: manifest.os,
    cpu: manifest.cpu,
    engines: manifest.engines,
    thebirdSpec: node.specKey,
  };
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined));
};

const rootEntry = (manifest) => Object.fromEntries(Object.entries({
  name: manifest.name,
  version: manifest.version,
  dependencies: manifest.dependencies,
  devDependencies: manifest.devDependencies,
  optionalDependencies: manifest.optionalDependencies,
  peerDependencies: manifest.peerDependencies,
}).filter(([, value]) => value !== undefined));

export const lockOf = (root) => {
  const packages = { '': rootEntry(root.manifest) };
  for (const node of walkNodes(root)) packages[node.location] = lockEntry(node);
  return { name: root.manifest.name, version: root.manifest.version, lockfileVersion: 3, requires: true, packages };
};

const writeBin = (parentDir, command, target) => {
  const binDir = join(parentDir, 'node_modules', '.bin');
  ensureDir(binDir);
  fs.writeFileSync(join(binDir, command), `node "${target}" "$@"\n`);
};

const binDirOf = (cwd, node) => join(cwd, node.parent?.location ?? '', 'node_modules', '.bin');

const linkBins = (cwd, node, manifest) => {
  const parentDir = join(cwd, node.parent?.location ?? '');
  for (const [command, entry] of Object.entries(binMap(node.name, manifest.bin))) {
    if (typeof entry === 'string') writeBin(parentDir, command, join(cwd, node.location, entry));
  }
};

const unlinkBins = (cwd, node) => {
  for (const command of Object.keys(binMap(node.name, node.manifest.bin))) fs.rmSync(join(binDirOf(cwd, node), command), { force: true });
};

const extractNode = async (cwd, node, registry) => {
  const destination = join(cwd, node.location);
  const source = node.source;
  if (source.kind === 'link') {
    ensureDir(destination.slice(0, destination.lastIndexOf('/')));
    fs.rmSync(destination, { recursive: true, force: true });
    fs.symlinkSync(source.dir, destination);
    return;
  }
  if (source.kind === 'copy') {
    copyTree(source.dir, destination);
    return;
  }
  const files = source.kind === 'tarball' ? source.files : await downloaded(source, node, registry);
  extractFiles(files, destination, { mkdir: ensureDir, write: (path, data) => fs.writeFileSync(path, data) });
};

const downloaded = async (source, node, registry) => {
  const bytes = await registry.tarball(source.tarball, node.name);
  if (!(await verifyIntegrity(bytes, source))) {
    throw Object.assign(new Error(`${node.name}@${node.version}: the tarball does not match its integrity hash (${source.tarball})`), { code: 'EINTEGRITY' });
  }
  return readTarEntries(bytes);
};

const runPool = async (items, work) => {
  const queue = [...items];
  const failures = [];
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      try {
        await work(item);
      } catch (error) {
        failures.push(error);
        queue.length = 0;
      }
    }
  }));
  if (failures.length) throw failures[0];
};

const removeNode = (cwd, node) => {
  unlinkBins(cwd, node);
  fs.rmSync(join(cwd, node.location), { recursive: true, force: true });
};

const sortByDepth = (nodes) => [...nodes].sort((a, b) => a.location.split('/').length - b.location.split('/').length);

const deepestFirst = (nodes) => sortByDepth(nodes).reverse();

const plural = (count) => `${count} package${count === 1 ? '' : 's'}`;

const saveSpec = (request, node, exact) => {
  const kind = classifySpec(request.spec ?? '');
  const prefix = exact ? '' : '^';
  const pinned = `${prefix}${node.version}`;
  if (kind.type === 'registry') {
    const range = request.spec ?? '';
    if (range && valid(range)) return pinned;
    if (range && validRange(range) !== null && range !== '*') return range;
    return pinned;
  }
  if (kind.type === 'alias') return `npm:${node.manifest.name}@${valid(kind.range) || validRange(kind.range) === null ? pinned : kind.range}`;
  return request.spec;
};

const saveManifest = (cwd, manifest, requests, root, { exact }) => {
  const fields = { prod: 'dependencies', dev: 'devDependencies', optional: 'optionalDependencies' };
  const next = { ...manifest };
  for (const request of requests) {
    const node = root.children.get(request.name);
    if (!node) continue;
    const field = fields[request.type ?? 'prod'];
    next[field] = { ...(next[field] ?? {}), [request.name]: saveSpec(request, node, exact) };
    for (const other of Object.values(fields)) {
      if (other !== field && next[other]?.[request.name]) {
        const { [request.name]: dropped, ...rest } = next[other];
        next[other] = Object.keys(rest).length ? rest : undefined;
      }
    }
    if (next[field] && Object.keys(next[field]).length) next[field] = Object.fromEntries(Object.entries(next[field]).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  writeJson(join(cwd, 'package.json'), Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)));
};

const dropManifestEntries = (manifest, names) => {
  const next = { ...manifest };
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    if (!next[field]) continue;
    const kept = Object.fromEntries(Object.entries(next[field]).filter(([name]) => !names.includes(name)));
    if (Object.keys(kept).length) next[field] = kept;
    else delete next[field];
  }
  return next;
};

export const installProject = async ({ cwd, requests = [], registry, flags = {}, onProgress, useLock = true, ci = false }) => {
  const started = performance.now();
  const manifestPath = join(cwd, 'package.json');
  const stored = readJson(manifestPath);
  if (ci && !stored) throw Object.assign(new Error('npm ci needs a package.json'), { code: 'ENOENT' });
  const manifest = stored ?? {};
  const lock = useLock || ci ? readJson(join(cwd, LOCKFILE)) : null;
  if (ci && !lock) throw Object.assign(new Error('npm ci can only install with an existing package-lock.json'), { code: 'EUSAGE' });
  if (ci) fs.rmSync(join(cwd, 'node_modules'), { recursive: true, force: true });
  const actual = loadActual(cwd, manifest);
  const before = indexOf(actual);
  let start = actual;
  if (lock?.packages) {
    const fromLock = treeFromLock(cwd, manifest, lock);
    if (ci || lockMatches(fromLock, manifest)) {
      for (const node of walkNodes(fromLock)) {
        const held = before.get(node.location);
        if (held && held.version === node.version && (held.specKey ?? null) === (node.specKey ?? null)) node.source = { ...node.source, installed: true };
      }
      start = fromLock;
    }
  }
  const root = start;
  root.manifest = { ...manifest };
  const gone = [];
  if (flags.update) {
    const names = flags.update === true ? Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies }) : flags.update;
    for (const name of names) {
      const node = root.children.get(name);
      if (node) {
        gone.push(node);
        root.children.delete(name);
      }
    }
  }
  const overrides = normalizeOverrides(manifest.overrides ?? manifest.resolutions, manifest.dependencies);
  const includeDev = flags.production !== true && flags.omitDev !== true;
  const result = await buildIdealTree({
    root,
    requests,
    registry,
    special: specialFor({ cwd, registry }),
    includeDev,
    legacyPeers: flags.legacyPeerDeps === true,
    onProgress,
    overrides,
  });
  const fresh = walkNodes(root).filter((node) => !node.source.installed && node.source.kind !== 'actual');
  const lost = [...gone, ...result.removed, ...result.pruned];
  const lostLocations = new Set(lost.map((node) => node.location));
  for (const node of deepestFirst(lost)) removeNode(cwd, node);
  for (const node of fresh) {
    const held = before.get(node.location);
    if (held && !lostLocations.has(node.location)) removeNode(cwd, held.node);
  }
  ensureDir(join(cwd, 'node_modules'));
  const total = fresh.length;
  let done = 0;
  await runPool(sortByDepth(fresh), async (node) => {
    await extractNode(cwd, node, registry);
    done += 1;
    onProgress?.(`installed ${node.name}@${node.version} (${done}/${total})`);
  });
  for (const node of fresh) {
    if (node.source.kind === 'link') continue;
    const onDisk = readJson(join(cwd, node.location, 'package.json')) ?? node.manifest;
    linkBins(cwd, node, onDisk);
  }
  const hidden = lockOf(root);
  for (const node of walkNodes(root)) {
    const onDisk = readJson(join(cwd, node.location, 'package.json'));
    if (onDisk && node.source.kind === 'registry') hidden.packages[node.location].thebirdManifest = { bin: onDisk.bin };
  }
  writeJson(join(cwd, HIDDEN_LOCK), hidden);
  const finalManifest = requests.length && flags.save !== false ? (() => {
    saveManifest(cwd, manifest, requests, root, { exact: flags.saveExact === true });
    return readJson(manifestPath);
  })() : manifest;
  if (flags.packageLock !== false && (stored || requests.length)) {
    const lock = lockOf(root);
    lock.packages[''] = rootEntry(finalManifest);
    writeJson(join(cwd, LOCKFILE), lock);
  }
  const added = fresh.filter((node) => !before.has(node.location) || lostLocations.has(node.location) && !before.get(node.location)).length;
  const changed = fresh.filter((node) => before.has(node.location)).length;
  const removed = [...lostLocations].filter((location) => !walkNodes(root).some((node) => node.location === location)).length;
  return {
    root,
    manifest: finalManifest,
    added,
    changed,
    removed,
    total: walkNodes(root).length,
    seconds: Math.max(1, Math.round((performance.now() - started) / 1000)),
    deprecated: result.deprecated,
    skipped: result.skipped,
  };
};

export const summarize = (result) => {
  const parts = [];
  if (result.added) parts.push(`added ${plural(result.added)}`);
  if (result.removed) parts.push(`removed ${plural(result.removed)}`);
  if (result.changed) parts.push(`changed ${plural(result.changed)}`);
  const lead = parts.length ? parts.join(', ') : 'up to date';
  return `${lead}, and audited ${plural(result.total)} in ${result.seconds}s`;
};

export const uninstallProject = async ({ cwd, names, registry, flags = {} }) => {
  const manifestPath = join(cwd, 'package.json');
  const manifest = readJson(manifestPath);
  if (!manifest) throw Object.assign(new Error('no package.json found'), { code: 'ENOENT' });
  const next = dropManifestEntries(manifest, names);
  writeJson(manifestPath, next);
  return installProject({ cwd, registry, flags: { ...flags, save: false }, requests: [] });
};
