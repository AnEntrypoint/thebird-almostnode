import { builtinModules } from './engine/index.js';
import { ioScope, nextTick, soon } from './engine/shims/io-scope.js';
import { argTypeError, codedError } from './node-errors.js';
import { objectArg } from './child-options.js';

const INTERNAL_PREFIX = 'NODE_';
const SENDABLE = new Set(['string', 'object', 'number', 'boolean']);

class End {
  peer = null;
  open = true;
  #arrived = [];
  #reader = null;

  #arrive(packet) {
    this.#arrived.push(packet);
    soon(() => this.#deliver());
  }

  #deliver() {
    if (this.#reader && this.#arrived.length > 0) this.#reader(this.#arrived.shift());
  }

  read(reader) {
    this.#reader = reader;
    for (let left = this.#arrived.length; left > 0; left--) soon(() => this.#deliver());
  }

  post(packet) {
    if (this.open && this.peer.open) this.peer.#arrive(packet);
  }

  close() {
    if (!this.open) return;
    this.open = false;
    if (this.peer.open) this.peer.#arrive(null);
  }
}

export const openChannel = () => {
  const ends = [new End(), new End()];
  [ends[0].peer, ends[1].peer] = [ends[1], ends[0]];
  return ends;
};

const isInternal = (message) => typeof message?.cmd === 'string' && message.cmd.length > INTERNAL_PREFIX.length && message.cmd.startsWith(INTERNAL_PREFIX);

export const attachChannel = (target, end, { advanced = false, fd = 3, holding = false, ended = () => {} } = {}) => {
  const { EventEmitter } = builtinModules.events;
  const scope = ioScope();
  let release = null;
  let finished = false;
  const hold = () => {
    if (!finished) release ??= scope.hold();
  };
  const free = () => {
    release?.();
    release = null;
  };
  let counted = 0;
  let chosen = false;
  const waiting = [];
  const control = Object.assign(new EventEmitter(), {
    refCounted: () => {
      if (++counted === 1 && !chosen) hold();
    },
    unrefCounted: () => {
      if (--counted === 0 && !chosen) free();
    },
    ref: () => {
      chosen = true;
      hold();
    },
    unref: () => {
      chosen = true;
      free();
    },
  });
  Object.defineProperty(control, 'fd', { get: () => (finished ? undefined : fd), enumerable: false, configurable: true });
  if (holding) hold();
  const pack = (message) => (advanced ? structuredClone(message) : JSON.stringify(message));
  const unpack = (packed) => (advanced ? packed : JSON.parse(packed));
  const emit = (name, message, handle) => {
    if (name === 'internalMessage' || target.listenerCount('message') > 0) target.emit(name, message, handle);
    else waiting.push([name, message, handle]);
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    end.close();
    free();
    target.emit('disconnect');
  };
  end.read((packet) => scope.run(() => {
    if (finished) return;
    if (packet === null) {
      if (target.connected) target.disconnect();
      ended();
      return;
    }
    if (!target.channel) return;
    const message = unpack(packet.data);
    nextTick(emit, isInternal(message) ? 'internalMessage' : 'message', message, packet.handle);
  }));
  target.on('newListener', () => {
    nextTick(() => {
      if (!target.channel || target.listenerCount('message') === 0) return;
      for (const [name, message, handle] of waiting.splice(0)) target.emit(name, message, handle);
    });
  });
  const deliverError = (error, callback) => {
    if (typeof callback === 'function') nextTick(callback, error);
    else nextTick(() => target.emit('error', error));
    return false;
  };
  Object.assign(target, {
    channel: control,
    connected: true,
    send(message, handle, options, callback) {
      if (typeof handle === 'function') [callback, handle, options] = [handle, undefined, undefined];
      else if (typeof options === 'function') [callback, options] = [options, undefined];
      else if (options !== undefined) objectArg(options, 'options');
      if (this.connected) return this._send(message, handle, options, callback);
      return deliverError(codedError(Error, 'ERR_IPC_CHANNEL_CLOSED', 'Channel closed'), callback);
    },
    _send(message, handle, options, callback) {
      if (message === undefined) throw codedError(TypeError, 'ERR_MISSING_ARGS', 'The "message" argument must be specified');
      if (!SENDABLE.has(typeof message)) throw argTypeError('message', 'one of type string, object, number, or boolean', message);
      end.post({ data: pack(message), handle });
      if (typeof callback === 'function') nextTick(callback, null);
      return true;
    },
    disconnect() {
      if (!this.connected) {
        this.emit('error', codedError(Error, 'ERR_IPC_DISCONNECTED', 'IPC channel is already disconnected'));
        return;
      }
      this.connected = false;
      this._disconnect();
    },
    _disconnect() {
      this.channel = null;
      nextTick(finish);
    },
  });
  return control;
};

export const joinChannel = (proc, end, options) => {
  const control = attachChannel(proc, end, options);
  const counts = (name) => name === 'message' || name === 'disconnect';
  proc.on('newListener', (name) => {
    if (counts(name)) control.refCounted();
  });
  proc.on('removeListener', (name) => {
    if (counts(name)) control.unrefCounted();
  });
};
