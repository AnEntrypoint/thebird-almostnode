import * as path from './shims/path.js';
import { fileURLToPath, pathToFileURL } from './shims/url.js';
import { argTypeError, codedError, described, quoted } from '../arg-errors.js';
import { compileScript, looksLikeModule, withoutMark } from './module-source.js';
import { setArrow } from './stack-frames.js';
import { FILE, FOLDER, NOTHING } from './package-files.js';
import { stripTypes } from './strip-types.js';
import { warnNow } from '../process-warnings.js';

const IS_MAIN = Symbol('kIsMainSymbol');
const BY_ESM = Symbol('kIsCachedByESMLoader');
const AT_URL = Symbol('kURL');
const FORMAT = Symbol('kFormat');
const EXECUTING = Symbol('kIsExecuting');
const PARENT = Symbol('kFirstModuleParent');
const LAST_PARENT = Symbol('kLastModuleParent');

const PACKAGE_REQUEST = /^((?:@[^/\\%]+\/)?[^./\\%][^/\\%]*)(\/.*)?$/;
const GLOBAL_FOLDER = '/usr/lib/node';

const isRelative = (request) => request === '.' || request === '..' || request.startsWith('./') || request.startsWith('../');
const missing = (message, details) => Object.assign(new Error(message), { code: 'MODULE_NOT_FOUND', ...details });

export const requireStackOf = (parent) => {
  const stack = [];
  for (let at = parent; at && !stack.includes(at.filename ?? at.id); at = at[PARENT]) stack.push(at.filename ?? at.id);
  return stack;
};

const stackText = (stack) => (stack.length > 0 ? `\nRequire stack:\n- ${stack.join('\n- ')}` : '');

