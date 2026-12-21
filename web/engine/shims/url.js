import { resolve as resolvePath } from "./path.js";
function parse(urlString, parseQueryString = false, slashesDenoteHost = false) {
  try {
    const url = new URL(urlString, "http://localhost");
    const result = {
      protocol: url.protocol,
      slashes: url.protocol.endsWith(":"),
      auth: url.username ? `${url.username}:${url.password}` : null,
      host: url.host,
      port: url.port || null,
      hostname: url.hostname,
      hash: url.hash || null,
      search: url.search || null,
      query: parseQueryString ? Object.fromEntries(url.searchParams) : url.search?.slice(1) || null,
      pathname: url.pathname,
      path: url.pathname + url.search,
      href: url.href
    };
    return result;
  } catch {
    return {
      protocol: null,
      slashes: null,
      auth: null,
      host: null,
      port: null,
      hostname: null,
      hash: null,
      search: null,
      query: null,
      pathname: urlString,
      path: urlString,
      href: urlString
    };
  }
}
function format(urlObject) {
  if (urlObject.href) {
    return urlObject.href;
  }
  let result = "";
  if (urlObject.protocol) {
    result += urlObject.protocol;
    if (!urlObject.protocol.endsWith(":")) {
      result += ":";
    }
  }
  if (urlObject.slashes || urlObject.protocol === "http:" || urlObject.protocol === "https:") {
    result += "//";
  }
  if (urlObject.auth) {
    result += urlObject.auth + "@";
  }
  if (urlObject.hostname) {
    result += urlObject.hostname;
  } else if (urlObject.host) {
    result += urlObject.host;
  }
  if (urlObject.port) {
    result += ":" + urlObject.port;
  }
  if (urlObject.pathname) {
    result += urlObject.pathname;
  }
  if (urlObject.search) {
    result += urlObject.search;
  } else if (urlObject.query) {
    if (typeof urlObject.query === "string") {
      result += "?" + urlObject.query;
    } else {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(urlObject.query)) {
        if (Array.isArray(value)) {
          for (const v of value) {
            params.append(key, v);
          }
        } else {
          params.set(key, value);
        }
      }
      const search = params.toString();
      if (search) {
        result += "?" + search;
      }
    }
  }
  if (urlObject.hash) {
    result += urlObject.hash;
  }
  return result;
}
function resolve(from, to) {
  try {
    return new URL(to, from).href;
  } catch {
    return to;
  }
}
const URL = globalThis.URL;
const URLSearchParams = globalThis.URLSearchParams;
function fileURLToPath(url) {
  const urlObj = typeof url === "string" ? new globalThis.URL(url) : url;
  if (urlObj.protocol !== "file:") {
    throw new TypeError("The URL must be of scheme file");
  }
  return decodeURIComponent(urlObj.pathname);
}
function pathToFileURL(path) {
  const text = String(path);
  let resolved = resolvePath(text);
  if (text.endsWith("/") && !resolved.endsWith("/")) resolved += "/";
  const url = new globalThis.URL("file:///");
  url.pathname = resolved.replace(/%/g, "%25").replace(/\\/g, "%5C").replace(/\n/g, "%0A").replace(/\r/g, "%0D").replace(/\t/g, "%09");
  return url;
}
var stdin_default = {
  parse,
  format,
  resolve,
  URL,
  URLSearchParams,
  fileURLToPath,
  pathToFileURL
};
export {
  URL,
  URLSearchParams,
  stdin_default as default,
  fileURLToPath,
  format,
  parse,
  pathToFileURL,
  resolve
};
