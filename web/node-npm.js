import { existsSync, mkdirSync, readFileSync, writeFileSync } from './shims/fs.js';
import { createRegistry, parseNpmrc, registryConfig } from './npm-registry.js';
import { installProject, loadActual, summarize, uninstallProject } from './npm-install.js';
import { edgesOf, lookup, pickManifest, reachable, walkNodes } from './npm-tree.js';
import { classifySpec, parseRequest, splitSpec, tarballUrlFor } from './npm-spec.js';
import { inc, valid, validRange } from './npm-semver.js';
import { NODE_VERSION } from './engine/node-version.js';
import { runNodeProgram } from './node-run.js';

export const NPM_VERSION = '10.9.0';
const NPX_ROOT = '/workspace/.thebird/npx';
const USER_AGENT = `npm/${NPM_VERSION} node/${NODE_VERSION} linux wasm32 workspaces/false`;

const ok = (stdout = '', stderr = '') => ({ stdout, stderr, exitCode: 0 });
const fail = (message, exitCode = 1) => ({ stdout: '', stderr: `npm ERR! ${message}\n`, exitCode });

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const readJsonOr = (path, fallback = null) => {
  try {
    return readJson(path);
  } catch {
    return fallback;
  }
};
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const join = (...parts) => parts.join('/').replace(/\/+/g, '/');
const dirname = (path) => path.slice(0, path.lastIndexOf('/')) || '/';

const VALUE_FLAGS = new Set(['--registry', '--prefix', '--depth', '--workspace', '-w', '--loglevel', '--cache', '--tag', '--userconfig', '--omit', '--include', '--only']);
const IGNORED = new Set(['--force', '-f', '--ignore-scripts', '--no-audit', '--no-fund', '--silent', '-s', '--quiet', '-q', '--no-progress', '--prefer-offline', '--prefer-online', '--offline', '--foreground-scripts', '--no-optional']);

export const parseFlags = (args) => {
  const flags = { packageLock: true };
  const rest = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--') {
      rest.push(...args.slice(index + 1));
      break;
    }
    if (!arg.startsWith('-') || arg === '-') {
      rest.push(arg);
      continue;
    }
    const equals = arg.indexOf('=');
    const key = equals === -1 ? arg : arg.slice(0, equals);
    const inline = equals === -1 ? undefined : arg.slice(equals + 1);
    const value = VALUE_FLAGS.has(key) && inline === undefined ? args[++index] : inline;
    if (key === '-D' || key === '--save-dev') flags.dev = true;
    else if (key === '-O' || key === '--save-optional') flags.optional = true;
    else if (key === '-P' || key === '--save-prod') flags.prod = true;
    else if (key === '-E' || key === '--save-exact') flags.saveExact = true;
    else if (key === '-g' || key === '--global') flags.global = true;
    else if (key === '--no-save') flags.save = false;
    else if (key === '--production' || (key === '--omit' && value === 'dev') || (key === '--only' && /^prod/.test(value ?? ''))) flags.production = true;
    else if (key === '--legacy-peer-deps') flags.legacyPeerDeps = true;
    else if (key === '--no-package-lock') flags.packageLock = false;
    else if (key === '--registry') flags.registry = value;
    else if (key === '--depth') flags.depth = Number(value);
    else if (key === '--json') flags.json = true;
    else if (key === '--version' || key === '-v') flags.version = true;
    else if (key === '--all' || key === '-a') flags.all = true;
    else if (key === '--if-present') flags.ifPresent = true;
    else if (key === '--prefix') flags.prefix = value;
    else if (key === '--yes' || key === '-y') flags.yes = true;
    else if (key === '--long' || key === '-l') flags.long = true;
    else if (key === '-p' || key === '--package') (flags.packages ??= []).push(value ?? args[++index]);
    else if (key === '--no') flags.no = true;
    else if (key === '-c' || key === '--call') flags.call = value ?? args[++index];
    else if (IGNORED.has(key)) continue;
    else flags[key.replace(/^-+/, '')] = value ?? true;
  }
  return { flags, rest };
};

const npmrcFor = (cwd) => {
  const merged = {};
  for (const path of ['/workspace/.npmrc', join(cwd, '.npmrc')]) {
    if (existsSync(path)) Object.assign(merged, parseNpmrc(readFileSync(path, 'utf8')));
  }
  return merged;
};

const registryFor = (cwd, flags) => createRegistry(registryConfig(npmrcFor(cwd), flags));

const projectDir = (cwd, flags) => (flags.prefix ? (flags.prefix.startsWith('/') ? flags.prefix : join(cwd, flags.prefix)) : cwd);

