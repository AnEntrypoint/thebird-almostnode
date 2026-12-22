import { cjsLexer } from '../vendor/engine-deps/deps.js';
import { dirname } from './shims/path.js';
import { fileURLToPath, pathToFileURL } from './shims/url.js';
import { codedError } from '../arg-errors.js';
import { compileModule, looksLikeModule, moduleShape, pointAt, withoutMark } from './module-source.js';
import { setArrow } from './stack-frames.js';
import { pathOrUrl } from './module-resolve.js';
import { requireStackOf } from './module-cjs.js';
import { stripTypes } from './strip-types.js';
import { warnNow } from '../process-warnings.js';
import { markSpace } from './module-spaces.js';

const NEW = 0;
const LINKED = 1;
const RUNNING = 2;
const DONE = 3;

const FORMATS = { '.mjs': 'module', '.cjs': 'commonjs', '.json': 'json', '.node': 'commonjs', '.mts': 'module-typescript', '.cts': 'commonjs-typescript' };
const MIME_FORMATS = [[/^\s*(?:text|application)\/javascript\s*(?:;|$)/i, 'module'], [/^application\/json$/i, 'json']];
const COMMON_NAMES = new Map([['require', 'replace require() with import'], ['module', 'use export instead of module.exports/exports'], ['exports', 'use export instead of module.exports/exports'], ['__filename', 'use import.meta.filename instead'], ['__dirname', 'use import.meta.dirname instead']]);

const extensionOf = (pathname) => /[^/](\.[^./]*)$/.exec(pathname)?.[1] ?? '';

const missingName = (record, binding, target, specifier) => {
  const name = binding.imported;
  const message = target.common && name !== 'default'
    ? `Named export '${name}' not found. The requested module '${specifier}' is a CommonJS module, which may not support all module.exports as named exports.\nCommonJS modules can always be imported via the default export, for example using:\n\nimport pkg from '${specifier}';\nconst { ${binding.local && binding.local !== name ? `${name}: ${binding.local}` : name} } = pkg;\n`
    : `The requested module '${specifier}' does not provide an export named '${name}'`;
  return placed(new SyntaxError(message), record, binding.start, binding.end);
};

const placed = (error, record, start, end) => {
  setArrow(error, '');
  error.stack = `${pointAt(record.url, record.shape.text, start, end)}${error.name}: ${error.message}`;
  return error;
};

