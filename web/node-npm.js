import { PackageManager } from './vendor/almostnode/almostnode.js';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from './shims/fs.js';
import { runNodeProgram } from './node-run.js';

export const NPM_VERSION = 'almostnode 0.2.14';
const REGISTRY = 'https://registry.npmjs.org';
const NPX_ROOT = '/workspace/.thebird/npx';

const ok = (stdout = '') => ({ stdout, stderr: '', exitCode: 0 });
const fail = (message, exitCode = 1) => ({ stdout: '', stderr: `npm ERR! ${message}\n`, exitCode });

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const join = (...parts) => parts.join('/').replace(/\/+/g, '/');

const splitFlags = (args) => {
  const flags = new Set();
  const rest = [];
  for (const arg of args) {
    if (arg.startsWith('-') && arg.length > 1) flags.add(arg);
    else rest.push(arg);
  }
  return { flags, rest };
};

const specName = (spec) => {
  const body = spec.startsWith('@') ? spec.slice(1) : spec;
  const at = body.indexOf('@');
  const name = at === -1 ? body : body.slice(0, at);
  return spec.startsWith('@') ? `@${name}` : name;
};

const progress = (lines) => (message) => lines.push(message);

const install = async ({ vfs, cwd, args }) => {
  const { flags, rest } = splitFlags(args);
  if (flags.has('-g') || flags.has('--global')) return fail('global installs are not available in the browser sandbox; install into the project instead');
  const manager = new PackageManager(vfs, { cwd });
  const lines = [];
  const base = { onProgress: progress(lines), includeDev: !flags.has('--omit=dev') && !flags.has('--production') };
  try {
    if (rest.length === 0) {
      const result = await manager.installFromPackageJson(base);
      lines.push(`added ${result.added.length} packages`);
    } else {
      for (const spec of rest) {
        const result = await manager.install(spec, { ...base, save: !flags.has('--no-save') && !flags.has('-D') && !flags.has('--save-dev'), saveDev: flags.has('-D') || flags.has('--save-dev') });
        lines.push(`added ${result.added.length} packages (${spec})`);
      }
    }
  } catch (error) {
    return { stdout: `${lines.join('\n')}\n`, stderr: `npm ERR! ${error?.message ?? error}\n`, exitCode: 1 };
  }
  return ok(`${lines.join('\n')}\n`);
};

const uninstall = ({ cwd, args }) => {
  const { rest } = splitFlags(args);
  if (rest.length === 0) return fail('uninstall needs a package name');
  const pkgPath = join(cwd, 'package.json');
  const manifest = existsSync(pkgPath) ? readJson(pkgPath) : null;
  const removed = [];
  for (const spec of rest) {
    const name = specName(spec);
    const dir = join(cwd, 'node_modules', name);
    if (existsSync(dir)) {
      const bin = (() => {
        try {
          const value = readJson(join(dir, 'package.json')).bin;
          if (!value) return [];
          return typeof value === 'string' ? [name.split('/').pop()] : Object.keys(value);
        } catch {
          return [];
        }
      })();
      for (const command of bin) rmSync(join(cwd, 'node_modules', '.bin', command), { force: true });
      rmSync(dir, { recursive: true, force: true });
      removed.push(name);
    }
    if (manifest) for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) if (manifest[field]?.[name]) delete manifest[field][name];
  }
  if (manifest) writeJson(pkgPath, manifest);
  return ok(`removed ${removed.length} package${removed.length === 1 ? '' : 's'}\n`);
};

const list = ({ cwd }) => {
  const root = join(cwd, 'node_modules');
  if (!existsSync(root)) return ok(`${cwd}\n└── (empty)\n`);
  const lines = [cwd];
  const entries = [];
  for (const entry of readdirSync(root).filter((name) => !name.startsWith('.'))) {
    if (entry.startsWith('@')) for (const inner of readdirSync(join(root, entry))) entries.push(`${entry}/${inner}`);
    else entries.push(entry);
  }
  for (const name of entries.sort()) {
    const file = join(root, name, 'package.json');
    lines.push(`├── ${name}@${existsSync(file) ? readJson(file).version : '?'}`);
  }
  if (entries.length === 0) lines.push('└── (empty)');
  return ok(`${lines.join('\n')}\n`);
};

const init = ({ cwd }) => {
  const path = join(cwd, 'package.json');
  if (existsSync(path)) return ok(`${path} already exists\n`);
  const name = cwd.split('/').filter(Boolean).pop() ?? 'project';
  const manifest = { name, version: '1.0.0', description: '', main: 'index.js', scripts: { test: 'echo "Error: no test specified" && exit 1' }, license: 'ISC' };
  writeJson(path, manifest);
  return ok(`Wrote to ${path}:\n\n${JSON.stringify(manifest, null, 2)}\n`);
};

const runScript = async ({ cwd, args, context }) => {
  const [name, ...extra] = args;
  const path = join(cwd, 'package.json');
  if (!existsSync(path)) return fail('no package.json found');
  const manifest = readJson(path);
  const scripts = manifest.scripts ?? {};
  if (!name) return ok(Object.entries(scripts).map(([key, value]) => `  ${key}\n    ${value}\n`).join(''));
  if (!(name in scripts)) return fail(`Missing script: "${name}"`);
  const env = { npm_lifecycle_event: name, npm_package_name: manifest.name ?? '', npm_package_version: manifest.version ?? '' };
  let stdout = '';
  let stderr = '';
  for (const phase of [`pre${name}`, name, `post${name}`]) {
    if (!scripts[phase]) continue;
    const command = [scripts[phase], ...(phase === name ? extra : [])].join(' ');
    stdout += `\n> ${manifest.name ?? ''}@${manifest.version ?? ''} ${phase}\n> ${scripts[phase]}\n\n`;
    const result = await context.exec(command, { cwd, env });
    stdout += result.stdout;
    stderr += result.stderr;
    if (result.exitCode !== 0) return { stdout, stderr, exitCode: result.exitCode };
  }
  return { stdout, stderr, exitCode: 0 };
};

