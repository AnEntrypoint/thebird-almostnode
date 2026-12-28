import { createNodeError } from "../virtual-fs.js";
import { encodedContent, uint8ToBinaryString } from "../utils/binary-encoding.js";
const _encoder = new TextEncoder();
class VirtualFSAdapter {
  constructor(vfs) {
    this.vfs = vfs;
  }
  vfs;

  async readFile(path, options) {
    const encoding = typeof options === "string" ? options : options?.encoding;
    if (!encoding || encoding === "utf8" || encoding === "utf-8") {
      return this.vfs.readFileSync(path, "utf8");
    }
    if (encoding === "binary" || encoding === "latin1") {
      const buffer = this.vfs.readFileSync(path);
      return uint8ToBinaryString(buffer);
    }
    return this.vfs.readFileSync(path, "utf8");
  }

  async readFileBuffer(path) {
    return this.vfs.readFileSync(path);
  }

  async writeFile(path, content, options) {
    this.vfs.writeFileSync(path, encodedContent(content, options));
  }

  async appendFile(path, content, options) {
    let existing = new Uint8Array(0);
    try {
      existing = this.vfs.readFileSync(path);
    } catch {
    }
    const added = encodedContent(content, options);
    const bytes = typeof added === "string" ? _encoder.encode(added) : added;
    const joined = new Uint8Array(existing.length + bytes.length);
    joined.set(existing);
    joined.set(bytes, existing.length);
    this.vfs.writeFileSync(path, joined);
  }

  async exists(path) {
    return this.vfs.existsSync(path);
  }

  async stat(path) {
    const stats = this.vfs.statSync(path);
    const isFile = stats.isFile();
    const isDirectory = stats.isDirectory();
    let size = 0;
    if (isFile) {
      try {
        const content = this.vfs.readFileSync(path);
        size = content.length;
      } catch {
      }
    }
    const isExecutable = isFile && path.includes("/node_modules/.bin/");
    return {
      isFile,
      isDirectory,
      isSymbolicLink: false,
      mode: isDirectory ? 493 : isExecutable ? 493 : 420,
      size,
      mtime:  new Date()
    };
  }

  async mkdir(path, options) {
    this.vfs.mkdirSync(path, options);
  }

  async readdir(path) {
    return this.vfs.readdirSync(path);
  }

  async readdirWithFileTypes(path) {
    const entries = this.vfs.readdirSync(path);
    const result = [];
    for (const name of entries) {
      const fullPath = path === "/" ? `/${name}` : `${path}/${name}`;
      try {
        const stats = this.vfs.statSync(fullPath);
        result.push({
          name,
          isFile: stats.isFile(),
          isDirectory: stats.isDirectory(),
          isSymbolicLink: false
        });
      } catch {
      }
    }
    return result;
  }

  async rm(path, options) {
    const exists = this.vfs.existsSync(path);
    if (!exists) {
      if (options?.force) {
        return;
      }
      throw createNodeError("ENOENT", "rm", path);
    }
    const stats = this.vfs.statSync(path);
    if (stats.isFile()) {
      this.vfs.unlinkSync(path);
    } else if (stats.isDirectory()) {
      if (options?.recursive) {
        await this.rmRecursive(path);
      } else {
        this.vfs.rmdirSync(path);
      }
    }
  }

  async rmRecursive(path) {
    const entries = this.vfs.readdirSync(path);
    for (const entry of entries) {
      const fullPath = path === "/" ? `/${entry}` : `${path}/${entry}`;
      const stats = this.vfs.statSync(fullPath);
      if (stats.isDirectory()) {
        await this.rmRecursive(fullPath);
      } else {
        this.vfs.unlinkSync(fullPath);
      }
    }
    this.vfs.rmdirSync(path);
  }

  async cp(src, dest, options) {
    const stats = this.vfs.statSync(src);
    if (stats.isFile()) {
      const content = this.vfs.readFileSync(src);
      this.vfs.writeFileSync(dest, content);
    } else if (stats.isDirectory()) {
      if (!options?.recursive) {
        throw new Error(
          `EISDIR: illegal operation on a directory, cannot copy '${src}'`
        );
      }
      await this.cpRecursive(src, dest);
    }
  }

  async cpRecursive(src, dest) {
    this.vfs.mkdirSync(dest, { recursive: true });
    const entries = this.vfs.readdirSync(src);
    for (const entry of entries) {
      const srcPath = src === "/" ? `/${entry}` : `${src}/${entry}`;
      const destPath = dest === "/" ? `/${entry}` : `${dest}/${entry}`;
      const stats = this.vfs.statSync(srcPath);
      if (stats.isDirectory()) {
        await this.cpRecursive(srcPath, destPath);
      } else {
        const content = this.vfs.readFileSync(srcPath);
        this.vfs.writeFileSync(destPath, content);
      }
    }
  }

  async mv(src, dest) {
    this.vfs.renameSync(src, dest);
  }

  resolvePath(base, path) {
    if (path.startsWith("/")) {
      return this.normalizePath(path);
    }
    const combined = base.endsWith("/") ? `${base}${path}` : `${base}/${path}`;
    return this.normalizePath(combined);
  }

  normalizePath(path) {
    if (!path.startsWith("/")) {
      path = "/" + path;
    }
    const parts = path.split("/").filter(Boolean);
    const resolved = [];
    for (const part of parts) {
      if (part === "..") {
        resolved.pop();
      } else if (part !== ".") {
        resolved.push(part);
      }
    }
    return "/" + resolved.join("/");
  }

  getAllPaths() {
    const paths = [];
    this.collectPaths("/", paths);
    return paths;
  }

  collectPaths(dir, paths) {
    try {
      const entries = this.vfs.readdirSync(dir);
      for (const entry of entries) {
        const fullPath = dir === "/" ? `/${entry}` : `${dir}/${entry}`;
        paths.push(fullPath);
        try {
          const stats = this.vfs.statSync(fullPath);
          if (stats.isDirectory()) {
            this.collectPaths(fullPath, paths);
          }
        } catch {
        }
      }
    } catch {
    }
  }

  async chmod(_path, _mode) {
    if (!this.vfs.existsSync(_path)) {
      throw createNodeError("ENOENT", "chmod", _path);
    }
  }

  async symlink(_target, _linkPath) {
    throw new Error("Symbolic links are not supported in VirtualFS");
  }

  async link(_existingPath, _newPath) {
    throw new Error("Hard links are not supported in VirtualFS");
  }

  async readlink(_path) {
    throw new Error("Symbolic links are not supported in VirtualFS");
  }

  async lstat(path) {
    return this.stat(path);
  }

  async realpath(path) {
    if (!this.vfs.existsSync(path)) {
      throw createNodeError("ENOENT", "realpath", path);
    }
    return this.normalizePath(path);
  }

  async utimes(path, _atime, _mtime) {
    if (!this.vfs.existsSync(path)) {
      throw createNodeError("ENOENT", "utimes", path);
    }
  }
}
export {
  VirtualFSAdapter
};
