const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

class Stop extends Error {}

const tableOf = (lengths) => {
  const bits = lengths.reduce((most, one) => Math.max(most, one), 0);
  const table = new Uint16Array(1 << bits);
  let code = 0;
  for (let size = 1; size <= bits; size++) {
    for (let symbol = 0; symbol < lengths.length; symbol++) {
      if (lengths[symbol] !== size) continue;
      if (code >= 1 << size) throw new Stop('format');
      let mirrored = 0;
      for (let bit = 0; bit < size; bit++) mirrored |= ((code >> bit) & 1) << (size - 1 - bit);
      for (let at = mirrored; at < table.length; at += 1 << size) table[at] = (symbol << 4) | size;
      code++;
    }
    code <<= 1;
  }
  return { table, bits };
};

const fixedTables = () => ({
  symbols: tableOf(Array.from({ length: 288 }, (_, at) => (at < 144 ? 8 : at < 256 ? 9 : at < 280 ? 7 : 8))),
  distances: tableOf(Array.from({ length: 30 }, () => 5)),
});

export const inflateRaw = (bytes, start = 0) => {
  let output = new Uint8Array(Math.max(1024, (bytes.length - start) * 4));
  let size = 0;
  let at = start;
  let held = 0;
  let count = 0;
  let fixed = null;
  const need = (wanted) => {
    while (count < wanted) {
      if (at >= bytes.length) throw new Stop('truncated');
      held |= bytes[at++] << count;
      count += 8;
    }
  };
  const take = (wanted) => {
    if (!wanted) return 0;
    need(wanted);
    const value = held & ((1 << wanted) - 1);
    held >>>= wanted;
    count -= wanted;
    return value;
  };
  const symbolOf = ({ table, bits }) => {
    while (count < bits && at < bytes.length) {
      held |= bytes[at++] << count;
      count += 8;
    }
    const entry = table[held & ((1 << bits) - 1)];
    const used = entry & 15;
    if (!used) throw new Stop(count < bits ? 'truncated' : 'format');
    if (used > count) throw new Stop('truncated');
    held >>>= used;
    count -= used;
    return entry >> 4;
  };
  const room = (wanted) => {
    if (size + wanted <= output.length) return;
    const larger = new Uint8Array(Math.max(output.length * 2, size + wanted));
    larger.set(output.subarray(0, size));
    output = larger;
  };
  const dynamicTables = () => {
    const [literals, distances, codes] = [take(5) + 257, take(5) + 1, take(4) + 4];
    const sizes = new Array(19).fill(0);
    for (let index = 0; index < codes; index++) sizes[CODE_ORDER[index]] = take(3);
    const coded = tableOf(sizes);
    const lengths = [];
    while (lengths.length < literals + distances) {
      const symbol = symbolOf(coded);
      if (symbol < 16) lengths.push(symbol);
      else {
        if (symbol === 16 && !lengths.length) throw new Stop('format');
        const value = symbol === 16 ? lengths.at(-1) : 0;
        for (let left = symbol === 16 ? 3 + take(2) : symbol === 17 ? 3 + take(3) : 11 + take(7); left > 0; left--) lengths.push(value);
      }
    }
    if (lengths.length > literals + distances) throw new Stop('format');
    return { symbols: tableOf(lengths.slice(0, literals)), distances: tableOf(lengths.slice(literals)) };
  };
  const stored = () => {
    at -= count >> 3;
    held = count = 0;
    if (at + 4 > bytes.length) throw new Stop('truncated');
    const length = bytes[at] | (bytes[at + 1] << 8);
    if ((length ^ (bytes[at + 2] | (bytes[at + 3] << 8))) !== 0xffff) throw new Stop('format');
    at += 4;
    const part = bytes.subarray(at, at + length);
    room(part.length);
    output.set(part, size);
    size += part.length;
    at += part.length;
    if (part.length < length) throw new Stop('truncated');
  };
  const compressed = ({ symbols, distances }) => {
    for (;;) {
      const symbol = symbolOf(symbols);
      if (symbol === 256) return;
      if (symbol < 256) {
        if (size === output.length) room(1);
        output[size++] = symbol;
        continue;
      }
      if (symbol > 285) throw new Stop('format');
      const length = LENGTH_BASE[symbol - 257] + take(LENGTH_EXTRA[symbol - 257]);
      const code = symbolOf(distances);
      if (code > 29) throw new Stop('format');
      const distance = DISTANCE_BASE[code] + take(code < 2 ? 0 : (code >> 1) - 1);
      if (distance > size) throw new Stop('format');
      room(length);
      for (let left = length; left > 0; left--, size++) output[size] = output[size - distance];
    }
  };
  let state = 'done';
  try {
    let last = false;
    while (!last) {
      last = take(1) === 1;
      const kind = take(2);
      if (kind === 3) throw new Stop('format');
      if (kind === 0) stored();
      else compressed(kind === 1 ? (fixed ??= fixedTables()) : dynamicTables());
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    state = error.message;
  }
  return { data: output.subarray(0, size), end: at - (count >> 3), state };
};