const view = async ({ args }) => {
  const [spec, field] = args;
  if (!spec) return fail('view needs a package name');
  const response = await fetch(`${REGISTRY}/${specName(spec).replace('/', '%2f')}`).catch((error) => ({ ok: false, status: 0, error }));
  if (!response.ok) return fail(response.status === 404 ? `404 Not Found - ${spec}` : `registry request failed (${response.status || response.error?.message})`);
  const manifest = await response.json();
  const latest = manifest['dist-tags']?.latest;
  const info = manifest.versions?.[latest] ?? {};
  if (field) return ok(`${typeof info[field] === 'string' ? info[field] : JSON.stringify(info[field], null, 2)}\n`);
  return ok(`${JSON.stringify({ name: manifest.name, version: latest, description: info.description, dependencies: info.dependencies, 'dist-tags': manifest['dist-tags'] }, null, 2)}\n`);
};

const pkg = ({ cwd, args }) => {
  const path = join(cwd, 'package.json');
  if (!existsSync(path)) return fail('no package.json found');
  const manifest = readJson(path);
  const [action, ...rest] = args;
  if (action === 'get') return ok(`${JSON.stringify(rest.length ? (rest.length === 1 ? rest[0].split('.').reduce((value, key) => value?.[key], manifest) : Object.fromEntries(rest.map((key) => [key, manifest[key]]))) : manifest, null, 2)}\n`);
  if (action === 'set') {
    for (const pair of rest) {
      const at = pair.indexOf('=');
      const keys = pair.slice(0, at).split('.');
      let target = manifest;
      for (const key of keys.slice(0, -1)) target = target[key] ??= {};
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

export const runNpm = async ({ vfs, argv, cwd, context }) => {
  const [command, ...args] = argv;
  switch (command) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      return ok('Usage: npm <command>\n\nCommands: init, install [pkg...], ci, uninstall <pkg>, ls, run <script>, start, test, view <pkg> [field], pkg get|set, exec, --version\n');
    case '-v':
    case '--version':
    case 'version':
      return ok(`${NPM_VERSION}\n`);
    case 'install':
    case 'i':
    case 'add':
    case 'ci':
      return install({ vfs, cwd, args });
    case 'uninstall':
    case 'remove':
    case 'rm':
    case 'un':
      return uninstall({ cwd, args });
    case 'ls':
    case 'list':
      return list({ cwd });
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
      return runScript({ cwd, args: [command === 't' ? 'test' : command, ...args], context });
    case 'view':
    case 'info':
    case 'show':
      return view({ args });
    case 'pkg':
      return pkg({ cwd, args });
    case 'exec':
    case 'x':
      return runNpx({ vfs, argv: args, cwd, context });
    default:
      return fail(`Unknown command: "${command}"`);
  }
};

const binTarget = (packageDir, command, fallbackName) => {
  const manifest = readJson(join(packageDir, 'package.json'));
  const bin = typeof manifest.bin === 'string' ? { [fallbackName]: manifest.bin } : manifest.bin ?? {};
  const entry = bin[command] ?? Object.values(bin)[0];
  return entry ? join(packageDir, entry) : null;
};

export const runNpx = async ({ vfs, argv, cwd, context, signal, onChunk }) => {
  const parsed = [];
  let packageSpec = null;
  let index = 0;
  for (; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '-y' || arg === '--yes' || arg === '--no' || arg === '-q' || arg === '--quiet') continue;
    if ((arg === '-p' || arg === '--package') && argv[index + 1]) {
      packageSpec = argv[++index];
      continue;
    }
    if (arg.startsWith('-')) continue;
    break;
  }
  parsed.push(...argv.slice(index));
  const [command, ...args] = parsed;
  if (!command) return { stdout: '', stderr: 'npx: a command or package name is required\n', exitCode: 1 };
  const local = join(cwd, 'node_modules', '.bin', command);
  const spec = packageSpec ?? command;
  const name = specName(spec);
  let packageDir = join(cwd, 'node_modules', name);
  let target = existsSync(local) && existsSync(packageDir) ? binTarget(packageDir, command, name.split('/').pop()) : null;
  if (!target) {
    const root = join(NPX_ROOT, name.replace('/', '__'));
    packageDir = join(root, 'node_modules', name);
    if (!existsSync(packageDir)) {
      mkdirSync(root, { recursive: true });
      writeFileSync(join(root, 'package.json'), '{"name":"npx-cache","private":true}\n');
      const lines = [];
      try {
        await new PackageManager(vfs, { cwd: root }).install(spec, { onProgress: progress(lines), save: true });
      } catch (error) {
        return { stdout: '', stderr: `npm ERR! ${error?.message ?? error}\n`, exitCode: 1 };
      }
    }
    target = binTarget(packageDir, command, name.split('/').pop());
  }
  if (!target) return { stdout: '', stderr: `npx: ${spec} has no executable ${command}\n`, exitCode: 1 };
  return runNodeProgram({ vfs, file: target, args, cwd, env: context.env, signal, onChunk });
};
