import { EventEmitter } from "./events.js";
class Session extends EventEmitter {
  connect() {
  }
  connectToMainThread() {
  }
  disconnect() {
  }
  post(_method, _params, _callback) {
    if (_callback) setTimeout(() => _callback(null, {}), 0);
  }
}
function open(_port, _host, _wait) {
}
function close() {
}
function url() {
  return void 0;
}
function waitForDebugger() {
}
const console = globalThis.console;
var stdin_default = {
  Session,
  open,
  close,
  url,
  waitForDebugger,
  console
};
export {
  Session,
  close,
  console,
  stdin_default as default,
  open,
  url,
  waitForDebugger
};