const typeOf = (flags) => (flags.dev ? 'dev' : flags.optional ? 'optional' : 'prod');

const warnLines = (result) => [
  ...result.deprecated.map((line) => `npm warn deprecated ${line}`),
  ...result.skipped.map((line) => `npm warn skipped optional ${line}`),
];

const failureOf = (error, stdout = '') => ({ stdout, stderr: `npm ERR! ${error?.code ? `code ${error.code}\nnpm ERR! ` : ''}${error?.message ?? error}\n`, exitCode: 1 });

const install = async ({ cwd, args, ci = false }) => {
  const { flags, rest } = parseFlags(args);
  if (flags.global) return fail('global installs are not available in the browser sandbox; install into the project instead');
  const dir = projectDir(cwd, flags);
  const registry = registryFor(dir, flags);
  const requests = rest.map((argument) => {
    const request = parseRequest(argument);
    return { ...request, type: typeOf(flags) };
  });
  try {
    const resolved = [];
    for (const request of requests) {
      if (request.name) resolved.push(request);
      else resolved.push(await nameOfLocal(request, dir, registry));
    }
    const result = await installProject({
      cwd: dir,
      requests: resolved,
      registry,
      flags: { ...flags, omitDev: flags.production },
      ci,
    });
    const stdout = `\n${summarize(result)}\n`;
    return ok(stdout, warnLines(result).map((line) => `${line}\n`).join(''));
  } catch (error) {
    return failureOf(error);
  }
};

const tarballName = async (bytes) => {
  const { readTarEntries } = await import('./npm-tar.js');
  const manifest = (await readTarEntries(bytes)).find((file) => file.path === 'package.json');
  return manifest ? JSON.parse(new TextDecoder().decode(manifest.data)).name : undefined;
};

const nameOfLocal = async (request, cwd, registry) => {
  const spec = request.spec;
  const kind = classifySpec(spec);
  let name;
  if (kind.type === 'file' || kind.type === 'link') {
    const absolute = kind.path.startsWith('/') ? kind.path : join(cwd, kind.path);
    if (existsSync(join(absolute, 'package.json'))) name = readJson(join(absolute, 'package.json')).name;
    else if (existsSync(absolute)) name = await tarballName(new Uint8Array(readFileSync(absolute)));
    else throw Object.assign(new Error(`could not read ${spec}: ${absolute} does not exist`), { code: 'ENOENT' });
  } else if (kind.type === 'url' || kind.type === 'git') name = await tarballName(await registry.tarball(kind.type === 'git' ? tarballUrlFor(kind) : kind.url, spec));
  if (name) return { ...request, name };
  throw Object.assign(new Error(`could not work out the package name of ${spec}`), { code: 'EINVALIDPACKAGENAME' });
};

const uninstall = async ({ cwd, args }) => {
  const { flags, rest } = parseFlags(args);
  if (rest.length === 0) return fail('uninstall needs a package name');
  const dir = projectDir(cwd, flags);
  try {
    const names = rest.map((spec) => splitSpec(spec).name);
    const result = await uninstallProject({ cwd: dir, names, registry: registryFor(dir, flags), flags });
    return ok(`\n${summarize(result)}\n`);
  } catch (error) {
    return failureOf(error);
  }
};

const update = async ({ cwd, args }) => {
  const { flags, rest } = parseFlags(args);
  const dir = projectDir(cwd, flags);
  try {
    const result = await installProject({
      cwd: dir,
      requests: [],
      registry: registryFor(dir, flags),
      flags: { ...flags, update: rest.length ? rest.map((spec) => splitSpec(spec).name) : true },
      useLock: false,
    });
    return ok(`\n${summarize(result)}\n`, warnLines(result).map((line) => `${line}\n`).join(''));
  } catch (error) {
    return failureOf(error);
  }
};

const manifestOf = (cwd) => readJsonOr(join(cwd, 'package.json'));

