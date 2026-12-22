import { dirname, resolve } from './shims/path.js';
import { createProcess } from './shims/process.js';
import { pathToFileURL } from './shims/url.js';
import { Console, createConsole } from './shims/console.js';
import { SCHEME_ONLY, PUBLIC_NAMES, builtinModules } from './builtin-table.js';
import { codedError } from '../arg-errors.js';
import { compileEval, compileScript, looksLikeModule, moduleShape, withoutMark } from './module-source.js';
import { installFrames, setArrow } from './stack-frames.js';
import { installStackPolyfill } from './stack-polyfill.js';
import { createPackageFiles } from './package-files.js';
import { IMPORT_CONDITIONS, REQUIRE_CONDITIONS, createResolver } from './module-resolve.js';
import { createHooks } from './module-hooks.js';
import { createCommonLoader } from './module-cjs.js';
import { createModuleLoader } from './module-esm.js';

const IDENTIFIER = /^[a-z]\w*$/;
const RESERVED = new Set(['module', 'process', 'console']);
const NAVIGATOR = Object.freeze({ hardwareConcurrency: 4, language: 'en-US', languages: Object.freeze(['en-US']), platform: 'linux', userAgent: 'Node.js/24' });

const programConsoles = new WeakMap();
const hostConsoleKey = {};

const consoleFor = (onConsole, process) => {
  const key = onConsole ?? hostConsoleKey;
  if (programConsoles.has(key)) return programConsoles.get(key);
  const emit = (method, args) => (onConsole ? onConsole(method, args) : console[method](...args));
  const made = createConsole({ write: (stream, text) => emit(stream === 'err' ? 'error' : 'log', [text]), warn: (message) => process.emitWarning?.(message) });
  made.Console = Console;
  programConsoles.set(key, made);
  return made;
};

export class Runtime {
  constructor(vfs, { process, modules = {}, onConsole, conditions = [] }) {
    installStackPolyfill();
    installFrames();
    this.vfs = vfs;
    this.fsShim = { promises: {} };
    this.modules = modules;
    const builtins = this.builtins();
    this.process = createProcess({ ...process, vfs, builtins });
    this.program = { process: this.process, console: consoleFor(onConsole, this.process), navigator: NAVIGATOR };
    const files = createPackageFiles(vfs);
    const wanted = { import: [...IMPORT_CONDITIONS, ...conditions], require: [...REQUIRE_CONDITIONS, ...conditions] };
    const hooks = createHooks(wanted.require);
    const resolver = createResolver({ files, conditions: wanted, isBuiltin: (id) => builtins.isBuiltin(id) && !id.startsWith('node:'), commonFind: (specifier, base) => this.suggestion(specifier, base), preserve: () => this.process.execArgv.includes('--preserve-symlinks') });
    this.files = files;
    this.common = createCommonLoader({ files, resolver, process: this.process, builtins, program: this.program, esm: () => this.esm, hooks });
    this.esm = createModuleLoader({ files, resolver, process: this.process, builtins, program: this.program, common: this.common, hooks });
    this.names = builtins;
    this.common.Module._initPaths();
  }

  builtins() {
    const own = {
      fs: () => this.fsShim,
      'fs/promises': () => this.fsShim.promises,
      process: () => this.process,
      module: () => this.common.Module,
      console: () => this.program.console,
    };
    const has = (id) => Object.hasOwn(own, id) || Object.hasOwn(this.modules, id) || Object.hasOwn(builtinModules, id);
    const normalize = (id) => {
      if (id.startsWith('node:')) return has(id.slice(5)) ? id.slice(5) : undefined;
      return has(id) && !SCHEME_ONLY.has(id) ? id : undefined;
    };
    return {
      normalize,
      isBuiltin: (id) => normalize(String(id)) !== undefined,
      get: (id) => own[id]?.() ?? this.modules[id] ?? builtinModules[id],
      names: PUBLIC_NAMES,
    };
  }

  suggestion(specifier, base) {
    if (!String(base).startsWith('file:')) return null;
    const { Module } = this.common;
    const file = decodeURIComponent(new URL(base).pathname);
    const parent = new Module(file, null);
    parent.paths = Module._nodeModulePaths(dirname(file));
    let found;
    try {
      found = Module._resolveFilename(specifier, parent, false);
    } catch {
      return null;
    }
    if (/^\.\.?(?:\/|$)/.test(specifier)) {
      const from = dirname(file).split('/');
      const to = found.split('/');
      let same = 0;
      while (same < from.length && from[same] === to[same]) same += 1;
      const up = from.slice(same).filter(Boolean).map(() => '..');
      return `${up.length > 0 ? '' : './'}${[...up, ...to.slice(same)].join('/')}`;
    }
    if (specifier.startsWith('/')) return found;
    const [name] = specifier.split('/');
    const at = found.lastIndexOf(`/node_modules/${name}/`);
    return at === -1 ? pathToFileURL(found).href : `${name}/${found.slice(at + name.length + 15).split('/').map(encodeURIComponent).join('/')}`;
  }

