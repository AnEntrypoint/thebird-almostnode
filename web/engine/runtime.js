import { simpleHash } from "./utils/hash.js";
import { uint8ToBase64, uint8ToHex } from "./utils/binary-encoding.js";
import { createFsShim } from "./shims/fs.js";
import * as pathShim from "./shims/path.js";
import { createProcess } from "./shims/process.js";
import * as httpShim from "./shims/http.js";
import * as httpsShim from "./shims/https.js";
import * as netShim from "./shims/net.js";
import eventsShim from "./shims/events.js";
import streamShim from "./shims/stream.js";
import * as urlShim from "./shims/url.js";
import * as querystringShim from "./shims/querystring.js";
import * as utilShim from "./shims/util.js";
import * as ttyShim from "./shims/tty.js";
import * as osShim from "./shims/os.js";
import * as cryptoShim from "./shims/crypto.js";
import * as zlibShim from "./shims/zlib.js";
import * as dnsShim from "./shims/dns.js";
import bufferShim from "./shims/buffer.js";
import * as childProcessShim from "./shims/child_process.js";
import { initChildProcess } from "./shims/child_process.js";
import * as chokidarShim from "./shims/chokidar.js";
import * as wsShim from "./shims/ws.js";
import * as fseventsShim from "./shims/fsevents.js";
import * as readdirpShim from "./shims/readdirp.js";
import * as moduleShim from "./shims/module.js";
import * as perfHooksShim from "./shims/perf_hooks.js";
import * as workerThreadsShim from "./shims/worker_threads.js";
import * as esbuildShim from "./shims/esbuild.js";
import * as rollupShim from "./shims/rollup.js";
import * as v8Shim from "./shims/v8.js";
import * as readlineShim from "./shims/readline.js";
import * as tlsShim from "./shims/tls.js";
import * as http2Shim from "./shims/http2.js";
import * as clusterShim from "./shims/cluster.js";
import * as dgramShim from "./shims/dgram.js";
import * as vmShim from "./shims/vm.js";
import * as inspectorShim from "./shims/inspector.js";
import * as asyncHooksShim from "./shims/async_hooks.js";
import * as domainShim from "./shims/domain.js";
import * as diagnosticsChannelShim from "./shims/diagnostics_channel.js";
import assertShim from "./shims/assert.js";
import * as timersPromisesShim from "./shims/timers_promises.js";
import { resolveExports, resolveImports } from "./exports-map.js";
import { transformEsm } from "./esm.js";
import * as acorn from "../vendor/acorn.mjs";
function walkAst(node, callback) {
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "string") {
    callback(node);
  }
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "start" || key === "end" || key === "loc" || key === "range") continue;
    const child = node[key];
    if (child && typeof child === "object") {
      if (Array.isArray(child)) {
        for (const item of child) {
          if (item && typeof item === "object" && typeof item.type === "string") {
            walkAst(item, callback);
          }
        }
      } else if (typeof child.type === "string") {
        walkAst(child, callback);
      }
    }
  }
}
function transformDynamicImportsRegex(code2) {
  return code2.replace(/(?<![.$\w])import\s*\(/g, "__dynamicImport(");
}
const IMPORT_ASSERTIONS = /(\b(?:from|import)\s*(["'])[^"'\n]*\2\s*)assert(\s*\{)/g;
function transformEsmToCjs(code2, filename2) {
  const maybeEsm = /\bimport\b|\bexport\b/.test(code2);
  if (!maybeEsm) return code2;
  code2 = code2.replace(IMPORT_ASSERTIONS, "$1with$3");
  try {
    return transformEsmToCjsAst(code2, filename2);
  } catch {
    return transformEsmToCjsRegexFallback(code2, filename2);
  }
}
function transformEsmToCjsAst(code2, filename2) {
  const ast = acorn.parse(code2, { ecmaVersion: "latest", sourceType: "module" });
  const deepReplacements = [];
  walkAst(ast, (node) => {
    if (node.type === "MetaProperty" && node.meta?.name === "import" && node.property?.name === "meta") {
      deepReplacements.push([node.start, node.end, "import_meta"]);
    }
    if (node.type === "ImportExpression") {
      deepReplacements.push([node.start, node.start + 6, "__dynamicImport"]);
    }
  });
  const hasImportDecl = ast.body.some((n) => n.type === "ImportDeclaration");
  const hasExportDecl = ast.body.some((n) => n.type?.startsWith("Export"));
  let transformed = code2;
  deepReplacements.sort((a, b) => b[0] - a[0]);
  for (const [start, end, replacement] of deepReplacements) {
    transformed = transformed.slice(0, start) + replacement + transformed.slice(end);
  }
  if (hasImportDecl || hasExportDecl) {
    transformed = transformEsm(transformed);
    if (hasExportDecl) {
      transformed = 'Object.defineProperty(exports, "__esModule", { value: true }); ' + transformed;
    }
  }
  return transformed;
}
function transformEsmToCjsRegexFallback(code2, filename2) {
  let transformed = code2;
  transformed = transformed.replace(/\bimport\.meta\.url\b/g, `"file://${filename2}"`);
  transformed = transformed.replace(/\bimport\.meta\.dirname\b/g, `"${pathShim.dirname(filename2)}"`);
  transformed = transformed.replace(/\bimport\.meta\.filename\b/g, `"${filename2}"`);
  transformed = transformed.replace(/\bimport\.meta\b/g, `({ url: "file://${filename2}", dirname: "${pathShim.dirname(filename2)}", filename: "${filename2}" })`);
  transformed = transformDynamicImportsRegex(transformed);
  const hasImport = /\bimport\s+[\w{*'"]/m.test(code2);
  const hasExport = /\bexport\s+(?:default|const|let|var|function|class|{|\*)/m.test(code2);
  if (hasImport || hasExport) {
    transformed = transformEsm(transformed);
    if (hasExport) {
      transformed = 'Object.defineProperty(exports, "__esModule", { value: true }); ' + transformed;
    }
  }
  return transformed;
}
function createDynamicImport(moduleRequire2) {
  return async (specifier) => {
    try {
      const mod = moduleRequire2(specifier);
      if (mod && typeof mod === "object" && ("default" in mod || "__esModule" in mod)) {
        return mod;
      }
      return {
        default: mod,
        ...mod && typeof mod === "object" ? mod : {}
      };
    } catch (error) {
      throw error;
    }
  };
}
const DECODER_ENCODINGS = { utf8: "utf8", ucs2: "utf16le", utf16le: "utf16le", latin1: "latin1", binary: "latin1", base64: "base64", base64url: "base64url", hex: "hex", ascii: "ascii" };
function createStringDecoderModule() {
  class StringDecoder {
    encoding;
    #decoder;
    #pending = new Uint8Array(0);
    constructor(encoding = "utf8") {
      this.encoding = DECODER_ENCODINGS[String(encoding ?? "utf8").toLowerCase().replace("-", "")];
      if (!this.encoding) {
        const error = new TypeError(`Unknown encoding: ${encoding}`);
        error.code = "ERR_UNKNOWN_ENCODING";
        throw error;
      }
      this.#decoder = this.encoding === "utf8" || this.encoding === "utf16le" ? new TextDecoder(this.encoding === "utf8" ? "utf-8" : "utf-16le") : null;
    }
    write(buffer) {
      if (typeof buffer === "string") return buffer;
      const bytes = new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength);
      if (this.#decoder) return this.#decoder.decode(bytes, { stream: true });
      if (this.encoding === "base64" || this.encoding === "base64url") {
        const all = new Uint8Array(this.#pending.length + bytes.length);
        all.set(this.#pending);
        all.set(bytes, this.#pending.length);
        const whole = all.length - all.length % 3;
        this.#pending = all.slice(whole);
        return globalThis.Buffer.from(all.subarray(0, whole)).toString(this.encoding);
      }
      return globalThis.Buffer.from(bytes).toString(this.encoding);
    }
    end(buffer) {
      let text = buffer ? this.write(buffer) : "";
      if (this.#decoder) text += this.#decoder.decode();
      else if (this.#pending.length > 0) {
        text += globalThis.Buffer.from(this.#pending).toString(this.encoding);
        this.#pending = new Uint8Array(0);
      }
      return text;
    }
  }
  return { StringDecoder };
}
function createTimersModule() {
  return {
    setTimeout: globalThis.setTimeout,
    setInterval: globalThis.setInterval,
    setImmediate: (fn2) => setTimeout(fn2, 0),
    clearTimeout: globalThis.clearTimeout,
    clearInterval: globalThis.clearInterval,
    clearImmediate: globalThis.clearTimeout
  };
}
const prettierShim = {
  format: (source, _options) => Promise.resolve(source),
  formatWithCursor: (source, _options) => Promise.resolve({ formatted: source, cursorOffset: 0 }),
  check: (_source, _options) => Promise.resolve(true),
  resolveConfig: () => Promise.resolve(null),
  resolveConfigFile: () => Promise.resolve(null),
  clearConfigCache: () => {
  },
  getFileInfo: () => Promise.resolve({ ignored: false, inferredParser: null }),
  getSupportInfo: () => Promise.resolve({ languages: [], options: [] }),
  version: "3.0.0",
  doc: {
    builders: {},
    printer: {},
    utils: {}
  }
};
function makeMutable(mod) {
  const mutable = {};
  for (const key of Object.keys(mod)) {
    mutable[key] = mod[key];
  }
  return mutable;
}
const builtinModules = {
  path: pathShim,

  http: makeMutable(httpShim),
  https: makeMutable(httpsShim),
  net: netShim,
  events: eventsShim,
  stream: streamShim,
  buffer: bufferShim,
  url: urlShim,
  querystring: querystringShim,
  util: utilShim,
  tty: ttyShim,
  os: osShim,
  crypto: cryptoShim,
  zlib: zlibShim,
  dns: dnsShim,
  child_process: childProcessShim,
  assert: assertShim,
  string_decoder: createStringDecoderModule(),
  timers: createTimersModule(),
  _http_common: {},
  _http_incoming: {},
  _http_outgoing: {},

  chokidar: chokidarShim,
  ws: wsShim,
  fsevents: fseventsShim,
  readdirp: readdirpShim,
  module: moduleShim,
  perf_hooks: perfHooksShim,
  worker_threads: workerThreadsShim,
  esbuild: esbuildShim,
  rollup: rollupShim,
  v8: v8Shim,
  readline: readlineShim,
  tls: tlsShim,
  http2: http2Shim,
  cluster: clusterShim,
  dgram: dgramShim,
  vm: vmShim,
  inspector: inspectorShim,
  "inspector/promises": inspectorShim,
  async_hooks: asyncHooksShim,
  domain: domainShim,
  diagnostics_channel: diagnosticsChannelShim,

  prettier: prettierShim,

  console: {
    ...console,
    Console: class Console {
      _stdout;
      _stderr;
      constructor(options2) {
        const opts = options2;
        if (opts && typeof opts === "object" && "write" in opts) {
          this._stdout = opts;
          this._stderr = arguments[1] || this._stdout;
        } else if (opts && typeof opts === "object" && "stdout" in opts) {
          this._stdout = opts.stdout || null;
          this._stderr = opts.stderr || this._stdout;
        } else {
          this._stdout = null;
          this._stderr = null;
        }
      }
      _write(stream, args) {
        const msg = args.map((a) => typeof a === "string" ? a : JSON.stringify(a)).join(" ") + "\n";
        const target = stream === "err" ? this._stderr : this._stdout;
        if (target) target.write(msg);
        else if (stream === "err") console.error(...args);
        else console.log(...args);
      }
      log(...args) {
        this._write("out", args);
      }
      error(...args) {
        this._write("err", args);
      }
      warn(...args) {
        this._write("err", args);
      }
      info(...args) {
        this._write("out", args);
      }
      debug(...args) {
        this._write("out", args);
      }
      trace(...args) {
        this._write("err", args);
      }
      dir(obj) {
        this._write("out", [obj]);
      }
      time(_label) {
      }
      timeEnd(_label) {
      }
      timeLog(_label) {
      }
      assert(value, ...args) {
        if (!value) this._write("err", ["Assertion failed:", ...args]);
      }
      clear() {
      }
      count(_label) {
      }
      countReset(_label) {
      }
      group(..._args) {
      }
      groupCollapsed(..._args) {
      }
      groupEnd() {
      }
      table(data) {
        this._write("out", [data]);
      }
    }
  },

  "util/types": utilShim.types,

  "path/posix": pathShim,
  "path/win32": pathShim.win32,

  "timers/promises": timersPromisesShim
};
function createRequire(vfs, fsShim, process, currentDir, moduleCache, options, processedCodeCache) {
  const resolutionCache =  new Map();
  const packageJsonCache =  new Map();
  const getParsedPackageJson = (pkgPath) => {
    if (packageJsonCache.has(pkgPath)) {
      return packageJsonCache.get(pkgPath);
    }
    try {
      const content = vfs.readFileSync(pkgPath, "utf8");
      const parsed = JSON.parse(content);
      packageJsonCache.set(pkgPath, parsed);
      return parsed;
    } catch {
      packageJsonCache.set(pkgPath, null);
      return null;
    }
  };
  const resolveModule = (id, fromDir) => {
    if (id.startsWith("node:")) {
      id = id.slice(5);
    }
    if (builtinModules[id] || id === "fs" || id === "process" || id === "url" || id === "querystring" || id === "util") {
      return id;
    }
    if (id.startsWith("#")) {
      let searchDir2 = fromDir;
      while (searchDir2 !== "/") {
        const pkgPath = pathShim.join(searchDir2, "package.json");
        const pkg = getParsedPackageJson(pkgPath);
        if (pkg?.imports) {
          try {
            const resolved = resolveImports(pkg, id, { require: true });
            if (resolved && resolved.length > 0) {
              if (!resolved[0].startsWith(".") && !resolved[0].startsWith("/")) return resolveModule(resolved[0], searchDir2);
              const fullPath = pathShim.join(searchDir2, resolved[0]);
              if (vfs.existsSync(fullPath)) return fullPath;
            }
          } catch {
          }
        }
        searchDir2 = pathShim.dirname(searchDir2);
      }
      throw notFound(id);
    }
    const cacheKey = `${fromDir}|${id}`;
    const cached = resolutionCache.get(cacheKey);
    if (cached !== void 0) {
      if (cached === null) {
        throw notFound(id);
      }
      return cached;
    }
    if (id === "." || id === ".." || id.endsWith("/..") || id.endsWith("/.")) id += "/";
    if (id.startsWith("./") || id.startsWith("../") || id.startsWith("/")) {
      const resolved = id.startsWith("/") ? id : pathShim.resolve(fromDir, id);
      if (vfs.existsSync(resolved)) {
        const stats = vfs.statSync(resolved);
        if (stats.isFile()) {
          resolutionCache.set(cacheKey, resolved);
          return resolved;
        }
        for (const ext of [".js", ".json", ".cjs", ".mjs", ".node"]) {
          if (vfs.existsSync(resolved + ext) && vfs.statSync(resolved + ext).isFile()) {
            resolutionCache.set(cacheKey, resolved + ext);
            return resolved + ext;
          }
        }
        const viaMain = resolveDirectory(resolved);
        if (viaMain) {
          resolutionCache.set(cacheKey, viaMain);
          return viaMain;
        }
      }
      const extensions = [".js", ".json", ".cjs", ".mjs", ".node"];
      for (const ext of extensions) {
        const withExt = resolved + ext;
        if (vfs.existsSync(withExt)) {
          resolutionCache.set(cacheKey, withExt);
          return withExt;
        }
      }
      resolutionCache.set(cacheKey, null);
      throw notFound(id, fromDir);
    }
    function resolveDirectory(directory) {
      const manifest = getParsedPackageJson(pathShim.join(directory, "package.json"));
      const entries = [manifest?.main, manifest?.module, "index"].filter((entry) => typeof entry === "string" && entry.length > 0);
      for (const entry of entries) {
        const target = pathShim.join(directory, entry);
        for (const candidate of [target, `${target}.js`, `${target}.json`, `${target}.cjs`, `${target}.mjs`, pathShim.join(target, "index.js")]) {
          if (vfs.existsSync(candidate) && vfs.statSync(candidate).isFile()) return candidate;
        }
      }
      return null;
    }
    const tryResolveFile = (basePath) => {
      if (vfs.existsSync(basePath)) {
        const stats = vfs.statSync(basePath);
        if (stats.isFile()) {
          return basePath;
        }
        for (const ext of [".js", ".json", ".cjs", ".mjs", ".node"]) {
          if (vfs.existsSync(basePath + ext) && vfs.statSync(basePath + ext).isFile()) return basePath + ext;
        }
        const viaMain = resolveDirectory(basePath);
        if (viaMain) return viaMain;
      }
      const extensions = [".js", ".json", ".node", ".cjs", ".mjs"];
      for (const ext of extensions) {
        const withExt = basePath + ext;
        if (vfs.existsSync(withExt)) {
          return withExt;
        }
      }
      return null;
    };
    const applyBrowserFieldRemap = (resolvedPath2, pkg, pkgRoot) => {
      if (!pkg.browser || typeof pkg.browser !== "object") return resolvedPath2;
      const browserMap = pkg.browser;
      const relPath = "./" + pathShim.relative(pkgRoot, resolvedPath2);
      const relPathNoExt = relPath.replace(/\.(js|json|cjs|mjs)$/, "");
      for (const key of [relPath, relPathNoExt]) {
        if (key in browserMap) {
          if (browserMap[key] === false) return null;
          return tryResolveFile(pathShim.join(pkgRoot, browserMap[key]));
        }
      }
      return resolvedPath2;
    };
    const tryResolveFromNodeModules = (nodeModulesDir, rawModuleId) => {
      const moduleId = rawModuleId.replace(/\/+$/, "");
      const parts = moduleId.split("/");
      const pkgName = parts[0].startsWith("@") && parts.length > 1 ? `${parts[0]}/${parts[1]}` : parts[0];
      const pkgRoot = pathShim.join(nodeModulesDir, pkgName);
      const pkgPath = pathShim.join(pkgRoot, "package.json");
      const pkg = getParsedPackageJson(pkgPath);
      if (pkg) {
        if (pkg.exports) {
          for (const conditions of [{ require: true }, { import: true }]) {
            try {
              const resolved2 = resolveExports(pkg, moduleId, conditions);
              if (resolved2 && resolved2.length > 0) {
                const exportPath = resolved2[0];
                const fullExportPath = pathShim.join(pkgRoot, exportPath);
                const resolvedFile = tryResolveFile(fullExportPath);
                if (resolvedFile) {
                  if (resolvedFile.endsWith(".cjs")) {
                    try {
                      const content = vfs.readFileSync(resolvedFile, "utf8");
                      if (content.trimStart().startsWith("throw ")) {
                        continue;
                      }
                    } catch {
                    }
                  }
                  return resolvedFile;
                }
              }
            } catch {
            }
          }
        }
        if (pkgName === moduleId) {
          let main;
          main = pkg.main || pkg.module || "index.js";
          const mainPath = pathShim.join(pkgRoot, main);
          const resolvedMain = tryResolveFile(mainPath);
          if (resolvedMain) return resolvedMain;
        }
      }
      const fullPath = pathShim.join(nodeModulesDir, moduleId);
      const resolved = tryResolveFile(fullPath);
      if (resolved) return resolved;
      return null;
    };
    let searchDir = fromDir;
    while (searchDir !== "/") {
      const nodeModulesDir = pathShim.join(searchDir, "node_modules");
      const resolved = tryResolveFromNodeModules(nodeModulesDir, id);
      if (resolved) {
        resolutionCache.set(cacheKey, resolved);
        return resolved;
      }
      searchDir = pathShim.dirname(searchDir);
    }
    const rootResolved = tryResolveFromNodeModules("/node_modules", id);
    if (rootResolved) {
      resolutionCache.set(cacheKey, rootResolved);
      return rootResolved;
    }
    resolutionCache.set(cacheKey, null);
    throw notFound(id);
  };
  const loadModule = (resolvedPath) => {
    if (moduleCache[resolvedPath]) {
      return moduleCache[resolvedPath];
    }
    const module = {
      id: resolvedPath,
      filename: resolvedPath,
      exports: {},
      loaded: false,
      children: [],
      paths: []
    };
    moduleCache[resolvedPath] = module;
    const cacheKeys = Object.keys(moduleCache);
    if (cacheKeys.length > 2e3) {
      delete moduleCache[cacheKeys[0]];
    }
    if (resolvedPath.endsWith(".json")) {
      const content = vfs.readFileSync(resolvedPath, "utf8");
      module.exports = JSON.parse(content);
      module.loaded = true;
      return module;
    }
    const rawCode = vfs.readFileSync(resolvedPath, "utf8");
    const dirname = pathShim.dirname(resolvedPath);
    const codeCacheKey = `${resolvedPath}|${simpleHash(rawCode)}`;
    let code = processedCodeCache?.get(codeCacheKey);
    if (!code) {
      code = rawCode;
      if (code.startsWith("#!")) {
        code = code.slice(code.indexOf("\n") + 1);
      }
      if (!resolvedPath.endsWith(".cjs")) {
        code = transformEsmToCjs(code, resolvedPath);
      }
      processedCodeCache?.set(codeCacheKey, code);
    }
    const moduleRequire = createRequire(
      vfs,
      fsShim,
      process,
      dirname,
      moduleCache,
      options,
      processedCodeCache
    );
    moduleRequire.cache = moduleCache;
    const consoleWrapper = createConsoleWrapper(options.onConsole);
    try {
      const importMetaUrl = "file://" + resolvedPath;
      let fn;
      try {
        fn = compileModule(code, resolvedPath).fn;
      } catch (evalError) {
        throw locatedSyntaxError(evalError, rawCode, resolvedPath);
      }
      const dynamicImport = createDynamicImport(moduleRequire);
      fn(
        module.exports,
        moduleRequire,
        module,
        resolvedPath,
        dirname,
        process,
        consoleWrapper,
        { url: importMetaUrl, dirname, filename: resolvedPath },
        dynamicImport
      ).call(module.exports);
      module.loaded = true;
    } catch (error) {
      delete moduleCache[resolvedPath];
      if (error instanceof Error && !error.message.includes("(in /")) {
        error.message = `${error.message} (in ${resolvedPath})`;
      }
      throw error;
    }
    return module;
  };
  const require = (id) => {
    const builtinOnly = id.startsWith("node:");
    const asked = id;
    if (builtinOnly) {
      id = id.slice(5);
    }
    if (id === "fs") {
      return fsShim;
    }
    if (id === "fs/promises") {
      return fsShim.promises;
    }
    if (id === "process") {
      return process;
    }
    if (id === "module") {
      return {
        ...moduleShim,
        createRequire: (filenameOrUrl) => {
          let fromPath = filenameOrUrl;
          if (filenameOrUrl.startsWith("file://")) {
            fromPath = filenameOrUrl.slice(7);
            if (fromPath.startsWith("/") && fromPath[2] === ":") {
              fromPath = fromPath.slice(1);
            }
          }
          const fromDir = pathShim.dirname(fromPath);
          const newRequire = createRequire(
            vfs,
            fsShim,
            process,
            fromDir,
            moduleCache,
            options
          );
          newRequire.cache = moduleCache;
          return newRequire;
        }
      };
    }
    if (options.modules?.[id]) {
      return options.modules[id];
    }
    if (builtinModules[id]) {
      return builtinModules[id];
    }
    if (builtinOnly) {
      throw unknownBuiltin(asked);
    }
    if (id === "rollup" || id.startsWith("rollup/") || id.startsWith("@rollup/")) {
      console.log("[runtime] Intercepted rollup:", id);
      return builtinModules["rollup"];
    }
    if (id === "esbuild" || id.startsWith("esbuild/") || id.startsWith("@esbuild/")) {
      console.log("[runtime] Intercepted esbuild:", id);
      return builtinModules["esbuild"];
    }
    if (id === "prettier" || id.startsWith("prettier/")) {
      return builtinModules["prettier"];
    }
    const resolved = resolveModule(id, currentDir);
    if (builtinModules[resolved]) {
      return builtinModules[resolved];
    }
    if (resolved.includes("/node_modules/rollup/") || resolved.includes("/node_modules/@rollup/")) {
      return builtinModules["rollup"];
    }
    if (resolved.includes("/node_modules/esbuild/") || resolved.includes("/node_modules/@esbuild/")) {
      return builtinModules["esbuild"];
    }
    if (resolved.includes("/node_modules/prettier/")) {
      return builtinModules["prettier"];
    }
    return loadModule(resolved).exports;
  };
  require.resolve = (id) => {
    if (id === "fs" || id === "process" || builtinModules[id]) {
      return id;
    }
    return resolveModule(id, currentDir);
  };
  require.cache = moduleCache;
  Object.defineProperty(require, "main", { get: () => mainModules.get(moduleCache), enumerable: true });
  return require;
}
const mainModules = new WeakMap();
function createConsoleWrapper(onConsole) {
  const emit = (method, args) => (onConsole ? onConsole(method, args) : console[method](...args));
  const wrapper = {
    log: (...args) => emit("log", args),
    error: (...args) => emit("error", args),
    warn: (...args) => emit("warn", args),
    info: (...args) => emit("info", args),
    debug: (...args) => emit("debug", args),
    trace: (...args) => emit("trace", args),
    dir: (obj) => emit("dir", [obj]),
    time: console.time.bind(console),
    timeEnd: console.timeEnd.bind(console),
    timeLog: console.timeLog.bind(console),
    assert: console.assert.bind(console),
    clear: console.clear.bind(console),
    count: console.count.bind(console),
    countReset: console.countReset.bind(console),
    group: console.group.bind(console),
    groupCollapsed: console.groupCollapsed.bind(console),
    groupEnd: console.groupEnd.bind(console),
    table: console.table.bind(console)
  };
  return wrapper;
}
class Runtime {
  vfs;
  fsShim;
  process;
  moduleCache = {};
  options;

  processedCodeCache =  new Map();
  constructor(vfs2, options2 = {}) {
    this.vfs = vfs2;
    this.process = createProcess({
      cwd: options2.cwd || "/",
      env: options2.env,
      onStdout: options2.onStdout,
      onStderr: options2.onStderr
    });
    this.fsShim = createFsShim(vfs2, () => this.process.cwd());
    this.options = options2;
    initChildProcess(vfs2);
    chokidarShim.setVFS(vfs2);
    readdirpShim.setVFS(vfs2);
    esbuildShim.setVFS(vfs2);
    if (typeof globalThis.setImmediate === "undefined") {
      globalThis.setImmediate = (fn2, ...args) => setTimeout(fn2, 0, ...args);
      globalThis.clearImmediate = (id) => clearTimeout(id);
    }
    if (!globalThis.setTimeout.__patched) {
      const origSetTimeout = globalThis.setTimeout.bind(globalThis);
      const origSetInterval = globalThis.setInterval.bind(globalThis);
      const origClearTimeout = globalThis.clearTimeout.bind(globalThis);
      const origClearInterval = globalThis.clearInterval.bind(globalThis);
      const wrapTimer = (id) => {
        if (typeof id === "object" && id !== null && typeof id.unref === "function") return id;
        const t = { _id: id, ref() {
          return t;
        }, unref() {
          return t;
        }, hasRef() {
          return true;
        }, refresh() {
          return t;
        }, [Symbol.toPrimitive]() {
          return id;
        } };
        return t;
      };
      globalThis.setTimeout = Object.assign((...args) => wrapTimer(origSetTimeout(...args)), { __patched: true });
      globalThis.setInterval = Object.assign((...args) => wrapTimer(origSetInterval(...args)), { __patched: true });
      globalThis.clearTimeout = (t) => origClearTimeout(t?._id ?? t);
      globalThis.clearInterval = (t) => origClearInterval(t?._id ?? t);
    }
    this.setupStackTracePolyfill();
    this.setupTextDecoderPolyfill();
  }

  setupTextDecoderPolyfill() {
    const OriginalTextDecoder = globalThis.TextDecoder;
    class PolyfillTextDecoder {
      encoding;
      decoder = null;
      constructor(encoding = "utf-8", options2) {
        this.encoding = encoding.toLowerCase();
        const validTextEncodings = [
          "utf-8",
          "utf8",
          "utf-16le",
          "utf-16be",
          "utf-16",
          "ascii",
          "iso-8859-1",
          "latin1",
          "windows-1252"
        ];
        if (validTextEncodings.includes(this.encoding)) {
          try {
            this.decoder = new OriginalTextDecoder(encoding, options2);
          } catch {
            this.decoder = new OriginalTextDecoder("utf-8", options2);
          }
        }
      }
      decode(input, options2) {
        if (this.decoder) {
          return this.decoder.decode(input, options2);
        }
        if (!input) return "";
        const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
        if (this.encoding === "base64") {
          return uint8ToBase64(bytes);
        }
        if (this.encoding === "base64url") {
          return uint8ToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
        }
        if (this.encoding === "hex") {
          return uint8ToHex(bytes);
        }
        return new OriginalTextDecoder("utf-8").decode(input, options2);
      }
      get fatal() {
        return this.decoder?.fatal ?? false;
      }
      get ignoreBOM() {
        return this.decoder?.ignoreBOM ?? false;
      }
    }
    globalThis.TextDecoder = PolyfillTextDecoder;
  }

  setupStackTracePolyfill() {
    if (typeof Error.captureStackTrace === "function") return;
    if (Error.stackTraceLimit === void 0) {
      Error.stackTraceLimit = 10;
    }
    function parseStack(stack) {
      if (!stack) return [];
      const frames = [];
      const lines = stack.split("\n");
      for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith("Error") || line.startsWith("TypeError")) continue;
        let fn2 = "", file = "", lineNo = 0, colNo = 0;
        const safariMatch = line.match(/^(.*)@(.*?):(\d+):(\d+)$/);
        if (safariMatch) {
          fn2 = safariMatch[1] || "";
          file = safariMatch[2];
          lineNo = parseInt(safariMatch[3], 10);
          colNo = parseInt(safariMatch[4], 10);
          frames.push({ fn: fn2, file, line: lineNo, col: colNo });
          continue;
        }
        const chromeMatch = line.match(/^at\s+(?:(.+?)\s+\()?(.*?):(\d+):(\d+)\)?$/);
        if (chromeMatch) {
          fn2 = chromeMatch[1] || "";
          file = chromeMatch[2];
          lineNo = parseInt(chromeMatch[3], 10);
          colNo = parseInt(chromeMatch[4], 10);
          frames.push({ fn: fn2, file, line: lineNo, col: colNo });
          continue;
        }
      }
      return frames;
    }
    function createCallSite(frame) {
      return {
        getFileName: () => frame.file || null,
        getLineNumber: () => frame.line || null,
        getColumnNumber: () => frame.col || null,
        getFunctionName: () => frame.fn || null,
        getMethodName: () => frame.fn || null,
        getTypeName: () => null,
        getThis: () => void 0,
        getFunction: () => void 0,
        getEvalOrigin: () => void 0,
        isNative: () => false,
        isConstructor: () => false,
        isToplevel: () => !frame.fn,
        isEval: () => false,
        toString: () => frame.fn ? `${frame.fn} (${frame.file}:${frame.line}:${frame.col})` : `${frame.file}:${frame.line}:${frame.col}`
      };
    }
    function buildCallSites(stack, constructorOpt) {
      const frames = parseStack(stack);
      let startIdx = 0;
      if (constructorOpt && constructorOpt.name) {
        for (let i = 0; i < frames.length; i++) {
          if (frames[i].fn === constructorOpt.name) {
            startIdx = i + 1;
            break;
          }
        }
      }
      return frames.slice(startIdx).map(createCallSite);
    }
    const stackSymbol =  Symbol("rawStack");
    Object.defineProperty(Error.prototype, "stack", {
      get() {
        const rawStack = this[stackSymbol];
        if (rawStack !== void 0 && typeof Error.prepareStackTrace === "function") {
          const callSites = buildCallSites(rawStack);
          try {
            return Error.prepareStackTrace(this, callSites);
          } catch {
            return rawStack;
          }
        }
        return rawStack;
      },
      set(value) {
        this[stackSymbol] = value;
      },
      configurable: true,
      enumerable: false
    });
    Error.captureStackTrace = function(target, constructorOpt) {
      const savedPrepare = Error.prepareStackTrace;
      Error.prepareStackTrace = void 0;
      const err = new Error();
      const rawStack = err.stack || "";
      Error.prepareStackTrace = savedPrepare;
      if (typeof savedPrepare === "function") {
        const callSites = buildCallSites(rawStack, constructorOpt);
        try {
          target.stack = savedPrepare(target, callSites);
        } catch (e) {
          console.warn("[almostnode] Error.prepareStackTrace threw:", e);
          target.stack = rawStack;
        }
      } else {
        target.stack = rawStack;
      }
    };
  }

  execute(code, filename = "/index.js") {
    this.vfs.writeFileSync(filename, code);
    return this.evaluate(code, filename);
  }

  evaluate(code, filename, main = false) {
    const dirname = pathShim.dirname(filename);
    const require = createRequire(
      this.vfs,
      this.fsShim,
      this.process,
      dirname,
      this.moduleCache,
      this.options,
      this.processedCodeCache
    );
    const module = {
      id: filename,
      filename,
      exports: {},
      loaded: false,
      children: [],
      paths: []
    };
    this.moduleCache[filename] = module;
    if (main) {
      mainModules.set(this.moduleCache, module);
      this.process.mainModule = module;
    }
    const consoleWrapper = createConsoleWrapper(this.options.onConsole);
    const source = code;
    code = code.replace(/^#![^\n]*/, "");
    if (!filename.endsWith(".cjs")) {
      code = transformEsmToCjs(code, filename);
    }
    try {
      const importMetaUrl = "file://" + filename;
      const dynamicImport = createDynamicImport(require);
      let compiled;
      try {
        compiled = compileModule(code, filename);
      } catch (error) {
        throw locatedSyntaxError(error, source, filename);
      }
      const { fn, async } = compiled;
      const ran = fn(
        module.exports,
        require,
        module,
        filename,
        dirname,
        this.process,
        consoleWrapper,
        { url: importMetaUrl, dirname, filename },
        dynamicImport
      ).call(module.exports);
      if (async || ran instanceof Promise) {
        return { exports: module.exports, module, done: ran.then(() => {
          module.loaded = true;
        }) };
      }
      module.loaded = true;
    } catch (error) {
      delete this.moduleCache[filename];
      throw error;
    }
    return { exports: module.exports, module };
  }

  executeSync = this.execute;

  async executeAsync(code2, filename2 = "/index.js") {
    return Promise.resolve(this.execute(code2, filename2));
  }

  runFile(filename2) {
    return this.evaluate(this.vfs.readFileSync(filename2, "utf8"), filename2, true);
  }

  check(filename2) {
    const source = this.vfs.readFileSync(filename2, "utf8");
    const code = source.replace(/^#![^\n]*/, "");
    try {
      compileModule(filename2.endsWith(".cjs") ? code : transformEsmToCjs(code, filename2), filename2);
    } catch (error) {
      throw locatedSyntaxError(error, source, filename2);
    }
  }

  runFileSync = this.runFile;

  async runFileAsync(filename2) {
    return Promise.resolve(this.runFile(filename2));
  }

  clearCache() {
    for (const key of Object.keys(this.moduleCache)) {
      delete this.moduleCache[key];
    }
  }

  getVFS() {
    return this.vfs;
  }

  getProcess() {
    return this.process;
  }

  createREPL() {
    const require2 = createRequire(
      this.vfs,
      this.fsShim,
      this.process,
      "/",
      this.moduleCache,
      this.options,
      this.processedCodeCache
    );
    const consoleWrapper2 = createConsoleWrapper(this.options.onConsole);
    const process2 = this.process;
    const buffer = bufferShim.Buffer;
    const GeneratorFunction = Object.getPrototypeOf(function* () {
    }).constructor;
    const replGen = new GeneratorFunction(
      "require",
      "console",
      "process",
      "Buffer",
      `var __code, __result;
while (true) {
  __code = yield;
  try {
    __result = eval(__code);
    yield { value: __result, error: null };
  } catch (e) {
    yield { value: undefined, error: e };
  }
}`
    )(require2, consoleWrapper2, process2, buffer);
    replGen.next();
    return {
      eval(code2) {
        const transformed = code2.replace(/^\s*(const|let)\s+/gm, "var ");
        const exprResult = replGen.next("(" + transformed + ")").value;
        if (!exprResult.error) {
          replGen.next();
          return exprResult.value;
        }
        replGen.next();
        const stmtResult = replGen.next(transformed).value;
        if (stmtResult.error) {
          replGen.next();
          throw stmtResult.error;
        }
        replGen.next();
        return stmtResult.value;
      }
    };
  }
}
const MODULE_HEADER = "(function($exports, $require, $module, $filename, $dirname, $process, $console, $importMeta, $dynamicImport) {var exports = $exports; var require = $require; var module = $module; var __filename = $filename; var __dirname = $dirname; var process = $process; var console = $console; var import_meta = $importMeta; var __dynamicImport = $dynamicImport; var global = globalThis; globalThis.process = $process; global.process = $process; return function () {";
const ASYNC_MODULE_HEADER = MODULE_HEADER.replace("return function () {", "return async () => {");
function compileModule(code, filename) {
  try {
    return { fn: eval(wrapModuleCode(code, filename)), async: false };
  } catch (error) {
    if (!(error instanceof SyntaxError) || !/await is only valid/.test(error.message)) throw error;
    return { fn: eval(wrapModuleCode(code, filename, ASYNC_MODULE_HEADER)), async: true };
  }
}
function notFound(id, fromDir) {
  const error = new Error(fromDir ? `Cannot find module '${id}' from '${fromDir}'` : `Cannot find module '${id}'`);
  error.code = "MODULE_NOT_FOUND";
  return error;
}
function unknownBuiltin(id) {
  const error = new Error(`No such built-in module: ${id}`);
  error.code = "ERR_UNKNOWN_BUILTIN_MODULE";
  return error;
}
const SCRIPT_OPTIONS = { ecmaVersion: "latest", allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, allowHashBang: true };
function syntaxLocation(source) {
  for (const sourceType of ["script", "module"]) {
    try {
      acorn.parse(source, { ...SCRIPT_OPTIONS, sourceType });
      return null;
    } catch (parseError) {
      if (sourceType === "module" || !/sourceType: module/.test(parseError.message)) return parseError.loc ?? null;
    }
  }
  return null;
}
function shownName(filename) {
  if (/\/\.thebird-eval-\d+\.js$/.test(filename)) return "[eval]";
  if (/\/\.thebird-stdin-\d+\.js$/.test(filename)) return "[stdin]";
  return filename;
}
function locatedSyntaxError(error, source, filename) {
  if (!(error instanceof SyntaxError) || error.located) return error;
  const loc = syntaxLocation(source);
  const where = loc ? `${shownName(filename)}:${loc.line}\n${source.split("\n")[loc.line - 1]}\n${" ".repeat(loc.column)}^\n` : shownName(filename);
  const located = new SyntaxError(error.message);
  located.located = true;
  located.stack = `${where}\n${located.name}: ${located.message}`;
  return located;
}
function wrapModuleCode(code, filename, header = MODULE_HEADER) {
  return `${header}${code}
};
})
//# sourceURL=${filename}`;
}
function moduleStack(stack) {
  return String(stack).replace(/^(\s+at (?:.*? \()?\/[^:()]*:1:)(\d+)(\)?)$/gm, (line, head, column, close) => Number(column) > MODULE_HEADER.length ? `${head}${Number(column) - MODULE_HEADER.length}${close}` : line);
}
function execute(code2, vfs2, options2) {
  const runtime = new Runtime(vfs2, options2);
  return runtime.execute(code2);
}

export { Runtime, builtinModules, moduleStack };