const treeLines = (node, { depth, prefix = '', seen = new Set(), filter }) => {
  const lines = [];
  const edges = edgesOf(node, { includeDev: node.isRoot }).filter((edge) => !edge.type.startsWith('peer') || lookup(node, edge.name));
  edges.sort((a, b) => (a.name < b.name ? -1 : 1));
  edges.forEach((edge, index) => {
    const last = index === edges.length - 1;
    const target = lookup(edge.type.startsWith('peer') ? node.parent ?? node : node, edge.name);
    const branch = `${prefix}${last ? '└── ' : '├── '}`;
    if (!target) {
      if (edge.type !== 'optional' && edge.type !== 'peerOptional') lines.push({ text: `${branch}UNMET DEPENDENCY ${edge.name}@${edge.spec}`, problem: true });
      return;
    }
    const label = `${target.name}@${target.version}${target.source.kind === 'link' ? ' -> link' : ''}`;
    const shown = !filter || filter(target);
    if (shown) lines.push({ text: `${branch}${label}${seen.has(target) ? ' deduped' : ''}` });
    if (!seen.has(target) && depth > 0 && (shown || filter)) {
      seen.add(target);
      lines.push(...treeLines(target, { depth: depth - 1, prefix: `${prefix}${last ? '    ' : '│   '}`, seen, filter }));
    }
  });
  return lines;
};

const jsonTree = (node, depth) => {
  const out = {};
  for (const edge of edgesOf(node, { includeDev: node.isRoot })) {
    const target = lookup(edge.type.startsWith('peer') ? node.parent ?? node : node, edge.name);
    if (!target) {
      if (edge.type !== 'optional' && edge.type !== 'peerOptional') out[edge.name] = { required: edge.spec, missing: true };
      continue;
    }
    out[edge.name] = { version: target.version, ...(depth > 0 ? { dependencies: jsonTree(target, depth - 1) } : {}) };
  }
  return out;
};

const list = ({ cwd, args }) => {
  const { flags, rest } = parseFlags(args);
  const dir = projectDir(cwd, flags);
  const manifest = manifestOf(dir) ?? {};
  const root = loadActual(dir, manifest);
  const depth = flags.all ? Infinity : Number.isFinite(flags.depth) ? flags.depth : 0;
  if (flags.json) return ok(`${JSON.stringify({ name: manifest.name, version: manifest.version, dependencies: jsonTree(root, depth) }, null, 2)}\n`);
  const filter = rest.length ? (node) => rest.some((name) => node.name === splitSpec(name).name) : null;
  const header = `${manifest.name ? `${manifest.name}@${manifest.version ?? ''} ` : ''}${dir}`;
  const lines = treeLines(root, { depth: filter ? Infinity : depth, filter });
  const wanted = reachable(root);
  const extraneous = walkNodes(root).filter((node) => node.parent === root && !wanted.has(node));
  const body = lines.map((line) => line.text);
  for (const node of extraneous) body.push(`├── ${node.name}@${node.version} extraneous`);
  const out = `${header}\n${body.length ? body.join('\n') : '└── (empty)'}\n`;
  return { stdout: out, stderr: '', exitCode: lines.some((line) => line.problem) ? 1 : 0 };
};

const init = ({ cwd }) => {
  const path = join(cwd, 'package.json');
  const name = cwd.split('/').filter(Boolean).pop() ?? 'project';
  const defaults = { name, version: '1.0.0', description: '', main: 'index.js', scripts: { test: 'echo "Error: no test specified" && exit 1' }, keywords: [], author: '', license: 'ISC' };
  const manifest = existsSync(path) ? { ...defaults, ...readJson(path) } : defaults;
  writeJson(path, manifest);
  return ok(`Wrote to ${path}:\n\n${JSON.stringify(manifest, null, 2)}\n`);
};

const binPath = (cwd) => {
  const dirs = [];
  let current = cwd;
  for (;;) {
    dirs.push(join(current, 'node_modules', '.bin'));
    const parent = current.slice(0, current.lastIndexOf('/')) || '/';
    if (parent === current || current === '/') break;
    current = parent;
  }
  return dirs;
};

const envOf = (context) => (context?.env instanceof Map ? Object.fromEntries(context.env) : context?.env ?? {});

const scriptEnv = (cwd, manifest, name, base = {}) => {
  const path = [...binPath(cwd), ...(base.PATH ? base.PATH.split(':') : [])].filter((entry, index, all) => entry && all.indexOf(entry) === index).join(':');
  const env = {
    PATH: path,
    INIT_CWD: cwd,
    npm_lifecycle_event: name,
    npm_command: 'run-script',
    npm_package_name: manifest.name ?? '',
    npm_package_version: manifest.version ?? '',
    npm_config_user_agent: USER_AGENT,
    npm_execpath: '/usr/local/lib/node_modules/npm/bin/npm-cli.js',
    npm_node_execpath: 'node',
    NODE: 'node',
  };
  for (const [key, value] of Object.entries(manifest)) if (typeof value === 'string') env[`npm_package_${key}`] = value;
  return env;
};

