import { Buffer as BufferClass } from "./stream.js";
const Buffer = BufferClass;
const SlowBuffer = BufferClass;
const kMaxLength = 2147483647;
const INSPECT_MAX_BYTES = 50;
const constants = {
  MAX_LENGTH: kMaxLength,
  MAX_STRING_LENGTH: 536870888
};
function transcode(source, _fromEnc, _toEnc) {
  return Buffer.from(source);
}
function resolveObjectURL(id) {
  return void 0;
}
function atob(data) {
  return globalThis.atob(data);
}
function btoa(data) {
  return globalThis.btoa(data);
}
const bufferModule = {
  Buffer,
  SlowBuffer,
  kMaxLength,
  INSPECT_MAX_BYTES,
  constants,
  transcode,
  resolveObjectURL,
  atob,
  btoa
};
Object.defineProperty(bufferModule, "hasOwnProperty", {
  value: Object.prototype.hasOwnProperty,
  enumerable: false,
  configurable: true,
  writable: true
});
var stdin_default = bufferModule;
export {
  Buffer,
  INSPECT_MAX_BYTES,
  SlowBuffer,
  atob,
  btoa,
  constants,
  stdin_default as default,
  kMaxLength,
  resolveObjectURL,
  transcode
};
