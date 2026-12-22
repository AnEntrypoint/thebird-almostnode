import { builtinModules } from './engine/index.js';
import { integerArg, rangeError } from './node-errors.js';
import { pathName } from './node-fs-api.js';
import { optionsOf } from './node-fs-values.js';

const rangeOf = ({ start, end }) => {
  if (start !== undefined) integerArg(start, 'start', 0);
  if (end !== undefined && end !== Infinity) integerArg(end, 'end', 0);
  if (start !== undefined && end !== undefined && start > end) throw rangeError('start', `<= "end" (here: ${end})`, start);
};

export const installFsStreams = (shim) => {
  const { Readable, Writable } = builtinModules.stream;
  const openFile = function () {
    opened(this, this.flags, (error) => {
      if (error) this.destroy(error);
    });
  };
  const opened = (stream, flags, callback) => {
    if (stream.fd !== null) {
      callback();
      return;
    }
    try {
      stream.fd = shim.openSync(stream.path, flags, stream.mode);
    } catch (error) {
      callback(error);
      return;
    }
    callback();
    stream.emit('open', stream.fd);
    stream.emit('ready');
  };
  const released = (stream, error, callback) => {
    const { fd, handle } = stream;
    stream.fd = null;
    if (!stream.autoClose || fd === null) callback(error);
    else if (handle) handle.close().then(() => callback(error), (failure) => callback(error ?? failure));
    else {
      try {
        shim.closeSync(fd);
      } catch (failure) {
        callback(error ?? failure);
        return;
      }
      callback(error);
    }
  };
  const adopt = (stream, options) => {
    const given = options.fd ?? null;
    stream.handle = given !== null && typeof given === 'object' ? given : null;
    stream.fd = stream.handle ? stream.handle.fd : given;
    stream.autoClose = options.autoClose ?? true;
    stream.mode = options.mode ?? 0o666;
  };
  const constructed = (stream, callback) => {
    if (stream.fd !== null || stream.open === openFile) {
      opened(stream, stream.flags, callback);
      return;
    }
    const emit = stream.emit;
    stream.emit = (event, ...values) => {
      if (event !== 'open' && event !== 'error') return emit.call(stream, event, ...values);
      stream.emit = emit;
      callback(event === 'error' ? values[0] : undefined);
      return event === 'error' || emit.call(stream, event, ...values);
    };
    stream.open();
  };
  const streamKind = (Base, name, begin, methods) => {
    const { [name]: Kind } = {
      [name]: function (path, options) {
        if (!(this instanceof Kind)) return new Kind(path, options);
        begin.call(this, path, optionsOf(options));
        return this;
      },
    };
    Object.setPrototypeOf(Kind, Base);
    Kind.prototype = Object.create(Base.prototype, {
      constructor: { value: Kind, writable: true, configurable: true },
      pending: { configurable: true, get() {
        return this.fd === null;
      } },
    });
    Object.assign(Kind.prototype, methods, {
      open: openFile,
      _construct(callback) {
        constructed(this, callback);
      },
      _destroy(error, callback) {
        released(this, error, callback);
      },
    });
    return Kind;
  };
  const ReadStream = streamKind(Readable, 'ReadStream', function (path, settings) {
    rangeOf(settings);
    this.path = settings.fd === undefined || settings.fd === null ? pathName(path) : path;
    this.flags = settings.flags ?? 'r';
    adopt(this, settings);
    this.start = settings.start;
    this.end = settings.end ?? Infinity;
    this.pos = this.start ?? (this.end === Infinity ? undefined : 0);
    this.bytesRead = 0;
    Readable.call(this, { highWaterMark: settings.highWaterMark ?? 64 * 1024, encoding: settings.encoding, emitClose: settings.emitClose ?? true, signal: settings.signal });
  }, {
    _read(size) {
      const length = this.end === Infinity ? size : Math.min(size, this.end - this.pos + 1);
      if (length <= 0) {
        this.push(null);
        return;
      }
      const buffer = globalThis.Buffer.alloc(length);
      let count;
      try {
        count = shim.readSync(this.fd, buffer, 0, length, this.pos ?? null);
      } catch (error) {
        this.destroy(error);
        return;
      }
      if (this.pos !== undefined) this.pos += count;
      this.bytesRead += count;
      this.push(count === 0 ? null : buffer.subarray(0, count));
    },
    close(callback) {
      if (callback) this.once('close', callback);
      this.destroy();
    },
  });
  const WriteStream = streamKind(Writable, 'WriteStream', function (path, settings) {
    if (settings.start !== undefined) integerArg(settings.start, 'start', 0);
    this.path = settings.fd === undefined || settings.fd === null ? pathName(path) : path;
    this.flags = settings.flags ?? 'w';
    adopt(this, settings);
    this.start = settings.start;
    this.pos = this.start;
    this.bytesWritten = 0;
    Writable.call(this, { highWaterMark: settings.highWaterMark, defaultEncoding: settings.encoding ?? 'utf8', decodeStrings: true, emitClose: settings.emitClose ?? true, signal: settings.signal });
  }, {
    _write(chunk, encoding, callback) {
      let count;
      try {
        count = shim.writeSync(this.fd, chunk, 0, chunk.length, this.pos ?? null);
      } catch (error) {
        callback(error);
        return;
      }
      if (this.pos !== undefined) this.pos += count;
      this.bytesWritten += count;
      callback();
    },
    close(callback) {
      if (callback) {
        if (this.closed) {
          queueMicrotask(callback);
          return;
        }
        this.once('close', callback);
      }
      if (this.writableEnded) this.destroy();
      else this.end();
    },
    destroySoon() {
      this.end();
    },
  });
  Object.assign(shim, { ReadStream, WriteStream, FileReadStream: ReadStream, FileWriteStream: WriteStream });
  shim.createReadStream = (path, options) => new ReadStream(path, options);
  shim.createWriteStream = (path, options) => new WriteStream(path, options);
};
