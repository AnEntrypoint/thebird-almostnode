import { Buffer } from "./stream.js";
import { nodeFormat, nodeFormatWithOptions, nodeInspect, stripVTControlCharacters } from "../../vendor/engine-deps/deps.js";
const ENGINE_FRAME = /\n {4,}at [^\n]*?(?:https?|file):\/\/[^\s)]*\/web\/[^\n]*?( \{)?(?=\n|$)/g;
const withoutEngineFrames = (render) => {
  const wrapped = (...args) => render(...args).replace(ENGINE_FRAME, (frame, brace) => brace ?? "");
  const { length, name, prototype, ...rest } = Object.getOwnPropertyDescriptors(render);
  return Object.defineProperties(wrapped, rest);
};
const PRISTINE_OPTIONS = { ...nodeInspect.defaultOptions };
const PRISTINE_STYLES = { ...nodeInspect.styles };
const resetInspectDefaults = () => {
  nodeInspect.defaultOptions = PRISTINE_OPTIONS;
  for (const name of Object.keys(nodeInspect.styles)) if (!(name in PRISTINE_STYLES)) delete nodeInspect.styles[name];
  Object.assign(nodeInspect.styles, PRISTINE_STYLES);
};
const inspect = withoutEngineFrames(nodeInspect);
const format = withoutEngineFrames(nodeFormat);
const formatWithOptions = withoutEngineFrames(nodeFormatWithOptions);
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
  if (typeof fn !== "function") throw Object.assign(new TypeError(`The "original" argument must be of type function. Received ${fn === null || fn === undefined ? String(fn) : typeof fn === "object" ? `an instance of ${fn.constructor?.name ?? "Object"}` : `type ${typeof fn} (${inspect(fn)})`}`), { code: "ERR_INVALID_ARG_TYPE" });
  if (typeof fn[promisify.custom] === "function") {
    return fn[promisify.custom];
  }
  function promisified(...args) {
    return new Promise((resolve, reject) => {
      Reflect.apply(fn, this, [...args, (err, result) => (err ? reject(err) : resolve(result))]);
    });
  }
  Object.setPrototypeOf(promisified, Object.getPrototypeOf(fn));
  Object.defineProperty(promisified, promisify.custom, { value: promisified, enumerable: false, writable: false, configurable: true });
  return Object.defineProperties(promisified, Object.getOwnPropertyDescriptors(fn));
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
  formatWithOptions,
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
  formatWithOptions,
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
  resetInspectDefaults,
  stripVTControlCharacters,
  types
};
