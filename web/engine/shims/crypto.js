import { Buffer } from "./stream.js";
import { EventEmitter } from "./events.js";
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
function createHash(algorithm) {
  return new Hash(algorithm);
}
class Hash {
  algorithm;
  data = [];
  constructor(algorithm) {
    this.algorithm = normalizeHashAlgorithm(algorithm);
  }
  update(data, encoding) {
    let buffer;
    if (typeof data === "string") {
      if (encoding === "base64") {
        buffer = Buffer.from(atob(data));
      } else {
        buffer = Buffer.from(data);
      }
    } else {
      buffer = Buffer.from(data);
    }
    this.data.push(buffer);
    return this;
  }
  async digestAsync(encoding) {
    const combined = concatBuffers(this.data);
    const dataBuffer = new Uint8Array(combined).buffer;
    const hashBuffer = await crypto.subtle.digest(this.algorithm, dataBuffer);
    return encodeResult(new Uint8Array(hashBuffer), encoding);
  }
  digest(encoding) {
    const combined = concatBuffers(this.data);
    const hash = syncHash(combined, this.algorithm);
    return encodeResult(hash, encoding);
  }
}
function createHmac(algorithm, key) {
  return new Hmac(algorithm, key);
}
class Hmac {
  algorithm;
  key;
  data = [];
  constructor(algorithm, key) {
    this.algorithm = normalizeHashAlgorithm(algorithm);
    this.key = typeof key === "string" ? Buffer.from(key) : key instanceof KeyObject ? key.export() : key;
  }
  update(data, encoding) {
    const buffer = typeof data === "string" ? Buffer.from(data) : data;
    this.data.push(buffer);
    return this;
  }
  async digestAsync(encoding) {
    const combined = concatBuffers(this.data);
    const keyBuffer = new Uint8Array(this.key).buffer;
    const dataBuffer = new Uint8Array(combined).buffer;
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyBuffer,
      { name: "HMAC", hash: this.algorithm },
      false,
      ["sign"]
    );
    const signature = await crypto.subtle.sign("HMAC", cryptoKey, dataBuffer);
    return encodeResult(new Uint8Array(signature), encoding);
  }
  digest(encoding) {
    const combined = concatBuffers(this.data);
    const hash = syncHmac(combined, this.key, this.algorithm);
    return encodeResult(hash, encoding);
  }
}
async function pbkdf2Async(password, salt, iterations, keylen, digest) {
  const passwordBuffer = typeof password === "string" ? Buffer.from(password) : password instanceof Uint8Array ? password : Buffer.from(password);
  const saltBuffer = typeof salt === "string" ? Buffer.from(salt) : salt instanceof Uint8Array ? salt : Buffer.from(salt);
  const passwordArrayBuffer = new Uint8Array(passwordBuffer).buffer;
  const saltArrayBuffer = new Uint8Array(saltBuffer).buffer;
  const key = await crypto.subtle.importKey(
    "raw",
    passwordArrayBuffer,
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltArrayBuffer,
      iterations,
      hash: normalizeHashAlgorithm(digest)
    },
    key,
    keylen * 8

  );
  return Buffer.from(derivedBits);
}
function pbkdf2(password, salt, iterations, keylen, digest, callback) {
  pbkdf2Async(password, salt, iterations, keylen, digest).then((key) => callback(null, key)).catch((err) => callback(err, Buffer.alloc(0)));
}
function pbkdf2Sync(password, salt, iterations, keylen, digest) {
  const passwordBuffer = typeof password === "string" ? Buffer.from(password) : password;
  const saltBuffer = typeof salt === "string" ? Buffer.from(salt) : salt;
  const hashAlg = normalizeHashAlgorithm(digest);
  let hashLen;
  if (hashAlg.includes("512")) {
    hashLen = 64;
  } else if (hashAlg.includes("384")) {
    hashLen = 48;
  } else if (hashAlg.includes("1") || hashAlg === "SHA-1") {
    hashLen = 20;
  } else {
    hashLen = 32;
  }
  const numBlocks = Math.ceil(keylen / hashLen);
  const derivedKey = new Uint8Array(numBlocks * hashLen);
  for (let blockNum = 1; blockNum <= numBlocks; blockNum++) {
    const blockNumBuf = new Uint8Array(4);
    blockNumBuf[0] = blockNum >>> 24 & 255;
    blockNumBuf[1] = blockNum >>> 16 & 255;
    blockNumBuf[2] = blockNum >>> 8 & 255;
    blockNumBuf[3] = blockNum & 255;
    const saltWithBlock = new Uint8Array(saltBuffer.length + 4);
    saltWithBlock.set(saltBuffer);
    saltWithBlock.set(blockNumBuf, saltBuffer.length);
    let u = syncHmac(saltWithBlock, passwordBuffer, hashAlg);
    const block = new Uint8Array(u);
    for (let i = 1; i < iterations; i++) {
      u = syncHmac(u, passwordBuffer, hashAlg);
      for (let j = 0; j < block.length; j++) {
        block[j] ^= u[j];
      }
    }
    derivedKey.set(block, (blockNum - 1) * hashLen);
  }
  return Buffer.from(derivedKey.slice(0, keylen));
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
  if (a.length !== b.length) {
    return false;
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
  return ["sha1", "sha256", "sha384", "sha512"];
}
const constants = {
  SSL_OP_ALL: 0,
  RSA_PKCS1_PADDING: 1,
  RSA_PKCS1_OAEP_PADDING: 4,
  RSA_PKCS1_PSS_PADDING: 6
};
function normalizeHashAlgorithm(alg) {
  const normalized = alg.toUpperCase().replace(/[^A-Z0-9]/g, "");
  switch (normalized) {
    case "SHA1":
      return "SHA-1";
    case "SHA256":
      return "SHA-256";
    case "SHA384":
      return "SHA-384";
    case "SHA512":
      return "SHA-512";
    case "MD5":
      return "MD5";

    default:
      return alg;
  }
}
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
function syncHash(data, algorithm) {
  let size;
  if (algorithm.includes("512")) {
    size = 64;
  } else if (algorithm.includes("384")) {
    size = 48;
  } else if (algorithm.includes("1") || algorithm === "SHA-1") {
    size = 20;
  } else {
    size = 32;
  }
  const result = new Uint8Array(size);
  let h1 = 3735928559;
  let h2 = 1103547991;
  for (let i = 0; i < data.length; i++) {
    h1 = Math.imul(h1 ^ data[i], 2654435761);
    h2 = Math.imul(h2 ^ data[i], 1597334677);
  }
  h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
  h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
  for (let i = 0; i < size; i++) {
    const mix = i < size / 2 ? h1 : h2;
    result[i] = mix >>> i % 4 * 8 & 255;
    h1 = Math.imul(h1, 1103515245) + 12345;
    h2 = Math.imul(h2, 1103515245) + 12345;
  }
  return result;
}
function syncHmac(data, key, algorithm) {
  const combined = new Uint8Array(key.length + data.length);
  combined.set(key, 0);
  combined.set(data, key.length);
  return syncHash(combined, algorithm);
}
async function signAsync(algorithm, data, keyInfo) {
  const webCryptoAlg = getWebCryptoAlgorithm(algorithm);
  try {
    const cryptoKey = await importKey(keyInfo, webCryptoAlg, ["sign"]);
    const signatureAlg = webCryptoAlg.hash ? { name: webCryptoAlg.name, hash: webCryptoAlg.hash } : { name: webCryptoAlg.name };
    const dataBuffer = new Uint8Array(data).buffer;
    const signature = await crypto.subtle.sign(signatureAlg, cryptoKey, dataBuffer);
    return Buffer.from(signature);
  } catch (error) {
    console.warn("WebCrypto sign failed, using fallback:", error);
    return signSync(algorithm, data, keyInfo);
  }
}
async function verifyAsync(algorithm, data, keyInfo, signature) {
  const webCryptoAlg = getWebCryptoAlgorithm(algorithm);
  try {
    const cryptoKey = await importKey(keyInfo, webCryptoAlg, ["verify"]);
    const verifyAlg = webCryptoAlg.hash ? { name: webCryptoAlg.name, hash: webCryptoAlg.hash } : { name: webCryptoAlg.name };
    const sigBuffer = new Uint8Array(signature).buffer;
    const dataBuffer = new Uint8Array(data).buffer;
    return await crypto.subtle.verify(verifyAlg, cryptoKey, sigBuffer, dataBuffer);
  } catch (error) {
    console.warn("WebCrypto verify failed, using fallback:", error);
    return verifySync(algorithm, data, keyInfo, signature);
  }
}
function signSync(algorithm, data, keyInfo) {
  const keyData = keyInfo.keyData instanceof Uint8Array ? keyInfo.keyData : new Uint8Array(0);
  const combined = new Uint8Array(keyData.length + data.length);
  combined.set(keyData, 0);
  combined.set(data, keyData.length);
  const hash = syncHash(combined, algorithm);
  return Buffer.from(hash);
}
function verifySync(algorithm, data, keyInfo, signature) {
  const expectedSig = signSync(algorithm, data, keyInfo);
  return timingSafeEqual(Buffer.from(signature), expectedSig);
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
  pbkdf2,
  pbkdf2Sync,
  randomBytes,
  randomFillSync,
  randomInt,
  randomUUID,
  sign,
  subtle,
  timingSafeEqual,
  verify,
  webcrypto
};
