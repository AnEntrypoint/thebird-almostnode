import { hmac } from '@noble/hashes/hmac.js';
import { md5, sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { Buffer } from './buffer.js';

const HASHES = { sha1, sha256, sha384, sha512, md5 };

const hashOf = (algorithm) => {
  const hash = HASHES[String(algorithm).toLowerCase().replace('-', '')];
  if (!hash) throw new Error(`the page has no ${algorithm} hash`);
  return hash;
};
const bytesOf = (data, encoding) => (typeof data === 'string' ? Buffer.from(data, encoding || 'utf8') : new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength));

const digester = (state) => {
  const hasher = {
    update(data, encoding) {
      state.update(bytesOf(data, encoding));
      return hasher;
    },
    digest(encoding) {
      const out = Buffer.from(state.digest());
      return encoding ? out.toString(encoding) : out;
    },
    copy: () => digester(state.clone()),
  };
  return hasher;
};

export const createHash = (algorithm) => digester(hashOf(algorithm).create());
export const createHmac = (algorithm, key) => digester(hmac.create(hashOf(algorithm), bytesOf(key)));
export const hash = (algorithm, data, encoding = 'hex') => createHash(algorithm).update(data).digest(encoding === 'buffer' ? undefined : encoding);
export const getHashes = () => Object.keys(HASHES);
export const webcrypto = globalThis.crypto;
export const subtle = globalThis.crypto.subtle;
export const getRandomValues = (array) => globalThis.crypto.getRandomValues(array);
export const randomUUID = () => globalThis.crypto.randomUUID();
export const randomFillSync = (target, offset = 0, size = target.byteLength - offset) => {
  const view = new Uint8Array(target.buffer ?? target, (target.byteOffset ?? 0) + offset, size);
  for (let at = 0; at < view.length; at += 65536) globalThis.crypto.getRandomValues(view.subarray(at, at + 65536));
  return target;
};
export const randomBytes = (size, done) => {
  const out = randomFillSync(Buffer.alloc(size));
  if (done) queueMicrotask(() => done(null, out));
  return out;
};
export const randomInt = (min, max, done) => {
  const [low, high] = typeof max === 'number' ? [min, max] : [0, min];
  const value = low + Math.floor((globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * (high - low));
  const callback = typeof max === 'function' ? max : done;
  if (callback) queueMicrotask(() => callback(null, value));
  return value;
};
export const timingSafeEqual = (left, right) => {
  const [a, b] = [bytesOf(left), bytesOf(right)];
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  return a.reduce((differs, byte, at) => differs | (byte ^ b[at]), 0) === 0;
};

const absent = (name) => () => {
  throw new Error(`crypto.${name} is not available in the page`);
};
export const createCipheriv = absent('createCipheriv');
export const createDecipheriv = absent('createDecipheriv');
export const createECDH = absent('createECDH');
export const hkdfSync = absent('hkdfSync');
export const createSecretKey = absent('createSecretKey');
export const createPublicKey = absent('createPublicKey');
export const createPrivateKey = absent('createPrivateKey');
export const generateKeyPairSync = absent('generateKeyPairSync');
export const generateKeyPair = absent('generateKeyPair');
export const createSign = absent('createSign');
export const createVerify = absent('createVerify');
export const sign = absent('sign');
export const verify = absent('verify');
export const publicEncrypt = absent('publicEncrypt');
export const privateDecrypt = absent('privateDecrypt');
export const diffieHellman = absent('diffieHellman');
export const pbkdf2Sync = absent('pbkdf2Sync');
export const scryptSync = absent('scryptSync');
export const X509Certificate = absent('X509Certificate');
export const constants = {};

export default { createHash, createHmac, hash, getHashes, webcrypto, subtle, getRandomValues, randomUUID, randomFillSync, randomBytes, randomInt, timingSafeEqual, createCipheriv, createDecipheriv, createECDH, hkdfSync, createSecretKey, createPublicKey, createPrivateKey, generateKeyPairSync, generateKeyPair, createSign, createVerify, sign, verify, publicEncrypt, privateDecrypt, diffieHellman, pbkdf2Sync, scryptSync, X509Certificate, constants };
