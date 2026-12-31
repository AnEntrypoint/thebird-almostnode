import { ValueError, cls, takeKw } from './core.js';

export const Error = cls(class Error extends ValueError {});
const encode = (data) => {
  let text = '';
  for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(text);
};
const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
export const b64encode = (data) => ascii(encode(data));
export const urlsafe_b64encode = (data) => ascii(encode(data).replaceAll('+', '-').replaceAll('/', '_'));
export const b64decode = (source, ...args) => {
  const named = takeKw(args) ?? {};
  const validate = args[1] ?? named.validate ?? false;
  let text = typeof source === 'string' ? source : String.fromCharCode(...source);
  if (validate && !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error('Only base64 data is allowed');
  text = text.replace(/[^A-Za-z0-9+/=]/g, '');
  const body = text.replace(/=+$/, '');
  const padding = text.length - body.length;
  if (body.includes('=')) throw new Error('Incorrect padding');
  if (body.length % 4 === 1) throw new Error(`Invalid base64-encoded string: number of data characters (${body.length}) cannot be 1 more than a multiple of 4`);
  if ((4 - (body.length % 4)) % 4 > padding) throw new Error('Incorrect padding');
  if (validate && padding > (4 - (body.length % 4)) % 4) throw new Error('Excess padding not allowed');
  return ascii(atob(body));
};
export const urlsafe_b64decode = (source) => {
  const text = typeof source === 'string' ? source : String.fromCharCode(...source);
  return b64decode(text.replaceAll('-', '+').replaceAll('_', '/'));
};
