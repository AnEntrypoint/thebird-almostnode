import * as sys from './sys.js';
import { NotImplementedError, TypeError, cls, takeKw, tup } from './core.js';
import { percent, str } from './format.js';

export const CRITICAL = 50;
export const ERROR = 40;
export const WARNING = 30;
export const INFO = 20;
export const DEBUG = 10;
export const NOTSET = 0;
const NAMES = { 50: 'CRITICAL', 40: 'ERROR', 30: 'WARNING', 20: 'INFO', 10: 'DEBUG', 0: 'NOTSET' };

export const Filter = cls(
  class Filter {
    constructor(name = '') {
      this.__init__(name);
    }
    __init__(name = '') {
      this.name = name;
    }
    filter(record) {
      return !this.name || record.name === this.name || record.name.startsWith(`${this.name}.`);
    }
  },
);

export const LogRecord = cls(
  class LogRecord {
    constructor(name, level, pathname, lineno, msg, args, exc_info, func = null, sinfo = null) {
      Object.assign(this, { name, levelno: level, levelname: NAMES[level] ?? `Level ${level}`, pathname, lineno, msg, args, exc_info, funcName: func, stack_info: sinfo, exc_text: null, created: Date.now() / 1000 });
    }
    getMessage() {
      const text = str(this.msg);
      if (!this.args || !this.args.length) return text;
      return percent(text, this.args.length === 1 && this.args[0]?.items ? this.args[0] : tup(...this.args));
    }
  },
);

let factory = (...args) => new LogRecord(...args);
export const getLogRecordFactory = () => factory;
export const setLogRecordFactory = (next) => {
  factory = next;
};

const sink = { write: (level, text) => (level >= WARNING ? sys.stderr : sys.stdout).write(`${text}\n`) };
export const setSink = (write) => {
  sink.write = write;
};

const passes = (filters, record) => filters.every((f) => (typeof f === 'function' ? f(record) : f.filter(record)));

class Logger {
  constructor(name, parent) {
    this.name = name;
    this.parent = parent;
    this.level = NOTSET;
    this.filters = [];
    this.handlers = [];
    this.propagate = true;
    this.disabled = false;
  }
  setLevel(level) {
    this.level = typeof level === 'string' ? Number(Object.entries(NAMES).find(([, n]) => n === level)?.[0] ?? NOTSET) : level;
  }
  getEffectiveLevel() {
    for (let at = this; at; at = at.parent) if (at.level) return at.level;
    return WARNING;
  }
  isEnabledFor(level) {
    return level >= this.getEffectiveLevel();
  }
  addFilter(filter) {
    this.filters.push(filter);
  }
  removeFilter(filter) {
    this.filters = this.filters.filter((f) => f !== filter);
  }
  addHandler(handler) {
    this.handlers.push(handler);
  }
  removeHandler(handler) {
    this.handlers = this.handlers.filter((h) => h !== handler);
  }
  emit(level, args) {
    const named = takeKw(args) ?? {};
    if (this.disabled || !this.isEnabledFor(level)) return;
    const [msg, ...rest] = args;
    let info = named.exc_info ?? null;
    if (info && info instanceof globalThis.Error) info = tup(info.constructor, info, null);
    else if (info === true) info = null;
    const record = factory(this.name, level, '', 0, msg, rest, info, null, null);
    if (!passes(this.filters, record)) return;
    let handled = false;
    for (let at = this; at; at = at.propagate ? at.parent : null)
      for (const handler of at.handlers) {
        handled = true;
        if (level >= (handler.level ?? NOTSET)) handler.handle(record);
      }
    if (!handled && level >= WARNING) {
      const trace = record.exc_text ?? (record.exc_info ? String(record.exc_info[1]?.stack ?? record.exc_info[1]) : '');
      sink.write(level, record.getMessage() + (trace ? `\n${trace}` : ''));
    }
  }
  debug(...args) {
    this.emit(DEBUG, args);
  }
  info(...args) {
    this.emit(INFO, args);
  }
  warning(...args) {
    this.emit(WARNING, args);
  }
  warn(...args) {
    this.emit(WARNING, args);
  }
  error(...args) {
    this.emit(ERROR, args);
  }
  exception(...args) {
    this.emit(ERROR, args);
  }
  critical(...args) {
    this.emit(CRITICAL, args);
  }
  log(level, ...args) {
    if (typeof level !== 'number') throw new TypeError('level must be an integer');
    this.emit(level, args);
  }
}

const root = new Logger('root', null);
const loggers = new Map();
export const getLogger = (name = null) => {
  if (!name || name === 'root') return root;
  if (!loggers.has(name)) {
    const cut = name.lastIndexOf('.');
    loggers.set(name, new Logger(name, cut < 0 ? root : getLogger(name.slice(0, cut))));
  }
  return loggers.get(name);
};
export const basicConfig = (...args) => {
  const named = takeKw(args) ?? {};
  if (named.level !== undefined) root.setLevel(named.level);
};
export const debug = (...args) => root.debug(...args);
export const info = (...args) => root.info(...args);
export const warning = (...args) => root.warning(...args);
export const error = (...args) => root.error(...args);
export const exception = (...args) => root.exception(...args);
export const Handler = cls(
  class Handler {
    constructor(level = NOTSET) {
      this.level = level;
      this.filters = [];
    }
    setLevel(level) {
      this.level = level;
    }
    setFormatter() {}
    addFilter(filter) {
      this.filters.push(filter);
    }
    handle(record) {
      if (!passes(this.filters, record)) return false;
      this.emit(record);
      return true;
    }
    emit() {
      throw new NotImplementedError('emit must be implemented by Handler subclasses');
    }
  },
);
export const StreamHandler = cls(
  class StreamHandler extends Handler {
    constructor(stream = null) {
      super();
      this.stream = stream;
    }
    emit(record) {
      if (this.stream) this.stream.write(`${record.getMessage()}\n`);
      else sink.write(record.levelno, record.getMessage());
    }
  },
);
export const NullHandler = cls(class NullHandler extends Handler {
  handle() {}
});
