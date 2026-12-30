import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { grammars, pins, sourceOf, wasm } from './opentui.mjs';

const root = join(import.meta.dirname, '..');
const own = join(root, 'web', 'opencode', 'tui');

const sources = () => {
  const opencode = join(sourceOf('opencode'), 'packages');
  const opentui = join(sourceOf('opentui'), 'packages');
  return {
    cli: join(opencode, 'cli', 'src'),
    packages: {
      '@opencode/latex': join(opencode, 'latex'),
      '@opencode/merman': join(opencode, 'merman'),
      '@opencode/tui': join(opencode, 'tui'),
      '@opentui/core': join(opentui, 'core'),
      '@opentui/keymap': join(opentui, 'keymap'),
      '@opentui/solid': join(opentui, 'solid'),
    },
    ffi: join(opentui, 'core', 'src', 'platform', 'ffi'),
  };
};

const EDITS = [
  [/core[/\\]src[/\\]zig\.ts$/, [
    ['targetLibPath = await resolveNativeLibraryPath()', "targetLibPath = 'opentui.wasm'"],
    ['if (!existsSync(targetLibPath)) {', 'if (!targetLibPath) {'],
    ['new Float32Array(toArrayBuffer(output, 0, 8)).set(dimensions)', 'viewMemory(Float32Array, output, 8).set(dimensions)'],
    ['  toArrayBuffer,\n  toPointer,\n', '  toArrayBuffer,\n  toPointer,\n  viewMemory,\n'],
  ]],
  [/core[/\\]src[/\\]lib[/\\]buffer-access\.ts$/, [
    ...[['char', 'Uint32Array', 4], ['fg', 'Uint16Array', 8], ['bg', 'Uint16Array', 8], ['attributes', 'Uint32Array', 4]].map(([name, view, bytes]) => [
      `(${name} ??= new ${view}(toArrayBuffer(value.${name}, 0, value.width * value.height * ${bytes})))`,
      `(${name} = ${name}?.byteLength ? ${name} : viewMemory(${view}, value.${name}, value.width * value.height * ${bytes}))`,
    ]),
    ['toArrayBuffer', 'viewMemory', 'import'],
  ]],
  [/bun-ffi-structs[/\\]dist[/\\]index\.js$/, [
    ['var pointerSize = process.arch === "x64" || process.arch === "arm64" ? 8 : 4;', 'var pointerSize = 4;'],
    ['var backend = await loadBackend();', "var backend = createUnsupportedBackend(new Error('the page lends no memory'));"],
  ]],
];

const edited = (path, text) => {
  const rule = EDITS.find(([filter]) => filter.test(path));
  if (!rule) return text;
  return rule[1].reduce((current, [from, to, kind]) => {
    if (!current.includes(from)) throw new Error(`${path}: ${from} is not there to replace`);
    return kind === 'import' ? current.replace(new RegExp(`\\b${from}\\b`), to) : current.split(from).join(to);
  }, text);
};

const exported = (directory, subpath) => {
  const { exports: map } = JSON.parse(readFileSync(join(directory, 'package.json')));
  const entry = map?.[subpath];
  const file = typeof entry === 'string' ? entry : (entry?.browser ?? entry?.import ?? entry?.node ?? entry?.default);
  if (!file) throw new Error(`${directory} exports no ${subpath}`);
  return join(directory, file);
};

const NOTHING = 'const nothing = () => undefined; export const ensureRuntimePluginSupport = nothing; export const resolveHostPackageRoots = () => []; export const loadRuntimeModules = () => ({}); export default new Proxy({}, { get: () => nothing });';
const STUBS = {
  '#opentui/runtime-assets': 'export const resolveDefaultParserAsset = async (asset) => new URL(`grammars/${asset}`, self.name).href; export const resolveTreeSitterWasm = async () => new URL("grammars/tree-sitter.wasm", self.name).href; export const resolveNativeLibraryPath = async () => undefined; export const resolveDefaultTreeSitterWorkerPath = () => { throw new Error("no highlighter was given"); };',
  '#zed-sqlite': 'export const Database = undefined;',
  '#attention-sounds': ['default', 'question', 'permission', 'error', 'subagentDone'].map((name) => `export const ${name}SoundPath = async () => undefined;`).join(' '),
};

