import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const EVENTS_SOURCE = `
import EventEmitterBase from 'events';

export type EventListener = (...args: any[]) => void;

const EventEmitter: any = EventEmitterBase;
EventEmitter.errorMonitor = EventEmitter.errorMonitor ?? Symbol('events.errorMonitor');
EventEmitter.captureRejectionSymbol = EventEmitter.captureRejectionSymbol ?? Symbol.for('nodejs.rejection');
EventEmitter.getEventListeners = (emitter: any, event: string) => emitter.listeners(event);
EventEmitter.setMaxListeners = (count: number, ...targets: any[]) => {
  for (const target of targets) target.setMaxListeners?.(count);
};
EventEmitter.addAbortListener = (signal: any, listener: any) => {
  signal.addEventListener('abort', listener, { once: true });
  return { [Symbol.dispose ?? Symbol.for('Symbol.dispose')]: () => signal.removeEventListener('abort', listener) };
};
EventEmitter.on = (emitter: any, event: string) => {
  const queue: any[][] = [];
  const waiting: Array<(value: IteratorResult<any[]>) => void> = [];
  emitter.on(event, (...args: any[]) => {
    const next = waiting.shift();
    if (next) next({ value: args, done: false });
    else queue.push(args);
  });
  return {
    next: () => (queue.length ? Promise.resolve({ value: queue.shift()!, done: false }) : new Promise<IteratorResult<any[]>>((resolve) => waiting.push(resolve))),
    return: () => Promise.resolve({ value: undefined, done: true }),
    [Symbol.asyncIterator]() {
      return this;
    },
  };
};

export { EventEmitter };
export default EventEmitter;
`;

const STREAM_TAIL = `
for (const key of Object.getOwnPropertyNames(BufferPolyfill)) {
  if (['length', 'name', 'prototype'].includes(key)) continue;
  const descriptor = Object.getOwnPropertyDescriptor(BufferPolyfill, key);
  if (descriptor.configurable) Object.defineProperty(BufferPolyfill, key, { ...descriptor, enumerable: true });
}
const StreamW = readableStream.Stream;
const ReadableW = readableStream.Readable;
const WritableW = readableStream.Writable;
const DuplexW = readableStream.Duplex;
const TransformW = readableStream.Transform;
const PassThroughW = readableStream.PassThrough;
export const pipeline = readableStream.pipeline;
export const finished = readableStream.finished;
export const promises = readableStream.promises;
export const getDefaultHighWaterMark = (objectMode) => (objectMode ? 16 : 65536);
export const setDefaultHighWaterMark = () => {};
Object.assign(StreamW, { getDefaultHighWaterMark, setDefaultHighWaterMark, Readable: ReadableW, Writable: WritableW, Duplex: DuplexW, Transform: TransformW, PassThrough: PassThroughW, Stream: StreamW, pipeline, finished, addAbortSignal: readableStream.addAbortSignal, compose: readableStream.compose, destroy: readableStream.destroy, isReadable: readableStream.isReadable, isDisturbed: readableStream.isDisturbed, isErrored: readableStream.isErrored });
export { ReadableW as Readable, WritableW as Writable, DuplexW as Duplex, PassThroughW as PassThrough, TransformW as Transform, StreamW as Stream };
export default StreamW;
`;

const replaceOnce = (text, from, to, file) => {
  const index = text.indexOf(from);
  if (index < 0 || text.indexOf(from, index + 1) >= 0) throw new Error(`engine patch: ${JSON.stringify(from)} must occur exactly once in ${file}`);
  return text.slice(0, index) + to + text.slice(index + from.length);
};

