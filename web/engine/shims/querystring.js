function parse(str, sep = "&", eq = "=", options) {
  const result = {};
  if (!str || typeof str !== "string") {
    return result;
  }
  const maxKeys = options?.maxKeys || 1e3;
  const pairs = str.split(sep).slice(0, maxKeys > 0 ? maxKeys : void 0);
  for (const pair of pairs) {
    const idx = pair.indexOf(eq);
    let key;
    let value;
    if (idx >= 0) {
      key = decodeURIComponent(pair.slice(0, idx).replace(/\+/g, " "));
      value = decodeURIComponent(pair.slice(idx + 1).replace(/\+/g, " "));
    } else {
      key = decodeURIComponent(pair.replace(/\+/g, " "));
      value = "";
    }
    if (key in result) {
      const existing = result[key];
      if (Array.isArray(existing)) {
        existing.push(value);
      } else {
        result[key] = [existing, value];
      }
    } else {
      result[key] = value;
    }
  }
  return result;
}
function stringify(obj, sep = "&", eq = "=") {
  if (!obj || typeof obj !== "object") {
    return "";
  }
  const pairs = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === void 0) continue;
    const encodedKey = encodeURIComponent(key);
    if (Array.isArray(value)) {
      for (const v of value) {
        pairs.push(`${encodedKey}${eq}${encodeURIComponent(String(v))}`);
      }
    } else {
      pairs.push(`${encodedKey}${eq}${encodeURIComponent(String(value))}`);
    }
  }
  return pairs.join(sep);
}
function escape(str) {
  return encodeURIComponent(str);
}
function unescape(str) {
  return decodeURIComponent(str.replace(/\+/g, " "));
}
const encode = stringify;
const decode = parse;
var stdin_default = {
  parse,
  stringify,
  escape,
  unescape,
  encode,
  decode
};
export {
  decode,
  stdin_default as default,
  encode,
  escape,
  parse,
  stringify,
  unescape
};
