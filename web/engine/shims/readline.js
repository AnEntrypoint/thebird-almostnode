import { EventEmitter } from "./events.js";
class Interface extends EventEmitter {
  promptText;
  constructor(_options) {
    super();
    this.promptText = _options?.prompt ?? "";
    this.input = _options?.input ?? null;
    this.pending = [];
    this.waiting = [];
    this.buffer = "";
    this.closed = false;
    this.decoder = new TextDecoder("utf-8", { ignoreBOM: true });
    if (this.input && typeof this.input.on === "function") {
      this.input.on("data", (chunk) => this.feed(typeof chunk === "string" ? chunk : this.decoder.decode(chunk, { stream: true })));
      this.input.on("end", () => {
        this.feed(this.decoder.decode());
        this.finish();
      });
    }
  }
  feed(text) {
    this.buffer += text;
    const parts = this.buffer.split(/\r?\n/);
    this.buffer = parts.pop();
    for (const line of parts) this.deliver(line);
  }
  deliver(line) {
    if (this.waiting.length > 0) this.waiting.shift()(line);
    else this.emit("line", line);
  }
  finish() {
    if (this.closed) return;
    if (this.buffer !== "") {
      const line = this.buffer;
      this.buffer = "";
      this.deliver(line);
    }
    this.close();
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
    if (this.input) this.waiting.push(callback);
    else setTimeout(() => callback(""), 0);
  }
  pause() {
    return this;
  }
  resume() {
    return this;
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const resolve of this.waiting.splice(0)) resolve("");
    this.emit("close");
  }
  write(_data, _key) {
  }
  async *[Symbol.asyncIterator]() {
    const lines = [];
    let wake = null;
    let done = this.closed;
    this.on("line", (line) => {
      lines.push(line);
      wake?.();
    });
    this.on("close", () => {
      done = true;
      wake?.();
    });
    while (true) {
      if (lines.length > 0) yield lines.shift();
      else if (done) return;
      else await new Promise((resolve) => {
        wake = resolve;
      });
    }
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
    return Object.assign(rl, {
      question: (query) => new Promise((resolve) => {
        Interface.prototype.question.call(rl, query, resolve);
      })
    });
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