export const createCommonLoader = ({ files, resolver, process, builtins, program, esm, hooks }) => {
  let modulePaths = [];
  let patched = false;
  const siblings = new Map();

  const adopt = (parent, child, scan) => {
    const children = parent?.children;
    if (children && !(scan && children.includes(child))) children.push(child);
  };

  function Module(id = '', parent) {
    this.id = id;
    this.path = path.dirname(id);
    this.exports = {};
    Object.defineProperty(this, PARENT, { value: parent, writable: true, configurable: true, enumerable: false });
    Object.defineProperty(this, LAST_PARENT, { value: parent, writable: true, configurable: true, enumerable: false });
    adopt(parent, this, false);
    this.filename = null;
    this.loaded = false;
    this.children = [];
  }

  Module._cache = Object.create(null);
  Module._pathCache = Object.create(null);
  Module._extensions = Object.create(null);
  Module.globalPaths = [];
  Module._debug = () => {};
  Module.isBuiltin = (id) => builtins.isBuiltin(id);
  Module.builtinModules = builtins.names;
  Module._stat = (file) => files.statOf(file);
  Module._readPackage = (folder) => files.readPackage(path.resolve(folder, 'package.json'));

  const wrapper = new Proxy(['(function (exports, require, module, __filename, __dirname) { ', '\n});'], {
    set: (target, key, value) => {
      patched = true;
      return Reflect.set(target, key, value);
    },
  });
  let wrap = (script) => wrapper[0] + script + wrapper[1];
  let parts = wrapper;
  Object.defineProperty(Module, 'wrap', {
    get: () => wrap,
    set: (value) => {
      patched = true;
      wrap = value;
    },
  });
  Object.defineProperty(Module, 'wrapper', {
    get: () => parts,
    set: (value) => {
      patched = true;
      parts = value;
    },
  });
  Object.defineProperty(Module.prototype, 'isPreloading', { get: () => preloading });
  Object.defineProperty(Module.prototype, 'parent', {
    get() {
      return this[PARENT];
    },
    set(value) {
      this[PARENT] = value;
    },
  });
  Object.defineProperty(Module.prototype, 'constructor', { get: () => Module, configurable: false, enumerable: false });

  let preloading = false;
  const flag = (name) => process.execArgv.includes(name);

  const tryFile = (file, isMain) => {
    if (Module._stat(file) !== FILE) return undefined;
    return flag(isMain ? '--preserve-symlinks-main' : '--preserve-symlinks') ? path.resolve(file) : files.realPath(file);
  };

  const tryEndings = (base, endings, isMain) => {
    for (const ending of endings) {
      const found = tryFile(base + ending, isMain);
      if (found) return found;
    }
    return false;
  };

  const tryPackage = (folder, endings, isMain, request) => {
    const { main, path: manifest } = Module._readPackage(folder);
    const index = () => tryEndings(path.resolve(folder, 'index'), endings, isMain);
    if (!main) return index();
    const file = path.resolve(folder, main);
    const found = tryFile(file, isMain) || tryEndings(file, endings, isMain) || tryEndings(path.resolve(file, 'index'), endings, isMain);
    if (found) return found;
    const other = index();
    if (!other) throw missing(`Cannot find module '${file}'. Please verify that the package.json has a valid "main" entry`, { path: manifest, requestPath: request });
    process.emitWarning(`Invalid 'main' field in '${manifest}' of '${main}'. Please either fix that or report it to the module author`, 'DeprecationWarning', 'DEP0128');
    return other;
  };

  const extensionOf = (file) => {
    const name = path.basename(file);
    for (let at = name.indexOf('.'); at !== -1; at = name.indexOf('.', at + 1)) {
      if (at === 0) continue;
      if (Module._extensions[name.slice(at)]) return name.slice(at);
    }
    return '.js';
  };

  const settle = (url, parentPath, packagePath) => {
    if (resolver.hasEncodedSeparator(url)) throw codedError(TypeError, 'ERR_INVALID_MODULE_SPECIFIER', `Invalid module "${url}" must not include encoded "/" or "\\" characters imported from ${parentPath}`);
    const file = fileURLToPath(url);
    const found = tryFile(file);
    if (found) return found;
    throw missing(`Cannot find module '${file}'`, packagePath ? { path: packagePath } : {});
  };

  const viaExports = (subpath, manifest, found, parentPath, conditions, request, shown) => {
    try {
      return settle(resolver.exportsResolve(pathToFileURL(manifest), subpath, found, parentPath ? pathToFileURL(parentPath) : null, conditions), parentPath, path.dirname(manifest));
    } catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND') throw missing(`Cannot find module '${request}'`, { path: shown });
      throw error;
    }
  };

  const trySelf = (parentPath, request, conditions) => {
    if (!parentPath) return false;
    const scope = files.nearest(parentPath);
    if (!scope.exists || scope.exports === undefined || scope.exports === null || scope.name === undefined) return false;
    if (request !== scope.name && !request.startsWith(`${scope.name}/`)) return false;
    return viaExports(`.${request.slice(scope.name.length)}`, scope.path, scope, parentPath, conditions, request, path.dirname(scope.path));
  };

  const packageExports = (folder, request, conditions) => {
    const [, name, rest = ''] = PACKAGE_REQUEST.exec(request) ?? [];
    if (!name) return undefined;
    const home = path.resolve(folder, name);
    const found = Module._readPackage(home);
    if (!found.exists || found.exports === undefined || found.exports === null) return undefined;
    return viaExports(`.${rest}`, `${home}/package.json`, found, null, conditions, request, `${home}/package.json`);
  };

  Module._findPath = function (request, paths, isMain, conditions = resolver.conditions.require) {
    const absolute = path.isAbsolute(request);
    if (absolute) paths = [''];
    else if (!paths || paths.length === 0) return false;
    const key = `${request}\0${paths.join('\0')}`;
    if (Module._pathCache[key]) return Module._pathCache[key];
    const folderOnly = /(?:^|\/)(?:\.\.?)?$/.test(request) && request.length > 0;
    const inside = !(isRelative(request) && path.normalize(request).startsWith('..'));
    const endings = Object.keys(Module._extensions);
    for (const folder of paths) {
      if (typeof folder !== 'string') throw argTypeError('paths', 'of type array of strings', paths);
      if (inside && folder && Module._stat(folder) < FOLDER) continue;
      if (!absolute) {
        const exported = packageExports(folder, request, conditions);
        if (exported) return exported;
      }
      const base = path.resolve(folder, request);
      const kind = Module._stat(base);
      let found;
      if (!folderOnly) found = (kind === FILE && tryFile(base, isMain)) || tryEndings(base, endings, isMain);
      if (!found && kind === FOLDER) found = tryPackage(base, endings, isMain, request);
      if (!found) continue;
      Module._pathCache[key] = found;
      return found;
    }
    return false;
  };

  Module._nodeModulePaths = (start) => {
    const paths = [];
    for (let at = path.resolve(start); at !== '/'; at = path.dirname(at)) if (!at.endsWith('/node_modules')) paths.push(`${at}/node_modules`);
    return [...paths, '/node_modules'];
  };

  Module._resolveLookupPaths = (request, parent) => {
    if (builtins.normalize(request)) return null;
    if (!isRelative(request)) {
      const paths = [...(parent?.paths ?? []), ...modulePaths];
      return paths.length > 0 ? paths : null;
    }
    return parent?.id && parent.filename ? [path.dirname(parent.filename)] : [process.cwd()];
  };

  const parentPathOf = (parent) => {
    if (!parent) return false;
    if (parent.filename) return parent.filename;
    return parent.id === '<repl>' || parent.id === 'internal/preload' ? `${process.cwd()}/` : undefined;
  };

  Module._resolveFilename = function (request, parent, isMain, options) {
    if (builtins.normalize(request)) return request;
    const conditions = options?.conditions ?? resolver.conditions.require;
    let paths;
    if (options !== null && typeof options === 'object' && options.paths !== undefined) {
      if (!Array.isArray(options.paths)) throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The property 'options.paths' is invalid. Received ${typeof options.paths === 'string' ? quoted(options.paths) : described(options.paths)}`);
      if (isRelative(request)) paths = options.paths;
      else {
        const stand = new Module('', null);
        paths = [...new Set(options.paths.flatMap((folder) => {
          stand.paths = Module._nodeModulePaths(folder);
          return Module._resolveLookupPaths(request, stand);
        }))];
      }
    } else paths = Module._resolveLookupPaths(request, parent);
    const parentPath = parentPathOf(parent);
    if (request.startsWith('#') && parentPath) {
      const scope = files.nearest(parentPath);
      if (scope.imports) {
        try {
          const url = resolver.importsResolve(request, pathToFileURL(parentPath), conditions);
          return url.protocol === 'node:' ? url.href : settle(url, parentPath, scope.path);
        } catch (error) {
          if (error.code === 'ERR_MODULE_NOT_FOUND') throw missing(`Cannot find module '${request}'`);
          throw error;
        }
      }
    }
    const own = trySelf(parentPath, request, conditions);
    if (own) return own;
    const found = Module._findPath(request, paths, isMain, conditions);
    if (found) return found;
    const requireStack = requireStackOf(parent);
    throw setArrow(missing(`Cannot find module '${request}'${stackText(requireStack)}`, { requireStack }), 'node:internal/modules/cjs/loader:1580\n  throw err;\n  ^\n');
  };

  const circularWarning = new Proxy({}, {
    get: (target, key) => {
      if (key in target || key === '__esModule') return target[key];
      process.emitWarning(`Accessing non-existent property '${String(key)}' of module exports inside circular dependency`);
      return undefined;
    },
    getOwnPropertyDescriptor: (target, key) => {
      if (Object.hasOwn(target, key) || key === '__esModule') return Object.getOwnPropertyDescriptor(target, key);
      process.emitWarning(`Accessing non-existent property '${String(key)}' of module exports inside circular dependency`);
      return undefined;
    },
  });

  const unfinished = (module) => {
    esm().checkCycle(module, module[LAST_PARENT]);
    const { exports } = module;
    if (exports && Object.getPrototypeOf(exports) === Object.prototype && !Object.hasOwn(exports, '__esModule')) Object.setPrototypeOf(exports, circularWarning);
    return exports;
  };

  const keyFor = (request, parent) => `${parent.path}\0${request}`;

  Module._load = function (request, parent, isMain) {
    if (parent && !hooks.active()) {
      const known = siblings.get(keyFor(request, parent));
      const module = known === undefined ? undefined : Module._cache[known];
      if (module !== undefined) {
        adopt(parent, module, true);
        return module.loaded ? module.exports : unfinished(module);
      }
    }
    const answer = hooks.active() ? hooks.resolveCommon(request, parent, (specifier, options) => Module._resolveFilename(specifier, parent, isMain, options)) : null;
    const file = answer ? answer.filename : request.startsWith('node:') ? request : String(Module._resolveFilename(request, parent, isMain));
    const builtin = builtins.normalize(file);
    if (request.startsWith('node:') && !answer && !builtin) throw codedError(Error, 'ERR_UNKNOWN_BUILTIN_MODULE', `No such built-in module: ${request}`);
    if (builtin && file.startsWith('node:')) return builtins.get(builtin);
    const cached = Module._cache[file];
    if (cached !== undefined) {
      adopt(parent, cached, true);
      if (cached.loaded) return cached.exports;
      if (!cached[BY_ESM] || cached[EXECUTING] !== undefined) return unfinished(cached);
    }
    if (builtin) return builtins.get(builtin);
    const module = cached ?? new Module(file, parent);
    if (cached) module[LAST_PARENT] = parent;
    else {
      module[IS_MAIN] = Boolean(isMain);
      module[BY_ESM] = false;
      module[AT_URL] = answer?.url;
      module[FORMAT] = answer?.format;
      if (isMain) {
        process.mainModule = module;
        module.id = '.';
      }
      Module._cache[file] = module;
    }
    if (parent) siblings.set(keyFor(request, parent), file);
    let failed = true;
    try {
      module.load(file);
      failed = false;
    } finally {
      if (failed) {
        delete Module._cache[file];
        const children = parent?.children;
        if (Array.isArray(children) && children.includes(module)) children.splice(children.indexOf(module), 1);
      } else if (module.exports && typeof module.exports === 'object' && Object.getPrototypeOf(module.exports) === circularWarning) Object.setPrototypeOf(module.exports, Object.prototype);
    }
    return module.exports;
  };

  Module.prototype.load = function (file) {
    this.filename ??= file;
    this.paths ??= Module._nodeModulePaths(path.dirname(file));
    Module._extensions[extensionOf(file)](this, file);
    this.loaded = true;
  };

  Module.prototype.require = function (id) {
    if (typeof id !== 'string') throw argTypeError('id', 'of type string', id);
    if (id === '') throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', "The argument 'id' must be a non-empty string. Received ''");
    return files.remembering(() => Module._load(id, this, false));
  };

  const requireFor = (module, load = (id) => module.require(id)) => {
    const require = function require(id) {
      return load(id);
    };
    require.resolve = function resolve(request, options) {
      if (typeof request !== 'string') throw argTypeError('request', 'of type string', request);
      if (hooks.active()) return hooks.resolveCommon(request, module, (specifier, extra) => Module._resolveFilename(specifier, module, false, { ...options, ...extra })).filename;
      return Module._resolveFilename(request, module, false, options);
    };
    require.resolve.paths = function paths(request) {
      if (typeof request !== 'string') throw argTypeError('request', 'of type string', request);
      return Module._resolveLookupPaths(request, module);
    };
    require.main = process.mainModule;
    require.extensions = Module._extensions;
    require.cache = Module._cache;
    return require;
  };

  Module.prototype._compile = function (content, file, format) {
    if (format?.endsWith('-typescript') || format === 'typescript') {
      content = stripTypes(content, file);
      format = format === 'commonjs-typescript' ? 'commonjs' : format === 'module-typescript' ? 'module' : undefined;
    }
    if (format !== 'module' && format !== 'commonjs' && !patched && looksLikeModule(content)) format = 'module';
    if (format === 'module') {
      if (this[IS_MAIN]) {
        process.mainModule = undefined;
        this[FORMAT] = 'module';
        esm().runMain(pathToFileURL(file).href);
        return undefined;
      }
      this.exports = esm().requireModule(this, file, content, this[LAST_PARENT]);
      return undefined;
    }
    const url = pathToFileURL(file).href;
    let compiled;
    try {
      compiled = compileScript(content, file, program, esm().importerFor(url), patched ? Module.wrap : null);
    } catch (error) {
      if (error instanceof SyntaxError && looksLikeModule(content)) warnNow(process, `Failed to load the ES module: ${file}. Make sure to set "type": "module" in the nearest package.json file or use the .mjs extension.`);
      throw error;
    }
    this[EXECUTING] = true;
    const result = Reflect.apply(compiled, this.exports, [this.exports, requireFor(this), this, file, path.dirname(file)]);
    this[EXECUTING] = false;
    return result;
  };

  const formatOf = (file) => {
    if (file.endsWith('.cjs')) return 'commonjs';
    if (file.endsWith('.mjs')) return 'module';
    if (file.endsWith('.mts')) return 'module-typescript';
    if (file.endsWith('.cts')) return 'commonjs-typescript';
    const { type } = files.nearest(file);
    if (file.endsWith('.ts')) return type === 'none' ? 'typescript' : `${type}-typescript`;
    return file.endsWith('.js') && type !== 'none' ? type : undefined;
  };

  const sourceOf = (module, file, format) => {
    module[FORMAT] ??= format;
    if (!hooks.active()) return { source: withoutMark(files.readText(file)), format };
    const answer = hooks.loadCommon(module[AT_URL] ?? pathToFileURL(file).href, module[FORMAT], () => files.readText(file));
    if (answer.format !== undefined && answer.format !== null) module[FORMAT] = answer.format;
    return { source: withoutMark(String(answer.source)), format: module[FORMAT] };
  };

  Module._extensions['.js'] = function (module, file) {
    const { source, format } = sourceOf(module, file, formatOf(file));
    module._compile(source, file, format);
  };

  Module._extensions['.json'] = function (module, file) {
    const { source } = sourceOf(module, file, 'json');
    try {
      module.exports = JSON.parse(source);
    } catch (error) {
      error.message = `${file}: ${error.message}`;
      throw error;
    }
  };

  Module._extensions['.node'] = function (module, file) {
    return process.dlopen(module, file);
  };

  const createRequire = (place) => {
    let file = place;
    if (place instanceof URL || (typeof place === 'string' && !path.isAbsolute(place))) {
      try {
        file = fileURLToPath(new URL(place));
      } catch {
        file = null;
      }
    }
    if (typeof file !== 'string') throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The argument 'filename' must be a file URL object, file URL string, or absolute path string. Received ${typeof place === 'string' ? quoted(place) : builtins.get('util').inspect(place)}`);
    if (file.endsWith('/')) file = path.join(file, 'noop.js');
    const module = new Module(file);
    module.filename = file;
    module.paths = Module._nodeModulePaths(module.path);
    return requireFor(module);
  };

  Module.createRequire = createRequire;
  Module._initPaths = () => {
    const { HOME, NODE_PATH } = process.env;
    modulePaths = [...(NODE_PATH ? NODE_PATH.split(':').filter(Boolean) : []), ...(HOME ? [`${HOME}/.node_modules`, `${HOME}/.node_libraries`].map((folder) => path.resolve(folder)) : []), GLOBAL_FOLDER];
    Module.globalPaths = [...modulePaths];
  };
  Module._preloadModules = (requests) => {
    if (!Array.isArray(requests)) return;
    preloading = true;
    const parent = new Module('internal/preload', null);
    parent.paths = Module._nodeModulePaths(process.cwd());
    try {
      for (const request of requests) parent.require(request);
    } finally {
      preloading = false;
    }
  };
  Module.syncBuiltinESMExports = () => esm().syncBuiltins();
  Module.registerHooks = hooks.register;
  Module.register = () => {
    throw codedError(Error, 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM', 'module.register() needs a hooks thread, which the page does not have; use module.registerHooks()');
  };
  Module.findPackageJSON = (specifier, base) => {
    if (specifier === undefined) throw codedError(TypeError, 'ERR_MISSING_ARGS', 'The "specifier" argument must be specified');
    const asked = String(specifier);
    const at = base === undefined ? undefined : path.isAbsolute(String(base)) ? pathToFileURL(String(base)).href : String(base);
    if (path.isAbsolute(asked) || asked.startsWith('file:') || asked.startsWith('.')) {
      const file = fileURLToPath(new URL(asked, at ?? pathToFileURL(`${process.cwd()}/`)));
      return files.nearest(files.statOf(file) === FOLDER ? `${file}/x` : file).path;
    }
    const name = asked.split('/').slice(0, asked.startsWith('@') ? 2 : 1).join('/');
    for (const folder of Module._nodeModulePaths(path.dirname(fileURLToPath(at)))) if (files.statOf(`${folder}/${name}/package.json`) === FILE) return `${folder}/${name}/package.json`;
    return undefined;
  };
  Module.stripTypeScriptTypes = (code) => stripTypes(code, undefined);
  Module.enableCompileCache = () => ({ status: 3 });
  Module.getCompileCacheDir = () => undefined;
  Module.flushCompileCache = () => {};
  Module.constants = Object.freeze({ compileCacheStatus: Object.freeze({ __proto__: null, FAILED: 0, ENABLED: 1, ALREADY_ENABLED: 2, DISABLED: 3 }) });
  Module.findSourceMap = () => undefined;
  Module.setSourceMapsSupport = () => {};
  Module.getSourceMapsSupport = () => Object.freeze({ __proto__: null, enabled: false, nodeModules: false, generatedCode: false });
  Module.SourceMap = class SourceMap {
    constructor(payload) {
      this.payload = payload;
    }
  };
  Module.Module = Module;

  const place = (file, parent) => {
    const known = Module._cache[file];
    if (known) return known;
    const module = new Module(file, parent);
    module.filename = file;
    module.paths = Module._nodeModulePaths(module.path);
    module[BY_ESM] = true;
    Module._cache[file] = module;
    return module;
  };

  return { Module, requireFor, place, extensionOf, nothing: NOTHING };
};
