import base from 'unenv:url';

const WEB = new Set(['http:', 'https:', 'blob:']);
export const fileURLToPath = (value) => {
  const url = new URL(value);
  if (WEB.has(url.protocol)) return decodeURIComponent(url.pathname);
  if (url.protocol !== 'file:') throw Object.assign(new TypeError('The URL must be of scheme file'), { code: 'ERR_INVALID_URL_SCHEME' });
  return decodeURIComponent(url.pathname);
};
export const pathToFileURL = (path) => new URL(`file://${encodeURI(path).replaceAll('?', '%3F').replaceAll('#', '%23')}`);
export const { URL, URLSearchParams } = globalThis;
export const { format, parse, resolve, domainToASCII, domainToUnicode, urlToHttpOptions } = base;
export default { ...base, URL, URLSearchParams, fileURLToPath, pathToFileURL };
