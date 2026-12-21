import { format, formatWithOptions, inspect, stripVTControlCharacters } from "./util.js";

const TABLE = { middleMiddle: "─", rowMiddle: "┼", topRight: "┐", topLeft: "┌", leftMiddle: "├", topMiddle: "┬", bottomRight: "┘", bottomLeft: "└", bottomMiddle: "┴", rightMiddle: "┤", left: "│ ", right: " │", middle: " │ " };
const INDEX = "(index)";
const ITERATION = "(iteration index)";
const KEY = "Key";
const VALUES = "Values";

const widthOf = (text) => [...stripVTControlCharacters(String(text))].length;

const renderRow = (row, widths) => {
  let out = TABLE.left;
  row.forEach((cell, index) => {
    out += cell + " ".repeat(widths[index] - widthOf(cell));
    if (index !== row.length - 1) out += TABLE.middle;
  });
  return out + TABLE.right;
};

export const renderTable = (head, columns) => {
  const widths = head.map(widthOf);
  const longest = Math.max(0, ...columns.map((column) => column.length));
  const rows = [];
  head.forEach((_, index) => {
    for (let at = 0; at < longest; at++) {
      rows[at] ??= [];
      const value = (rows[at][index] = Object.prototype.hasOwnProperty.call(columns[index], at) ? columns[index][at] : "");
      widths[index] = Math.max(widths[index] || 0, widthOf(value));
    }
  });
  const divider = widths.map((width) => TABLE.middleMiddle.repeat(width + 2));
  return [
    TABLE.topLeft + divider.join(TABLE.topMiddle) + TABLE.topRight,
    renderRow(head, widths),
    TABLE.leftMiddle + divider.join(TABLE.rowMiddle) + TABLE.rightMiddle,
    ...rows.map((row) => renderRow(row, widths)),
    TABLE.bottomLeft + divider.join(TABLE.bottomMiddle) + TABLE.bottomRight,
  ].join("\n");
};

export const formatTime = (ms) => {
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  if (ms >= 1e3) {
    if (ms >= 6e4) {
      if (ms >= 36e5) {
        hours = Math.floor(ms / 36e5);
        ms %= 36e5;
      }
      minutes = Math.floor(ms / 6e4);
      ms %= 6e4;
    }
    seconds = ms / 1e3;
  }
  if (hours !== 0 || minutes !== 0) {
    const [whole, fraction] = seconds.toFixed(3).split(".");
    const lead = hours !== 0 ? `${hours}:${String(minutes).padStart(2, "0")}` : minutes;
    return `${lead}:${whole.padStart(2, "0")}.${fraction} (${hours !== 0 ? "h:m" : ""}m:ss.mmm)`;
  }
  if (seconds !== 0) return `${seconds.toFixed(3)}s`;
  return `${Number(ms.toFixed(3))}ms`;
};

const tableOf = (data, properties, show) => {
  const cell = (value) => show(value, { depth: value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 2 ? -1 : 0, maxArrayLength: 3, breakLength: Infinity });
  const indexes = (length) => Array.from({ length }, (_, at) => cell(at));
  if (data instanceof Map) {
    const keys = [];
    const values = [];
    for (const [key, value] of data) {
      keys.push(cell(key));
      values.push(cell(value));
    }
    return renderTable([ITERATION, KEY, VALUES], [indexes(keys.length), keys, values]);
  }
  if (data instanceof Set) {
    const values = [...data].map(cell);
    return renderTable([ITERATION, VALUES], [indexes(values.length), values]);
  }
  const map = Object.create(null);
  const primitives = [];
  let hasPrimitives = false;
  const rowKeys = Object.keys(data);
  rowKeys.forEach((rowKey, at) => {
    const item = data[rowKey];
    const primitive = item === null || (typeof item !== "function" && typeof item !== "object");
    if (properties === undefined && primitive) {
      hasPrimitives = true;
      primitives[at] = cell(item);
      return;
    }
    for (const key of properties ?? Object.keys(item)) {
      map[key] ??= [];
      map[key][at] = (primitive && properties) || !Object.prototype.hasOwnProperty.call(item, key) ? "" : cell(item[key]);
    }
  });
  const head = [INDEX, ...Object.keys(map), ...(hasPrimitives ? [VALUES] : [])];
  const columns = [rowKeys, ...Object.values(map), ...(hasPrimitives ? [primitives] : [])];
  return renderTable(head, columns);
};