  preload(requests = [], imports = []) {
    if (requests.length > 0) this.common.Module._preloadModules(requests);
    if (imports.length === 0) return null;
    const base = pathToFileURL(`${this.process.cwd()}/`).href;
    return imports.reduce((before, specifier) => before.then(() => this.esm.importModule(specifier, base)), Promise.resolve());
  }

  mainPath(file) {
    return this.common.Module._findPath(resolve(this.process.cwd(), file), null, true);
  }

  isModuleFile(found) {
    if (/\.m[jt]s$/.test(found)) return true;
    return !/\.c[jt]s$/.test(found) && this.files.nearest(found).type === 'module';
  }

  startsAsModule({ file, source, text }) {
    try {
      if (text) return text.module ?? looksLikeModule(source);
      if (source !== undefined) return /\.m[jt]s$/.test(file) || (!file.endsWith('.cjs') && looksLikeModule(source));
      const found = this.mainPath(file);
      return Boolean(found) && (this.isModuleFile(found) || (/\.[jt]s$/.test(found) && looksLikeModule(this.files.readText(found))));
    } catch {
      return false;
    }
  }

  run({ file, source, text }) {
    if (text) return this.runText(source, text);
    if (source !== undefined) return this.runSource(source, file);
    const found = this.mainPath(file);
    if (found && this.isModuleFile(found)) this.esm.runMain(pathToFileURL(found).href);
    else this.common.Module._load(resolve(this.process.cwd(), file), null, true);
    return this.esm.mainDone();
  }

  runSource(source, file) {
    const { Module } = this.common;
    const text = withoutMark(source);
    if (/\.m[jt]s$/.test(file) || (!file.endsWith('.cjs') && looksLikeModule(text))) this.esm.runMain(pathToFileURL(file).href, text);
    else {
      const module = new Module(file, null);
      module.id = '.';
      module.filename = file;
      module.paths = Module._nodeModulePaths(module.path);
      this.process.mainModule = module;
      Module._cache[file] = module;
      module._compile(text, file, 'commonjs');
      module.loaded = true;
    }
    return this.esm.mainDone();
  }

  runText(source, { name, print, module: asModule }) {
    const { Module, requireFor } = this.common;
    const cwd = this.process.cwd();
    if (asModule ?? looksLikeModule(source)) {
      if (print) throw setArrow(codedError(Error, 'ERR_EVAL_ESM_CANNOT_PRINT', '--print cannot be used with ESM input'), 'node:internal/process/execution:73\n    throw new ERR_EVAL_ESM_CANNOT_PRINT();\n    ^\n');
      this.esm.runMain(pathToFileURL(resolve(cwd, '[eval1]')).href, source);
      return this.esm.mainDone();
    }
    const module = new Module(name, null);
    module.filename = resolve(cwd, name);
    module.paths = Module._nodeModulePaths(cwd);
    const builtins = Object.fromEntries(PUBLIC_NAMES.filter((id) => IDENTIFIER.test(id) && !RESERVED.has(id) && this.names.isBuiltin(id)).map((id) => [id, this.names.get(id)]));
    const run = compileEval(source, name, this.program, this.esm.importerFor(pathToFileURL(resolve(cwd, name)).href), builtins);
    const value = Reflect.apply(run, globalThis, [module.exports, requireFor(module), module, name, '.']);
    module.loaded = true;
    if (print) this.process.on('exit', () => this.program.console.log(value));
    return null;
  }

  unsettled() {
    return `Warning: Detected unsettled top-level await at ${this.esm.stalled()}\n\n\n`;
  }

  check(file) {
    const found = this.common.Module._resolveFilename(file, null, true);
    const source = withoutMark(this.files.readText(found));
    const type = found.endsWith('.mjs') ? 'module' : found.endsWith('.cjs') ? 'commonjs' : this.files.nearest(found).type;
    if (type === 'module' || (type === 'none' && looksLikeModule(source))) moduleShape(source, found);
    else compileScript(source, found, this.program, null);
  }
}