const runScript = async ({ cwd, args, context, command = 'run-script' }) => {
  const { flags, rest } = parseFlags(args);
  const [name, ...extra] = rest;
  const dir = projectDir(cwd, flags);
  const path = join(dir, 'package.json');
  if (!existsSync(path)) return fail('no package.json found');
  const manifest = readJson(path);
  const scripts = manifest.scripts ?? {};
  if (!name) {
    const entries = Object.entries(scripts);
    const body = entries.map(([key, value]) => `  ${key}\n    ${value}\n`).join('');
    return ok(entries.length ? `Scripts available in ${manifest.name}@${manifest.version} via \`npm run-script\`:\n${body}` : '');
  }
  if (!(name in scripts)) {
    if (flags.ifPresent) return ok();
    const known = Object.keys(scripts);
    return fail(`Missing script: "${name}"${known.length ? `\nnpm ERR!\nnpm ERR! Available scripts: ${known.join(', ')}` : ''}`);
  }
  return runPhases({ dir, manifest, phases: [`pre${name}`, name, `post${name}`], context, command, extra: { [name]: extra } });
};

const runPhases = async ({ dir, manifest, phases, context, command, extra = {}, banner = 'stdout', pkgid = true }) => {
  const scripts = manifest.scripts ?? {};
  const env = { ...scriptEnv(dir, manifest, phases[0], envOf(context)), npm_command: command };
  let stdout = '';
  let stderr = '';
  for (const phase of phases) {
    if (!scripts[phase]) continue;
    const line = [scripts[phase], ...(extra[phase] ?? []).map((part) => (/^[\w./:=@,+-]+$/.test(part) ? part : JSON.stringify(part)))].join(' ');
    const heading = `\n> ${pkgid && manifest.name && manifest.version ? `${manifest.name}@${manifest.version} ` : ''}${phase}\n> ${scripts[phase]}\n\n`;
    if (banner === 'stdout') stdout += heading;
    else stderr += heading;
    const result = await context.exec(line, { cwd: dir, env: { ...env, npm_lifecycle_event: phase } });
    stdout += result.stdout;
    stderr += result.stderr;
    if (result.exitCode !== 0) return { stdout, stderr: `${stderr}npm ERR! Lifecycle script \`${phase}\` failed with exit code ${result.exitCode}\n`, exitCode: result.exitCode };
  }
  return { stdout, stderr, exitCode: 0 };
};

const VERSION_RELEASES = new Set(['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease']);

const shellQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

