import EventEmitter from 'npm:events';

const emitter = (stream) => {
  for (const name of ['on', 'once', 'off', 'emit', 'listenerCount']) delete stream[name];
  Object.setPrototypeOf(stream, EventEmitter.prototype);
  EventEmitter.call(stream);
  return stream;
};

export const openTty = ({ cols, rows, output }) => {
  const stdout = Object.assign(emitter(process.stdout), {
    fd: undefined,
    isTTY: true,
    columns: cols,
    rows,
    writable: true,
    destroyed: false,
    writableEnded: false,
    writableNeedDrain: false,
    writableLength: 0,
    writableCorked: 0,
    errored: null,
    getColorDepth: () => 24,
    hasColors: () => true,
    write: (chunk, encoding, done) => {
      output(typeof chunk === 'string' ? chunk : chunk.slice());
      const finished = typeof encoding === 'function' ? encoding : done;
      if (finished) queueMicrotask(() => finished());
      return true;
    },
    cork: () => {},
    uncork: () => {},
  });
  let text = false;
  const stdin = Object.assign(emitter(process.stdin), {
    isTTY: true,
    isRaw: false,
    readable: true,
    readableEncoding: null,
    setRawMode(on) {
      this.isRaw = on;
      return this;
    },
    setEncoding(encoding) {
      text = true;
      this.readableEncoding = encoding;
      return this;
    },
    resume() {
      return this;
    },
    pause() {
      return this;
    },
    ref() {
      return this;
    },
    unref() {
      return this;
    },
    read: () => null,
  });
  Object.assign(process.stderr, { write: (chunk) => (console.warn(String(chunk)), true) });
  return {
    type: (data) => stdin.emit('data', text ? data : Buffer.from(data)),
    resize: (nextCols, nextRows) => {
      if (stdout.columns === nextCols && stdout.rows === nextRows) return;
      stdout.columns = nextCols;
      stdout.rows = nextRows;
      stdout.emit('resize');
      process.emit('SIGWINCH');
    },
  };
};
