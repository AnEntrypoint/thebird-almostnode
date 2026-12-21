import { Buffer } from "./stream.js";
import { EventEmitter } from "./events.js";
import { blake2b, blake2s, hkdf as hkdfBytes, hmac, md5, pbkdf2 as pbkdf2Bytes, ripemd160, scrypt as scryptBytes, sha1, sha224, sha256, sha384, sha3_224, sha3_256, sha3_384, sha3_512, sha512, sha512_224, sha512_256 } from "../../vendor/engine-deps/deps.js";
function randomBytes(size) {
  const array = new Uint8Array(size);
  crypto.getRandomValues(array);
  return Buffer.from(array);
}
function randomFillSync(buffer, offset, size) {
  const start = offset || 0;
  const len = size !== void 0 ? size : buffer.length - start;
  const view = new Uint8Array(buffer.buffer, buffer.byteOffset + start, len);
  crypto.getRandomValues(view);
  return buffer;
}
function randomUUID() {
  return crypto.randomUUID();
}
function randomInt(min, max) {
  if (max === void 0) {
    max = min;
    min = 0;
  }
  const range = max - min;
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return min + array[0] % range;
}
function getRandomValues(array) {
  return crypto.getRandomValues(array);
}
const HASHES = {
  md5, sha1, ripemd160, rmd160: ripemd160, "ripemd-160": ripemd160,
  sha224, sha256, sha384, sha512, "sha512-224": sha512_224, "sha512-256": sha512_256,
  "sha3-224": sha3_224, "sha3-256": sha3_256, "sha3-384": sha3_384, "sha3-512": sha3_512,
  blake2b512: blake2b, blake2s256: blake2s
};
function hashFunction(algorithm) {
  const name = String(algorithm).toLowerCase().replace(/^rsa-/, "").replace(/^sha-(1|224|256|384|512)$/, "sha$1");
  const found = HASHES[name];
  if (!found) throw new Error("Digest method not supported");
  return found;
}
function bytesOf(data, encoding) {
  if (typeof data === "string") return Buffer.from(data, encoding ?? "utf8");
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const error = new TypeError(`The "data" argument must be of type string or an instance of Buffer, TypedArray, or DataView. Received ${data === null ? "null" : typeof data}`);
  error.code = "ERR_INVALID_ARG_TYPE";
  throw error;
}
function keyBytes(key) {
  if (key instanceof KeyObject) return key.export();
  if (key !== null && typeof key === "object" && "key" in key && !ArrayBuffer.isView(key)) return bytesOf(key.key, key.encoding);
  return bytesOf(key);
}
function encodeOutput(bytes, encoding) {
  const buffer = Buffer.from(bytes);
  return encoding && encoding !== "buffer" ? buffer.toString(encoding) : buffer;
}
function finalized(name) {
  const error = new Error("Digest already called");
  error.code = name;
  return error;
}
function createHash(algorithm, options) {
  return new Hash(algorithm, options);
}
class Hash {
  #state;
  #done = false;
  constructor(algorithm, options) {
    this.#state = algorithm instanceof Hash ? algorithm.#state.clone() : hashFunction(algorithm).create(options?.outputLength ? { dkLen: options.outputLength } : undefined);
  }
  update(data, encoding) {
    if (this.#done) throw finalized("ERR_CRYPTO_HASH_FINALIZED");
    this.#state.update(bytesOf(data, encoding));
    return this;
  }
  digest(encoding) {
    if (this.#done) throw finalized("ERR_CRYPTO_HASH_FINALIZED");
    this.#done = true;
    return encodeOutput(this.#state.digest(), encoding);
  }
  copy() {
    if (this.#done) throw finalized("ERR_CRYPTO_HASH_FINALIZED");
    return new Hash(this);
  }
}
function hash(algorithm, data, outputEncoding = "hex") {
  return encodeOutput(hashFunction(algorithm)(bytesOf(data)), outputEncoding);
}
function createHmac(algorithm, key, options) {
  return new Hmac(algorithm, key, options);
}
class Hmac {
  #state;
  #done = false;
  constructor(algorithm, key) {
    this.#state = hmac.create(hashFunction(algorithm), keyBytes(key));
  }
  update(data, encoding) {
    if (this.#done) throw finalized("ERR_CRYPTO_HASH_FINALIZED");
    this.#state.update(bytesOf(data, encoding));
    return this;
  }
  digest(encoding) {
    if (this.#done) return encodeOutput(new Uint8Array(0), encoding);
    this.#done = true;
    return encodeOutput(this.#state.digest(), encoding);
  }
}
function pbkdf2Sync(password, salt, iterations, keylen, digest) {
  return Buffer.from(pbkdf2Bytes(hashFunction(digest), keyBytes(password), keyBytes(salt), { c: iterations, dkLen: keylen }));
}
function pbkdf2(password, salt, iterations, keylen, digest, callback) {
  deferred(() => pbkdf2Sync(password, salt, iterations, keylen, digest), callback);
}
function scryptSync(password, salt, keylen, options = {}) {
  const N = options.N ?? options.cost ?? 16384;
  const r = options.r ?? options.blockSize ?? 8;
  const p = options.p ?? options.parallelization ?? 1;
  return Buffer.from(scryptBytes(keyBytes(password), keyBytes(salt), { N, r, p, dkLen: keylen, maxmem: options.maxmem ?? 2 ** 32 }));
}
function scrypt(password, salt, keylen, options, callback) {
  const done = typeof options === "function" ? options : callback;
  deferred(() => scryptSync(password, salt, keylen, typeof options === "function" ? {} : options), done);
}
function hkdfSync(digest, ikm, salt, info, keylen) {
  return hkdfBytes(hashFunction(digest), keyBytes(ikm), keyBytes(salt), keyBytes(info), keylen).buffer;
}
function hkdf(digest, ikm, salt, info, keylen, callback) {
  deferred(() => hkdfSync(digest, ikm, salt, info, keylen), callback);
}
function deferred(compute, callback) {
  setTimeout(() => {
    let value;
    try {
      value = compute();
    } catch (error) {
      callback(error);
      return;
    }
    callback(null, value);
  }, 0);
}
function sign(algorithm, data, key, callback) {
  const keyInfo = extractKeyInfo(key);
  const alg = algorithm || keyInfo.algorithm;
  if (!alg) {
    const error = new Error("Algorithm must be specified");
    if (callback) {
      callback(error, null);
      return;
    }
    throw error;
  }
  if (callback) {
    signAsync(alg, data, keyInfo).then((sig) => callback(null, sig)).catch((err) => callback(err, null));
    return;
  }
  const result = signSync(alg, data, keyInfo);
  return result;
}
function verify(algorithm, data, key, signature, callback) {
  const keyInfo = extractKeyInfo(key);
  const alg = algorithm || keyInfo.algorithm;
  if (!alg) {
    const error = new Error("Algorithm must be specified");
    if (callback) {
      callback(error, false);
      return;
    }
    throw error;
  }
  if (callback) {
    verifyAsync(alg, data, keyInfo, signature).then((result) => callback(null, result)).catch((err) => callback(err, false));
    return;
  }
  return verifySync(alg, data, keyInfo, signature);
}
function createSign(algorithm) {
  return new Sign(algorithm);
}
function createVerify(algorithm) {
  return new Verify(algorithm);
}
class Sign extends EventEmitter {
  algorithm;
  data = [];
  constructor(algorithm) {
    super();
    this.algorithm = algorithm;
  }
  update(data, encoding) {
    const buffer = typeof data === "string" ? Buffer.from(data) : data;
    this.data.push(buffer);
    return this;
  }
  sign(privateKey, outputEncoding) {
    const combined = concatBuffers(this.data);
    const keyInfo = extractKeyInfo(privateKey);
    const signature = signSync(this.algorithm, combined, keyInfo);
    if (outputEncoding === "base64") {
      return btoa(String.fromCharCode(...signature));
    }
    if (outputEncoding === "hex") {
      return Array.from(signature).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return signature;
  }
}
class Verify extends EventEmitter {
  algorithm;
  data = [];
  constructor(algorithm) {
    super();
    this.algorithm = algorithm;
  }
  update(data, encoding) {
    const buffer = typeof data === "string" ? Buffer.from(data) : data;
    this.data.push(buffer);
    return this;
  }
  verify(publicKey, signature, signatureEncoding) {
    const combined = concatBuffers(this.data);
    const keyInfo = extractKeyInfo(publicKey);
    let sig;
    if (typeof signature === "string") {
      if (signatureEncoding === "base64") {
        sig = Buffer.from(atob(signature));
      } else if (signatureEncoding === "hex") {
        sig = Buffer.from(signature.match(/.{2}/g).map((byte) => parseInt(byte, 16)));
      } else {
        sig = Buffer.from(signature);
      }
    } else {
      sig = signature;
    }
    return verifySync(this.algorithm, combined, keyInfo, sig);
  }
}
class KeyObject {
  _keyData;
  _type;
  _algorithm;
  constructor(type, keyData, algorithm) {
    this._type = type;
    this._keyData = keyData;
    this._algorithm = algorithm;
  }
  get type() {
    return this._type;
  }
  get asymmetricKeyType() {
    if (this._type === "secret") return void 0;
    if (this._algorithm?.includes("RSA")) return "rsa";
    if (this._algorithm?.includes("EC") || this._algorithm?.includes("ES")) return "ec";
    if (this._algorithm?.includes("Ed")) return "ed25519";
    return void 0;
  }
  get symmetricKeySize() {
    if (this._type !== "secret") return void 0;
    if (this._keyData instanceof Uint8Array) {
      return this._keyData.length * 8;
    }
    return void 0;
  }
  export(options) {
    if (this._keyData instanceof Uint8Array) {
      return Buffer.from(this._keyData);
    }
    throw new Error("Cannot export CryptoKey synchronously");
  }
}
function requirePem(key) {
  if (key instanceof KeyObject) return;
  const raw = key !== null && typeof key === "object" && "key" in key ? key.key : key;
  const text = typeof raw === "string" ? raw : raw instanceof KeyObject ? "-----BEGIN" : new TextDecoder().decode(raw);
  if (!text.includes("-----BEGIN")) {
    const error = new Error("error:1E08010C:DECODER routines::unsupported");
    error.code = "ERR_OSSL_UNSUPPORTED";
    throw error;
  }
}
function createSecretKey(key, encoding) {
  const keyBuffer = typeof key === "string" ? Buffer.from(key, encoding) : key;
  return new KeyObject("secret", keyBuffer);
}
function createPublicKey(key) {
  requirePem(key);
  const keyInfo = extractKeyInfo(key);
  return new KeyObject("public", keyInfo.keyData, keyInfo.algorithm);
}
function createPrivateKey(key) {
  requirePem(key);
  const keyInfo = extractKeyInfo(key);
  return new KeyObject("private", keyInfo.keyData, keyInfo.algorithm);
}
function timingSafeEqual(a, b) {
  if (a.byteLength !== b.byteLength) {
    const error = new RangeError("Input buffers must have the same byte length");
    error.code = "ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH";
    throw error;
  }
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a[i] ^ b[i];
  }
  return result === 0;
}
function getCiphers() {
  return ["aes-128-cbc", "aes-256-cbc", "aes-128-gcm", "aes-256-gcm"];
}
function getHashes() {
  return Object.keys(HASHES).sort();
}
const constants = {
  SSL_OP_ALL: 0,
  RSA_PKCS1_PADDING: 1,
  RSA_PKCS1_OAEP_PADDING: 4,
  RSA_PKCS1_PSS_PADDING: 6
};
function getWebCryptoAlgorithm(nodeAlgorithm) {
  const alg = nodeAlgorithm.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (alg.includes("RSA")) {
    if (alg.includes("PSS")) {
      const hash2 = alg.match(/SHA(\d+)/)?.[0] || "SHA-256";
      return { name: "RSA-PSS", hash: `SHA-${hash2.replace("SHA", "")}` };
    }
    const hash = alg.match(/SHA(\d+)/)?.[0] || "SHA-256";
    return { name: "RSASSA-PKCS1-v1_5", hash: `SHA-${hash.replace("SHA", "")}` };
  }
  if (alg.startsWith("ES") || alg.includes("ECDSA")) {
    const bits = alg.match(/\d+/)?.[0] || "256";
    const hash = bits === "512" ? "SHA-512" : bits === "384" ? "SHA-384" : "SHA-256";
    return { name: "ECDSA", hash };
  }
  if (alg.includes("ED25519") || alg === "EDDSA") {
    return { name: "Ed25519" };
  }
  if (alg.includes("HS") || alg.includes("HMAC")) {
    const bits = alg.match(/\d+/)?.[0] || "256";
    return { name: "HMAC", hash: `SHA-${bits}` };
  }
  return { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
}
function extractKeyInfo(key) {
  if (key instanceof KeyObject) {
    return {
      keyData: key._keyData,
      algorithm: key._algorithm,
      type: key._type,
      format: "raw"
    };
  }
  if (typeof key === "object" && "key" in key) {
    return extractKeyInfo(key.key);
  }
  const keyStr = typeof key === "string" ? key : key.toString();
  if (keyStr.includes("-----BEGIN")) {
    const isPrivate = keyStr.includes("PRIVATE");
    const isPublic = keyStr.includes("PUBLIC");
    const base64 = keyStr.replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s/g, "");
    const keyData2 = Buffer.from(atob(base64));
    let algorithm;
    if (keyStr.includes("RSA")) algorithm = "RSA-SHA256";
    else if (keyStr.includes("EC")) algorithm = "ES256";
    else if (keyStr.includes("ED25519")) algorithm = "Ed25519";
    return {
      keyData: keyData2,
      algorithm,
      type: isPrivate ? "private" : isPublic ? "public" : "secret",
      format: "pem"
    };
  }
  const keyData = typeof key === "string" ? Buffer.from(key) : key;
  return {
    keyData,
    type: "secret",
    format: "raw"
  };
}
function concatBuffers(buffers) {
  const totalLength = buffers.reduce((acc, arr) => acc + arr.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const buf of buffers) {
    result.set(buf, offset);
    offset += buf.length;
  }
  return result;
}
function encodeResult(data, encoding) {
  if (encoding === "hex") {
    return Array.from(data).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  if (encoding === "base64") {
    return btoa(String.fromCharCode(...data));
  }
  return Buffer.from(data);
}
async function signAsync(algorithm, data, keyInfo) {
  const webCryptoAlg = getWebCryptoAlgorithm(algorithm);
  const cryptoKey = await importKey(keyInfo, webCryptoAlg, ["sign"]);
  const signatureAlg = webCryptoAlg.hash ? { name: webCryptoAlg.name, hash: webCryptoAlg.hash } : { name: webCryptoAlg.name };
  const signature = await crypto.subtle.sign(signatureAlg, cryptoKey, new Uint8Array(data).buffer);
  return Buffer.from(signature);
}
async function verifyAsync(algorithm, data, keyInfo, signature) {
  const webCryptoAlg = getWebCryptoAlgorithm(algorithm);
  const cryptoKey = await importKey(keyInfo, webCryptoAlg, ["verify"]);
  const verifyAlg = webCryptoAlg.hash ? { name: webCryptoAlg.name, hash: webCryptoAlg.hash } : { name: webCryptoAlg.name };
  return await crypto.subtle.verify(verifyAlg, cryptoKey, new Uint8Array(signature).buffer, new Uint8Array(data).buffer);
}
function signSync(algorithm, data, keyInfo) {
  if (keyInfo.type === "secret") {
    const digest = getWebCryptoAlgorithm(algorithm).hash ?? "SHA-256";
    return Buffer.from(hmac(hashFunction(digest), keyInfo.keyData, data));
  }
  const error = new Error("crypto.sign and Sign.sign without a callback cannot use a private key in the page: pass a callback to crypto.sign, or use crypto.subtle");
  error.code = "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM";
  throw error;
}
function verifySync(algorithm, data, keyInfo, signature) {
  if (keyInfo.type !== "secret") {
    const error = new Error("crypto.verify and Verify.verify without a callback cannot use a public key in the page: pass a callback to crypto.verify, or use crypto.subtle");
    error.code = "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM";
    throw error;
  }
  const expected = signSync(algorithm, data, keyInfo);
  return expected.length === signature.length && timingSafeEqual(Buffer.from(signature), expected);
}
async function importKey(keyInfo, algorithm, usages) {
  if (keyInfo.keyData instanceof CryptoKey) {
    return keyInfo.keyData;
  }
  const keyData = keyInfo.keyData;
  const keyBuffer = new Uint8Array(keyData).buffer;
  if (keyInfo.format === "pem") {
    const format = keyInfo.type === "private" ? "pkcs8" : "spki";
    const importAlg = algorithm.name === "ECDSA" ? { name: "ECDSA", namedCurve: "P-256" } : algorithm.name === "Ed25519" ? { name: "Ed25519" } : { name: algorithm.name, hash: algorithm.hash || "SHA-256" };
    return await crypto.subtle.importKey(
      format,
      keyBuffer,
      importAlg,
      true,
      usages
    );
  }
  if (keyInfo.type === "secret") {
    return await crypto.subtle.importKey(
      "raw",
      keyBuffer,
      { name: algorithm.name, hash: algorithm.hash },
      true,
      usages
    );
  }
  throw new Error(`Unsupported key format: ${keyInfo.format}`);
}
var stdin_default = {
  randomBytes,
  randomFillSync,
  randomUUID,
  randomInt,
  getRandomValues,
  createHash,
  createHmac,
  createSign,
  createVerify,
  sign,
  verify,
  pbkdf2,
  pbkdf2Sync,
  scrypt,
  scryptSync,
  hkdf,
  hkdfSync,
  hash,
  timingSafeEqual,
  getCiphers,
  getHashes,
  constants,
  KeyObject,
  createSecretKey,
  createPublicKey,
  createPrivateKey
};
const webcrypto = globalThis.crypto;
const subtle = globalThis.crypto?.subtle;
export {
  KeyObject,
  constants,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  createSecretKey,
  createSign,
  createVerify,
  stdin_default as default,
  getCiphers,
  getHashes,
  getRandomValues,
  hash,
  hkdf,
  hkdfSync,
  pbkdf2,
  pbkdf2Sync,
  randomBytes,
  randomFillSync,
  randomInt,
  randomUUID,
  scrypt,
  scryptSync,
  sign,
  subtle,
  timingSafeEqual,
  verify,
  webcrypto
};