const versionsReport = (cwd, json) => {
  const manifest = readJsonOr(join(cwd, 'package.json'));
  const report = { ...(manifest?.name && manifest.version ? { [manifest.name]: manifest.version } : {}), npm: NPM_VERSION, node: NODE_VERSION.slice(1) };
  if (json) return ok(`${JSON.stringify(report, null, 2)}\n`);
  const rows = Object.entries(report).map(([key, value]) => `  ${/^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`}: '${value}'`);
  return ok(`{\n${rows.join(',\n')}\n}\n`);
};

const gitRootOf = (start) => {
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dir === '/') return null;
  }
};

const rewriteVersion = (path, next) => {
  if (!existsSync(path)) return false;
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const data = JSON.parse(text);
  data.version = next;
  if (data.packages?.['']) data.packages[''].version = next;
  const indent = text.match(/^\{\r?\n([ \t]+)"/)?.[1] ?? 2;
  writeFileSync(path, `${JSON.stringify(data, null, indent)}\n`);
  return true;
};

const version = async ({ cwd, args, context }) => {
  const options = { gitTagVersion: true, allowSame: false, force: false, ignoreScripts: false, json: false, message: '%s', preid: undefined, prefix: 'v' };
  const targets = [];
  for (let index = 0; index < args.length; index++) {
    const [key, inline] = args[index].split(/=(.*)/s);
    const value = () => inline ?? args[++index];
    if (key === '--no-git-tag-version') options.gitTagVersion = false;
    else if (key === '--git-tag-version') options.gitTagVersion = inline !== 'false';
    else if (key === '--allow-same-version') options.allowSame = inline !== 'false';
    else if (key === '--ignore-scripts') options.ignoreScripts = inline !== 'false';
    else if (key === '--force' || key === '-f') options.force = true;
    else if (key === '--json') options.json = inline !== 'false';
    else if (key === '-m' || key === '--message') options.message = value();
    else if (key === '--preid') options.preid = value();
    else if (key === '--tag-version-prefix') options.prefix = value();
    else if (key === '--no-commit-hooks' || key === '--commit-hooks' || key === '--no-sign-git-tag') continue;
    else if (key.startsWith('-')) return fail(`npm version ${key} is not supported in the browser sandbox; npm version [<newversion> | major | minor | patch | premajor | preminor | prepatch | prerelease [--preid <id>]] takes -m, --no-git-tag-version, --allow-same-version, --ignore-scripts, --force and --json`);
    else targets.push(key);
  }
  if (!targets.length) return versionsReport(cwd, options.json);
  if (targets.length > 1) return fail(`npm version takes one version or release, not ${targets.join(' ')}`);
  const path = join(cwd, 'package.json');
  if (!existsSync(path)) return fail(`code ENOENT\nnpm ERR! enoent Could not read package.json: no such file or directory, open '${path}'`);
  const manifest = readJson(path);
  const [target] = targets;
  const next = VERSION_RELEASES.has(target) ? inc(manifest.version, target, options.preid) : valid(target);
  if (!next) return fail(`Invalid version: ${target}`);
  if (next === manifest.version && !options.allowSame) return fail('Version not changed');
  const repo = options.gitTagVersion ? gitRootOf(cwd) : null;
  const git = (line) => context.exec(`git ${line}`, { cwd });
  if (repo && !options.force) {
    const status = await git('status --porcelain');
    if (status.exitCode !== 0) return { stdout: '', stderr: `${status.stderr}npm ERR! git status failed\n`, exitCode: status.exitCode };
    if (status.stdout.split('\n').some((line) => line && !line.startsWith('??'))) return fail('Git working directory not clean.');
  }
  let stdout = '';
  let stderr = '';
  const phase = async (name, current) => {
    if (options.ignoreScripts) return true;
    const result = await runPhases({ dir: cwd, manifest: current, phases: [name], context, command: 'version', pkgid: false });
    stdout += result.stdout;
    stderr += result.stderr;
    return result.exitCode === 0 ? true : result.exitCode;
  };
  const failed = (exitCode) => ({ stdout, stderr, exitCode });
  let step = await phase('preversion', manifest);
  if (step !== true) return failed(step);
  const changed = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json'].filter((name) => rewriteVersion(join(cwd, name), next));
  step = await phase('version', readJson(path));
  if (step !== true) return failed(step);
  if (repo) {
    const message = options.message.replace(/%s/g, next);
    for (const line of [`add ${changed.map(shellQuote).join(' ')}`, `commit -q -m ${shellQuote(message)}`, `tag ${shellQuote(`${options.prefix}${next}`)} -m ${shellQuote(message)}`]) {
      const result = await git(line);
      stdout += result.stdout;
      if (result.exitCode !== 0) return { stdout, stderr: `${stderr}${result.stderr}npm ERR! git ${line.split(' ')[0]} failed with exit code ${result.exitCode}\n`, exitCode: result.exitCode };
    }
  }
  step = await phase('postversion', readJson(path));
  if (step !== true) return failed(step);
  return { stdout: `${stdout}${options.prefix}${next}\n`, stderr, exitCode: 0 };
};

const PACK_VALUE_FLAGS = new Set(['--pack-destination']);

const pack = async ({ cwd, args, context }) => {
  const options = { json: false, dryRun: false, ignoreScripts: false, destination: cwd };
  const targets = [];
  for (let index = 0; index < args.length; index++) {
    const [key, inline] = args[index].split(/=(.*)/s);
    if (key === '--json') options.json = inline !== 'false';
    else if (key === '--dry-run') options.dryRun = inline !== 'false';
    else if (key === '--ignore-scripts') options.ignoreScripts = inline !== 'false';
    else if (PACK_VALUE_FLAGS.has(key)) {
      const value = inline ?? args[++index];
      options.destination = value.startsWith('/') ? value : join(cwd, value);
    } else if (!key.startsWith('-')) targets.push(key);
  }
  const { gitignoreFallback, packDirectory, packNotice } = await import('./npm-pack.js');
  let stdout = '';
  let stderr = '';
  const summaries = [];
  for (const target of targets.length ? targets : ['.']) {
    const dir = (target.startsWith('/') ? target : join(cwd, target.replace(/^file:/, ''))).replace(/\/(\.\/?)?$/, '') || '/';
    const manifest = readJsonOr(join(dir, 'package.json'));
    if (!manifest) return { stdout, stderr: `${stderr}npm ERR! code ENOENT\nnpm ERR! ${target === '.' ? 'no package.json found' : `${target} is not a package directory; only local folders can be packed in the browser sandbox`}\n`, exitCode: 1 };
    if (!manifest.name || !manifest.version) return { stdout, stderr: `${stderr}npm ERR! Invalid package, must have name and version\n`, exitCode: 1 };
    const scripted = !options.ignoreScripts;
    if (scripted) {
      const before = await runPhases({ dir, manifest, phases: ['prepack', 'prepare'], context, command: 'pack', banner: options.json ? 'stderr' : 'stdout' });
      stdout += before.stdout;
      stderr += before.stderr;
      if (before.exitCode !== 0) return { stdout, stderr, exitCode: before.exitCode };
    }
    const current = readJsonOr(join(dir, 'package.json'), manifest);
    if (gitignoreFallback(dir, current)) stderr += 'npm warn gitignore-fallback No .npmignore file found, using .gitignore for file exclusion. Consider creating a .npmignore file to explicitly control published files.\n';
    const { tarball, summary } = await packDirectory(dir, current);
    if (!options.dryRun) {
      mkdirSync(options.destination, { recursive: true });
      writeFileSync(join(options.destination, summary.filename), tarball);
    }
    if (scripted) {
      const after = await runPhases({ dir, manifest: current, phases: ['postpack'], context, command: 'pack', banner: options.json ? 'stderr' : 'stdout' });
      stdout += after.stdout;
      stderr += after.stderr;
      if (after.exitCode !== 0) return { stdout, stderr, exitCode: after.exitCode };
    }
    if (!options.json) stderr += packNotice(summary);
    summaries.push(summary);
  }
  stdout += options.json ? `${JSON.stringify(summaries, null, 2)}\n` : summaries.map((summary) => `${summary.filename}\n`).join('');
  return { stdout, stderr, exitCode: 0 };
};

const viewField = (info, packument, field) => {
  if (field === 'versions') return Object.keys(packument.versions);
  if (field === 'dist-tags') return packument['dist-tags'];
  if (field === 'time') return packument.time;
  return field.split('.').reduce((value, key) => value?.[key], info);
};

const view = async ({ cwd, args }) => {
  const { flags, rest } = parseFlags(args);
  const [spec, ...fields] = rest;
  if (!spec) return fail('view needs a package name');
  const { name, spec: range } = splitSpec(spec);
  const registry = registryFor(cwd, flags);
  try {
    const document = await registry.document(name);
    const info = pickManifest(document, range || 'latest', name);
    const shape = { name: document.name, version: info.version, description: info.description ?? document.description, license: info.license ?? document.license, homepage: info.homepage ?? document.homepage, dependencies: info.dependencies, 'dist-tags': document['dist-tags'], dist: info.dist, maintainers: document.maintainers, keywords: info.keywords, bin: info.bin, engines: info.engines };
    const clean = Object.fromEntries(Object.entries(shape).filter(([, value]) => value !== undefined));
    if (fields.length === 0) return ok(`${JSON.stringify(clean, null, 2)}\n`);
    const picked = fields.map((field) => viewField({ ...info, ...clean }, document, field));
    const show = (value) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));
    if (fields.length === 1) return ok(`${show(picked[0])}\n`);
    return ok(`${fields.map((field, index) => `${field} = ${show(picked[index])}`).join('\n')}\n`);
  } catch (error) {
    return failureOf(error);
  }
};

const outdated = async ({ cwd, args }) => {
  const { flags } = parseFlags(args);
  const dir = projectDir(cwd, flags);
  const manifest = manifestOf(dir);
  if (!manifest) return fail('no package.json found');
  const root = loadActual(dir, manifest);
  const registry = registryFor(dir, flags);
  const rows = [];
  try {
    for (const edge of edgesOf(root, { includeDev: true })) {
      const node = root.children.get(edge.name);
      const document = await registry.packument(edge.name);
      const latest = document['dist-tags']?.latest;
      const wanted = validRange(edge.spec) ? pickManifest(document, edge.spec, edge.name).version : latest;
      if (!node || (node.version !== latest || node.version !== wanted)) rows.push([edge.name, node?.version ?? 'MISSING', wanted, latest]);
    }
  } catch (error) {
    return failureOf(error);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (flags.json) return { stdout: `${JSON.stringify(Object.fromEntries(rows.map(([name, current, wanted, latest]) => [name, { current, wanted, latest }])), null, 2)}\n`, stderr: '', exitCode: rows.length ? 1 : 0 };
  if (!rows.length) return ok();
  const table = [['Package', 'Current', 'Wanted', 'Latest'], ...rows];
  const widths = table[0].map((_, column) => Math.max(...table.map((row) => String(row[column]).length)));
  return { stdout: `${table.map((row) => row.map((cell, column) => String(cell).padEnd(widths[column])).join('  ').trimEnd()).join('\n')}\n`, stderr: '', exitCode: 1 };
};

const pkg = ({ cwd, args }) => {
  const path = join(cwd, 'package.json');
  if (!existsSync(path)) return fail('no package.json found');
  const manifest = readJson(path);
  const [action, ...rest] = args;
  if (action === 'get') return ok(`${JSON.stringify(rest.length ? (rest.length === 1 ? rest[0].split('.').reduce((value, key) => value?.[key], manifest) : Object.fromEntries(rest.map((key) => [key, manifest[key]]))) : manifest, null, 2)}\n`);
  if (action === 'set' || action === 'delete') {
    for (const pair of rest) {
      const at = action === 'set' ? pair.indexOf('=') : pair.length;
      const keys = pair.slice(0, at).split('.');
      let target = manifest;
      for (const key of keys.slice(0, -1)) target = target[key] ??= {};
      if (action === 'delete') {
        delete target[keys.at(-1)];
        continue;
      }
      const raw = pair.slice(at + 1);
      target[keys.at(-1)] = (() => {
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      })();
    }
    writeJson(path, manifest);
    return ok();
  }
  return fail(`pkg ${action ?? ''} is not available`);
};

const config = ({ cwd, args }) => {
  const [action, key, ...value] = args;
  const path = join(cwd, '.npmrc');
  const current = existsSync(path) ? parseNpmrc(readFileSync(path, 'utf8')) : {};
  if (action === 'get') return ok(`${npmrcFor(cwd)[key] ?? (key === 'registry' ? 'https://registry.npmjs.org/' : 'undefined')}\n`);
  if (action === 'set' && key) {
    const [entry, text] = key.includes('=') ? [key.slice(0, key.indexOf('=')), key.slice(key.indexOf('=') + 1)] : [key, value.join(' ')];
    current[entry] = text;
    writeFileSync(path, `${Object.entries(current).map(([name, setting]) => `${name}=${setting}`).join('\n')}\n`);
    return ok();
  }
  if (action === 'delete' && key) {
    delete current[key];
    writeFileSync(path, `${Object.entries(current).map(([name, setting]) => `${name}=${setting}`).join('\n')}\n`);
    return ok();
  }
  if (action === 'list' || action === 'ls') return ok(`${Object.entries(npmrcFor(cwd)).map(([name, setting]) => `${name} = ${JSON.stringify(setting)}`).join('\n')}\n`);
  return fail('config supports get, set, delete and list');
};

export const runNpm = async ({ vfs, argv, cwd, context }) => {
  const [command, ...args] = argv;
  switch (command) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      return ok('Usage: npm <command>\n\nCommands: init, install [pkg...], ci, uninstall <pkg>, update, outdated, prune, ls, run <script>, start, test, view <pkg> [field], pack, version [<newversion> | major | minor | patch | pre*], pkg get|set|delete, config, root, prefix, bin, exec, --version\n');
    case '-v':
    case '--version':
      return ok(`${NPM_VERSION}\n`);
    case 'version':
    case 'verison':
      return version({ cwd, args, context });
    case 'install':
    case 'i':
    case 'add':
    case 'in':
    case 'isntall':
      return install({ cwd, args });
    case 'ci':
    case 'clean-install':
      return install({ cwd, args, ci: true });
    case 'prune':
      return install({ cwd, args: [...args] });
    case 'uninstall':
    case 'remove':
    case 'rm':
    case 'un':
    case 'unlink':
      return uninstall({ cwd, args });
    case 'update':
    case 'up':
    case 'upgrade':
      return update({ cwd, args });
    case 'outdated':
      return outdated({ cwd, args });
    case 'ls':
    case 'list':
    case 'll':
    case 'la':
      return list({ cwd, args });
    case 'init':
      return init({ cwd });
    case 'run':
    case 'run-script':
    case 'rum':
      return runScript({ cwd, args, context });
    case 'start':
    case 'test':
    case 't':
    case 'stop':
    case 'restart':
      return runScript({ cwd, args: [command === 't' ? 'test' : command, ...args], context, command });
    case 'view':
    case 'info':
    case 'show':
    case 'v':
      return view({ cwd, args });
    case 'pkg':
      return pkg({ cwd, args });
    case 'config':
    case 'c':
      return config({ cwd, args });
    case 'pack':
      return pack({ cwd, args, context });
    case 'root':
      return ok(`${join(cwd, 'node_modules')}\n`);
    case 'prefix':
      return ok(`${cwd}\n`);
    case 'bin':
      return ok(`${join(cwd, 'node_modules', '.bin')}\n`);
    case 'cache':
    case 'rebuild':
    case 'audit':
    case 'fund':
    case 'dedupe':
    case 'find-dupes':
      return ok(`npm ${command}: nothing to do in the browser sandbox\n`);
    case 'exec':
    case 'x': {
      const dash = args.indexOf('--');
      if (dash === -1) return runNpx({ vfs, argv: args, cwd, context });
      const { options, command: positional } = npxOptions(args.slice(0, dash));
      return runNpx({ vfs, argv: [...options, '--', ...positional, ...args.slice(dash + 1)], cwd, context });
    }
    default:
      return fail(`Unknown command: "${command}"`);
  }
};

const packageDirOf = (root, command, fallbackName) => {
  const candidates = [...root.children.values()];
  const byName = candidates.find((node) => node.name === fallbackName);
  const exposing = (node) => {
    const bin = node.manifest.bin;
    if (!bin) return null;
    if (typeof bin === 'string') return node.name.split('/').pop() === command ? bin : null;
    return bin[command] ?? null;
  };
  for (const node of [byName, ...candidates].filter(Boolean)) {
    const entry = exposing(node);
    if (entry) return join(root.source.dir, node.location, entry);
  }
  const only = byName ? binEntries(byName) : [];
  if (only.length === 1) return join(root.source.dir, byName.location, only[0]);
  return null;
};

const binEntries = (node) => {
  const bin = node.manifest.bin;
  if (!bin) return [];
  return typeof bin === 'string' ? [bin] : Object.values(bin);
};

const hashOf = (text) => {
  let hash = 5381;
  for (const char of text) hash = ((hash << 5) + hash + char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
};

const NPX_VALUE_FLAGS = new Set([...VALUE_FLAGS, '-p', '--package', '-c', '--call']);
const npxOptions = (argv) => {
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--') return { options: argv.slice(0, index), command: argv.slice(index + 1) };
    if (!arg.startsWith('-') || arg === '-') return { options: argv.slice(0, index), command: argv.slice(index) };
    if (NPX_VALUE_FLAGS.has(arg)) index += 1;
  }
  return { options: argv, command: [] };
};

export const runNpx = async ({ vfs, argv, cwd, context, signal, onChunk }) => {
  const { options, command: positional } = npxOptions(argv);
  const { flags } = parseFlags(options);
  const rest = positional;
  if (flags.version && !rest.length) return { stdout: `${NPM_VERSION}\n`, stderr: '', exitCode: 0 };
  const [command, ...args] = flags.call ? [flags.call] : rest;
  if (!command) return { stdout: '', stderr: 'npx: a command or package name is required\n', exitCode: 1 };
  const specs = flags.packages?.length ? flags.packages : [command];
  const primary = splitSpec(specs[0]).name;
  const commandName = flags.packages?.length ? command : primary.split('/').pop();
  const local = join(cwd, 'node_modules', '.bin', commandName);
  let target = null;
  if (existsSync(local) && !flags.packages?.length) {
    const localRoot = loadActual(cwd, readJsonOr(join(cwd, 'package.json'), {}));
    target = packageDirOf(localRoot, commandName, primary);
  }
  const notices = [];
  if (!target) {
    const cache = join(NPX_ROOT, hashOf(specs.join(' ')));
    if (!existsSync(join(cache, 'node_modules'))) {
      notices.push(`npm warn exec The following package${specs.length === 1 ? ' was' : 's were'} not found and will be installed: ${specs.join(', ')}\n`);
      mkdirSync(cache, { recursive: true });
      writeFileSync(join(cache, 'package.json'), '{"name":"npx-cache","private":true}\n');
      try {
        await installProject({ cwd: cache, requests: specs.map((spec) => parseRequest(spec)), registry: registryFor(cwd, flags), flags: { packageLock: false } });
      } catch (error) {
        return { stdout: '', stderr: `npm ERR! ${error?.message ?? error}\n`, exitCode: 1 };
      }
    }
    const cacheRoot = loadActual(cache, readJsonOr(join(cache, 'package.json'), {}));
    target = packageDirOf(cacheRoot, commandName, primary);
  }
  if (!target) return { stdout: '', stderr: `${notices.join('')}npx: ${specs.join(', ')} has no executable ${commandName}\n`, exitCode: 1 };
  const result = await runNodeProgram({ vfs, file: target, argv: [target, ...args], cwd, env: { ...envOf(context), PATH: [...binPath(cwd), envOf(context).PATH].filter(Boolean).join(':') }, signal, onChunk });
  return { ...result, stderr: `${notices.join('')}${result.stderr}` };
};