const STACK_FRAME = /^ {4}at /;
const ENGINE_FRAME = /(?:https?|file):\/\/[^\s)]*\/web\//;

export const createConsole = ({ write, warn = () => {}, colors = () => false, now = () => performance.now() }) => {
  let indent = "";
  const counts = new Map();
  const timers = new Map();
  const emit = (stream, text) => write(stream, indent ? `${indent}${text.replace(/\n/g, `\n${indent}`)}` : text);
  const print = (stream) => (...args) => emit(stream, colors(stream) ? formatWithOptions({ colors: true }, ...args) : format(...args));
  const show = (stream) => (value, options) => inspect(value, { colors: colors(stream), ...options });
  const elapsed = (label, method) => {
    if (!timers.has(label)) {
      warn(`No such label '${label}' for console.${method}()`);
      return null;
    }
    return formatTime(now() - timers.get(label));
  };
  const target = {
    log: print("out"),
    info: print("out"),
    debug: print("out"),
    dirxml: print("out"),
    error: print("err"),
    warn: print("err"),
    dir: (value, options) => emit("out", show("out")(value, { customInspect: false, ...options })),
    trace(...args) {
      const holder = { message: format(...args) };
      Error.captureStackTrace?.(holder, target.trace);
      const frames = String(holder.stack ?? "").split("\n").filter((line) => STACK_FRAME.test(line) && !ENGINE_FRAME.test(line));
      emit("err", [`Trace${holder.message ? `: ${holder.message}` : ""}`, ...frames].join("\n"));
    },
    assert(expression, ...args) {
      if (expression) return;
      args[0] = `Assertion failed${args.length === 0 ? "" : `: ${args[0]}`}`;
      target.warn(...args);
    },
    count(label = "default") {
      const key = `${label}`;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      target.log(`${key}: ${count}`);
    },
    countReset(label = "default") {
      const key = `${label}`;
      if (!counts.has(key)) warn(`Count for '${key}' does not exist`);
      else counts.delete(key);
    },
    group(...data) {
      if (data.length > 0) target.log(...data);
      indent += "  ";
    },
    groupCollapsed(...data) {
      target.group(...data);
    },
    groupEnd() {
      indent = indent.slice(0, Math.max(0, indent.length - 2));
    },
    time(label = "default") {
      const key = `${label}`;
      if (timers.has(key)) warn(`Label '${key}' already exists for console.time()`);
      else timers.set(key, now());
    },
    timeEnd(label = "default") {
      const key = `${label}`;
      const time = elapsed(key, "timeEnd");
      if (time === null) return;
      timers.delete(key);
      emit("out", `${key}: ${time}`);
    },
    timeLog(label = "default", ...data) {
      const key = `${label}`;
      const time = elapsed(key, "timeLog");
      if (time !== null) target.log("%s: %s", key, time, ...data);
    },
    table(data, properties) {
      if (properties !== undefined && !Array.isArray(properties)) throw Object.assign(new TypeError(`The "properties" argument must be an instance of Array. Received ${inspect(properties)}`), { code: "ERR_INVALID_ARG_TYPE" });
      if (data === null || typeof data !== "object") return target.log(data);
      emit("out", tableOf(data, properties, show("out")));
    },
    clear() {},
    timeStamp() {},
    profile() {},
    profileEnd() {},
  };
  for (const name of Object.keys(target)) Object.defineProperty(target, name, { value: target[name].bind(target), enumerable: true, writable: true, configurable: true });
  return target;
};

const streamWriter = (stream) => (text) => stream.write(`${text}\n`);

export class Console {
  constructor(options, stderr) {
    const streams = options && typeof options.write === "function" ? { stdout: options, stderr: stderr ?? options } : { ...options, stderr: options?.stderr ?? options?.stdout };
    if (!streams.stdout || typeof streams.stdout.write !== "function") throw Object.assign(new TypeError('The "stdout" argument must be an instance of Stream.'), { code: "ERR_CONSOLE_WRITABLE_STREAM" });
    const writers = { out: streamWriter(streams.stdout), err: streamWriter(streams.stderr) };
    const wanted = options?.colorMode;
    Object.assign(this, createConsole({ write: (stream, text) => writers[stream](text), colors: (stream) => wanted === true || (wanted === "auto" && Boolean(streams[stream === "err" ? "stderr" : "stdout"].isTTY)), warn: (message) => globalThis.process?.emitWarning?.(message) }));
  }
}
