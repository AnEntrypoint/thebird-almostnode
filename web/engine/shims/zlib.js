import { Buffer } from "./stream.js";
import { pako, brotliWasm } from "../../vendor/engine-deps/deps.js";
let brotliModule = null;
let brotliLoadPromise = null;
async function loadBrotli() {
  if (brotliModule) return brotliModule;
  if (!brotliLoadPromise) {
    brotliLoadPromise = (async () => {
      try {
        const brotliWasmModule = await brotliWasm();
        brotliModule = await brotliWasmModule.default;
        console.log("[zlib] brotli-wasm loaded successfully");
        return brotliModule;
      } catch (error) {
        console.error("[zlib] Failed to load brotli-wasm:", error);
        return null;
      }
    })();
  }
  return brotliLoadPromise;
}
function gzip(buffer, callback) {
  try {
    const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
    const result = pako.gzip(input);
    callback(null, Buffer.from(result));
  } catch (error) {
    callback(error, Buffer.alloc(0));
  }
}
function gunzip(buffer, callback) {
  try {
    const result = pako.ungzip(buffer);
    callback(null, Buffer.from(result));
  } catch (error) {
    callback(error, Buffer.alloc(0));
  }
}
function deflate(buffer, callback) {
  try {
    const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
    const result = pako.deflate(input);
    callback(null, Buffer.from(result));
  } catch (error) {
    callback(error, Buffer.alloc(0));
  }
}
function inflate(buffer, callback) {
  try {
    const result = pako.inflate(buffer);
    callback(null, Buffer.from(result));
  } catch (error) {
    callback(error, Buffer.alloc(0));
  }
}
function deflateRaw(buffer, callback) {
  try {
    const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
    const result = pako.deflateRaw(input);
    callback(null, Buffer.from(result));
  } catch (error) {
    callback(error, Buffer.alloc(0));
  }
}
function inflateRaw(buffer, callback) {
  try {
    const result = pako.inflateRaw(buffer);
    callback(null, Buffer.from(result));
  } catch (error) {
    callback(error, Buffer.alloc(0));
  }
}
function brotliCompress(buffer, options, callback) {
  if (typeof options === "function") {
    callback = options;
  }
  loadBrotli().then((brotli) => {
    if (!brotli) {
      callback(new Error("Brotli WASM failed to load"), Buffer.alloc(0));
      return;
    }
    try {
      const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
      const result = brotli.compress(new Uint8Array(input));
      callback(null, Buffer.from(result));
    } catch (error) {
      callback(error, Buffer.alloc(0));
    }
  }).catch((error) => {
    callback(error, Buffer.alloc(0));
  });
}
function brotliDecompress(buffer, options, callback) {
  if (typeof options === "function") {
    callback = options;
  }
  loadBrotli().then((brotli) => {
    if (!brotli) {
      callback(new Error("Brotli WASM failed to load"), Buffer.alloc(0));
      return;
    }
    try {
      const result = brotli.decompress(new Uint8Array(buffer));
      callback(null, Buffer.from(result));
    } catch (error) {
      callback(error, Buffer.alloc(0));
    }
  }).catch((error) => {
    callback(error, Buffer.alloc(0));
  });
}
function brotliCompressSync(buffer, _options) {
  if (!brotliModule) {
    throw new Error("Brotli WASM not loaded. Call brotliCompress first to initialize.");
  }
  const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
  return Buffer.from(brotliModule.compress(new Uint8Array(input)));
}
function brotliDecompressSync(buffer, _options) {
  if (!brotliModule) {
    throw new Error("Brotli WASM not loaded. Call brotliDecompress first to initialize.");
  }
  return Buffer.from(brotliModule.decompress(new Uint8Array(buffer)));
}
function gzipSync(buffer) {
  const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
  return Buffer.from(pako.gzip(input));
}
function gunzipSync(buffer) {
  return Buffer.from(pako.ungzip(buffer));
}
function deflateSync(buffer) {
  const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
  return Buffer.from(pako.deflate(input));
}
function inflateSync(buffer) {
  return Buffer.from(pako.inflate(buffer));
}
function deflateRawSync(buffer) {
  const input = typeof buffer === "string" ? Buffer.from(buffer) : buffer;
  return Buffer.from(pako.deflateRaw(input));
}
function inflateRawSync(buffer) {
  return Buffer.from(pako.inflateRaw(buffer));
}
const constants = {
  Z_NO_FLUSH: 0,
  Z_PARTIAL_FLUSH: 1,
  Z_SYNC_FLUSH: 2,
  Z_FULL_FLUSH: 3,
  Z_FINISH: 4,
  Z_BLOCK: 5,
  Z_OK: 0,
  Z_STREAM_END: 1,
  Z_NEED_DICT: 2,
  Z_ERRNO: -1,
  Z_STREAM_ERROR: -2,
  Z_DATA_ERROR: -3,
  Z_MEM_ERROR: -4,
  Z_BUF_ERROR: -5,
  Z_VERSION_ERROR: -6,
  Z_NO_COMPRESSION: 0,
  Z_BEST_SPEED: 1,
  Z_BEST_COMPRESSION: 9,
  Z_DEFAULT_COMPRESSION: -1,
  Z_FILTERED: 1,
  Z_HUFFMAN_ONLY: 2,
  Z_RLE: 3,
  Z_FIXED: 4,
  Z_DEFAULT_STRATEGY: 0,
  ZLIB_VERNUM: 4784,
  Z_MIN_WINDOWBITS: 8,
  Z_MAX_WINDOWBITS: 15,
  Z_DEFAULT_WINDOWBITS: 15,
  Z_MIN_CHUNK: 64,
  Z_MAX_CHUNK: Infinity,
  Z_DEFAULT_CHUNK: 16384,
  Z_MIN_MEMLEVEL: 1,
  Z_MAX_MEMLEVEL: 9,
  Z_DEFAULT_MEMLEVEL: 8,
  Z_MIN_LEVEL: -1,
  Z_MAX_LEVEL: 9,
  Z_DEFAULT_LEVEL: -1,

  BROTLI_DECODE: 0,
  BROTLI_ENCODE: 1,
  BROTLI_OPERATION_PROCESS: 0,
  BROTLI_OPERATION_FLUSH: 1,
  BROTLI_OPERATION_FINISH: 2,
  BROTLI_OPERATION_EMIT_METADATA: 3,
  BROTLI_PARAM_MODE: 0,
  BROTLI_MODE_GENERIC: 0,
  BROTLI_MODE_TEXT: 1,
  BROTLI_MODE_FONT: 2,
  BROTLI_PARAM_QUALITY: 1,
  BROTLI_MIN_QUALITY: 0,
  BROTLI_MAX_QUALITY: 11,
  BROTLI_DEFAULT_QUALITY: 11,
  BROTLI_PARAM_LGWIN: 2,
  BROTLI_MIN_WINDOW_BITS: 10,
  BROTLI_MAX_WINDOW_BITS: 24,
  BROTLI_DEFAULT_WINDOW: 22,
  BROTLI_PARAM_LGBLOCK: 3,
  BROTLI_MIN_INPUT_BLOCK_BITS: 16,
  BROTLI_MAX_INPUT_BLOCK_BITS: 24
};
var stdin_default = {
  gzip,
  gunzip,
  deflate,
  inflate,
  deflateRaw,
  inflateRaw,
  gzipSync,
  gunzipSync,
  deflateSync,
  inflateSync,
  deflateRawSync,
  inflateRawSync,
  brotliCompress,
  brotliDecompress,
  brotliCompressSync,
  brotliDecompressSync,
  constants
};
export {
  brotliCompress,
  brotliCompressSync,
  brotliDecompress,
  brotliDecompressSync,
  constants,
  stdin_default as default,
  deflate,
  deflateRaw,
  deflateRawSync,
  deflateSync,
  gunzip,
  gunzipSync,
  gzip,
  gzipSync,
  inflate,
  inflateRaw,
  inflateRawSync,
  inflateSync
};
