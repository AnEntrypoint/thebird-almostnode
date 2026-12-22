import { argTypeError, codedError } from "../../arg-errors.js";
import { Buffer, INSPECT_MAX_BYTES, kMaxLength, kStringMaxLength } from "../../shims/buffer.js";
import { encodingNamed } from "../../shims/buffer-text.js";
const constants = { MAX_LENGTH: kMaxLength, MAX_STRING_LENGTH: kStringMaxLength };
const TRANSCODED = { utf8: 0x10ffff, utf16le: 0x10ffff, latin1: 0xff, ascii: 0x7f };
const strictDecoder = new TextDecoder("utf-8", { fatal: true });
const bytesOf = (input) => {
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  throw argTypeError("input", "an instance of ArrayBuffer, Buffer, or TypedArray", input);
};
const isUtf8 = (input) => {
  try {
    strictDecoder.decode(bytesOf(input));
    return true;
  } catch (error) {
    if (error.code === "ERR_INVALID_ARG_TYPE") throw error;
    return false;
  }
};
const isAscii = (input) => bytesOf(input).every((byte) => byte < 0x80);
const untranscoded = (code, errno) => codedError(Error, code, `Unable to transcode Buffer [${code}]`, { errno });
const textOf = (source, encoding) => {
  if (encoding === "ascii") return Array.from(source, (byte) => byte < 0x80 ? String.fromCharCode(byte) : "\ufffd").join("");
  return Buffer.from(source).toString(encoding);
};
const transcode = (source, fromEnc, toEnc) => {
  if (!(source instanceof Uint8Array)) throw argTypeError("source", "an instance of Buffer or Uint8Array", source);
  if (source.length === 0) return Buffer.alloc(0);
  const from = encodingNamed(fromEnc);
  const to = encodingNamed(toEnc);
  if (!(from in TRANSCODED) || !(to in TRANSCODED)) throw untranscoded("U_ILLEGAL_ARGUMENT_ERROR", 1);
  if (from === "utf8" && to === "utf16le" && !isUtf8(source)) throw untranscoded("U_INVALID_CHAR_FOUND", 10);
  const text = textOf(source, from);
  const fitting = TRANSCODED[to] > 0xff ? text : Array.from(text, (char) => char.codePointAt(0) <= TRANSCODED[to] ? char : "?").join("");
  return Buffer.from(fitting, to);
};
const bufferModule = {
  Buffer,
  SlowBuffer: function SlowBuffer(size) {
    return Buffer.allocUnsafeSlow(size);
  },
  Blob: globalThis.Blob,
  File: globalThis.File,
  resolveObjectURL: () => undefined,
  transcode,
  isUtf8,
  isAscii,
  kMaxLength,
  kStringMaxLength,
  atob: (data) => globalThis.atob(data),
  btoa: (data) => globalThis.btoa(data),
  constants,
  INSPECT_MAX_BYTES
};
export { bufferModule as default };
