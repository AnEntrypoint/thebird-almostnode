import { createNodeError } from "../virtual-fs.js";
import { uint8ToBase64, uint8ToHex } from "../utils/binary-encoding.js";
const _decoder = new TextDecoder();
const _encoder = new TextEncoder();
class Dirent {
  name;
  _isDirectory;
  _isFile;
  constructor(name, isDirectory, isFile) {
    this.name = name;
    this._isDirectory = isDirectory;
    this._isFile = isFile;
  }
  isDirectory() {
    return this._isDirectory;
  }
  isFile() {
    return this._isFile;
  }
  isBlockDevice() {
    return false;
  }
  isCharacterDevice() {
    return false;
  }
  isFIFO() {
    return false;
  }
  isSocket() {
    return false;
  }
  isSymbolicLink() {
    return false;
  }
}
function createBuffer(data) {
  if (globalThis.Buffer?.from && data instanceof Uint8Array) return globalThis.Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const buffer = data;
  Object.defineProperty(buffer, "toString", {
    value: function(encoding) {
      if (encoding === "utf8" || encoding === "utf-8" || !encoding) {
        return _decoder.decode(this);
      }
      if (encoding === "base64") {
        return uint8ToBase64(this);
      }
      if (encoding === "hex") {
        return uint8ToHex(this);
      }
      throw new Error(`Unsupported encoding: ${encoding}`);
    },
    writable: true,
    configurable: true
  });
  return buffer;
}
function toPath(pathLike, getCwd) {
  let path;
  if (typeof pathLike === "string") {
    path = pathLike;
  } else if (pathLike instanceof URL) {
    if (pathLike.protocol === "file:") {
      path = decodeURIComponent(pathLike.pathname);
    } else {
      throw new Error(`Unsupported URL protocol: ${pathLike.protocol}`);
    }
  } else if (Buffer.isBuffer(pathLike)) {
    path = pathLike.toString("utf8");
  } else if (pathLike && typeof pathLike === "object" && "toString" in pathLike) {
    path = String(pathLike);
  } else {
    throw new TypeError(`Path must be a string, URL, or Buffer. Received: ${typeof pathLike}`);
  }
  if (!path.startsWith("/") && getCwd) {
    const cwd = getCwd();
    path = cwd.endsWith("/") ? cwd + path : cwd + "/" + path;
  }
  return path;
}
const fdMap =  new Map();
let nextFd = 3;
const callTracker = {
  statSync:  new Map(),
  readdirSync:  new Map(),
  lastReset: Date.now()
};
function trackCall(method, path) {
  const now = Date.now();
  if (now - callTracker.lastReset > 500) {
    callTracker.statSync.clear();
    callTracker.readdirSync.clear();
    callTracker.lastReset = now;
  }
  const map = callTracker[method];
  const count = (map.get(path) || 0) + 1;
  map.set(path, count);
  if (count === 10 && path.includes("_generated")) {
    console.warn(`[fs] ${method} called ${count}x on ${path}`);
    const err = new Error();
    console.log(`[fs] Stack at ${count} calls:`, err.stack?.split("\n").slice(1, 10).join("\n"));
  }
  if (count === 50) {
    console.warn(`[fs] Potential infinite loop: ${method} called ${count}+ times on ${path}`);
  }
}
function createFsShim(vfs, getCwd) {
  const resolvePath = (pathLike) => toPath(pathLike, getCwd);
  const constants = {
    F_OK: 0,
    R_OK: 4,
    W_OK: 2,
    X_OK: 1
  };
  const promises = {
    readFile(pathLike, encodingOrOptions) {
      return new Promise((resolve, reject) => {
        try {
          const path = resolvePath(pathLike);
          let encoding;
          if (typeof encodingOrOptions === "string") {
            encoding = encodingOrOptions;
          } else if (encodingOrOptions?.encoding) {
            encoding = encodingOrOptions.encoding;
          }
          if (encoding === "utf8" || encoding === "utf-8") {
            resolve(vfs.readFileSync(path, "utf8"));
          } else {
            resolve(createBuffer(vfs.readFileSync(path)));
          }
        } catch (err) {
          reject(err);
        }
      });
    },
    writeFile(pathLike, data) {
      return new Promise((resolve, reject) => {
        try {
          vfs.writeFileSync(resolvePath(pathLike), data);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    },
    stat(pathLike) {
      return new Promise((resolve, reject) => {
        try {
          const path = typeof pathLike === "string" ? pathLike : resolvePath(pathLike);
          resolve(vfs.statSync(path));
        } catch (err) {
          reject(err);
        }
      });
    },
    lstat(pathLike) {
      return promises.stat(resolvePath(pathLike));
    },
    readdir(pathLike, options) {
      return new Promise((resolve, reject) => {
        try {
          const path = resolvePath(pathLike);
          const entries = vfs.readdirSync(path);
          const opts = typeof options === "string" ? {} : options;
          if (opts?.withFileTypes) {
            const dirents = entries.map((name) => {
              const entryPath = path.endsWith("/") ? path + name : path + "/" + name;
              let isDir = false;
              let isFile = false;
              try {
                const stat = vfs.statSync(entryPath);
                isDir = stat.isDirectory();
                isFile = stat.isFile();
              } catch {
                isFile = true;
              }
              return new Dirent(name, isDir, isFile);
            });
            resolve(dirents);
          } else {
            resolve(entries);
          }
        } catch (err) {
          reject(err);
        }
      });
    },
    mkdir(pathLike, options) {
      return new Promise((resolve, reject) => {
        try {
          vfs.mkdirSync(resolvePath(pathLike), options);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    },
    unlink(pathLike) {
      return new Promise((resolve, reject) => {
        try {
          vfs.unlinkSync(resolvePath(pathLike));
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    },
    rmdir(path) {
      return new Promise((resolve, reject) => {
        try {
          vfs.rmdirSync(path);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    },
    rename(oldPath, newPath) {
      return new Promise((resolve, reject) => {
        try {
          vfs.renameSync(oldPath, newPath);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    },
    access(path, mode) {
      return new Promise((resolve, reject) => {
        try {
          vfs.accessSync(path, mode);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    },
    realpath(path) {
      return new Promise((resolve, reject) => {
        try {
          resolve(vfs.realpathSync(path));
        } catch (err) {
          reject(err);
        }
      });
    },
    copyFile(src, dest) {
      return new Promise((resolve, reject) => {
        try {
          vfs.copyFileSync(src, dest);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    }
  };
  return {
    readFileSync(pathLike, encodingOrOptions) {
      const path = resolvePath(pathLike);
      let encoding;
      if (typeof encodingOrOptions === "string") {
        encoding = encodingOrOptions;
      } else if (encodingOrOptions?.encoding) {
        encoding = encodingOrOptions.encoding;
      }
      if (encoding === "utf8" || encoding === "utf-8") {
        return vfs.readFileSync(path, "utf8");
      }
      const data = vfs.readFileSync(path);
      return createBuffer(data);
    },
    writeFileSync(pathLike, data) {
      if (typeof pathLike === "number") {
        const fd = pathLike;
        const entry = fdMap.get(fd);
        if (!entry) {
          const err = new Error(`EBADF: bad file descriptor, write`);
          err.code = "EBADF";
          err.errno = -9;
          throw err;
        }
        const bytes = typeof data === "string" ? _encoder.encode(data) : data;
        entry.content = new Uint8Array(bytes);
        entry.position = bytes.length;
        return;
      }
      const path = resolvePath(pathLike);
      vfs.writeFileSync(path, data);
    },
    existsSync(pathLike) {
      return vfs.existsSync(resolvePath(pathLike));
    },
    mkdirSync(pathLike, options) {
      const path = resolvePath(pathLike);
      vfs.mkdirSync(path, options);
    },
    readdirSync(pathLike, options) {
      const path = resolvePath(pathLike);
      trackCall("readdirSync", path);
      const entries = vfs.readdirSync(path);
      const opts = typeof options === "string" ? { encoding: options } : options;
      if (opts?.withFileTypes) {
        const dirents = entries.map((name) => {
          const entryPath = path.endsWith("/") ? path + name : path + "/" + name;
          let isDir = false;
          let isFile = false;
          try {
            const stat = vfs.statSync(entryPath);
            isDir = stat.isDirectory();
            isFile = stat.isFile();
          } catch {
            isFile = true;
          }
          return new Dirent(name, isDir, isFile);
        });
        if (path.includes("_generated")) {
          console.log(`[fs] readdirSync(${path}, withFileTypes) -> [${dirents.map((d) => d.name).join(", ")}]`);
        }
        return dirents;
      }
      if (path.includes("_generated")) {
        console.log(`[fs] readdirSync(${path}) -> [${entries.join(", ")}]`);
      }
      return entries;
    },
    statSync(pathLike) {
      const origPath = typeof pathLike === "string" ? pathLike : String(pathLike);
      const path = resolvePath(pathLike);
      trackCall("statSync", path);
      const result = vfs.statSync(path);
      if (path.includes("_generated")) {
        const wasRemapped = origPath !== path;
        console.log(`[fs] statSync(${origPath}${wasRemapped ? " -> " + path : ""}) -> isDir: ${result.isDirectory()}`);
      }
      return result;
    },
    lstatSync(pathLike) {
      return vfs.lstatSync(resolvePath(pathLike));
    },
    fstatSync(fd) {
      const entry = fdMap.get(fd);
      if (!entry) {
        const err = new Error(`EBADF: bad file descriptor, fstat`);
        err.code = "EBADF";
        err.errno = -9;
        throw err;
      }
      return vfs.statSync(entry.path);
    },
    openSync(pathLike, flags, _mode) {
      const path = resolvePath(pathLike);
      const flagStr = typeof flags === "number" ? "r" : flags;
      const exists = vfs.existsSync(path);
      const isWriteMode = flagStr.includes("w") || flagStr.includes("a");
      const isReadMode = flagStr.includes("r") && !flagStr.includes("+");
      if (!exists && isReadMode) {
        const err = new Error(`ENOENT: no such file or directory, open '${path}'`);
        err.code = "ENOENT";
        err.errno = -2;
        err.path = path;
        throw err;
      }
      let content;
      if (exists && !flagStr.includes("w")) {
        content = vfs.readFileSync(path);
      } else {
        content = new Uint8Array(0);
        if (isWriteMode) {
          const parentPath = path.substring(0, path.lastIndexOf("/")) || "/";
          if (!vfs.existsSync(parentPath)) {
            vfs.mkdirSync(parentPath, { recursive: true });
          }
        }
      }
      const fd = nextFd++;
      fdMap.set(fd, {
        path,
        position: flagStr.includes("a") ? content.length : 0,
        flags: flagStr,
        content: new Uint8Array(content)
      });
      return fd;
    },
    closeSync(fd) {
      const entry = fdMap.get(fd);
      if (!entry) {
        return;
      }
      if (entry.flags.includes("w") || entry.flags.includes("a") || entry.flags.includes("+")) {
        vfs.writeFileSync(entry.path, entry.content);
      }
      fdMap.delete(fd);
    },
    readSync(fd, buffer, offset, length, position) {
      const entry = fdMap.get(fd);
      if (!entry) {
        const err = new Error(`EBADF: bad file descriptor, read`);
        err.code = "EBADF";
        err.errno = -9;
        throw err;
      }
      const readPos = position !== null ? position : entry.position;
      const bytesToRead = Math.min(length, entry.content.length - readPos);
      if (bytesToRead <= 0) {
        return 0;
      }
      for (let i = 0; i < bytesToRead; i++) {
        buffer[offset + i] = entry.content[readPos + i];
      }
      if (position === null) {
        entry.position += bytesToRead;
      }
      return bytesToRead;
    },
    writeSync(fd, buffer, offset, length, position) {
      const entry = fdMap.get(fd);
      if (!entry) {
        const err = new Error(`EBADF: bad file descriptor, write`);
        err.code = "EBADF";
        err.errno = -9;
        throw err;
      }
      let data;
      if (typeof buffer === "string") {
        data = _encoder.encode(buffer);
        offset = 0;
        length = data.length;
      } else {
        data = buffer;
        offset = offset ?? 0;
        length = length ?? data.length - offset;
      }
      const writePos = position !== null && position !== void 0 ? position : entry.position;
      const endPos = writePos + length;
      if (endPos > entry.content.length) {
        const newContent = new Uint8Array(endPos);
        newContent.set(entry.content);
        entry.content = newContent;
      }
      for (let i = 0; i < length; i++) {
        entry.content[writePos + i] = data[offset + i];
      }
      if (position === null || position === void 0) {
        entry.position = endPos;
      }
      return length;
    },
    ftruncateSync(fd, len = 0) {
      const entry = fdMap.get(fd);
      if (!entry) {
        const err = new Error(`EBADF: bad file descriptor, ftruncate`);
        err.code = "EBADF";
        err.errno = -9;
        throw err;
      }
      if (len < entry.content.length) {
        entry.content = entry.content.slice(0, len);
      } else if (len > entry.content.length) {
        const newContent = new Uint8Array(len);
        newContent.set(entry.content);
        entry.content = newContent;
      }
    },
    fsyncSync(_fd) {
    },
    fdatasyncSync(_fd) {
    },
    mkdtempSync(prefix) {
      const suffix = Math.random().toString(36).slice(2, 8);
      const tempDir = `${prefix}${suffix}`;
      const resolvedPath = resolvePath(tempDir);
      vfs.mkdirSync(resolvedPath, { recursive: true });
      return resolvedPath;
    },
    rmSync: function rmSync(pathLike, options) {
      const path = resolvePath(pathLike);
      let stats = null;
      try {
        stats = typeof vfs.lstatSync === "function" ? vfs.lstatSync(path) : vfs.statSync(path);
      } catch {
        stats = null;
      }
      if (!stats) {
        if (options?.force) return;
        throw createNodeError("ENOENT", "rm", path);
      }
      if (stats.isSymbolicLink?.()) {
        vfs.unlinkSync(path);
      } else if (stats.isDirectory()) {
        if (options?.recursive) {
          const entries = vfs.readdirSync(path);
          for (const entry of entries) {
            const entryPath = path.endsWith("/") ? path + entry : path + "/" + entry;
            rmSync(entryPath, options);
          }
          vfs.rmdirSync(path);
        } else {
          throw createNodeError("EISDIR", "rm", path);
        }
      } else {
        vfs.unlinkSync(path);
      }
    },
    unlinkSync(pathLike) {
      const path = resolvePath(pathLike);
      if (path.includes("_generated")) {
        console.log(`[fs] unlinkSync(${path})`);
      }
      vfs.unlinkSync(path);
    },
    rmdirSync(pathLike) {
      vfs.rmdirSync(resolvePath(pathLike));
    },
    renameSync(oldPathLike, newPathLike) {
      vfs.renameSync(resolvePath(oldPathLike), resolvePath(newPathLike));
    },
    realpathSync: Object.assign(
      function realpathSync(pathLike) {
        return vfs.realpathSync(resolvePath(pathLike));
      },
      {
        native(pathLike) {
          return vfs.realpathSync(resolvePath(pathLike));
        }
      }
    ),
    accessSync(pathLike, _mode) {
      vfs.accessSync(resolvePath(pathLike));
    },
    copyFileSync(srcLike, destLike) {
      const src = resolvePath(srcLike);
      const dest = resolvePath(destLike);
      const data = vfs.readFileSync(src);
      vfs.writeFileSync(dest, data);
    },
    watch(pathLike, optionsOrListener, listener) {
      return vfs.watch(resolvePath(pathLike), optionsOrListener, listener);
    },
    readFile(pathLike, optionsOrCallback, callback) {
      const path = resolvePath(pathLike);
      const done = typeof optionsOrCallback === "function" ? optionsOrCallback : callback;
      const encoding = typeof optionsOrCallback === "string" ? optionsOrCallback : typeof optionsOrCallback === "object" && optionsOrCallback ? optionsOrCallback.encoding : void 0;
      vfs.readFile(path, encoding ? { encoding } : {}, (error, data) => done?.(error, error ? void 0 : typeof data === "string" ? data : createBuffer(data)));
    },
    stat(pathLike, callback) {
      vfs.stat(resolvePath(pathLike), callback);
    },
    lstat(pathLike, callback) {
      vfs.lstat(resolvePath(pathLike), callback);
    },
    readdir(pathLike, optionsOrCallback, callback) {
      const cb = typeof optionsOrCallback === "function" ? optionsOrCallback : callback;
      const opts = typeof optionsOrCallback === "function" ? void 0 : optionsOrCallback;
      const path = resolvePath(pathLike);
      try {
        const entries = vfs.readdirSync(path);
        if (opts?.withFileTypes) {
          const dirents = entries.map((name) => {
            const entryPath = path.endsWith("/") ? path + name : path + "/" + name;
            let isDir = false;
            let isFile = false;
            try {
              const stat = vfs.statSync(entryPath);
              isDir = stat.isDirectory();
              isFile = stat.isFile();
            } catch {
              isFile = true;
            }
            return new Dirent(name, isDir, isFile);
          });
          cb?.(null, dirents);
        } else {
          cb?.(null, entries);
        }
      } catch (err) {
        cb?.(err);
      }
    },
    realpath(pathLike, callback) {
      vfs.realpath(resolvePath(pathLike), callback);
    },
    access(pathLike, modeOrCallback, callback) {
      vfs.access(resolvePath(pathLike), modeOrCallback, callback);
    },
    createReadStream(pathLike) {
      return vfs.createReadStream(resolvePath(pathLike));
    },
    createWriteStream(pathLike) {
      return vfs.createWriteStream(resolvePath(pathLike));
    },
    promises,
    constants
  };
}

export { createFsShim };
