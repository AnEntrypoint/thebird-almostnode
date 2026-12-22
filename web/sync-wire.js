const [STATE, KIND, LENGTH, MORE] = [0, 1, 2, 3];
const [EMPTY, FULL] = [0, 1];
const HEADER_BYTES = 16;
const ROOM_BYTES = 1024 * 1024;

export const FRAMES = Object.freeze({ stdout: 1, stderr: 2, done: 3, failed: 4, alive: 5, killed: 6 });

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const openWire = () => new SharedArrayBuffer(HEADER_BYTES + ROOM_BYTES);

const partsOf = (shared) => ({ flags: new Int32Array(shared, 0, HEADER_BYTES / 4), room: new Uint8Array(shared, HEADER_BYTES) });

const fill = ({ flags, room }, kind, part, more) => {
  room.set(part);
  flags[KIND] = kind;
  flags[LENGTH] = part.length;
  flags[MORE] = more ? 1 : 0;
  Atomics.store(flags, STATE, FULL);
  Atomics.notify(flags, STATE);
};

export const wireWriter = (shared) => {
  const parts = partsOf(shared);
  return (kind, bytes) => {
    let at = 0;
    do {
      while (Atomics.load(parts.flags, STATE) === FULL) Atomics.wait(parts.flags, STATE, FULL);
      const part = bytes.subarray(at, at + parts.room.length);
      at += part.length;
      fill(parts, kind, part, at < bytes.length);
    } while (at < bytes.length);
  };
};

const say = (shared, kind, text) => {
  const parts = partsOf(shared);
  if (Atomics.load(parts.flags, STATE) === EMPTY) fill(parts, kind, encoder.encode(text).subarray(0, parts.room.length), false);
};

export const failWire = (shared, message) => say(shared, FRAMES.failed, message);

export const killWire = (shared) => say(shared, FRAMES.killed, '');

export const joinBytes = (chunks) => {
  if (chunks.length === 1) return chunks[0];
  const whole = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.length;
  }
  return whole;
};

export const wireReader = (shared) => {
  const { flags, room } = partsOf(shared);
  return (ms = Infinity) => {
    const chunks = [];
    for (;;) {
      while (Atomics.load(flags, STATE) !== FULL) if (Atomics.wait(flags, STATE, EMPTY, chunks.length === 0 ? ms : Infinity) === 'timed-out') return null;
      chunks.push(room.slice(0, flags[LENGTH]));
      const kind = flags[KIND];
      const more = flags[MORE] === 1;
      Atomics.store(flags, STATE, EMPTY);
      Atomics.notify(flags, STATE);
      if (!more) return { kind, bytes: joinBytes(chunks) };
    }
  };
};

export const pack = (value, blobs) => {
  const text = encoder.encode(JSON.stringify({ value, sizes: blobs.map((blob) => blob.length) }));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, text.length);
  return joinBytes([size, text, ...blobs]);
};

export const unpack = (bytes) => {
  let at = 4 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const { value, sizes } = JSON.parse(decoder.decode(bytes.subarray(4, at)));
  const blobs = sizes.map((size) => {
    at += size;
    return bytes.slice(at - size, at);
  });
  return { value, blobs };
};

export const textOf = (bytes) => decoder.decode(bytes);
