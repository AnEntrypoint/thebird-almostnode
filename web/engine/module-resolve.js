import { dirname, resolve as resolvePath } from './shims/path.js';
import { fileURLToPath, pathToFileURL } from './shims/url.js';
import { codedError } from '../arg-errors.js';
import { setArrow } from './stack-frames.js';
import { FILE, FOLDER } from './package-files.js';

export const IMPORT_CONDITIONS = ['node', 'import', 'module-sync', 'node-addons'];
export const REQUIRE_CONDITIONS = ['node', 'require', 'module-sync', 'node-addons'];

const SEGMENT = '(?:\\.|%2e)(?:\\.|%2e)?|(?:n|%6e|%4e)(?:o|%6f|%4f)(?:d|%64|%44)(?:e|%65|%45)(?:_|%5f)(?:m|%6d|%4d)(?:o|%6f|%4f)(?:d|%64|%44)(?:u|%75|%55)(?:l|%6c|%4c)(?:e|%65|%45)(?:s|%73|%53)';
const REFUSED_SEGMENT = new RegExp(`(^|\\\\|/)(${SEGMENT})(\\\\|/|$)`, 'i');
const ENCODED_SEPARATOR = /%2F|%5C/i;
const MAIN_ENDINGS = ['', '.js', '.json', '.node', '/index.js', '/index.json', '/index.node'];
const INDEX_ENDINGS = ['index.js', 'index.json', 'index.node'];

const folderOf = (url) => fileURLToPath(new URL('.', url));
const from = (base) => (base ? ` imported from ${pathOrUrl(base)}` : '');
export const pathOrUrl = (url) => (String(url).startsWith('file:') ? fileURLToPath(String(url)) : String(url));

const specifierError = (request, reason, base) => codedError(TypeError, 'ERR_INVALID_MODULE_SPECIFIER', `Invalid module "${request}" ${reason}${from(base)}`);
const configError = (path, base, message) => codedError(Error, 'ERR_INVALID_PACKAGE_CONFIG', `Invalid package config ${path}${base ? ` while importing ${base}` : ''}. ${message}`);
const notExported = (subpath, manifest, base) => codedError(Error, 'ERR_PACKAGE_PATH_NOT_EXPORTED', subpath === '.' ? `No "exports" main defined in ${folderOf(manifest)}package.json${from(base)}` : `Package subpath '${subpath}' is not defined by "exports" in ${folderOf(manifest)}package.json${from(base)}`);

const targetError = (key, target, manifest, internal, base) => {
  const shown = typeof target === 'object' && target !== null ? JSON.stringify(target, null, '') : `${target}`;
  const relative = !internal && shown.length > 0 && !shown.startsWith('./') ? '; targets must start with "./"' : '';
  return codedError(Error, 'ERR_INVALID_PACKAGE_TARGET', key === '.' ? `Invalid "exports" main target ${JSON.stringify(shown)} defined in the package config ${folderOf(manifest)}package.json${from(base)}${relative}` : `Invalid "${internal ? 'imports' : 'exports'}" target ${JSON.stringify(shown)} defined for '${key}' in the package config ${folderOf(manifest)}package.json${from(base)}${relative}`);
};

export const packageMissing = (name, base) => setArrow(codedError(Error, 'ERR_MODULE_NOT_FOUND', `Cannot find package '${name}' imported from ${pathOrUrl(base)}`), 'node:internal/modules/package_json_reader:331\n  throw new ERR_MODULE_NOT_FOUND(packageName, fileURLToPath(base), null);\n        ^\n');

const fileMissing = (path, base, url) => setArrow(codedError(Error, 'ERR_MODULE_NOT_FOUND', `Cannot find module '${path}' imported from ${pathOrUrl(base)}`, { url: String(url) }), 'node:internal/modules/esm/resolve:272\n    throw new ERR_MODULE_NOT_FOUND(\n          ^\n');

const folderImport = (path, base, url) => setArrow(codedError(Error, 'ERR_UNSUPPORTED_DIR_IMPORT', `Directory import '${path}' is not supported resolving ES modules imported from ${pathOrUrl(base)}`, { url: String(url) }), 'node:internal/modules/esm/resolve:262\n    throw new ERR_UNSUPPORTED_DIR_IMPORT(path, basePath, String(resolved));\n          ^\n');

const patternOrder = (a, b) => {
  const left = a.indexOf('*');
  const right = b.indexOf('*');
  const byBase = (right === -1 ? b.length : right + 1) - (left === -1 ? a.length : left + 1);
  if (byBase !== 0) return byBase;
  if (left === -1) return 1;
  if (right === -1) return -1;
  return b.length - a.length;
};

const bestPattern = (table, request) => {
  const keys = Object.keys(table).filter((key) => {
    const star = key.indexOf('*');
    return star !== -1 && key.lastIndexOf('*') === star && request.startsWith(key.slice(0, star)) && request.length >= key.length && request.endsWith(key.slice(star + 1));
  });
  const [key] = keys.sort(patternOrder);
  if (key === undefined) return null;
  const star = key.indexOf('*');
  return { key, matched: request.slice(star, request.length - (key.length - star - 1)) };
};

