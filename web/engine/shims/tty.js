import { Readable, Writable } from "./stream.js";
class ReadStream extends Readable {
  isTTY = false;
  isRaw = false;
  setRawMode(mode) {
    this.isRaw = mode;
    return this;
  }
}
class WriteStream extends Writable {
  isTTY = false;
  columns = 80;
  rows = 24;
  clearLine(dir, callback) {
    if (callback) callback();
    return true;
  }
  clearScreenDown(callback) {
    if (callback) callback();
    return true;
  }
  cursorTo(x, y, callback) {
    if (callback) callback();
    return true;
  }
  moveCursor(dx, dy, callback) {
    if (callback) callback();
    return true;
  }
  getColorDepth(env) {
    return 1;
  }
  hasColors(count, env) {
    return false;
  }
  getWindowSize() {
    return [this.columns, this.rows];
  }
}
function isatty(fd) {
  return false;
}
var stdin_default = {
  ReadStream,
  WriteStream,
  isatty
};
export {
  ReadStream,
  WriteStream,
  stdin_default as default,
  isatty
};
