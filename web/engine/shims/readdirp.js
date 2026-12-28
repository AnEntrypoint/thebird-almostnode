let globalVFS = null;
function setVFS(vfs) {
  globalVFS = vfs;
}
class ReaddirpStream {
  options;
  root;
  entries = [];
  index = 0;
  collected = false;
  constructor(root, options = {}) {
    this.root = root;
    this.options = options;
  }
  matchFilter(entry, filter) {
    if (!filter) return true;
    if (typeof filter === "function") {
      return filter(entry);
    }
    const patterns = Array.isArray(filter) ? filter : [filter];
    for (const pattern of patterns) {
      if (pattern.startsWith("!")) {
        const posPattern = pattern.slice(1);
        if (this.matchGlob(entry.basename, posPattern)) {
          return false;
        }
      } else if (this.matchGlob(entry.basename, pattern)) {
        return true;
      }
    }
    return patterns.length === 0 || patterns.every((p) => p.startsWith("!"));
  }
  matchGlob(name, pattern) {
    if (pattern === "*") return true;
    if (pattern.startsWith("*.")) {
      const ext = pattern.slice(1);
      return name.endsWith(ext);
    }
    if (pattern.endsWith("*")) {
      const prefix = pattern.slice(0, -1);
      return name.startsWith(prefix);
    }
    return name === pattern;
  }
  collect(dir, depth, relativePath = "") {
    if (!globalVFS) return;
    if (this.options.depth !== void 0 && depth > this.options.depth) return;
    try {
      const entries = globalVFS.readdirSync(dir);
      for (const name of entries) {
        const fullPath = dir === "/" ? "/" + name : dir + "/" + name;
        const relPath = relativePath ? relativePath + "/" + name : name;
        try {
          const stats = globalVFS.statSync(fullPath);
          const isDir = stats.isDirectory();
          const entry = {
            path: relPath,
            fullPath,
            basename: name,
            stats: this.options.alwaysStat ? stats : void 0,
            dirent: {
              isFile: () => !isDir,
              isDirectory: () => isDir,
              name
            }
          };
          const type = this.options.type || "files";
          if (isDir) {
            if (!this.matchFilter(entry, this.options.directoryFilter)) {
              continue;
            }
            if (type === "directories" || type === "files_directories" || type === "all") {
              this.entries.push(entry);
            }
            this.collect(fullPath, depth + 1, relPath);
          } else {
            if (type === "files" || type === "files_directories" || type === "all") {
              if (this.matchFilter(entry, this.options.fileFilter)) {
                this.entries.push(entry);
              }
            }
          }
        } catch {
        }
      }
    } catch {
    }
  }

  async *[Symbol.asyncIterator]() {
    if (!this.collected) {
      this.collect(this.root, 0);
      this.collected = true;
    }
    for (const entry of this.entries) {
      yield entry;
    }
  }

  async toArray() {
    if (!this.collected) {
      this.collect(this.root, 0);
      this.collected = true;
    }
    return [...this.entries];
  }

  on(event, callback) {
    if (event === "data") {
      setTimeout(async () => {
        if (!this.collected) {
          this.collect(this.root, 0);
          this.collected = true;
        }
        for (const entry of this.entries) {
          callback(entry);
        }
        this.emit("end");
      }, 0);
    }
    return this;
  }
  listeners =  new Map();
  emit(event, ...args) {
    const handlers = this.listeners.get(event);
    if (handlers) {
      for (const handler of handlers) {
        handler(...args);
      }
    }
  }
  once(event, callback) {
    const wrapper = (...args) => {
      callback(...args);
      this.off(event, wrapper);
    };
    return this.on(event, wrapper);
  }
  off(event, callback) {
    const handlers = this.listeners.get(event);
    if (handlers) {
      const index = handlers.indexOf(callback);
      if (index !== -1) {
        handlers.splice(index, 1);
      }
    }
    return this;
  }
}
function readdirp(root, options) {
  return new ReaddirpStream(root, options);
}
async function readdirpPromise(root, options) {
  const stream = new ReaddirpStream(root, options);
  return stream.toArray();
}
var stdin_default = readdirp;
export {
  ReaddirpStream,
  stdin_default as default,
  readdirp,
  readdirpPromise,
  setVFS
};
