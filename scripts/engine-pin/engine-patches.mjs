import { readFileSync } from 'node:fs';

const LEGACY_CALLABLE = `
export function legacyCallable(Base) {
  function Wrapped(...args) {
    if (new.target) return Reflect.construct(Base, args, new.target);
    if (this === undefined || this === null) throw new TypeError('Class constructor ' + Base.name + ' cannot be invoked without new');
    const NewTarget = function () {};
    NewTarget.prototype = Object.getPrototypeOf(this);
    const fresh = Reflect.construct(Base, args, NewTarget);
    for (const key of Reflect.ownKeys(fresh)) Object.defineProperty(this, key, Object.getOwnPropertyDescriptor(fresh, key));
  }
  Object.defineProperty(Wrapped, 'name', { value: Base.name });
  Object.setPrototypeOf(Wrapped, Base);
  Wrapped.prototype = Base.prototype;
  Object.defineProperty(Base.prototype, 'constructor', { value: Wrapped, writable: true, configurable: true });
  return Wrapped;
}
`;

const STREAM_TAIL = `
for (const key of Object.getOwnPropertyNames(BufferPolyfill)) {
  if (['length', 'name', 'prototype'].includes(key)) continue;
  const descriptor = Object.getOwnPropertyDescriptor(BufferPolyfill, key);
  if (descriptor.configurable) Object.defineProperty(BufferPolyfill, key, { ...descriptor, enumerable: true });
}
const ReadableW = legacyCallable(Readable);
const WritableW = legacyCallable(Writable);
const DuplexW = legacyCallable(Duplex);
const PassThroughW = legacyCallable(PassThrough);
const TransformW = legacyCallable(Transform);
const StreamW = legacyCallable(Stream);
const streamEnded = (stream) => stream.writableFinished === true || stream.readableEnded === true || stream.destroyed === true;
export function finished(stream, options, callback) {
  if (typeof options === 'function') callback = options;
  let done = false;
  const settle = (error) => {
    if (done) return;
    done = true;
    stream.removeListener('error', onError);
    stream.removeListener('end', onEnd);
    stream.removeListener('finish', onEnd);
    stream.removeListener('close', onEnd);
    callback(error);
  };
  const onError = (error) => settle(error);
  const onEnd = () => settle();
  stream.on('error', onError);
  stream.on('end', onEnd);
  stream.on('finish', onEnd);
  stream.on('close', onEnd);
  if (streamEnded(stream)) setTimeout(onEnd, 0);
  return () => {
    done = true;
  };
}
export function pipeline(...args) {
  const callback = typeof args[args.length - 1] === 'function' ? args.pop() : () => {};
  const streams = args.length === 1 && Array.isArray(args[0]) ? args[0].slice() : args;
  if (streams.length && !streams[0].on && (streams[0][Symbol.asyncIterator] || streams[0][Symbol.iterator])) streams[0] = ReadableW.from(streams[0]);
  let finishedOnce = false;
  const finish = (error) => {
    if (finishedOnce) return;
    finishedOnce = true;
    if (error) for (const stream of streams) stream.destroy?.(error);
    callback(error);
  };
  streams.forEach((stream, index) => {
    stream.on('error', finish);
    if (index < streams.length - 1) stream.pipe(streams[index + 1]);
  });
  const last = streams[streams.length - 1];
  finished(last, (error) => finish(error));
  return last;
}
export const promises = {
  pipeline: (...streams) => new Promise((resolve, reject) => pipeline(...streams, (error) => (error ? reject(error) : resolve()))),
  finished: (stream, options) => new Promise((resolve, reject) => finished(stream, options ?? {}, (error) => (error ? reject(error) : resolve()))),
};
export const getDefaultHighWaterMark = (objectMode) => (objectMode ? 16 : 65536);
export const setDefaultHighWaterMark = () => {};
Object.assign(StreamW, { getDefaultHighWaterMark, setDefaultHighWaterMark, Readable: ReadableW, Writable: WritableW, Duplex: DuplexW, Transform: TransformW, PassThrough: PassThroughW, Stream: StreamW, pipeline, finished, promises });
export { ReadableW as Readable, WritableW as Writable, DuplexW as Duplex, PassThroughW as PassThrough, TransformW as Transform, StreamW as Stream };
export default StreamW;
`;

