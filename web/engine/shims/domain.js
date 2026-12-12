import { EventEmitter } from "./events.js";
class Domain extends EventEmitter {
  members = [];
  add(emitter) {
    this.members.push(emitter);
  }
  remove(emitter) {
    const index = this.members.indexOf(emitter);
    if (index !== -1) {
      this.members.splice(index, 1);
    }
  }
  bind(callback) {
    return callback;
  }
  intercept(callback) {
    return callback;
  }
  run(fn) {
    return fn();
  }
  dispose() {
    this.members = [];
  }
  enter() {
  }
  exit() {
  }
}
function create() {
  return new Domain();
}
let active = null;
var stdin_default = {
  Domain,
  create,
  active
};
export {
  Domain,
  active,
  create,
  stdin_default as default
};