const explained = (error, record, scope) => {
  if (!(error instanceof ReferenceError)) return;
  const name = /^(\w+) is not defined$/.exec(error.message)?.[1];
  if (!COMMON_NAMES.has(name)) return;
  if (record.shape.awaits !== null) {
    error.message = `Cannot determine intended module format because both '${name}' and top-level await are present. If the code is intended to be CommonJS, wrap await in an async function. If the code is intended to be an ES module, ${COMMON_NAMES.get(name)}.`;
    error.code = 'ERR_AMBIGUOUS_MODULE_SYNTAX';
    return;
  }
  error.message += ` in ES module scope${name === 'require' ? ', you can use import instead' : ''}`;
  if (/^file:.*\.js(?:[?#].*)?$/.test(record.url) && scope.type === 'module') error.message += `\nThis file is being treated as an ES module because it has a '.js' file extension and '${scope.path}' contains "type": "module". To treat it as a CommonJS script, rename it to use the '.cjs' file extension.`;
};

export const createModuleLoader = ({ files, resolver, process, builtins, program, common, hooks }) => {
  const records = new Map();
  const warned = new Set();
  const builtinRecords = new Map();
  let mainUrl = null;
  let mainDone = null;

  const keyOf = (url, type) => `${url}\0${type ?? ''}`;

  const textRecord = (url, text) => ({ url, status: NEW, shape: moduleShape(text, url), deps: [], getters: null, namespace: null, error: null, promise: null, cyclic: false });

  const valueRecord = (url, names, run, extra) => ({ url, status: LINKED, shape: null, names: new Set(names), deps: [], values: new Map(), run, namespace: null, error: null, promise: null, ...extra });

  const builtinValues = (record, exports) => {
    for (const name of record.names) {
      let value;
      try {
        value = name === 'default' || name === 'module.exports' ? exports : exports[name];
      } catch {
        value = undefined;
      }
      record.values.set(name, value);
    }
  };

  const builtinRecord = (url) => {
    const id = builtins.normalize(url);
    if (!id) throw codedError(Error, 'ERR_UNKNOWN_BUILTIN_MODULE', `No such built-in module: ${url}`);
    const exports = builtins.get(id);
    const record = valueRecord(url, new Set([...Object.keys(exports), 'default']), () => builtinValues(record, exports));
    builtinRecords.set(id, { record, exports });
    return record;
  };

  const exportNamesOf = (file, source) => {
    const module = common.place(file);
    if (module.exportNames) return module.exportNames;
    const names = new Set();
    Object.defineProperty(module, 'exportNames', { value: names, enumerable: false });
    let found;
    try {
      found = cjsLexer.parse(source ?? withoutMark(files.readText(file)));
    } catch {
      return names;
    }
    for (const name of found.exports) names.add(name);
    for (const specifier of found.reexports) {
      let resolved;
      try {
        resolved = common.Module._resolveFilename(specifier, module);
      } catch {
        continue;
      }
      if (!builtins.normalize(resolved) && common.extensionOf(resolved) === '.js') for (const name of exportNamesOf(resolved)) names.add(name);
    }
    return names;
  };

  const commonRecord = (url, source) => {
    const file = fileURLToPath(url);
    const module = common.place(file);
    const names = file.endsWith('.node') ? new Set() : exportNamesOf(file, source);
    const record = valueRecord(url, [...names, 'default', 'module.exports'], () => {
      const exports = module.loaded ? module.exports : common.Module._load(file, undefined, false);
      for (const name of names) {
        if (name === 'default' || name === 'module.exports' || exports === null || exports === undefined || !Object.hasOwn(exports, name)) continue;
        try {
          record.values.set(name, exports[name]);
        } catch {
          record.values.set(name, undefined);
        }
      }
      record.values.set('default', exports);
      record.values.set('module.exports', exports);
    }, { common: true });
    return record;
  };

  const jsonRecord = (url, source) => {
    const file = url.startsWith('file:') && !/[?#]/.test(url) ? fileURLToPath(url) : null;
    const known = file ? common.Module._cache[file] : null;
    let exports;
    if (known?.loaded) exports = known.exports;
    else {
      try {
        exports = JSON.parse(withoutMark(source));
      } catch (error) {
        error.message = `${pathOrUrl(url)}: ${error.message}`;
        throw error;
      }
      if (file) common.Module._cache[file] = { exports, loaded: true };
    }
    const record = valueRecord(url, ['default'], () => record.values.set('default', exports));
    return record;
  };

  const detected = (url, text) => {
    const file = fileURLToPath(url);
    const scope = files.nearest(file);
    if (!looksLikeModule(text)) return 'commonjs';
    if (scope.exists && !file.includes('/node_modules/') && !warned.has(scope.path)) {
      warned.add(scope.path);
      warnNow(process, `Module type of ${url} is not specified and it doesn't parse as CommonJS.\nReparsing as ES module because module syntax was detected. This incurs a performance overhead.\nTo eliminate this warning, add "type": "module" to ${scope.path}.`, 'MODULE_TYPELESS_PACKAGE_JSON');
    }
    return 'module';
  };

  const formatOf = (url, text) => {
    const { protocol, pathname } = new URL(url);
    if (protocol === 'data:') {
      const mime = /^([^/]+\/[^;,]+)(?:;[^,]*)?,/.exec(pathname)?.[1] ?? '';
      const format = MIME_FORMATS.find(([pattern]) => pattern.test(mime))?.[1];
      if (!format) throw codedError(RangeError, 'ERR_UNKNOWN_MODULE_FORMAT', `Unknown module format: ${mime || null} for URL ${url}`);
      return format;
    }
    const extension = extensionOf(pathname);
    if (Object.hasOwn(FORMATS, extension)) return FORMATS[extension];
    const file = fileURLToPath(url);
    if (extension !== '' && extension !== '.js' && extension !== '.ts') throw codedError(TypeError, 'ERR_UNKNOWN_FILE_EXTENSION', `Unknown file extension "${extension}" for ${file}`);
    const { type } = files.nearest(file);
    if (extension === '.ts') return `${type === 'none' ? (looksLikeModule(stripTypes(text(), file)) ? 'module' : 'commonjs') : type}-typescript`;
    return type === 'none' ? detected(url, text()) : type;
  };

  const sourceOf = (url) => {
    if (!url.startsWith('data:')) return withoutMark(files.readText(fileURLToPath(url)));
    const [, base64, body] = /^data:[^,]*?(;base64)?,([^]*)$/.exec(url);
    return base64 ? new TextDecoder().decode(Uint8Array.from(atob(decodeURIComponent(body)), (char) => char.charCodeAt(0))) : decodeURIComponent(body);
  };

  const checkAttributes = (url, format, attributes) => {
    for (const [name, value] of Object.entries(attributes)) if (name !== 'type' || value !== 'json') throw codedError(TypeError, 'ERR_IMPORT_ATTRIBUTE_UNSUPPORTED', `Import attribute "${name}" with value "${value}" is not supported`);
    if (format === 'json' && attributes.type === undefined) throw setArrow(codedError(TypeError, 'ERR_IMPORT_ATTRIBUTE_MISSING', `Module "${url}" needs an import attribute of "type: json"`), 'node:internal/modules/esm/assert:110\n        throw new ERR_IMPORT_ATTRIBUTE_MISSING(url, \'type\', validType);\n              ^\n');
    if (format !== 'json' && attributes.type !== undefined) throw codedError(TypeError, 'ERR_IMPORT_ATTRIBUTE_TYPE_INCOMPATIBLE', `Module "${url}" is not of type "${attributes.type}"`);
  };

  const make = (url, attributes, known) => {
    if (url.startsWith('node:')) return builtinRecord(url);
    const { protocol } = new URL(url);
    if (protocol !== 'file:' && protocol !== 'data:' && !hooks.active()) throw codedError(Error, 'ERR_UNSUPPORTED_ESM_URL_SCHEME', `Only URLs with a scheme in: file, data, and node are supported by the default ESM loader. Received protocol '${protocol}'`);
    let text = known;
    const read = () => (text ??= sourceOf(url));
    let format;
    if (hooks.active()) {
      const answer = hooks.load(url, { conditions: resolver.conditions.import, importAttributes: attributes, format: known === undefined && protocol === 'file:' ? formatOf(url, read) : undefined }, (asked, context) => ({ source: read(), format: context.format }));
      format = answer.format ?? 'module';
      if (answer.source !== null && answer.source !== undefined) text = typeof answer.source === 'string' ? answer.source : new TextDecoder().decode(answer.source);
    } else format = known === undefined ? formatOf(url, read) : 'module';
    checkAttributes(url, format, attributes);
    if (format === 'commonjs') return commonRecord(url, url.endsWith('.node') ? undefined : read());
    if (format === 'commonjs-typescript') return commonRecord(url, stripTypes(read(), pathOrUrl(url)));
    if (format === 'json') return jsonRecord(url, read());
    if (format === 'builtin') return builtinRecord(url);
    return textRecord(url, format === 'module-typescript' ? stripTypes(read(), pathOrUrl(url)) : read());
  };

  const load = (url, attributes = {}, known) => {
    const key = keyOf(url, attributes.type);
    if (!records.has(key)) records.set(key, make(url, attributes, known));
    return records.get(key);
  };

  const resolveUrl = (specifier, base, attributes = {}) => {
    const plain = (asked, { conditions } = {}) => ({ url: String(resolver.resolve(asked, base, conditions)) });
    if (!hooks.active()) return plain(specifier).url;
    return hooks.resolve(specifier, { conditions: resolver.conditions.import, importAttributes: attributes, parentURL: base }, plain).url;
  };

  const resolveExport = (record, name, path = new Set()) => {
    if (!record.shape) return record.names.has(name) ? { record, name } : null;
    const key = `${record.url}\0${name}`;
    if (path.has(key)) return null;
    path.add(key);
    if (record.local.has(name)) return { record, name };
    const through = record.indirect.get(name);
    if (through) {
      const target = record.deps[through.request];
      return through.imported === null ? { space: target } : resolveExport(target, through.imported, path);
    }
    if (name === 'default') return null;
    let found = null;
    for (const star of record.shape.stars) {
      const other = resolveExport(record.deps[star], name, path);
      if (other === 'ambiguous') return other;
      if (!other) continue;
      if (found && (found.record !== other.record || found.name !== other.name || found.space !== other.space)) return 'ambiguous';
      found = other;
    }
    return found;
  };

  const exportNames = (record, path = new Set()) => {
    if (!record.shape) return record.names;
    if (path.has(record)) return new Set();
    path.add(record);
    const names = new Set([...record.local, ...record.indirect.keys()]);
    for (const star of record.shape.stars) for (const name of exportNames(record.deps[star], path)) if (name !== 'default') names.add(name);
    return names;
  };

  const read = ({ record, name, space }) => {
    if (space) return namespaceOf(space);
    if (!record.shape) return record.values.get(name);
    if (!record.getters) throw new ReferenceError(`Cannot access '${name}' before initialization`);
    return record.getters[name]();
  };

  const settled = ({ record, name, space }) => Boolean(space) || (record.status === DONE && (!record.shape || record.shape.constant.has(name)));

  const describe = (binding) => (settled(binding) ? { value: read(binding), writable: false, enumerable: true, configurable: false } : { get: () => read(binding), enumerable: true, configurable: true });

  const spaceFrom = (bindings) => {
    const space = Object.create(null);
    for (const name of [...bindings.keys()].sort()) Object.defineProperty(space, name, describe(bindings.get(name)));
    Object.defineProperty(space, Symbol.toStringTag, { value: 'Module', writable: false, enumerable: false, configurable: false });
    return Object.preventExtensions(markSpace(space));
  };

  const bindingsOf = (record) => {
    const bindings = new Map();
    for (const name of exportNames(record)) {
      const binding = resolveExport(record, name);
      if (binding && binding !== 'ambiguous') bindings.set(name, binding);
    }
    return bindings;
  };

  const namespaceOf = (record) => {
    if (!record.namespace) {
      record.bindings = bindingsOf(record);
      record.namespace = spaceFrom(record.bindings);
    }
    return record.namespace;
  };

  const settleNamespace = (record) => {
    if (!record.namespace) return;
    for (const [name, binding] of record.bindings) if (settled(binding) && Object.getOwnPropertyDescriptor(record.namespace, name).get) Object.defineProperty(record.namespace, name, describe(binding));
  };

  const importerFor = (base) => {
    const load = (specifier, options) => importModule(specifier, base, options);
    let meta;
    Object.defineProperty(load, 'meta', { get: () => (meta ??= metaFor(base)) });
    return load;
  };

  const metaFor = (url) => {
    const meta = Object.create(null);
    if (url.startsWith('file:')) {
      meta.dirname = dirname(fileURLToPath(url));
      meta.filename = fileURLToPath(url);
    }
    meta.main = url === mainUrl;
    meta.resolve = (specifier) => {
      try {
        return resolveUrl(String(specifier), url);
      } catch (error) {
        if (error.code === 'ERR_MODULE_NOT_FOUND' && error.url) return error.url;
        throw error;
      }
    };
    meta.url = url;
    return meta;
  };

  const compiled = (record) => {
    const { shape } = record;
    const targets = new Map(shape.bindings.map((binding) => [binding.local, binding.imported === null ? { space: record.deps[binding.request] } : resolveExport(record.deps[binding.request], binding.imported)]));
    const isFixed = ({ record: target, name, space }) => Boolean(space) || !target.shape || target.shape.constant.has(name);
    const live = new Set([...targets].filter(([, target]) => record.cyclic || !isFixed(target)).map(([local]) => local));
    const holder = Object.create(null);
    for (const local of live) {
      Object.defineProperty(holder, local, {
        get: () => read(targets.get(local)),
        set: () => {
          throw new TypeError('Assignment to constant variable.');
        },
      });
    }
    return compileModule(shape, record.url, {
      program,
      dynamicImport: importerFor(record.url),
      live,
      cyclic: record.cyclic,
      holder,
      values: () => Object.fromEntries([...targets].filter(([local]) => !live.has(local)).map(([local, target]) => [local, read(target)])),
      register: (getters, unnamed) => {
        record.getters = getters;
        if (unnamed) Object.defineProperty(unnamed, 'name', { value: 'default', configurable: true });
      },
    });
  };

  const markCycles = (root) => {
    const seen = new Map();
    const stack = [];
    const visit = (record) => {
      const entry = { index: seen.size, low: seen.size, open: true };
      seen.set(record, entry);
      stack.push(record);
      for (const dep of record.deps) {
        if (dep.status !== NEW) continue;
        if (dep === record) record.cyclic = true;
        const known = seen.get(dep);
        if (!known) entry.low = Math.min(entry.low, visit(dep).low);
        else if (known.open) entry.low = Math.min(entry.low, known.index);
      }
      if (entry.low === entry.index) {
        const group = stack.splice(stack.indexOf(record));
        for (const member of group) {
          seen.get(member).open = false;
          if (group.length > 1) member.cyclic = true;
        }
      }
      return entry;
    };
    visit(root);
  };

  const checkNames = (record) => {
    const { shape, deps } = record;
    for (const binding of [...shape.bindings, ...shape.indirect]) {
      if (binding.imported === null) continue;
      const target = deps[binding.request];
      const { specifier } = shape.requests[binding.request];
      const found = resolveExport(target, binding.imported);
      if (found === 'ambiguous') throw placed(new SyntaxError(`The requested module '${specifier}' contains conflicting star exports for name '${binding.imported}' with the previous requested module`), record, binding.start, binding.end);
      if (!found) throw missingName(record, binding, target, specifier);
    }
  };

  const link = (root) => {
    if (root.status !== NEW) return;
    const fresh = [];
    const gather = (record) => {
      if (record.status !== NEW || record.local) return;
      record.local = new Set(record.shape.local.map(({ exported }) => exported));
      record.indirect = new Map(record.shape.indirect.map((entry) => [entry.exported, entry]));
      for (const { specifier, attributes } of record.shape.requests) record.deps.push(load(resolveUrl(specifier, record.url, attributes), attributes));
      for (const dep of record.deps) gather(dep);
      fresh.push(record);
    };
    try {
      gather(root);
      for (const record of fresh) checkNames(record);
      markCycles(root);
      for (const record of fresh) {
        record.status = LINKED;
        if (!record.cyclic) continue;
        record.body = compiled(record)();
        Promise.resolve(record.body.next()).catch(() => {});
      }
    } catch (error) {
      for (const [key, record] of records) if (record.shape && (record.status === NEW || fresh.includes(record))) records.delete(key);
      throw error;
    }
  };

  const finish = (record) => {
    record.status = DONE;
    record.promise = null;
    settleNamespace(record);
  };

  const failed = (record, error) => {
    record.status = DONE;
    record.promise = null;
    record.error = { value: error };
    if (record.shape) explained(error, record, record.url.startsWith('file:') ? files.nearest(fileURLToPath(record.url)) : {});
    return error;
  };

  const runBody = (record) => {
    if (!record.shape) return record.run();
    if (record.cyclic) {
      const ran = record.body.next();
      return record.shape.awaits === null ? undefined : ran;
    }
    return compiled(record)();
  };

  const start = (record) => {
    if (record.error) throw record.error.value;
    if (record.promise) return record.promise;
    if (record.status === DONE || record.status === RUNNING) return null;
    record.status = RUNNING;
    const complete = () => {
      const ran = runBody(record);
      if (record.shape?.awaits === null || !record.shape) {
        finish(record);
        return null;
      }
      return ran;
    };
    try {
      const waits = [...new Set(record.deps.map(start).filter(Boolean))];
      const pending = waits.length > 0 ? Promise.all(waits).then(complete) : complete();
      if (!pending) return null;
      record.promise = pending.then(() => finish(record), (error) => {
        throw failed(record, error);
      });
      record.promise.catch(() => {});
      return record.promise;
    } catch (error) {
      throw failed(record, error);
    }
  };

  const importModule = async (specifier, base, options) => {
    const asked = `${specifier}`;
    if (options !== undefined && (options === null || typeof options !== 'object')) throw new TypeError('The second argument of import() must be an object');
    await null;
    const attributes = { ...options?.with };
    const record = load(resolveUrl(asked, base, attributes), attributes);
    link(record);
    await start(record);
    return namespaceOf(record);
  };

  const waitsAnywhere = (record, seen = new Set()) => {
    if (seen.has(record)) return false;
    seen.add(record);
    return (record.shape !== null && record.shape.awaits !== null) || record.deps.some((dep) => waitsAnywhere(dep, seen));
  };

  const commonView = (record) => {
    const space = namespaceOf(record);
    if (Object.hasOwn(space, 'module.exports')) return space['module.exports'];
    if (!Object.hasOwn(space, 'default') || Object.hasOwn(space, '__esModule')) return space;
    record.view ??= spaceFrom(new Map([...record.bindings, ['__esModule', { record: { shape: null, status: DONE, values: new Map([['__esModule', true]]) }, name: '__esModule' }]]));
    return record.view;
  };

  return {
    importerFor,
    importModule,
    mainDone: () => mainDone,
    stalled: () => {
      const waiting = [...records.values()].filter(({ promise, shape }) => promise && shape && shape.awaits !== null);
      const { url, shape } = waiting.find(({ deps }) => !deps.some((dep) => dep.promise)) ?? waiting[0] ?? { url: mainUrl, shape: { text: '', awaits: 0 } };
      return pointAt(url, shape.text, shape.awaits, shape.awaits + 1).trimEnd();
    },
    runMain: (url, text) => {
      mainUrl = url;
      const record = load(url, {}, text);
      link(record);
      mainDone = start(record);
    },
    requireModule: (module, file, text, parent) => {
      const record = load(pathToFileURL(file).href, {}, text);
      if (record.status === RUNNING && !record.promise) throw codedError(Error, 'ERR_REQUIRE_CYCLE_MODULE', `Cannot require() ES Module ${file} in a cycle.${parent?.filename ? ` (from ${parent.filename})` : ''} A cycle involving require(esm) is not allowed to maintain invariants mandated by the ECMAScript specification. Try making at least part of the dependency in the graph lazily loaded.`);
      link(record);
      if (waitsAnywhere(record)) {
        const requireStack = requireStackOf(parent);
        const error = codedError(Error, 'ERR_REQUIRE_ASYNC_MODULE', `require() cannot be used on an ESM graph with top-level await. Use import() instead. To see where the top-level await comes from, use --experimental-print-required-tla.\nRequired module: ${file}${requireStack.length > 0 ? `\nRequire stack:\n- ${requireStack.join('\n- ')}` : ''}`);
        Object.defineProperty(error, 'requireStack', { value: requireStack, enumerable: false, configurable: true, writable: true });
        throw error;
      }
      start(record);
      return commonView(record);
    },
    checkCycle: (module, parent) => {
      const record = records.get(keyOf(pathToFileURL(module.filename ?? module.id).href));
      if (record?.shape && record.status !== DONE) throw codedError(Error, 'ERR_REQUIRE_CYCLE_MODULE', `Cannot require() ES Module ${module.id} in a cycle.${parent ? ` (from ${parent.filename})` : ''}`);
    },
    syncBuiltins: () => {
      for (const { record, exports } of builtinRecords.values()) {
        if (record.status !== DONE) continue;
        builtinValues(record, exports);
      }
    },
  };
};
