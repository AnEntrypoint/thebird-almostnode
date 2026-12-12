import { ESBUILD_WASM_ESM_CDN, ESBUILD_WASM_BINARY_CDN } from "./config/cdn.js";
const isBrowser = typeof window !== "undefined";
async function initTransformer() {
  if (!isBrowser) {
    console.log("[transform] Skipping esbuild init (not in browser)");
    return;
  }
  if (window.__esbuild) {
    console.log("[transform] Reusing existing esbuild instance");
    return;
  }
  if (window.__esbuildInitPromise) {
    return window.__esbuildInitPromise;
  }
  window.__esbuildInitPromise = (async () => {
    try {
      console.log("[transform] Loading esbuild-wasm...");
      const mod = await import(

        ESBUILD_WASM_ESM_CDN
      );
      const esbuildMod = mod.default || mod;
      try {
        await esbuildMod.initialize({
          wasmURL: ESBUILD_WASM_BINARY_CDN
        });
        console.log("[transform] esbuild-wasm initialized");
      } catch (initError) {
        if (initError instanceof Error && initError.message.includes('Cannot call "initialize" more than once')) {
          console.log("[transform] esbuild-wasm already initialized, reusing");
        } else {
          throw initError;
        }
      }
      window.__esbuild = esbuildMod;
    } catch (error) {
      console.error("[transform] Failed to initialize esbuild:", error);
      window.__esbuildInitPromise = void 0;
      throw error;
    }
  })();
  return window.__esbuildInitPromise;
}
function isTransformerReady() {
  if (!isBrowser) return true;
  return window.__esbuild !== void 0;
}
async function transformFile(code, filename) {
  if (!isBrowser) {
    return code;
  }
  if (!window.__esbuild) {
    await initTransformer();
  }
  const esbuild = window.__esbuild;
  if (!esbuild) {
    throw new Error("esbuild not initialized");
  }
  let loader = "js";
  if (filename.endsWith(".jsx")) loader = "jsx";
  else if (filename.endsWith(".ts")) loader = "ts";
  else if (filename.endsWith(".tsx")) loader = "tsx";
  else if (filename.endsWith(".mjs")) loader = "js";
  try {
    const result = await esbuild.transform(code, {
      loader,
      format: "cjs",
      target: "esnext",
      platform: "neutral",

      define: {
        "import.meta.url": "import_meta.url",
        "import.meta.dirname": "import_meta.dirname",
        "import.meta.filename": "import_meta.filename",
        "import.meta": "import_meta"
      }
    });
    let transformed = result.code;
    transformed = transformed.replace(
      /\bimport\s*\(\s*["']node:([^"']+)["']\s*\)/g,
      'Promise.resolve(require("node:$1"))'
    );
    const nodeBuiltins = [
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
      "module"
    ];
    for (const builtin of nodeBuiltins) {
      const pattern = new RegExp(`\\bimport\\s*\\(\\s*["']${builtin}["']\\s*\\)`, "g");
      transformed = transformed.replace(pattern, `Promise.resolve(require("${builtin}"))`);
    }
    return transformed;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    if (errorMsg.includes("Top-level await")) {
      console.log(`[transform] Skipping ${filename} (has top-level await, likely CLI entry point)`);
      return code;
    }
    console.warn(`[transform] Failed to transform ${filename}:`, error);
    return code;
  }
}
function needsTransform(filename, code) {
  if (filename.endsWith(".mjs")) {
    return true;
  }
  if (filename.endsWith(".cjs")) {
    return false;
  }
  const hasImport = /\bimport\s+[\w{*'"]/m.test(code);
  const hasExport = /\bexport\s+(?:default|const|let|var|function|class|{|\*)/m.test(code);
  const hasImportMeta = /\bimport\.meta\b/.test(code);
  return hasImport || hasExport || hasImportMeta;
}
function hasDynamicNodeImports(code) {
  if (/\bimport\s*\(\s*["']node:/.test(code)) {
    return true;
  }
  if (/\bimport\s*\(\s*["'](fs|path|http|https|net|url|util|events|stream|os|crypto)["']/.test(code)) {
    return true;
  }
  return false;
}
function patchDynamicImports(code) {
  let patched = code;
  patched = patched.replace(
    /\bimport\s*\(\s*["']node:([^"']+)["']\s*\)/g,
    'Promise.resolve(require("node:$1"))'
  );
  const nodeBuiltins = [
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
    "module"
  ];
  for (const builtin of nodeBuiltins) {
    const pattern = new RegExp(`\\bimport\\s*\\(\\s*["']${builtin}["']\\s*\\)`, "g");
    patched = patched.replace(pattern, `Promise.resolve(require("${builtin}"))`);
  }
  return patched;
}
async function transformPackage(vfs, pkgPath, onProgress) {
  let transformedCount = 0;
  const jsFiles = findJsFiles(vfs, pkgPath);
  onProgress?.(`  Transforming ${jsFiles.length} files in ${pkgPath}...`);
  const BATCH_SIZE = 10;
  for (let i = 0; i < jsFiles.length; i += BATCH_SIZE) {
    const batch = jsFiles.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (filePath) => {
        try {
          const code = vfs.readFileSync(filePath, "utf8");
          if (needsTransform(filePath, code)) {
            const transformed = await transformFile(code, filePath);
            vfs.writeFileSync(filePath, transformed);
            transformedCount++;
          } else if (hasDynamicNodeImports(code)) {
            const patched = patchDynamicImports(code);
            vfs.writeFileSync(filePath, patched);
            transformedCount++;
          }
        } catch (error) {
          console.warn(`[transform] Skipping ${filePath}:`, error);
        }
      })
    );
  }
  return transformedCount;
}
function findJsFiles(vfs, dir) {
  const files = [];
  try {
    const entries = vfs.readdirSync(dir);
    for (const entry of entries) {
      const fullPath = dir + "/" + entry;
      try {
        const stat = vfs.statSync(fullPath);
        if (stat.isDirectory()) {
          if (entry !== "node_modules") {
            files.push(...findJsFiles(vfs, fullPath));
          }
        } else if (entry.endsWith(".js") || entry.endsWith(".mjs") || entry.endsWith(".jsx")) {
          files.push(fullPath);
        }
      } catch {
      }
    }
  } catch {
  }
  return files;
}
export {
  initTransformer,
  isTransformerReady,
  transformFile,
  transformPackage
};
