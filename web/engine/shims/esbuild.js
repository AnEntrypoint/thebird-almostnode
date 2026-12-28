import { ESBUILD_WASM_BINARY_CDN, ESBUILD_WASM_BROWSER_CDN } from "../config/cdn.js";
const NODE_BUILTINS =  new Set([
  "assert",
  "buffer",
  "child_process",
  "cluster",
  "crypto",
  "dgram",
  "dns",
  "events",
  "fs",
  "http",
  "http2",
  "https",
  "net",
  "os",
  "path",
  "perf_hooks",
  "querystring",
  "readline",
  "stream",
  "string_decoder",
  "timers",
  "tls",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib",
  "async_hooks",
  "inspector",
  "module",
  "process",
  "console",
  "constants",
  "domain",
  "punycode",
  "sys",
  "tty"
]);
const EXPORT_CONDITION_PRIORITY = ["module", "import", "require", "default"];
function resolveExportConditions(entry) {
  if (typeof entry === "string") {
    return entry;
  }
  if (typeof entry === "object" && entry !== null) {
    for (const condition of EXPORT_CONDITION_PRIORITY) {
      const conditionValue = entry[condition];
      if (conditionValue !== void 0) {
        const result = resolveExportConditions(conditionValue);
        if (result) {
          return result;
        }
      }
    }
  }
  return void 0;
}
function resolveNodeModuleImport(vfs, importPath, extensions) {
  const pathParts = importPath.split("/");
  const isScoped = pathParts[0].startsWith("@");
  const moduleName = isScoped ? pathParts.slice(0, 2).join("/") : pathParts[0];
  const subPath = isScoped ? pathParts.slice(2).join("/") : pathParts.slice(1).join("/");
  let nodeModulesBase = "/node_modules/" + moduleName;
  if (!vfs.existsSync(nodeModulesBase)) {
    nodeModulesBase = "/project/node_modules/" + moduleName;
    if (!vfs.existsSync(nodeModulesBase)) {
      return null;
    }
  }
  const packageJsonPath = nodeModulesBase + "/package.json";
  if (!vfs.existsSync(packageJsonPath)) {
    return null;
  }
  try {
    const packageJsonContent = vfs.readFileSync(packageJsonPath, "utf8");
    const packageJson = JSON.parse(packageJsonContent);
    let resolvedPath = null;
    if (subPath) {
      resolvedPath = resolveSubpathImport(
        vfs,
        packageJson,
        nodeModulesBase,
        subPath,
        extensions
      );
    } else {
      resolvedPath = resolveMainImport(
        vfs,
        packageJson,
        nodeModulesBase,
        extensions
      );
    }
    if (resolvedPath) {
      return { path: resolvedPath, pluginData: { fromVFS: true } };
    }
  } catch {
  }
  return null;
}
function resolveSubpathImport(vfs, packageJson, nodeModulesBase, subPath, extensions) {
  if (packageJson.exports && typeof packageJson.exports === "object") {
    const exportKey = "./" + subPath;
    const exportsMap = packageJson.exports;
    const exportEntry = exportsMap[exportKey];
    if (exportEntry) {
      const exportPath = resolveExportConditions(exportEntry);
      if (exportPath) {
        const resolvedPath = nodeModulesBase + "/" + exportPath.replace(/^\.\//, "");
        const foundPath = findVFSFile(vfs, resolvedPath, ["", ".js", ".ts", ".mjs"]);
        if (foundPath) {
          return foundPath;
        }
      }
    }
  }
  const directPath = nodeModulesBase + "/" + subPath;
  return findVFSFile(vfs, directPath, extensions);
}
function resolveMainImport(vfs, packageJson, nodeModulesBase, extensions) {
  if (packageJson.exports) {
    const mainExport = typeof packageJson.exports === "object" && !Array.isArray(packageJson.exports) ? packageJson.exports["."] || packageJson.exports : packageJson.exports;
    const exportPath = resolveExportConditions(mainExport);
    if (exportPath) {
      const resolvedPath2 = nodeModulesBase + "/" + exportPath.replace(/^\.\//, "");
      const foundPath = findVFSFile(vfs, resolvedPath2, ["", ".js", ".ts", ".mjs"]);
      if (foundPath) {
        return foundPath;
      }
    }
  }
  const mainField = packageJson.module || packageJson.main || "index.js";
  const resolvedPath = nodeModulesBase + "/" + mainField.replace(/^\.\//, "");
  return findVFSFile(vfs, resolvedPath, extensions);
}
let esbuildInstance = null;
let initPromise = null;
let wasmURL = ESBUILD_WASM_BINARY_CDN;
let globalVFS = null;
function setVFS(vfs) {
  globalVFS = vfs;
}
function setWasmURL(url) {
  wasmURL = url;
}
async function initialize(options) {
  if (esbuildInstance) {
    return;
  }
  if (typeof window !== "undefined" && window.__esbuild) {
    esbuildInstance = window.__esbuild;
    return;
  }
  if (typeof window !== "undefined" && window.__esbuildInitPromise) {
    await window.__esbuildInitPromise;
    if (window.__esbuild) {
      esbuildInstance = window.__esbuild;
      return;
    }
  }
  if (initPromise) {
    return initPromise;
  }
  initPromise = (async () => {
    try {
      const esbuild = await import(

        ESBUILD_WASM_BROWSER_CDN
      );
      await esbuild.initialize({
        wasmURL: options?.wasmURL || wasmURL
      });
      esbuildInstance = esbuild;
    } catch (error) {
      initPromise = null;
      throw new Error(`Failed to initialize esbuild-wasm: ${error}`);
    }
  })();
  return initPromise;
}
function isInitialized() {
  return esbuildInstance !== null;
}
async function transform(code, options) {
  if (!esbuildInstance) {
    await initialize();
  }
  if (!esbuildInstance) {
    throw new Error("esbuild not initialized");
  }
  return esbuildInstance.transform(code, options);
}
function transformSync(code, options) {
  if (!esbuildInstance) {
    throw new Error("esbuild not initialized. Call initialize() first.");
  }
  throw new Error("transformSync is not available in browser. Use transform() instead.");
}
async function transformToCommonJS(code, options) {
  const result = await transform(code, {
    loader: options?.loader || "js",
    format: "cjs",
    target: "es2020"
  });
  return result.code;
}
function remapVFSPath(path) {
  return path;
}
function findVFSFile(vfs, originalPath, extensions) {
  for (const ext of extensions) {
    const pathWithExt = originalPath + ext;
    if (vfs.existsSync(pathWithExt)) {
      try {
        if (!vfs.statSync(pathWithExt).isDirectory()) {
          return pathWithExt;
        }
      } catch {
        return pathWithExt;
      }
    }
    const remapped = remapVFSPath(pathWithExt);
    if (remapped !== pathWithExt && vfs.existsSync(remapped)) {
      try {
        if (!vfs.statSync(remapped).isDirectory()) {
          return pathWithExt;
        }
      } catch {
        return pathWithExt;
      }
    }
  }
  return null;
}
function createVFSPlugin(externals) {
  if (!globalVFS) {
    return null;
  }
  const vfs = globalVFS;
  return {
    name: "vfs-loader",
    setup(build2) {
      const b = build2;
      function vfsResolved(foundPath) {
        if (foundPath.endsWith(".mjs") || foundPath.endsWith(".cjs")) {
          const jsPath = foundPath.slice(0, -4) + ".js";
          return { path: jsPath, pluginData: { fromVFS: true, realPath: foundPath } };
        }
        return { path: foundPath, pluginData: { fromVFS: true } };
      }
      b.onResolve({ filter: /.*/ }, (args) => {
        const { path: importPath, importer } = args;
        if (importPath.startsWith("node_modules/")) {
          return { external: true };
        }
        const extensions = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"];
        if (importPath.startsWith("/")) {
          const foundPath = findVFSFile(vfs, importPath, extensions);
          if (foundPath) {
            return vfsResolved(foundPath);
          }
          return { external: true };
        }
        if (importPath.startsWith(".")) {
          let resolved = importPath;
          if (importer) {
            const importerDir = importer.substring(0, importer.lastIndexOf("/"));
            resolved = importerDir + "/" + importPath;
          }
          const parts = resolved.split("/").filter(Boolean);
          const normalized = [];
          for (const part of parts) {
            if (part === "..") {
              normalized.pop();
            } else if (part !== ".") {
              normalized.push(part);
            }
          }
          resolved = "/" + normalized.join("/");
          const foundPath = findVFSFile(vfs, resolved, extensions);
          if (foundPath) {
            return vfsResolved(foundPath);
          }
          for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
            const indexPath = resolved + "/index" + ext;
            const foundIndex = findVFSFile(vfs, indexPath, [""]);
            if (foundIndex) {
              return vfsResolved(foundIndex);
            }
          }
        }
        if (externals && externals.some((ext) => importPath === ext || importPath.startsWith(ext + "/"))) {
          return { external: true };
        }
        const resolution = resolveNodeModuleImport(vfs, importPath, extensions);
        if (resolution) {
          if (resolution.path && (resolution.path.endsWith(".mjs") || resolution.path.endsWith(".cjs"))) {
            const jsPath = resolution.path.slice(0, -4) + ".js";
            return { path: jsPath, pluginData: { ...resolution.pluginData, realPath: resolution.path } };
          }
          return resolution;
        }
        const bareModule = importPath.replace(/^node:/, "");
        if (NODE_BUILTINS.has(bareModule)) {
          return { path: `/__node_stub__/${bareModule}`, namespace: "node-stub" };
        }
        return { external: true };
      });
      b.onLoad({ filter: /.*/, namespace: "node-stub" }, () => {
        return { contents: "module.exports = {};", loader: "js" };
      });
      b.onLoad({ filter: /^\/.*/ }, (args) => {
        if (!args.pluginData?.fromVFS) {
          return null;
        }
        try {
          const vfsPath = args.pluginData.realPath || args.path;
          let contents;
          const remappedPath = remapVFSPath(vfsPath);
          if (vfs.existsSync(vfsPath)) {
            contents = vfs.readFileSync(vfsPath, "utf8");
          } else if (remappedPath !== vfsPath && vfs.existsSync(remappedPath)) {
            contents = vfs.readFileSync(remappedPath, "utf8");
          } else {
            throw new Error(`File not found: ${vfsPath} (tried ${remappedPath})`);
          }
          const ext = args.path.substring(args.path.lastIndexOf("."));
          let loader = "ts";
          if (ext === ".tsx") loader = "tsx";
          else if (ext === ".js" || ext === ".mjs" || ext === ".cjs") loader = "js";
          else if (ext === ".jsx") loader = "jsx";
          else if (ext === ".json") loader = "json";
          return { contents, loader };
        } catch (err) {
          return { errors: [{ text: `Failed to load ${args.path}: ${err}` }] };
        }
      });
    }
  };
}
async function build(options) {
  if (!esbuildInstance) {
    await initialize();
  }
  if (!esbuildInstance) {
    throw new Error("esbuild not initialized");
  }
  const vfsPlugin = createVFSPlugin(options.external);
  const plugins = [...options.plugins || []];
  if (vfsPlugin) {
    plugins.unshift(vfsPlugin);
  }
  let entryPoints = options.entryPoints;
  if (entryPoints && globalVFS) {
    const absWorkingDir = options.absWorkingDir || (typeof globalThis !== "undefined" && globalThis.process && typeof globalThis.process.cwd === "function" ? globalThis.process.cwd() : "/");
    entryPoints = entryPoints.map((ep) => {
      if (ep.includes("vfs:")) {
        const vfsIndex = ep.indexOf("vfs:");
        ep = ep.substring(vfsIndex + 4);
      }
      if (ep.startsWith("/")) {
        return ep;
      }
      if (ep.startsWith("./")) {
        const base = absWorkingDir.endsWith("/") ? absWorkingDir.slice(0, -1) : absWorkingDir;
        const relative = ep.slice(2);
        const resolved = base + "/" + relative;
        return resolved;
      }
      if (ep.startsWith("../")) {
        const base = absWorkingDir.endsWith("/") ? absWorkingDir.slice(0, -1) : absWorkingDir;
        const parts = base.split("/").filter(Boolean);
        parts.pop();
        const relative = ep.slice(3);
        const resolved = "/" + parts.join("/") + "/" + relative;
        return resolved;
      }
      return ep;
    });
  }
  const resolvedAbsWorkingDir = options.absWorkingDir || (typeof globalThis !== "undefined" && globalThis.process && typeof globalThis.process.cwd === "function" ? globalThis.process.cwd() : "/");
  const result = await esbuildInstance.build({
    ...options,
    entryPoints,
    plugins,
    write: false,
    absWorkingDir: resolvedAbsWorkingDir
  });
  if (result.outputFiles) {
    for (const file of result.outputFiles) {
      if (file.path.includes("vfs:")) {
        file.path = file.path.replace(/vfs:/g, "");
      }
    }
  }
  if (result.metafile) {
    const meta = result.metafile;
    for (const key of ["inputs", "outputs"]) {
      const obj = meta[key];
      if (obj) {
        for (const k of Object.keys(obj)) {
          if (k.includes("vfs:")) {
            obj[k.replace(/vfs:/g, "")] = obj[k];
            delete obj[k];
          }
        }
      }
    }
  }
  return result;
}
function buildSync(_options) {
  throw new Error("buildSync is not available in browser. Use build() instead.");
}
function version() {
  return "0.20.0";
}
async function context(_options) {
  throw new Error("esbuild context API is not supported in browser");
}
var stdin_default = {
  initialize,
  isInitialized,
  transform,
  transformSync,
  transformToCommonJS,
  build,
  buildSync,
  context,
  version,
  setWasmURL,
  setVFS
};
export {
  build,
  buildSync,
  context,
  stdin_default as default,
  initialize,
  isInitialized,
  setVFS,
  setWasmURL,
  transform,
  transformSync,
  transformToCommonJS,
  version
};