const isRelative = (specifier) => /^\.\.?(?:\/|$)/.test(specifier);
export const isPathLike = (specifier) => specifier.startsWith('/') || isRelative(specifier);

export const createResolver = ({ files, isBuiltin, commonFind, conditions: wanted, preserve = () => false }) => {
  const targetText = (target, { subpath, key, manifest, base, pattern, internal, conditions }) => {
    if (subpath !== '' && !pattern && !target.endsWith('/')) throw targetError(key, target, manifest, internal, base);
    if (!target.startsWith('./')) {
      if (internal && !target.startsWith('/') && !target.startsWith('../') && !URL.canParse(target)) return packageResolve(pattern ? target.replaceAll('*', () => subpath) : target + subpath, manifest, conditions);
      throw targetError(key, target, manifest, internal, base);
    }
    if (REFUSED_SEGMENT.test(target.slice(2))) throw targetError(key, target, manifest, internal, base);
    const resolved = new URL(target, manifest);
    if (!resolved.pathname.startsWith(new URL('.', manifest).pathname)) throw targetError(key, target, manifest, internal, base);
    if (subpath === '') return resolved;
    if (REFUSED_SEGMENT.test(subpath)) throw specifierError(pattern ? key.replace('*', () => subpath) : key + subpath, `request is not a valid match in pattern "${key}" for the "${internal ? 'imports' : 'exports'}" resolution of ${fileURLToPath(manifest)}`, base);
    return pattern ? new URL(resolved.href.replaceAll('*', () => subpath)) : new URL(subpath, resolved);
  };

  const targetOf = (target, at) => {
    if (typeof target === 'string') return targetText(target, at);
    if (Array.isArray(target)) {
      let last;
      for (const item of target) {
        let resolved;
        try {
          resolved = targetOf(item, at);
        } catch (error) {
          if (error.code !== 'ERR_INVALID_PACKAGE_TARGET') throw error;
          last = error;
          continue;
        }
        if (resolved === undefined) continue;
        if (resolved === null) {
          last = null;
          continue;
        }
        return resolved;
      }
      if (last === undefined || last === null) return last;
      throw last;
    }
    if (target !== null && typeof target === 'object') {
      const keys = Object.keys(target);
      if (keys.some((key) => `${+key}` === key && +key >= 0 && +key < 0xffffffff)) throw configError(fileURLToPath(at.manifest), at.base, '"exports" cannot contain numeric property keys.');
      for (const key of keys) {
        if (key !== 'default' && !at.conditions.includes(key)) continue;
        const resolved = targetOf(target[key], at);
        if (resolved !== undefined) return resolved;
      }
      return undefined;
    }
    if (target === null) return null;
    throw targetError(at.key, target, at.manifest, at.internal, at.base);
  };

  const mainOnly = (exports, manifest, base) => {
    if (typeof exports === 'string' || Array.isArray(exports)) return true;
    if (exports === null || typeof exports !== 'object') return false;
    const plain = Object.keys(exports).map((key) => key === '' || !key.startsWith('.'));
    if (plain.some((value) => value !== plain[0])) throw configError(fileURLToPath(manifest), base, `"exports" cannot contain some keys starting with '.' and some not. The exports object must either be an object of package subpath keys or an object of main entry condition name keys only.`);
    return plain[0] ?? false;
  };

  const exportsResolve = (manifest, subpath, { exports }, base, conditions) => {
    const table = mainOnly(exports, manifest, base) ? { '.': exports } : exports;
    const at = { subpath: '', key: subpath, manifest, base, pattern: false, internal: false, conditions };
    let resolved;
    if (Object.hasOwn(table, subpath) && !subpath.includes('*') && !subpath.endsWith('/')) resolved = targetOf(table[subpath], at);
    else {
      const best = bestPattern(table, subpath);
      if (best) resolved = targetOf(table[best.key], { ...at, subpath: best.matched, key: best.key, pattern: true });
    }
    if (resolved === undefined || resolved === null) throw notExported(subpath, manifest, base);
    return resolved;
  };

  const importsResolve = (name, base, conditions) => {
    if (name === '#' || name.endsWith('/')) throw specifierError(name, 'is not a valid internal imports specifier name', base);
    const scope = files.nearest(fileURLToPath(base));
    if (scope.exists && scope.imports) {
      const manifest = pathToFileURL(scope.path);
      const at = { subpath: '', key: name, manifest, base, pattern: false, internal: true, conditions };
      let resolved;
      if (Object.hasOwn(scope.imports, name) && !name.includes('*')) resolved = targetOf(scope.imports[name], at);
      else {
        const best = bestPattern(scope.imports, name);
        if (best) resolved = targetOf(scope.imports[best.key], { ...at, subpath: best.matched, key: best.key, pattern: true });
      }
      if (resolved !== undefined && resolved !== null) return resolved;
    }
    throw codedError(TypeError, 'ERR_PACKAGE_IMPORT_NOT_DEFINED', `Package import specifier "${name}" is not defined${scope.exists ? ` in package ${scope.path}` : ''}${from(base)}`);
  };

  const mainResolve = (manifest, { main }, base) => {
    const folder = folderOf(manifest);
    const tries = [...(main ? MAIN_ENDINGS.map((ending) => `${main}${ending}`) : []), ...INDEX_ENDINGS];
    for (const entry of tries) {
      const path = resolvePath(folder, entry);
      if (files.statOf(path) === FILE) return pathToFileURL(path);
    }
    throw setArrow(codedError(Error, 'ERR_MODULE_NOT_FOUND', `Cannot find package '${resolvePath(folder, main ?? 'package.json')}' imported from ${pathOrUrl(base)}`), 'node:internal/modules/esm/resolve:204\n  const resolvedOption = FSLegacyMainResolve(pkgPath, packageConfig.main, baseStringified);\n                         ^\n');
  };

  const splitName = (specifier, base) => {
    const slash = specifier.startsWith('@') ? specifier.indexOf('/', specifier.indexOf('/') + 1) : specifier.indexOf('/');
    const name = slash === -1 ? specifier : specifier.slice(0, slash);
    if (name === '' || name.startsWith('.') || /[\\%]/.test(name) || (specifier.startsWith('@') && !specifier.includes('/'))) throw specifierError(specifier, 'is not a valid package name', base);
    return { name, subpath: `.${slash === -1 ? '' : specifier.slice(slash)}` };
  };

  const packageResolve = (specifier, base, conditions) => {
    if (isBuiltin(specifier)) return new URL(`node:${specifier}`);
    const { name, subpath } = splitName(specifier, base);
    const scope = files.nearest(fileURLToPath(base));
    if (scope.exists && scope.exports !== undefined && scope.exports !== null && scope.name === name) return exportsResolve(pathToFileURL(scope.path), subpath, scope, base, conditions);
    for (let folder = dirname(fileURLToPath(base)); ; folder = dirname(folder)) {
      const home = resolvePath(folder, 'node_modules', name);
      if (files.statOf(home) === FOLDER) {
        const manifest = pathToFileURL(`${home}/package.json`);
        const found = files.readPackage(`${home}/package.json`, `"${specifier}" from ${pathOrUrl(base)}`);
        if (found.exports !== undefined && found.exports !== null) return exportsResolve(manifest, subpath, found, base, conditions);
        return subpath === '.' ? mainResolve(manifest, found, base) : new URL(subpath, manifest);
      }
      if (folder === '/') throw packageMissing(name, base);
    }
  };

  const finish = (resolved, base) => {
    if (ENCODED_SEPARATOR.test(resolved.pathname)) throw specifierError(resolved.pathname, 'must not include encoded "/" or "\\" characters', base);
    const path = fileURLToPath(resolved);
    const kind = files.statOf(path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path);
    if (kind === FOLDER) throw folderImport(path, base, resolved);
    if (kind !== FILE) throw fileMissing(path, base, resolved);
    if (preserve()) return resolved;
    const real = pathToFileURL(files.realPath(path));
    real.search = resolved.search;
    real.hash = resolved.hash;
    return real;
  };

  const hinted = (error, specifier, base) => {
    const found = commonFind(specifier, base);
    if (!found || found === specifier) return;
    const hint = `Did you mean to import ${JSON.stringify(found)}?`;
    error.message += `\n${hint}`;
  };

  const resolveModule = (specifier, base, conditions) => {
    const relative = isPathLike(specifier);
    if (relative || URL.canParse(specifier)) {
      let url;
      try {
        url = new URL(specifier, relative ? base : undefined);
      } catch (cause) {
        throw codedError(TypeError, 'ERR_UNSUPPORTED_RESOLVE_REQUEST', `Failed to resolve module specifier "${specifier}" from "${base}": Invalid relative URL or base scheme is not hierarchical.`, { cause });
      }
      return url.protocol === 'file:' ? finish(url, base) : url;
    }
    const inFile = String(base).startsWith('file:');
    if (!inFile && !isBuiltin(specifier)) throw codedError(TypeError, 'ERR_UNSUPPORTED_RESOLVE_REQUEST', `Failed to resolve module specifier "${specifier}" from "${base}": Invalid relative URL or base scheme is not hierarchical.`);
    const url = specifier.startsWith('#') ? importsResolve(specifier, base, conditions) : packageResolve(specifier, base, conditions);
    return url.protocol === 'file:' ? finish(url, base) : url;
  };

  return {
    exportsResolve,
    importsResolve,
    conditions: wanted,
    resolve: (specifier, base, conditions = wanted.import) => {
      try {
        return resolveModule(specifier, base, conditions);
      } catch (error) {
        if (error.code === 'ERR_MODULE_NOT_FOUND' || error.code === 'ERR_UNSUPPORTED_DIR_IMPORT') hinted(error, specifier.startsWith('file://') ? fileURLToPath(specifier) : specifier, base);
        throw error;
      }
    },
    hasEncodedSeparator: (url) => ENCODED_SEPARATOR.test(url.href),
  };
};
