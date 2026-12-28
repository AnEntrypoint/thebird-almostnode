function createRequire(filename) {
  return function require2(id) {
    throw new Error(`Cannot find module '${id}' from '${filename}'`);
  };
}
const builtinModules = [
  "assert",
  "buffer",
  "child_process",
  "cluster",
  "console",
  "constants",
  "crypto",
  "dgram",
  "dns",
  "domain",
  "events",
  "fs",
  "http",
  "https",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "punycode",
  "querystring",
  "readline",
  "repl",
  "stream",
  "string_decoder",
  "sys",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib"
];
function isBuiltin(moduleName) {
  const name = moduleName.startsWith("node:") ? moduleName.slice(5) : moduleName;
  return builtinModules.includes(name);
}
const _cache = {};
const _extensions = {
  ".js": () => {
  },
  ".json": () => {
  },
  ".node": () => {
  }
};
const _pathCache = {};
function syncBuiltinESMExports() {
}
const Module = {
  createRequire,
  builtinModules,
  isBuiltin,
  _cache,
  _extensions,
  _pathCache,
  syncBuiltinESMExports
};
var stdin_default = Module;
export {
  Module,
  _cache,
  _extensions,
  _pathCache,
  builtinModules,
  createRequire,
  stdin_default as default,
  isBuiltin,
  syncBuiltinESMExports
};