const PATCHES = {
  'shims/events.ts': () => EVENTS_SOURCE,
  'shims/stream.ts': (text, file) => {
    text = replaceOnce(text, "import { EventEmitter } from './events';", "import { EventEmitter } from './events';\nimport readableStream from 'readable-stream';", file);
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
    text = replaceOnce(text, "}).call(this);\n})`;\n\n      let fn;", "}).call($exports);\n})`;\n\n      let fn;", file);
    text = replaceOnce(text, "}).call(this);\n})`;\n\n      // Create dynamic import function for this module context\n      const dynamicImport = createDynamicImport(require);", "}).call($exports);\n})`;\n\n      // Create dynamic import function for this module context\n      const dynamicImport = createDynamicImport(require);", file);
    text = replaceOnce(text, 'const builtinModules: Record<string, unknown> = {', 'export const builtinModules: Record<string, unknown> = {', file);
    text = replaceOnce(text, "              const fullPath = pathShim.join(searchDir, resolved[0]);\n              if (vfs.existsSync(fullPath)) return fullPath;", "              if (!resolved[0].startsWith('.') && !resolved[0].startsWith('/')) return resolveModule(resolved[0], searchDir);\n              const fullPath = pathShim.join(searchDir, resolved[0]);\n              if (vfs.existsSync(fullPath)) return fullPath;", file);
    text = replaceOnce(text, "    // Relative paths\n    if (id.startsWith('./')", "    if (id === '.' || id === '..' || id.endsWith('/..') || id.endsWith('/.')) id += '/';\n    // Relative paths\n    if (id.startsWith('./')", file);
    text = replaceOnce(text, "        // Directory - look for index.js\n        const indexPath = pathShim.join(resolved, 'index.js');\n        if (vfs.existsSync(indexPath)) {\n          resolutionCache.set(cacheKey, indexPath);\n          return indexPath;\n        }\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json'];", "        for (const ext of ['.js', '.json', '.cjs', '.mjs', '.node']) {\n          if (vfs.existsSync(resolved + ext) && vfs.statSync(resolved + ext).isFile()) {\n            resolutionCache.set(cacheKey, resolved + ext);\n            return resolved + ext;\n          }\n        }\n        const viaMain = resolveDirectory(resolved);\n        if (viaMain) {\n          resolutionCache.set(cacheKey, viaMain);\n          return viaMain;\n        }\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json', '.cjs', '.mjs', '.node'];", file);
    text = replaceOnce(text, "    // Helper to try resolving a path with extensions\n    const tryResolveFile = (basePath: string): string | null => {", "    function resolveDirectory(directory: string): string | null {\n      const manifest = getParsedPackageJson(pathShim.join(directory, 'package.json'));\n      const entries = [manifest?.main, manifest?.module, 'index'].filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);\n      for (const entry of entries) {\n        const target = pathShim.join(directory, entry);\n        for (const candidate of [target, `${target}.js`, `${target}.json`, `${target}.cjs`, `${target}.mjs`, pathShim.join(target, 'index.js')]) {\n          if (vfs.existsSync(candidate) && vfs.statSync(candidate).isFile()) return candidate;\n        }\n      }\n      return null;\n    }\n\n    // Helper to try resolving a path with extensions\n    const tryResolveFile = (basePath: string): string | null => {", file);
    text = replaceOnce(text, "        // Directory - look for index.js\n        const indexPath = pathShim.join(basePath, 'index.js');\n        if (vfs.existsSync(indexPath)) {\n          return indexPath;\n        }\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json', '.node'];", "        for (const ext of ['.js', '.json', '.cjs', '.mjs', '.node']) {\n          if (vfs.existsSync(basePath + ext) && vfs.statSync(basePath + ext).isFile()) return basePath + ext;\n        }\n        const viaMain = resolveDirectory(basePath);\n        if (viaMain) return viaMain;\n      }\n\n      // Try with extensions\n      const extensions = ['.js', '.json', '.node', '.cjs', '.mjs'];", file);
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

export const enginePatches = (work) => ({
  name: 'thebird-engine-patches',
  setup(build) {
    const fromReadableStream = (importer) => /[\\/]readable-stream[\\/]/.test(importer);
    build.onResolve({ filter: /^process\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-process.js') } : undefined));
    build.onResolve({ filter: /^buffer\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-buffer.js') } : undefined));
    build.onLoad({ filter: /almostnode[\\/]src[\\/](shims[\\/](events|stream|crypto)|runtime|frameworks[\\/]code-transforms)\.ts$/ }, (args) => {
      const key = args.path.replace(/\\/g, '/').replace(/^.*almostnode\/src\//, '');
      const patch = PATCHES[key];
      if (!patch) return undefined;
      return { contents: patch(readFileSync(args.path, 'utf8'), key), loader: 'ts' };
    });
  },
});
