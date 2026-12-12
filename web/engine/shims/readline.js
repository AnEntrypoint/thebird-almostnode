import { EventEmitter } from "./events.js";
class Interface extends EventEmitter {
  promptText;
  constructor(_options) {
    super();
    this.promptText = _options?.prompt ?? "";
  }
  prompt(_preserveCursor) {
  }
  setPrompt(prompt) {
    this.promptText = prompt;
  }
  getPrompt() {
    return this.promptText;
  }
  question(_query, callback) {
    setTimeout(() => callback(""), 0);
  }
  pause() {
    return this;
  }
  resume() {
    return this;
  }
  close() {
    this.emit("close");
  }
  write(_data, _key) {
  }
  line = "";
  cursor = 0;
  getCursorPos() {
    return { rows: 0, cols: 0 };
  }
}
function createInterface(options) {
  return new Interface(options);
}
function clearLine(_stream, _dir, _callback) {
  _callback?.();
  return true;
}
function clearScreenDown(_stream, _callback) {
  _callback?.();
  return true;
}
function cursorTo(_stream, _x, _y, _callback) {
  _callback?.();
  return true;
}
function moveCursor(_stream, _dx, _dy, _callback) {
  _callback?.();
  return true;
}
function emitKeypressEvents(_stream, _interface) {
}
const promises = {
  createInterface: (options) => {
    const rl = createInterface(options);
    return {
      question: (query) => new Promise((resolve) => {
        rl.question(query, resolve);
      }),
      close: () => rl.close(),
      [Symbol.asyncIterator]: async function* () {
      }
    };
  }
};
var stdin_default = {
  Interface,
  createInterface,
  clearLine,
  clearScreenDown,
  cursorTo,
  moveCursor,
  emitKeypressEvents,
  promises
};
export {
  Interface,
  clearLine,
  clearScreenDown,
  createInterface,
  cursorTo,
  stdin_default as default,
  emitKeypressEvents,
  moveCursor,
  promises
};
