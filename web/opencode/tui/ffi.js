const PAGE = 65536;
const SCRATCH = 1 << 20;

const native = { exports: null, memory: null, table: null, scratch: 0, used: 0, slots: [] };

export const FFIType = Object.fromEntries(['char', 'int8_t', 'i8', 'uint8_t', 'u8', 'int16_t', 'i16', 'uint16_t', 'u16', 'int32_t', 'i32', 'int', 'uint32_t', 'u32', 'int64_t', 'i64', 'uint64_t', 'u64', 'double', 'f64', 'float', 'f32', 'bool', 'ptr', 'pointer', 'void', 'cstring', 'function', 'usize', 'callback', 'buffer'].map((name) => [name, name]));

const POINTERS = new Set(['ptr', 'pointer', 'buffer', 'function', 'callback', 'cstring']);
const WIDE = new Set(['u64', 'uint64_t', 'i64', 'int64_t']);
const valueType = (type) => (WIDE.has(type) ? 0x7e : type === 'f32' || type === 'float' ? 0x7d : type === 'f64' || type === 'double' ? 0x7c : 0x7f);

export const attach = (instance, table) => {
  native.exports = instance.exports;
  native.memory = instance.exports.memory;
  native.table = table;
  native.scratch = native.exports.thebird_alloc(SCRATCH);
};

export const memoryPages = () => native.memory.buffer.byteLength / PAGE;

const reserve = (length, spilled) => {
  const size = (length + 15) & ~15;
  if (native.used + size <= SCRATCH) {
    const address = native.scratch + native.used;
    native.used += size;
    return address;
  }
  const address = native.exports.thebird_alloc(size || 16);
  if (!address) throw new RangeError(`OpenTUI has no memory left for ${length} bytes`);
  spilled.push(address);
  return address;
};

const bytesOf = (value) => {
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError(`OpenTUI passed ${Object.prototype.toString.call(value)} as a pointer`);
};

const borrow = (value, copies, spilled) => {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  const bytes = bytesOf(value);
  if (bytes.buffer === native.memory.buffer) return bytes.byteOffset;
  const same = copies.find(({ source }) => source.buffer === bytes.buffer && source.byteOffset === bytes.byteOffset && source.byteLength === bytes.byteLength);
  if (same) return same.address;
  const address = reserve(bytes.byteLength, spilled);
  new Uint8Array(native.memory.buffer, address, bytes.byteLength).set(bytes);
  copies.push({ source: bytes, address });
  return address;
};

const scalar = (type) => {
  if (WIDE.has(type)) return (value) => BigInt(value);
  if (type === 'bool') return (value) => (value ? 1 : 0);
  return (value) => Number(value);
};

const reading = (type) => {
  if (type === 'void') return () => undefined;
  if (type === 'bool') return (value) => (value & 0xff) !== 0;
  if (type === 'u8' || type === 'uint8_t') return (value) => value & 0xff;
  if (type === 'u16' || type === 'uint16_t') return (value) => value & 0xffff;
  if (type === 'u32' || type === 'uint32_t') return (value) => value >>> 0;
  if (type === 'u64' || type === 'uint64_t') return (value) => BigInt.asUintN(64, value);
  if (POINTERS.has(type)) return (value) => (value === 0 ? null : value >>> 0);
  return (value) => value;
};

const bind = (fn, args, returns) => {
  const converters = args.map((type) => (POINTERS.has(type) ? null : scalar(type)));
  const read = reading(returns);
  return (...given) => {
    const mark = native.used;
    const copies = [];
    const spilled = [];
    try {
      const passed = converters.map((convert, index) => (convert ? convert(given[index]) : borrow(given[index], copies, spilled)));
      const result = fn(...passed);
      for (const { source, address } of copies) source.set(new Uint8Array(native.memory.buffer, address, source.byteLength));
      return read(result);
    } finally {
      native.used = mark;
      for (const address of spilled) native.exports.thebird_free(address);
    }
  };
};

const leb = (value) => (value < 0x80 ? [value] : [(value & 0x7f) | 0x80, ...leb(value >>> 7)]);
const section = (id, body) => [id, ...leb(body.length), ...body];

const exported = (callback, args, returns) => {
  const results = returns === 'void' ? [] : [valueType(returns)];
  const signature = [0x60, ...leb(args.length), ...args.map(valueType), ...leb(results.length), ...results];
  const bytes = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...section(1, [1, ...signature]), ...section(2, [1, 1, 0x65, 1, 0x66, 0, 0]), ...section(7, [1, 1, 0x66, 0, 0])]);
  return new WebAssembly.Instance(new WebAssembly.Module(bytes), { e: { f: callback } }).exports.f;
};

const createCallback = (callback, { args = [], returns = 'void' }) => {
  const readers = args.map((type) => (POINTERS.has(type) ? (value) => value >>> 0 : reading(type)));
  const write = returns === 'void' ? () => undefined : scalar(returns);
  const thunk = exported((...raw) => write(callback(...raw.map((value, index) => readers[index](value)))), args, returns);
  const index = native.slots.pop() ?? native.table.grow(1);
  native.table.set(index, thunk);
  let open = true;
  return {
    get ptr() {
      return open ? index : null;
    },
    threadsafe: false,
    close() {
      if (!open) return;
      open = false;
      native.table.set(index, null);
      native.slots.push(index);
    },
  };
};

const missing = (name) => () => {
  throw new Error(`OpenTUI's ${name} is not part of the page's build`);
};

export const dlopen = (_path, symbols) => {
  const bound = {};
  for (const [name, { args = [], returns = 'void' }] of Object.entries(symbols)) bound[name] = native.exports[name] ? bind(native.exports[name], args, returns) : missing(name);
  return { symbols: bound, createCallback, close() {} };
};

export const viewMemory = (View, pointer, byteLength) => new View(native.memory.buffer, Number(pointer), byteLength / View.BYTES_PER_ELEMENT);
export const toArrayBuffer = (pointer, offset = 0, length) => native.memory.buffer.slice(Number(pointer) + offset, Number(pointer) + offset + length);
export const toPointer = (value) => Number(value);
export const ptr = () => {
  throw new Error('OpenTUI in the page lends memory only for the length of one call');
};
export const ffiBool = (value) => (value ? 1 : 0);
export const trimNodeFFIOutputBytes = (buffer, length) => (length === buffer.byteLength ? buffer : buffer.slice(0, length));
export const usesBunFFI = false;
export const suffix = 'wasm';
