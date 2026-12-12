const sep = "/";
const delimiter = ":";
function normalize(path) {
  if (!path) return ".";
  const isAbsolute2 = path.startsWith("/");
  const parts = path.split("/").filter(Boolean);
  const resolved = [];
  for (const part of parts) {
    if (part === "..") {
      if (resolved.length > 0 && resolved[resolved.length - 1] !== "..") {
        resolved.pop();
      } else if (!isAbsolute2) {
        resolved.push("..");
      }
    } else if (part !== ".") {
      resolved.push(part);
    }
  }
  let result = resolved.join("/");
  if (isAbsolute2) {
    result = "/" + result;
  }
  return result || ".";
}
function join(...paths) {
  if (paths.length === 0) return ".";
  return normalize(paths.filter(Boolean).join("/"));
}
function resolve(...paths) {
  let resolvedPath = "";
  for (let i = paths.length - 1; i >= 0 && !resolvedPath.startsWith("/"); i--) {
    const path = paths[i];
    if (!path) continue;
    resolvedPath = path + (resolvedPath ? "/" + resolvedPath : "");
  }
  if (!resolvedPath.startsWith("/")) {
    const cwd = typeof globalThis !== "undefined" && globalThis.process && typeof globalThis.process.cwd === "function" ? globalThis.process.cwd() : "/";
    resolvedPath = cwd + (resolvedPath ? "/" + resolvedPath : "");
  }
  return normalize(resolvedPath);
}
function isAbsolute(path) {
  return path.startsWith("/");
}
function dirname(path) {
  if (!path) return ".";
  const normalized = normalize(path);
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash === -1) return ".";
  if (lastSlash === 0) return "/";
  return normalized.slice(0, lastSlash);
}
function basename(path, ext) {
  if (!path) return "";
  const normalized = normalize(path);
  let base = normalized.slice(normalized.lastIndexOf("/") + 1);
  if (ext && base.endsWith(ext)) {
    base = base.slice(0, -ext.length);
  }
  return base;
}
function extname(path) {
  const base = basename(path);
  const dotIndex = base.lastIndexOf(".");
  if (dotIndex <= 0) return "";
  return base.slice(dotIndex);
}
function relative(from, to) {
  from = resolve(from);
  to = resolve(to);
  if (from === to) return "";
  const fromParts = from.split("/").filter(Boolean);
  const toParts = to.split("/").filter(Boolean);
  let commonLength = 0;
  for (let i = 0; i < Math.min(fromParts.length, toParts.length); i++) {
    if (fromParts[i] !== toParts[i]) break;
    commonLength++;
  }
  const upCount = fromParts.length - commonLength;
  const remainingPath = toParts.slice(commonLength);
  const result = [...Array(upCount).fill(".."), ...remainingPath];
  return result.join("/") || ".";
}
function parse(path) {
  const normalized = normalize(path);
  const isAbs = isAbsolute(normalized);
  const dir = dirname(normalized);
  const base = basename(normalized);
  const ext = extname(normalized);
  const name = base.slice(0, base.length - ext.length);
  return {
    root: isAbs ? "/" : "",
    dir,
    base,
    ext,
    name
  };
}
function format(pathObject) {
  const dir = pathObject.dir || pathObject.root || "";
  const base = pathObject.base || (pathObject.name || "") + (pathObject.ext || "");
  if (!dir) return base;
  if (dir === pathObject.root) return dir + base;
  return dir + "/" + base;
}
const posix = {
  sep,
  delimiter,
  normalize,
  join,
  resolve,
  isAbsolute,
  dirname,
  basename,
  extname,
  relative,
  parse,
  format
};
const win32 = {
  sep: "\\",
  delimiter: ";",
  normalize,
  join,
  resolve,
  isAbsolute,
  dirname,
  basename,
  extname,
  relative,
  parse,
  format
};
var stdin_default = {
  sep,
  delimiter,
  normalize,
  join,
  resolve,
  isAbsolute,
  dirname,
  basename,
  extname,
  relative,
  parse,
  format,
  posix,
  win32
};
export {
  basename,
  stdin_default as default,
  delimiter,
  dirname,
  extname,
  format,
  isAbsolute,
  join,
  normalize,
  parse,
  posix,
  relative,
  resolve,
  sep,
  win32
};
