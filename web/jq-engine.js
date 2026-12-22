import { mountPage } from './jq-files.js';
import { strptime } from './strptime.js';
import { zonedDate, zoneNames, zoneOf } from './zoned-date.js';

const WASM_URL = new URL('./vendor/jq/jq.wasm', import.meta.url);
const FIRST_ROOM = 4096;
const STACK_BYTES = 8 * 1024 * 1024;

let engine = null;

const loadEngine = () => {
  engine ??= (async () => {
    const [{ loadJq }, module] = await Promise.all([
      import('./vendor/jq/jq.js'),
      fetch(WASM_URL).then(async (response) => {
        if (!response.ok) throw new Error(`could not load jq.wasm: HTTP ${response.status}`);
        return WebAssembly.compile(await response.arrayBuffer());
      }),
    ]);
    return { loadJq, module };
  })();
  engine.catch(() => {
    engine = null;
  });
  return engine;
};

export class OutputLimit extends Error {}
export class ReaderLeft extends Error {}

const sink = (limit, reader = null) => {
  let bytes = new Uint8Array(FIRST_ROOM);
  let length = 0;
  return {
    put: (part) => {
      if (length + part.length > bytes.length) {
        const grown = new Uint8Array(Math.max(bytes.length * 2, length + part.length));
        grown.set(bytes.subarray(0, length));
        bytes = grown;
      }
      bytes.set(part, length);
      length += part.length;
      if (reader?.left(part)) throw new ReaderLeft('the reader left');
      if (length > limit) throw new OutputLimit(`stopped after ${limit} bytes of output, the most the in-page shell collects`);
    },
    bytes: () => bytes.subarray(0, length),
  };
};

const widenStack = (memory, base, restore) => {
  const words = new Uint32Array(memory.buffer, 0, base >> 2);
  const heapStart = words.indexOf(base);
  if (heapStart === -1 || words.indexOf(base, heapStart + 1) !== -1) throw new Error('jq.wasm keeps its heap where the in-page shell does not expect it');
  words[heapStart] = base + STACK_BYTES;
  restore(base + STACK_BYTES);
};

export const runJq = async ({ args, input, extras, cwd, environment, merged, limit, reader }) => {
  const { loadJq, module } = await loadEngine();
  const output = sink(limit, reader);
  const errors = merged ? output : sink(limit);
  const zone = zoneOf(environment);
  const ZonedDate = zonedDate(zone);
  let taken = 0;
  let given = null;
  const jq = await loadJq({
    environment,
    Date: ZonedDate,
    zoneNames: ['UTC', ...zoneNames(zone)],
    strptime: (text, format, set) => strptime(text, format, set, ZonedDate),
    input: (room) => {
      given ??= input();
      const part = given.subarray(taken, taken + room.length);
      room.set(part);
      taken += part.length;
      return part.length;
    },
    output: output.put,
    errors: errors.put,
    thisProgram: 'jq',
    widenStack,
    print: () => {},
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(module, imports).then((instance) => done(instance, module));
      return {};
    },
  });
  const { files } = jq;
  mountPage(files);
  for (const [path, bytes] of extras) {
    files.mkdirTree(path.slice(0, path.lastIndexOf('/')) || '/');
    files.writeFile(path, bytes);
  }
  files.chdir(cwd);
  let status = null;
  let failure = null;
  try {
    status = jq.callMain([...args]);
  } catch (error) {
    failure = error;
  }
  return { status, failure, taken, output: output.bytes(), errors: merged ? new Uint8Array(0) : errors.bytes() };
};
