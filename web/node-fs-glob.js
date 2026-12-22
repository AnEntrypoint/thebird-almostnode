import { posix } from 'gm-lib';
import { Dirent } from './node-fs-values.js';

const expandBraces = (pattern) => {
  const open = pattern.indexOf('{');
  if (open === -1) return [pattern];
  let depth = 0;
  for (let at = open; at < pattern.length; at++) {
    if (pattern[at] === '{') depth += 1;
    else if (pattern[at] === '}' && --depth === 0) {
      const parts = [];
      let start = open + 1;
      let level = 0;
      for (let inner = open + 1; inner < at; inner++) {
        if (pattern[inner] === '{') level += 1;
        else if (pattern[inner] === '}') level -= 1;
        else if (pattern[inner] === ',' && level === 0) {
          parts.push(pattern.slice(start, inner));
          start = inner + 1;
        }
      }
      parts.push(pattern.slice(start, at));
      return parts.flatMap((part) => expandBraces(pattern.slice(0, open) + part + pattern.slice(at + 1)));
    }
  }
  return [pattern];
};

const segmentRegex = (segment) => {
  let text = '';
  for (let at = 0; at < segment.length; at++) {
    const char = segment[at];
    if (char === '*') text += '[^/]*';
    else if (char === '?') text += '[^/]';
    else if (char === '[') {
      const close = segment.indexOf(']', at + 1);
      if (close === -1) text += '\\[';
      else {
        text += `[${segment.slice(at + 1, close).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
        at = close;
      }
    } else text += char.replace(/[.+^${}()|\\]/g, '\\$&');
  }
  return new RegExp(`^${text}$`);
};

const matcherOf = (pattern) => {
  const segments = pattern.split('/').filter((part, index) => part !== '' || index === 0).map((part) => (part === '**' ? '**' : segmentRegex(part)));
  const match = (parts, at, index) => {
    if (index === segments.length) return at === parts.length;
    const segment = segments[index];
    if (segment === '**') {
      for (let skip = at; skip <= parts.length; skip++) {
        if (skip > at && parts[skip - 1].startsWith('.')) break;
        if (match(parts, skip, index + 1)) return true;
      }
      return false;
    }
    if (at >= parts.length) return false;
    if (parts[at].startsWith('.') && !segment.source.startsWith('^\\.')) return false;
    return segment.test(parts[at]) && match(parts, at + 1, index + 1);
  };
  return (path) => match(path.split('/'), 0, 0);
};

const literalBase = (pattern) => {
  const parts = pattern.split('/');
  const literal = [];
  while (parts.length > 1 && !/[*?[\]{}]/.test(parts[0])) literal.push(parts.shift());
  return { base: literal.join('/') || (pattern.startsWith('/') ? '/' : ''), rest: parts.join('/') };
};

const typeOf = (stats) => [[1, stats.isFile()], [2, stats.isDirectory()], [3, stats.isSymbolicLink()]].find(([, matches]) => matches)?.[0] ?? 0;

export const globWith = (shim, where) => (patterns, options = {}) => {
  const quiet = { throwIfNoEntry: false };
  const isDirectory = (path) => {
    try {
      return shim.statSync(path, quiet)?.isDirectory() ?? false;
    } catch {
      return false;
    }
  };
  const walk = function* (root, relative = '') {
    const folder = relative ? posix.join(root, relative) : root;
    if (!isDirectory(folder)) return;
    for (const name of shim.readdirSync(folder)) {
      const path = relative ? `${relative}/${name}` : name;
      yield path;
      yield* walk(root, path);
    }
  };
  const cwd = where(options.cwd ?? '.');
  const list = (Array.isArray(patterns) ? patterns : [patterns]).flatMap((pattern) => expandBraces(String(pattern)));
  const excluded = typeof options.exclude === 'function' ? options.exclude : Array.isArray(options.exclude) ? ((path) => options.exclude.some((pattern) => matcherOf(pattern)(path))) : () => false;
  const found = new Set();
  for (const pattern of list) {
    const { base, rest } = literalBase(pattern);
    const root = posix.resolve(cwd, base || '.');
    const matches = matcherOf(rest);
    for (const path of walk(root)) {
      if (!matches(path)) continue;
      const shown = base ? posix.join(base, path) : path;
      if (!excluded(shown)) found.add(shown);
    }
  }
  const paths = [...found].sort();
  if (!options.withFileTypes) return paths;
  return paths.map((path) => {
    const full = path.startsWith('/') ? path : `${cwd}/${path}`;
    return new Dirent(posix.basename(full), posix.dirname(full), typeOf(shim.lstatSync(full)));
  });
};
