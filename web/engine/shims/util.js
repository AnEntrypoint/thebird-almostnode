import { Buffer } from "./stream.js";
function format(...values) {
  const show = (arg) => typeof arg === "string" ? arg : inspect(arg);
  const [fmt, ...args] = values;
  if (typeof fmt !== "string") {
    return values.map(show).join(" ");
  }
  let i = 0;
  const head = fmt.replace(/%[sdjifoO%]/g, (match) => {
    if (match === "%%") return "%";
    if (i >= args.length) return match;
    const arg = args[i++];
    switch (match) {
      case "%s":
        return String(arg);
      case "%d":
      case "%i":
        return String(parseInt(String(arg), 10));
      case "%f":
        return String(parseFloat(String(arg)));
      case "%j":
        try {
          return JSON.stringify(arg);
        } catch {
          return "[Circular]";
        }
      case "%o":
      case "%O":
        return inspect(arg);
      default:
        return match;
    }
  });
  return [head, ...args.slice(i).map(show)].join(" ");
}
function inspect(obj, options) {
  const seen =  new WeakSet();
  const depth = options?.depth ?? 2;
  function inspectValue(value, currentDepth) {
    if (value === null) return "null";
    if (value === void 0) return "undefined";
    const type = typeof value;
    if (type === "string") {
      return `'${value}'`;
    }
    if (type === "number" || type === "boolean" || type === "bigint") {
      return String(value);
    }
    if (type === "symbol") {
      return value.toString();
    }
    if (type === "function") {
      const name = value.name || "anonymous";
      return `[Function: ${name}]`;
    }
    if (type !== "object") {
      return String(value);
    }
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    if (currentDepth > depth) {
      return Array.isArray(value) ? "[Array]" : "[Object]";
    }
    if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
      if (value instanceof Buffer || (typeof globalThis.Buffer === "function" && value instanceof globalThis.Buffer)) {
        const shown = [...value.subarray(0, 50)].map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
        return `<Buffer${shown ? ` ${shown}` : ""}${value.length > 50 ? ` ... ${value.length - 50} more byte${value.length - 50 === 1 ? "" : "s"}` : ""}>`;
      }
      const items = [...value.subarray(0, 100)].map((item) => String(item));
      return `${value.constructor?.name ?? "TypedArray"}(${value.length}) [${items.length ? ` ${items.join(", ")}${value.length > 100 ? `, ... ${value.length - 100} more items` : ""} ` : ""}]`;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) return "[]";
      const items = value.map((v) => inspectValue(v, currentDepth + 1));
      return `[ ${items.join(", ")} ]`;
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (value instanceof RegExp) {
      return value.toString();
    }
    if (value instanceof Error) {
      return `${value.name}: ${value.message}`;
    }
    if (value instanceof Map) {
      const entries2 = [...value.entries()].map(
        ([k, v]) => `${inspectValue(k, currentDepth + 1)} => ${inspectValue(v, currentDepth + 1)}`
      );
      return `Map(${value.size}) { ${entries2.join(", ")} }`;
    }
    if (value instanceof Set) {
      const items = [...value].map((v) => inspectValue(v, currentDepth + 1));
      return `Set(${value.size}) { ${items.join(", ")} }`;
    }
    const keys = Object.keys(value);
    if (keys.length === 0) return "{}";
    const entries = keys.map((key) => {
      const val = value[key];
      return `${key}: ${inspectValue(val, currentDepth + 1)}`;
    });
    return `{ ${entries.join(", ")} }`;
  }
  return inspectValue(obj, 0);
}
function inherits(ctor, superCtor) {
  if (ctor === void 0 || ctor === null) {
    throw new TypeError("inherits: ctor must be a function");
  }
  if (superCtor === void 0 || superCtor === null) {
    return;
  }
  if (superCtor.prototype === void 0) {
    return;
  }
  ctor.super_ = superCtor;
  Object.setPrototypeOf(ctor.prototype, superCtor.prototype);
}
function deprecate(fn, msg, code) {
  let warned = false;
  const deprecated = function(...args) {
    if (!warned) {
      console.warn(`DeprecationWarning: ${msg}${code ? ` (${code})` : ""}`);
      warned = true;
    }
    return fn.apply(this, args);
  };
  return deprecated;
}
function promisify(fn) {
  if (typeof fn?.[promisify.custom] === "function") {
    return fn[promisify.custom];
  }
  return (...args) => {
    return new Promise((resolve, reject) => {
      fn(...args, (err, result) => {
        if (err) {
          reject(err);
        } else {
          resolve(result);
        }
      });
    });
  };
}
promisify.custom = Symbol.for("nodejs.util.promisify.custom");
function callbackify(fn) {
  return (...args) => {
    const callback = args.pop();
    fn(...args).then((result) => callback(null, result)).catch((err) => callback(err, void 0));
  };
}
function isArray(value) {
  return Array.isArray(value);
}
function isBoolean(value) {
  return typeof value === "boolean";
}
function isNull(value) {
  return value === null;
}
function isNullOrUndefined(value) {
  return value === null || value === void 0;
}
function isNumber(value) {
  return typeof value === "number";
}
function isString(value) {
  return typeof value === "string";
}
function isUndefined(value) {
  return value === void 0;
}
function isRegExp(value) {
  return value instanceof RegExp;
}
function isObject(value) {
  return typeof value === "object" && value !== null;
}
function isDate(value) {
  return value instanceof Date;
}
function isError(value) {
  return value instanceof Error;
}
function isFunction(value) {
  return typeof value === "function";
}
function isPrimitive(value) {
  return value === null || typeof value !== "object" && typeof value !== "function";
}
function isBuffer(value) {
  return value instanceof Uint8Array;
}
function debuglog(section) {
  const nodeDebug = typeof process !== "undefined" && process.env?.NODE_DEBUG || "";
  const enabled = nodeDebug.toLowerCase().includes(section.toLowerCase());
  if (enabled) {
    return (...args) => {
      console.error(`${section.toUpperCase()} ${process?.pid || 0}:`, ...args);
    };
  }
  return () => {
  };
}
const debug = debuglog;
function stripVTControlCharacters(str) {
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]|\x1B\].*?(\x07|\x1B\\)|\x1B[()][A-Z0-9]|\x1B[#=]|\x1B./g, "");
}
const types = {
  isArray,
  isBoolean,
  isNull,
  isNullOrUndefined,
  isNumber,
  isString,
  isUndefined,
  isRegExp,
  isObject,
  isDate,
  isError,
  isFunction,
  isPrimitive,
  isBuffer
};
const TextEncoder = globalThis.TextEncoder;
const TextDecoder = globalThis.TextDecoder;
var stdin_default = {
  format,
  inspect,
  inherits,
  deprecate,
  promisify,
  callbackify,
  debuglog,
  debug,
  stripVTControlCharacters,
  isArray,
  isBoolean,
  isNull,
  isNullOrUndefined,
  isNumber,
  isString,
  isUndefined,
  isRegExp,
  isObject,
  isDate,
  isError,
  isFunction,
  isPrimitive,
  isBuffer,
  types,
  TextEncoder,
  TextDecoder
};
export {
  TextDecoder,
  TextEncoder,
  callbackify,
  debug,
  debuglog,
  stdin_default as default,
  deprecate,
  format,
  inherits,
  inspect,
  isArray,
  isBoolean,
  isBuffer,
  isDate,
  isError,
  isFunction,
  isNull,
  isNullOrUndefined,
  isNumber,
  isObject,
  isPrimitive,
  isRegExp,
  isString,
  isUndefined,
  promisify,
  stripVTControlCharacters,
  types
};
