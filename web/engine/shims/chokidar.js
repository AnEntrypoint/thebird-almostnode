import { EventEmitter } from "./events.js";
let globalVFS = null;
function setVFS(vfs) {
  globalVFS = vfs;
}
class FSWatcher extends EventEmitter {
  vfs;
  watched =  new Map();
  options;
  closed = false;
  ready = false;
  _eventCounts;
  constructor(options = {}) {
    super();
    if (!globalVFS) {
      throw new Error("chokidar: VirtualFS not initialized. Call setVFS first.");
    }
    this.vfs = globalVFS;
    this.options = options;
  }
  shouldIgnore(path) {
    const { ignored } = this.options;
    if (!ignored) return false;
    const ignoreList = Array.isArray(ignored) ? ignored : [ignored];
    for (const pattern of ignoreList) {
      if (typeof pattern === "string") {
        if (path === pattern || path.startsWith(pattern + "/")) return true;
      } else if (pattern instanceof RegExp) {
        if (pattern.test(path)) return true;
      } else if (typeof pattern === "function") {
        if (pattern(path)) return true;
      }
    }
    return false;
  }
  normalizePath(path) {
    if (this.options.cwd && !path.startsWith("/")) {
      path = this.options.cwd + "/" + path;
    }
    if (!path.startsWith("/")) {
      path = "/" + path;
    }
    return path;
  }
  add(paths) {
    if (this.closed) return this;
    const pathArray = Array.isArray(paths) ? paths : [paths];
    const pendingEmits = [];
    console.log("[chokidar] add:", pathArray);
    for (const p of pathArray) {
      const normalized = this.normalizePath(p);
      if (this.shouldIgnore(normalized)) continue;
      if (this.watched.has(normalized)) continue;
      try {
        if (!this.vfs.existsSync(normalized)) {
          const parentPath = normalized.substring(0, normalized.lastIndexOf("/")) || "/";
          if (this.vfs.existsSync(parentPath)) {
            this.watchPath(parentPath, normalized);
          }
          continue;
        }
        const stats = this.vfs.statSync(normalized);
        if (!this.options.ignoreInitial) {
          if (stats.isDirectory()) {
            this.collectDirContents(normalized, pendingEmits);
          } else {
            pendingEmits.push(() => this.emit("add", normalized, stats));
          }
        }
        this.watchPath(normalized);
        if (stats.isDirectory()) {
          this.watchDirRecursive(normalized);
        }
      } catch (err) {
        this.emit("error", err);
      }
    }
    if (!this.ready) {
      this.ready = true;
      setTimeout(() => {
        for (const emitFn of pendingEmits) {
          emitFn();
        }
        this.emit("ready");
      }, 0);
    }
    return this;
  }
  collectDirContents(dirPath, pendingEmits) {
    try {
      const entries = this.vfs.readdirSync(dirPath);
      for (const entry of entries) {
        const fullPath = dirPath === "/" ? "/" + entry : dirPath + "/" + entry;
        if (this.shouldIgnore(fullPath)) continue;
        const stats = this.vfs.statSync(fullPath);
        if (stats.isDirectory()) {
          pendingEmits.push(() => this.emit("addDir", fullPath, stats));
          this.collectDirContents(fullPath, pendingEmits);
        } else {
          pendingEmits.push(() => this.emit("add", fullPath, stats));
        }
      }
    } catch {
    }
  }
  watchPath(path, watchFor) {
    if (this.watched.has(path)) return;
    const watcher = this.vfs.watch(path, { recursive: true }, (eventType, filename) => {
      if (this.closed) return;
      let fullPath;
      if (filename) {
        fullPath = path === "/" ? "/" + filename : path + "/" + filename;
      } else {
        fullPath = path;
      }
      const eventKey = `${eventType}:${fullPath}`;
      if (!this._eventCounts) this._eventCounts =  new Map();
      const count = (this._eventCounts.get(eventKey) || 0) + 1;
      this._eventCounts.set(eventKey, count);
      if (count === 5) {
        console.warn(`[chokidar] Repeated event: ${eventType} on ${fullPath} (${count}+ times)`);
      }
      console.log("[chokidar] event:", eventType, fullPath);
      if (watchFor && fullPath !== watchFor && !fullPath.startsWith(watchFor + "/")) {
        return;
      }
      if (this.shouldIgnore(fullPath)) {
        console.log("[chokidar] ignored:", fullPath);
        return;
      }
      if (eventType === "rename") {
        if (this.vfs.existsSync(fullPath)) {
          try {
            const stats = this.vfs.statSync(fullPath);
            if (stats.isDirectory()) {
              console.log("[chokidar] emit addDir:", fullPath);
              this.emit("addDir", fullPath, stats);
            } else {
              console.log("[chokidar] emit add:", fullPath);
              this.emit("add", fullPath, stats);
            }
          } catch {
          }
        } else {
          console.log("[chokidar] emit unlink:", fullPath);
          this.emit("unlink", fullPath);
        }
      } else if (eventType === "change") {
        try {
          const stats = this.vfs.statSync(fullPath);
          console.log("[chokidar] emit change:", fullPath);
          this.emit("change", fullPath, stats);
        } catch {
          this.emit("unlink", fullPath);
        }
      }
    });
    this.watched.set(path, watcher);
  }
  watchDirRecursive(dirPath, depth = 0) {
    if (this.options.depth !== void 0 && depth > this.options.depth) return;
    try {
      const entries = this.vfs.readdirSync(dirPath);
      for (const entry of entries) {
        const fullPath = dirPath === "/" ? "/" + entry : dirPath + "/" + entry;
        if (this.shouldIgnore(fullPath)) continue;
        try {
          const stats = this.vfs.statSync(fullPath);
          if (stats.isDirectory()) {
            this.watchPath(fullPath);
            this.watchDirRecursive(fullPath, depth + 1);
          }
        } catch {
        }
      }
    } catch {
    }
  }
  unwatch(paths) {
    const pathArray = Array.isArray(paths) ? paths : [paths];
    for (const p of pathArray) {
      const normalized = this.normalizePath(p);
      const watcher = this.watched.get(normalized);
      if (watcher) {
        watcher.close();
        this.watched.delete(normalized);
      }
    }
    return this;
  }
  close() {
    this.closed = true;
    for (const watcher of this.watched.values()) {
      watcher.close();
    }
    this.watched.clear();
    this.emit("close");
    return Promise.resolve();
  }
  getWatched() {
    const result = {};
    for (const path of this.watched.keys()) {
      const dir = path.substring(0, path.lastIndexOf("/")) || "/";
      const basename = path.substring(path.lastIndexOf("/") + 1);
      if (!result[dir]) {
        result[dir] = [];
      }
      result[dir].push(basename);
    }
    return result;
  }
}
function watch(paths, options) {
  const watcher = new FSWatcher(options);
  watcher.add(paths);
  return watcher;
}
var stdin_default = { watch, FSWatcher, setVFS };
export {
  FSWatcher,
  stdin_default as default,
  setVFS,
  watch
};
