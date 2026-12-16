import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ESBUILD_VERSION, loadEsbuild } from './esbuild-pin.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const freddieRepo = process.env.FREDDIE_REPO ?? join(root, '..', 'freddie');
const out = join(root, 'web', 'vendor', 'freddie');
const pageDir = join(root, 'web', 'freddie');

const workspaces = () => {
  const found = new Map();
  const take = (dir) => {
    const manifest = join(dir, 'package.json');
    if (existsSync(manifest)) found.set(JSON.parse(readFileSync(manifest, 'utf8')).name, dir);
  };
  for (const group of ['framework', 'packages']) {
    for (const entry of readdirSync(join(freddieRepo, group))) {
      const dir = join(freddieRepo, group, entry);
      if (!statSync(dir).isDirectory()) continue;
      if (group === 'framework') take(dir);
      else for (const leaf of readdirSync(dir)) if (statSync(join(dir, leaf)).isDirectory()) take(join(dir, leaf));
    }
  }
  return found;
};

const exportTarget = (target) => (typeof target === 'string' ? target : target?.import ?? target?.default ?? Object.values(target ?? {}).map(exportTarget).find(Boolean));

const resolveWorkspace = (map, specifier) => {
  const [scope, name, ...rest] = specifier.split('/');
  const dir = map.get(`${scope}/${name}`);
  if (!dir) return null;
  const subpath = rest.length ? `./${rest.join('/')}` : '.';
  const { exports, main } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  if (!exports) return join(dir, main ?? 'index.js');
  if (exports[subpath] !== undefined) return join(dir, exportTarget(exports[subpath]));
  for (const [key, target] of Object.entries(exports)) {
    const star = key.indexOf('*');
    if (star === -1) continue;
    const head = key.slice(0, star);
    const tail = key.slice(star + 1);
    if (subpath.startsWith(head) && subpath.endsWith(tail) && subpath.length >= key.length - 1) {
      return join(dir, exportTarget(target).replace('*', subpath.slice(head.length, subpath.length - tail.length)));
    }
  }
  throw new Error(`${specifier}: no export ${subpath} in ${dir}`);
};

const ZOD_LOCALES_HOLDER = /zod[\\/]v4[\\/](?:classic[\\/]external|core[\\/]index)\.js$/;
const LOCALES_EXPORT = /^export \* as locales from ".*";\n/m;

const zodWithoutLocales = () => ({
  name: 'zod-without-locales',
  setup(build) {
    build.onLoad({ filter: ZOD_LOCALES_HOLDER }, (args) => {
      const text = readFileSync(args.path, 'utf8');
      if (!LOCALES_EXPORT.test(text)) throw new Error(`${args.path}: the locales namespace export is gone, drop zod-without-locales`);
      return { contents: text.replace(LOCALES_EXPORT, ''), loader: 'js', resolveDir: dirname(args.path) };
    });
  },
});

const STUBS = { '@freddie/node-addon-landlock-run': join(pageDir, 'stubs', 'landlock-run.js') };

const freddieResolver = (map) => ({
  name: 'freddie-workspace',
  setup(build) {
    build.onResolve({ filter: /^@freddie\// }, (args) => {
      const path = STUBS[args.path] ?? resolveWorkspace(map, args.path);
      return path ? { path } : undefined;
    });
  },
});

const entrySource = (names, pages, build) => {
  const lines = [`import '${join(pageDir, 'install.js')}';`, `import { startFreddieHost } from '${join(pageDir, 'host.js')}';`];
  const rows = [];
  [...new Set(names)].forEach((name, at) => {
    const page = pages[name];
    if (page) lines.push(`import * as plugin${at} from '${join(pageDir, page[0])}';`, `const module${at} = { default: plugin${at}.${page[1]} };`);
    else lines.push(`import * as module${at} from '${name}';`);
    rows.push(`  '${name}': module${at},`);
  });
  lines.push('const modules = {', ...rows, '};', `export const build = ${JSON.stringify(build)};`, 'export const start = (options) => startFreddieHost({ modules, build, ...options });');
  return lines.join('\n');
};

export async function vendorFreddie() {
  if (!existsSync(join(freddieRepo, 'pnpm-workspace.yaml'))) throw new Error(`no freddie checkout at ${freddieRepo}: set FREDDIE_REPO`);
  const git = (...args) => execFileSync('git', args, { cwd: freddieRepo, encoding: 'utf8' }).trim();
  const { uiRoster, PAGE_PLUGINS, PRESET_PLUGINS } = await import(pathToFileURL(join(pageDir, 'roster.js')).href);
  const roster = uiRoster({ provider: 'page', baseUrl: 'https://example.invalid', model: 'model' });
  const map = workspaces();
  const esbuild = await loadEsbuild();
  mkdirSync(out, { recursive: true });
  const bundle = join(out, 'host.js');
  const result = await esbuild.build({
    stdin: { contents: entrySource([...roster.map((entry) => entry.name), ...PRESET_PLUGINS], PAGE_PLUGINS, git('rev-parse', 'HEAD').slice(0, 12)), resolveDir: pageDir, sourcefile: 'freddie-page-host.js' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    outfile: bundle,
    metafile: true,
    legalComments: 'none',
    minify: process.env.FREDDIE_VENDOR_MINIFY !== '0',
    plugins: [freddieResolver(map), zodWithoutLocales()],
    nodePaths: [join(root, 'node_modules')],
    logLevel: 'warning',
  });
  const text = readFileSync(bundle, 'utf8');
  if (/from\s*["']node:/m.test(text) || /require\(["']node:/m.test(text)) throw new Error('the freddie page bundle still imports a node: module');
  const inputs = Object.keys(result.metafile.inputs);
  const runtimeModules = inputs.filter((input) => input.includes('packages/util/runtime/src/')).map((input) => input.split('/').pop().replace(/\.js$/, '')).sort();
  const commit = git('rev-parse', 'HEAD');
  const dirty = git('status', '--porcelain', '--untracked-files=no') !== '';
  const manifest = {
    generator: 'scripts/vendor-freddie.mjs',
    source: 'freddie',
    commit,
    dirty,
    builder: { esbuild: ESBUILD_VERSION },
    roster: roster.map((entry) => entry.name),
    presetRows: PRESET_PLUGINS,
    runtimeModules,
    bundle: { name: 'host.js', bytes: statSync(bundle).size, sha256: createHash('sha256').update(readFileSync(bundle)).digest('hex') },
  };
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { out, manifest };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { out: dir, manifest } = await vendorFreddie();
  console.log(`freddie page host written to ${dir}: ${manifest.commit.slice(0, 12)} ${manifest.bundle.bytes} bytes, runtime modules: ${manifest.runtimeModules.join(', ')}`);
}
