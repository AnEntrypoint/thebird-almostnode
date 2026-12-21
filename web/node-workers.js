import { EventEmitter } from './engine/shims/events.js';
import { nativeSetTimeout } from './node-activity.js';
import { fileURLToPath } from './engine/shims/url.js';
import { posix } from 'gm-lib';

const SHARE_ENV = Symbol.for('nodejs.worker_threads.SHARE_ENV');
const channels = new Map();
let nextThreadId = 1;

const cloneOf = (value) => structuredClone(value);

export class MessagePort extends EventEmitter {
  enterWith;
  peer = null;
  queue = [];
  started = false;
  closed = false;
  referenced = true;
  onmessage = null;
  constructor(enter = (work) => work()) {
    super();
    this.enterWith = enter;
    this.on('newListener', (event) => {
      if (event === 'message') this.start();
    });
  }
  postMessage(value) {
    if (this.closed || !this.peer || this.peer.closed) return;
    this.peer.queue.push(cloneOf(value));
    this.peer.schedule();
  }
  schedule() {
    nativeSetTimeout(() => this.drain(), 0);
  }
  drain() {
    while ((this.started || typeof this.onmessage === 'function') && !this.closed && this.queue.length > 0) {
      const message = this.queue.shift();
      this.enterWith(() => this.deliver(message));
    }
  }
  deliver(message) {
    if (typeof this.onmessage === 'function') this.onmessage({ data: message, target: this });
    this.emit('message', message);
  }
  holding() {
    return !this.closed && this.referenced && (this.listenerCount('message') > 0 || typeof this.onmessage === 'function');
  }
  start() {
    this.started = true;
    this.schedule();
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    nativeSetTimeout(() => this.emit('close'), 0);
    const peer = this.peer;
    if (peer && !peer.closed) {
      nativeSetTimeout(() => {
        peer.drain();
        peer.close();
      }, 0);
    }
  }
  ref() {
    this.referenced = true;
    return this;
  }
  unref() {
    this.referenced = false;
    return this;
  }
}

const pair = (enterOne, enterTwo) => {
  const one = new MessagePort(enterOne);
  const two = new MessagePort(enterTwo ?? enterOne);
  one.peer = two;
  two.peer = one;
  return [one, two];
};

const workerPath = (filename, cwd) => {
  if (filename instanceof URL || String(filename).startsWith('file:')) return fileURLToPath(String(filename));
  const text = String(filename);
  if (text.startsWith('/')) return text;
  if (!text.startsWith('./') && !text.startsWith('../')) {
    const error = new TypeError(`The worker script or module filename must be an absolute path or a relative path starting with './' or '../'. Received "${text}"`);
    error.code = 'ERR_WORKER_PATH';
    throw error;
  }
  return posix.resolve(cwd(), text);
};

export const createWorkers = ({ enter, launch, cwd, env, context = { isMainThread: true, parentPort: null, workerData: null, threadId: 0, environment: new Map() } }) => {
  const live = new Set();
  class Worker extends EventEmitter {
    #port;
    #handle = null;
    #exitCode = null;
    #referenced = true;
    threadId = nextThreadId++;
    resourceLimits = {};
    stdin = null;
    stdout = null;
    stderr = null;
    constructor(filename, options = {}) {
      super();
      const source = options.eval ? String(filename) : null;
      const file = source === null ? workerPath(filename, cwd) : `${cwd()}/[worker eval]`;
      const [mine, theirs] = pair(enter);
      this.#port = mine;
      mine.started = true;
      mine.deliver = (message) => this.emit('message', message);
      live.add(this);
      const workerEnv = options.env === SHARE_ENV || options.env === undefined ? { ...env() } : { ...options.env };
      nativeSetTimeout(() => {
        if (this.#exitCode !== null) return;
        this.#handle = launch({
          file,
          source,
          argv: (options.argv ?? []).map(String),
          env: workerEnv,
          context: { isMainThread: false, parentPort: theirs, workerData: options.workerData === undefined ? null : cloneOf(options.workerData), threadId: this.threadId, environment: new Map(context.environment) },
          online: () => enter(() => this.emit('online')),
          error: (error) => enter(() => this.emit('error', error)),
          exit: (code) => this.#exit(code),
        });
      }, 0);
    }
    #exit(code) {
      if (this.#exitCode !== null) return;
      this.#exitCode = code;
      live.delete(this);
      nativeSetTimeout(() => {
        this.#port.drain();
        this.#port.close();
        enter(() => this.emit('exit', code));
      }, 0);
    }
    postMessage(value) {
      this.#port.postMessage(value);
    }
    terminate() {
      return new Promise((resolve) => {
        if (this.#exitCode !== null) {
          resolve(undefined);
          return;
        }
        this.once('exit', resolve);
        if (this.#handle) this.#handle.terminate();
        else this.#exit(1);
      });
    }
    ref() {
      this.#referenced = true;
      return this;
    }
    unref() {
      this.#referenced = false;
      return this;
    }
    get referenced() {
      return this.#referenced;
    }
    getHeapSnapshot() {
      return Promise.resolve({});
    }
  }
  class MessageChannel {
    constructor() {
      [this.port1, this.port2] = pair(enter);
    }
  }
  class BroadcastChannel extends EventEmitter {
    #closed = false;
    onmessage = null;
    constructor(name) {
      super();
      this.name = String(name);
      if (!channels.has(this.name)) channels.set(this.name, new Set());
      channels.get(this.name).add(this);
    }
    postMessage(message) {
      if (this.#closed) throw new Error('BroadcastChannel is closed.');
      for (const other of channels.get(this.name)) {
        if (other === this) continue;
        const copy = cloneOf(message);
        nativeSetTimeout(() => other.receive(copy), 0);
      }
    }
    receive(message) {
      if (this.#closed) return;
      enter(() => {
        if (typeof this.onmessage === 'function') this.onmessage({ data: message, target: this });
        this.emit('message', { data: message, target: this });
      });
    }
    close() {
      this.#closed = true;
      channels.get(this.name)?.delete(this);
    }
    ref() {
      return this;
    }
    unref() {
      return this;
    }
  }
  const module = {
    isMainThread: context.isMainThread,
    parentPort: context.parentPort,
    workerData: context.workerData,
    threadId: context.threadId,
    resourceLimits: {},
    Worker,
    MessageChannel,
    MessagePort,
    BroadcastChannel,
    SHARE_ENV,
    moveMessagePortToContext: (port) => port,
    receiveMessageOnPort: (port) => (port.queue?.length > 0 ? { message: port.queue.shift() } : undefined),
    markAsUntransferable: () => undefined,
    isMarkedAsUntransferable: () => false,
    getEnvironmentData: (key) => context.environment.get(key),
    setEnvironmentData: (key, value) => {
      if (value === undefined) context.environment.delete(key);
      else context.environment.set(key, value);
    },
  };
  module.default = module;
  return { module, busy: () => [...live].some((worker) => worker.referenced), stopAll: () => [...live].forEach((worker) => worker.terminate()) };
};