const EVENTS_TAIL = `
const EventEmitterW = legacyCallable(EventEmitter);
for (const key of Object.getOwnPropertyNames(events)) {
  if (['length', 'name', 'prototype'].includes(key)) continue;
  Object.defineProperty(EventEmitterW, key, Object.getOwnPropertyDescriptor(events, key));
}
EventEmitterW.EventEmitter = EventEmitterW;
export { EventEmitterW as EventEmitter };
export default EventEmitterW;
`;

const replaceOnce = (text, from, to, file) => {
  const index = text.indexOf(from);
  if (index < 0 || text.indexOf(from, index + 1) >= 0) throw new Error(`engine patch: ${JSON.stringify(from)} must occur exactly once in ${file}`);
  return text.slice(0, index) + to + text.slice(index + from.length);
};

const PATCHES = {
  'shims/events.ts': (text, file) => {
    text = replaceOnce(text, 'export class EventEmitter {', 'class EventEmitter {', file);
    text = replaceOnce(text, 'return this.addListener(event, listener);\n  }\n\n  addListener', 'return EventEmitter.prototype.addListener.call(this, event, listener);\n  }\n\n  addListener', file);
    text = replaceOnce(text, 'return this.removeListener(event, listener);', 'return EventEmitter.prototype.removeListener.call(this, event, listener);', file);
    text = replaceOnce(text, 'export default events;', EVENTS_TAIL, file);
    return text + LEGACY_CALLABLE;
  },
  'shims/stream.ts': (text, file) => {
    text = replaceOnce(text, "import { EventEmitter } from './events';", "import { EventEmitter, legacyCallable } from './events';", file);
    for (const name of ['Readable', 'Writable', 'Duplex', 'PassThrough', 'Transform', 'Stream']) {
      text = replaceOnce(text, `export class ${name} extends`, `class ${name} extends`, file);
    }
    text = replaceOnce(text, /export const promises = \{[\s\S]*?\n\};\n/.exec(text)?.[0] ?? '\0', '', file);
    text = replaceOnce(text, /export function pipeline\([\s\S]*?\n\}\n/.exec(text)?.[0] ?? '\0', '', file);
    text = replaceOnce(text, /export function finished\([\s\S]*?\n\}\n/.exec(text)?.[0] ?? '\0', '', file);
    text = replaceOnce(text, '(Stream as unknown as Record<string, unknown>).pipeline = pipeline;\n', '', file);
    text = replaceOnce(text, '(Stream as unknown as Record<string, unknown>).finished = finished;\n', '', file);
    text = replaceOnce(text, '(Stream as unknown as Record<string, unknown>).promises = promises;\n', '', file);
    return replaceOnce(text, 'export default Stream;', STREAM_TAIL, file);
  },
  'frameworks/code-transforms.ts': (text, file) => {
    const from = /export function transformEsmToCjsSimple\(code: string\): string \{[\s\S]*?\n\}\n/.exec(text)?.[0] ?? '\0';
    text = replaceOnce(text, from, `const thebirdEsmTransform = createEsmTransform((code: string, options: any) => acorn.parse(code, options) as any);
export function transformEsmToCjsSimple(code: string): string {
  try {
    return thebirdEsmTransform(code);
  } catch {
    return transformEsmToCjsRegex(code);
  }
}
`, file);
    return `import { createEsmTransform } from 'thebird-esm-transform';\n${text}`;
  },
  'runtime.ts': (text, file) => {
    text = replaceOnce(text, 'const builtinModules: Record<string, unknown> = {', 'export const builtinModules: Record<string, unknown> = {', file);
    text = replaceOnce(text, "              const fullPath = pathShim.join(searchDir, resolved[0]);\n              if (vfs.existsSync(fullPath)) return fullPath;", "              if (!resolved[0].startsWith('.') && !resolved[0].startsWith('/')) return resolveModule(resolved[0], searchDir);\n              const fullPath = pathShim.join(searchDir, resolved[0]);\n              if (vfs.existsSync(fullPath)) return fullPath;", file);
    text = replaceOnce(text, "    // Relative paths\n    if (id.startsWith('./')", "    if (id === '.' || id === '..' || id.endsWith('/..') || id.endsWith('/.')) id += '/';\n    // Relative paths\n    if (id.startsWith('./')", file);
    text = replaceOnce(text, "        // Directory - look for index.js\n        const indexPath = pathShim.join(resolved, 'index.js');\n        if (vfs.existsSync(indexPath)) {\n          resolutionCache.set(cacheKey, indexPath);\n          return indexPath;\n        }\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json'];", "        const viaMain = resolveDirectory(resolved);\n        if (viaMain) {\n          resolutionCache.set(cacheKey, viaMain);\n          return viaMain;\n        }\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json', '.cjs', '.mjs', '.node'];", file);
    text = replaceOnce(text, "    // Helper to try resolving a path with extensions\n    const tryResolveFile = (basePath: string): string | null => {", "    function resolveDirectory(directory: string): string | null {\n      const manifest = getParsedPackageJson(pathShim.join(directory, 'package.json'));\n      const entries = [manifest?.main, manifest?.module, 'index'].filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);\n      for (const entry of entries) {\n        const target = pathShim.join(directory, entry);\n        for (const candidate of [target, `${target}.js`, `${target}.json`, `${target}.cjs`, `${target}.mjs`, pathShim.join(target, 'index.js')]) {\n          if (vfs.existsSync(candidate) && vfs.statSync(candidate).isFile()) return candidate;\n        }\n      }\n      return null;\n    }\n\n    // Helper to try resolving a path with extensions\n    const tryResolveFile = (basePath: string): string | null => {", file);
    text = replaceOnce(text, "        // Directory - look for index.js\n        const indexPath = pathShim.join(basePath, 'index.js');\n        if (vfs.existsSync(indexPath)) {\n          return indexPath;\n        }\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json', '.node'];", "        const viaMain = resolveDirectory(basePath);\n        if (viaMain) return viaMain;\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json', '.node', '.cjs', '.mjs'];", file);
    text = replaceOnce(text, "    const tryResolveFromNodeModules = (nodeModulesDir: string, moduleId: string): string | null => {\n", "    const tryResolveFromNodeModules = (nodeModulesDir: string, rawModuleId: string): string | null => {\n      const moduleId = rawModuleId.replace(/\\/+$/, '');\n", file);
    text = replaceOnce(text, "          if (typeof pkg.browser === 'string') {\n            main = pkg.browser;\n          }\n          if (!main && pkg.module) {\n            // module field is used by ESM-only packages (e.g., estree-walker)\n            main = pkg.module as string;\n          }\n          if (!main) {\n            main = pkg.main || 'index.js';\n          }", "          main = (pkg.main as string | undefined) || (pkg.module as string | undefined) || 'index.js';", file);
    return text;
  },
  'shims/crypto.ts': (text, file) => {
    text = replaceOnce(text, "    this.key = typeof key === 'string' ? Buffer.from(key) : key;", "    this.key = typeof key === 'string' ? Buffer.from(key) : key instanceof KeyObject ? (key.export() as Buffer) : key;", file);
    for (const kind of ['Public', 'Private']) {
      text = replaceOnce(text, `export function create${kind}Key(key: KeyLike): KeyObject {\n`, `export function create${kind}Key(key: KeyLike): KeyObject {\n  requirePem(key);\n`, file);
    }
    text += '\nexport const webcrypto = globalThis.crypto;\nexport const subtle = globalThis.crypto?.subtle;\n';
    return replaceOnce(text, 'export function createSecretKey(', `function requirePem(key: unknown): void {
  if (key instanceof KeyObject) return;
  const raw = key !== null && typeof key === 'object' && 'key' in (key as object) ? (key as { key: unknown }).key : key;
  const text = typeof raw === 'string' ? raw : raw instanceof KeyObject ? '-----BEGIN' : new TextDecoder().decode(raw as Uint8Array);
  if (!text.includes('-----BEGIN')) {
    const error = new Error('error:1E08010C:DECODER routines::unsupported') as Error & { code: string };
    error.code = 'ERR_OSSL_UNSUPPORTED';
    throw error;
  }
}

export function createSecretKey(`, file);
  },
};

export const enginePatches = {
  name: 'thebird-engine-patches',
  setup(build) {
    build.onLoad({ filter: /almostnode[\\/]src[\\/](shims[\\/](events|stream|crypto)|runtime|frameworks[\\/]code-transforms)\.ts$/ }, (args) => {
      const key = args.path.replace(/\\/g, '/').replace(/^.*almostnode\/src\//, '');
      const patch = PATCHES[key];
      if (!patch) return undefined;
      return { contents: patch(readFileSync(args.path, 'utf8'), key), loader: 'ts' };
    });
  },
};