const beside = (name) => `new URL(${JSON.stringify(`grammars/${name}`)}, self.name).href`;
const parsersConfig = (files) => {
  const address = (name) => {
    if (!files.some((file) => file.name === name)) throw new Error(`${name} is not one of the pinned grammar files`);
    return beside(name);
  };
  const parsers = Object.entries(pins().languages).map(([filetype, { aliases, highlights }]) => `{ filetype: ${JSON.stringify(filetype)},${aliases ? ` aliases: ${JSON.stringify(aliases)},` : ''} wasm: ${address(`tree-sitter-${filetype}.wasm`)}, queries: { highlights: [${highlights.map(address).join(', ')}] } }`);
  return `export default { parsers: [\n${parsers.join(',\n')}\n] };\n`;
};

const screen = ({ made, modules, found }) => {
  const { cli, packages, ffi } = sources();
  const required = createRequire(join(made, 'package.json'));
  const babel = required('@babel/core');
  const presets = [[required.resolve('babel-preset-solid'), { generate: 'universal', moduleName: '@opentui/solid' }], [required.resolve('@babel/preset-typescript'), { isTSX: true, allExtensions: true }]];
  return {
    name: 'screen',
    setup(bundle) {
      bundle.onResolve({ filter: /^(@opencode\/(tui|latex|merman)|@opentui\/(core|solid|keymap))(\/.*)?$/ }, ({ path }) => {
        const [scope, name, ...rest] = path.split('/');
        return { path: exported(packages[`${scope}/${name}`], rest.length ? `./${rest.join('/')}` : '.') };
      });
      bundle.onResolve({ filter: /^opencode-cli\// }, ({ path }) => ({ path: join(cli, path === 'opencode-cli/config' ? 'config/index.ts' : `${path.slice('opencode-cli/'.length)}.ts`) }));
      bundle.onResolve({ filter: /platform[/\\]ffi(\.js)?$/ }, ({ resolveDir, path }) => (join(resolveDir, path).replace(/\.js$/, '') === ffi ? { path: join(own, 'ffi.js') } : undefined));
      bundle.onResolve({ filter: /^#(opentui\/runtime-assets|attention-sounds|zed-sqlite|runtime-plugin-support)$/ }, ({ path }) => ({ path, namespace: 'nothing' }));
      bundle.onResolve({ filter: /^#string-width$/ }, () => ({ path: join(packages['@opencode/tui'], 'src', 'util', 'string-width.node.ts') }));
      bundle.onResolve({ filter: /^node:ffi$/ }, ({ path }) => ({ path, namespace: 'nothing' }));
      bundle.onResolve({ filter: /runtime-plugin-support|runtime-modules/ }, ({ path }) => ({ path, namespace: 'nothing' }));
      bundle.onLoad({ filter: /.*/, namespace: 'nothing' }, ({ path }) => ({ contents: STUBS[path] ?? NOTHING }));
      bundle.onLoad({ filter: /tui[/\\]src[/\\]parsers-config\.ts$/ }, () => ({ contents: parsersConfig(found), loader: 'js' }));
      bundle.onLoad({ filter: /\.(tsx|jsx)$/ }, async ({ path }) => {
        const { code } = await babel.transformAsync(readFileSync(path, 'utf8'), { filename: path, presets, babelrc: false, configFile: false });
        return { contents: code, loader: 'js' };
      });
      bundle.onLoad({ filter: /(core[/\\]src[/\\](zig|lib[/\\]buffer-access)\.ts|bun-ffi-structs[/\\]dist[/\\]index\.js)$/ }, ({ path }) => ({
        contents: edited(path, readFileSync(path, 'utf8')),
        loader: path.endsWith('.ts') ? 'ts' : 'js',
        resolveDir: path.startsWith(modules + sep) ? dirname(path) : undefined,
      }));
    },
  };
};

const patched = (made) => {
  const target = join(made, 'node_modules', 'solid-js');
  const stamp = join(target, '.thebird-patched');
  try {
    readFileSync(stamp);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    execFileSync('patch', ['-p1', '--forward', '-s', '-i', join(sourceOf('opencode'), 'patches', 'solid-js@1.9.17.patch')], { cwd: target, stdio: ['ignore', 'inherit', 'inherit'] });
    writeFileSync(stamp, '');
  }
};

const highlighter = {
  name: 'highlighter',
  setup(bundle) {
    bundle.onResolve({ filter: /^(node:)?fs(\/promises)?$/ }, () => ({ path: join(own, 'grammar-fs.js') }));
    bundle.onResolve({ filter: /download-utils\.js$/ }, () => ({ path: join(own, 'grammar-files.js') }));
  },
};

const bundleHighlighter = async ({ made, out, shared, found }) => {
  const core = join(sources().packages['@opentui/core'], 'src');
  await build({
    ...shared,
    format: 'iife',
    conditions: ['browser'],
    entryPoints: [join(core, 'lib', 'tree-sitter', 'parser.worker.ts')],
    outfile: join(out, 'parser.js'),
    define: { ...shared.define, 'import.meta.url': 'self.location.href' },
    inject: [],
    banner: { js: "globalThis.process = { env: {}, versions: {}, cwd: () => '/' };" },
    plugins: [highlighter, ...shared.plugins],
  });
  writeFileSync(join(out, 'parser.gzip'), gzipSync(readFileSync(join(out, 'parser.js')), { level: 9 }));
  rmSync(join(out, 'parser.js'));
  cpSync(join(core, 'lib', 'tree-sitter', 'assets'), join(out, 'grammars', 'assets'), { recursive: true, filter: (source) => !source.endsWith('.ts') && !source.endsWith('.md') });
  copyFileSync(join(made, 'node_modules', 'web-tree-sitter', 'tree-sitter.wasm'), join(out, 'grammars', 'tree-sitter.wasm'));
  for (const { name, file } of found) {
    if (name.endsWith('.scm')) writeFileSync(join(out, 'grammars', name), readFileSync(file, 'utf8').replace(/[ \t]@(no)?spell\b/g, ''));
    else copyFileSync(file, join(out, 'grammars', name));
  }
};

export const bundleScreen = async ({ made, out, shared }) => {
  patched(made);
  const modules = join(made, 'node_modules');
  const found = grammars();
  const { version } = JSON.parse(readFileSync(join(sources().packages['@opencode/tui'], 'package.json')));
  await build({
    ...shared,
    entryPoints: [join(own, 'worker.js')],
    outfile: join(out, 'tui.js'),
    conditions: ['browser'],
    define: { ...shared.define, OPENCODE_VERSION: JSON.stringify(version), OPENCODE_CLI_NAME: '"opencode"', OPENCODE_CHANNEL: '"latest"' },
    loader: { '.mp3': 'empty', '.wav': 'empty', '.scm': 'text', '.txt': 'text', '.wasm': 'empty' },
    jsx: 'automatic',
    jsxImportSource: '@opentui/solid',
    plugins: [screen({ made, modules, found }), ...shared.plugins],
  });
  await bundleHighlighter({ made, out, shared, found });
  writeFileSync(join(out, 'tui.gzip'), gzipSync(readFileSync(join(out, 'tui.js')), { level: 9 }));
  writeFileSync(join(out, 'opentui.gzip'), gzipSync(readFileSync(wasm()), { level: 9 }));
  return version;
};
