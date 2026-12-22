import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PATCHES = [
  { what: 'jq clock', from: 'var Module = moduleArg;', to: 'var Module = moduleArg; var Date = moduleArg.Date;' },
  { what: 'jq zone names', from: '            return `UTC${sign}${hours}${minutes}`;\n          };\n          var winterName = extractZone(winterOffset);\n          var summerName = extractZone(summerOffset);', to: '            return `UTC${sign}${hours}${minutes}`;\n          };\n          stringToUTF8(moduleArg.zoneNames[1], std_name, 17); stringToUTF8(moduleArg.zoneNames[2], dst_name, 17); return;' },
  { what: 'jq zone pointers', from: 'var argc = args.length;', to: 'var argc = args.length; var zones = moduleArg.zones = moduleArg.zoneNames.map(stringToUTF8OnStack);' },
  { what: 'jq local time', from: 'HEAP32[tmPtr + 20 >> 2] = date.getYear();', to: 'HEAP32[tmPtr + 20 >> 2] = date.getYear(); HEAP32[tmPtr + 36 >> 2] = -(date.getTimezoneOffset() * 60); HEAPU32[tmPtr + 40 >> 2] = moduleArg.zones[HEAP32[tmPtr + 32 >> 2] > 0 ? 2 : 1];' },
  { what: 'jq universal time', from: 'HEAP32[tmPtr + 24 >> 2] = date.getUTCDay();\n            var start', to: 'HEAP32[tmPtr + 24 >> 2] = date.getUTCDay(); HEAPU32[tmPtr + 40 >> 2] = moduleArg.zones[0];\n            var start' },
  { what: 'jq stack', from: '__indirect_function_table = wasmTable = wasmExports2["I"];', to: '__indirect_function_table = wasmTable = wasmExports2["I"]; moduleArg.widenStack(memory, _emscripten_stack_get_current(), __emscripten_stack_restore);' },
  { what: 'jq console messages', from: 'console.error(message);\n        }, preRun()', to: '}, preRun()' },
  { what: 'jq memory limit', from: 'var getHeapMax = () => 268435456;', to: 'var getHeapMax = () => 16383 * 65536;' },
  { what: 'jq device writes', from: 'for (var i = 0; i < length; i++) {\n              try {\n                output(buffer[offset + i]);\n              } catch (e) {\n                throw new FS.ErrnoError(29);\n              }\n            }', to: 'var i = length;\n            output(buffer.subarray(offset, offset + length));' },
  { what: 'jq device reads', from: 'read(stream, buffer, offset, length, pos) {\n            var bytesRead = 0;', to: 'read(stream, buffer, offset, length, pos) {\n            if (input) return moduleArg.input(buffer.subarray(offset, offset + length));\n            var bytesRead = 0;' },
  { what: 'jq strptime', from: 'var _strptime = (buf, format, tm) => {', to: 'var _strptime = (buf, format, tm) => {\n          var taken = moduleArg.strptime(UTF8ToString(buf), UTF8ToString(format), (at, value) => { HEAP32[tm + at * 4 >> 2] = value; });\n          return taken === null ? 0 : buf + lengthBytesUTF8(taken);' },
  { what: 'jq environment', from: 'preRun() {\n          FS.init(', to: 'preRun() {\n          Object.assign(ENV, moduleArg.environment);\n          FS.init(' },
  { what: 'jq output device', from: 'if (byte != null) stdoutSink.push(byte);', to: 'moduleArg.output(byte);' },
  { what: 'jq error device', from: 'if (byte != null) stderrSink.push(byte);', to: 'moduleArg.errors(byte);' },
  { what: 'jq file system', from: 'whenReady: runtimeInitPromise };', to: 'whenReady: runtimeInitPromise, get files() { return FS; } };' },
];

const MEMORY_SECTION = 5;
const HEADER_BYTES = 8;
const LIMITS = [1, 1, 0x80, 0x02, 0x80, 0x20];
const ROOMY = [1, 1, 0x80, 0x02, 0xff, 0x7f];

export const roomyMemory = (given) => {
  const bytes = Buffer.from(given);
  let at = HEADER_BYTES;
  const number = () => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = bytes[at++];
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
  };
  while (at < bytes.length) {
    const kind = bytes[at++];
    const length = number();
    if (kind === MEMORY_SECTION) {
      if (bytes.subarray(at, at + length).join() !== LIMITS.join()) throw new Error('jq.wasm: the memory limits are not 256 to 4096 pages');
      bytes.set(ROOMY, at);
      return bytes;
    }
    at += length;
  }
  throw new Error('jq.wasm: no memory section');
};

export const jqGlue = (work) => ({
  name: 'jq-glue',
  setup(build) {
    const folder = join(work, 'node_modules', 'jq-wasm', 'dist');
    build.onResolve({ filter: /^jq-glue$/ }, () => ({ path: 'jq-glue', namespace: 'jq-glue' }));
    build.onLoad({ filter: /.*/, namespace: 'jq-glue' }, () => {
      const chunks = readdirSync(folder).filter((name) => /^chunk-.*\.mjs$/.test(name));
      if (chunks.length !== 1) throw new Error(`jq-wasm: expected 1 glue chunk, found ${chunks.length}`);
      let contents = readFileSync(join(folder, chunks[0]), 'utf8');
      for (const { what, from, to } of PATCHES) {
        const found = contents.split(from).length - 1;
        if (found !== 1) throw new Error(`jq-wasm: expected 1 ${what}, found ${found}`);
        contents = contents.replace(from, () => to);
      }
      return { contents: `${contents}\nexport default import_jq.default;\n`, loader: 'js' };
    });
  },
});
