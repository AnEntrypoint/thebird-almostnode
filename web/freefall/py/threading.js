import { KW, RuntimeError, ValueError, exc, t, takeKw } from './core.js';
import { python } from './asyncio.js';

const LONGEST_DELAY_MS = 2147483647;

const queued = new Set();
let nextIdent = 2;
let current = null;

export const Barrier = function Barrier() {
  throw wouldBlock('Barrier.wait');
};
const wouldBlock = (what) => new RuntimeError(`${what} would block forever: threads are cooperative in this runtime and nothing else can run until it returns`);
const report = (thread, error) => console.error(`Exception in thread ${thread.name}:`, exc(error), exc(error).stack ?? '');
const named = (args, names) => {
  const out = { ...takeKw(args) };
  args.forEach((value, i) => {
    if (i < names.length) out[names[i]] = value;
  });
  return out;
};

const runQueued = () => {
  for (const thread of [...queued]) thread._start();
};

export const Thread = python(class Thread {
  constructor(...args) {
    const { target = null, name = null, args: positional = [], kwargs = null, daemon = null } = named(args, ['group', 'target', 'name', 'args', 'kwargs']);
    this._target = target;
    this._args = positional;
    this._kwargs = kwargs;
    this.ident = null;
    this.name = name ?? `Thread-${nextIdent - 1}`;
    this.daemon = daemon === null ? false : t(daemon);
    this._started = false;
    this._finished = false;
    this._timer = null;
  }
  start() {
    if (this._started) throw new RuntimeError('threads can only be started once');
    this._started = true;
    this.ident = nextIdent++;
    queued.add(this);
    this._timer = setTimeout(() => this._start(), 0);
  }
  run() {
    if (this._target === null) return null;
    const positional = [...this._args];
    if (this._kwargs !== null) return this._target(...positional, this._keywords());
    return this._target(...positional);
  }
  _keywords() {
    const entries = typeof this._kwargs.items === 'function' ? this._kwargs.items() : Object.entries(this._kwargs);
    return new KW(Object.fromEntries(entries));
  }
  _start() {
    if (!queued.delete(this)) return;
    clearTimeout(this._timer);
    const previous = current;
    current = this;
    let outcome;
    try {
      outcome = this.run();
    } catch (error) {
      report(this, error);
    } finally {
      current = previous;
    }
    if (typeof outcome?.then !== 'function') this._finished = true;
    else
      outcome.then(
        () => {
          this._finished = true;
        },
        (error) => {
          this._finished = true;
          report(this, error);
        },
      );
  }
  join(...args) {
    const { timeout = null } = named(args, ['timeout']);
    if (!this._started) throw new RuntimeError('cannot join thread before it is started');
    if (current === this) throw new RuntimeError('cannot join current thread');
    this._start();
    if (!this._finished && timeout === null) throw wouldBlock(`Thread.join() of ${this.name}`);
    return null;
  }
  is_alive() {
    return this._started && !this._finished;
  }
});

export const Timer = python(class Timer extends Thread {
  constructor(interval, callback, ...rest) {
    const { args = null, kwargs = null } = named(rest, ['args', 'kwargs']);
    super();
    this.interval = interval;
    this.function = callback;
    this._args = args ?? [];
    this._kwargs = kwargs;
    this._cancelled = false;
    this.name = `Thread-${nextIdent - 1} (Timer)`;
  }
  start() {
    if (this._started) throw new RuntimeError('threads can only be started once');
    this._started = true;
    this.ident = nextIdent++;
    this._arm(performance.now() + this.interval * 1000);
  }
  _arm(due) {
    this._timer = setTimeout(
      () => {
        if (performance.now() < due - 1) return this._arm(due);
        queued.add(this);
        this._start();
      },
      Math.min(LONGEST_DELAY_MS, Math.max(0, due - performance.now())),
    );
    if (this.daemon) this._timer?.unref?.();
  }
  run() {
    if (this._cancelled) return null;
    const positional = [...this._args];
    return this._kwargs === null ? this.function(...positional) : this.function(...positional, this._keywords());
  }
  cancel() {
    this._cancelled = true;
    if (!this._started || this._finished) return;
    clearTimeout(this._timer);
    queued.delete(this);
    this._finished = true;
  }
});

const main = python(class _MainThread {
  constructor() {
    this.name = 'MainThread';
    this.ident = 1;
    this.daemon = false;
  }
  is_alive() {
    return true;
  }
  join() {
    throw new RuntimeError('cannot join current thread');
  }
})();

export function current_thread() {
  return current ?? main;
}
export function main_thread() {
  return main;
}
export function get_ident() {
  return current_thread().ident;
}

export const Lock = python(class Lock {
  constructor() {
    this._held = false;
  }
  acquire(...args) {
    const { blocking = true, timeout = -1 } = named(args, ['blocking', 'timeout']);
    if (!t(blocking) && timeout !== -1) throw new ValueError("can't specify a timeout for a non-blocking call");
    if (!this._held) {
      this._held = true;
      return true;
    }
    if (!t(blocking) || timeout >= 0) return false;
    throw wouldBlock('Lock.acquire()');
  }
  release() {
    if (!this._held) throw new RuntimeError('release unlocked lock');
    this._held = false;
  }
  locked() {
    return this._held;
  }
  __enter__() {
    return this.acquire();
  }
  __exit__() {
    this.release();
    return null;
  }
});

export const RLock = python(class RLock {
  constructor() {
    this._owner = null;
    this._count = 0;
  }
  acquire(...args) {
    const { blocking = true, timeout = -1 } = named(args, ['blocking', 'timeout']);
    const me = current_thread();
    if (this._owner !== null && this._owner !== me) {
      if (!t(blocking) || timeout >= 0) return false;
      throw wouldBlock('RLock.acquire()');
    }
    this._owner = me;
    this._count++;
    return true;
  }
  release() {
    if (this._owner !== current_thread()) throw new RuntimeError('cannot release un-acquired lock');
    if (--this._count === 0) this._owner = null;
  }
  __enter__() {
    return this.acquire();
  }
  __exit__() {
    this.release();
    return null;
  }
});

export const Event = python(class Event {
  constructor() {
    this._flag = false;
  }
  is_set() {
    return this._flag;
  }
  set() {
    this._flag = true;
  }
  clear() {
    this._flag = false;
  }
  wait(...args) {
    const { timeout = null } = named(args, ['timeout']);
    if (!this._flag) runQueued();
    if (this._flag) return true;
    if (timeout !== null && timeout <= 0) return false;
    throw wouldBlock('Event.wait()');
  }
});
