import { join, textOf, utf8 } from './bytes.js';

const NEWLINE = 10;
const HELD = '\0bytes';
const sum = (sizes) => sizes.reduce((total, size) => total + size, 0);

const encode = (data) => {
  const parts = [];
  const text = utf8(JSON.stringify(data, function hold(name, value) {
    return this[name] instanceof Uint8Array ? { [HELD]: parts.push(this[name]) - 1 } : value;
  }));
  return join(utf8(`${[text, ...parts].map(({ length }) => length)}\n`), text, ...parts);
};

const decode = (bytes, [size, ...sizes]) => {
  let at = size;
  const parts = sizes.map((length) => bytes.subarray(at, at += length));
  return JSON.parse(textOf(bytes.subarray(0, size)), (_, value) => (value !== null && typeof value === 'object' && HELD in value ? parts[value[HELD]] : value));
};

export const framePort = (send, close = () => {}) => {
  let held = [];
  let size = 0;
  let sizes = null;
  const hold = (...parts) => {
    held = parts;
    size = sum(parts.map(({ length }) => length));
  };
  const whole = () => {
    hold(join(...held, new Uint8Array(0)));
    return held[0];
  };
  const port = {
    onmessage: null,
    postMessage: (data) => send(encode(data)),
    close,
    take(bytes) {
      hold(...held, bytes);
      for (;;) {
        if (sizes === null) {
          const all = whole();
          const end = all.indexOf(NEWLINE);
          if (end === -1) return;
          sizes = textOf(all.subarray(0, end)).split(',').map(Number);
          hold(all.subarray(end + 1));
        }
        const total = sum(sizes);
        if (size < total) return;
        const all = whole();
        const data = decode(all, sizes);
        sizes = null;
        hold(all.subarray(total));
        port.onmessage({ data, ports: [] });
      }
    },
  };
  return port;
};
