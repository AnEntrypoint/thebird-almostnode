import { EventEmitter } from "./events.js";
const isMaster = true;
const isPrimary = true;
const isWorker = false;
class Worker extends EventEmitter {
  id = 0;
  process = null;
  send(_message, _callback) {
    return false;
  }
  kill(_signal) {
  }
  disconnect() {
  }
  isDead() {
    return false;
  }
  isConnected() {
    return false;
  }
}
const worker = null;
const workers = {};
function fork(_env) {
  return new Worker();
}
function disconnect(_callback) {
  if (_callback) setTimeout(_callback, 0);
}
const settings = {};
const SCHED_NONE = 1;
const SCHED_RR = 2;
let schedulingPolicy = SCHED_RR;
function setupMaster(_settings) {
}
function setupPrimary(_settings) {
}
const clusterEmitter = new EventEmitter();
const on = clusterEmitter.on.bind(clusterEmitter);
const once = clusterEmitter.once.bind(clusterEmitter);
const emit = clusterEmitter.emit.bind(clusterEmitter);
const removeListener = clusterEmitter.removeListener.bind(clusterEmitter);
var stdin_default = {
  isMaster,
  isPrimary,
  isWorker,
  Worker,
  worker,
  workers,
  fork,
  disconnect,
  settings,
  SCHED_NONE,
  SCHED_RR,
  schedulingPolicy,
  setupMaster,
  setupPrimary,
  on,
  once,
  emit,
  removeListener
};
export {
  SCHED_NONE,
  SCHED_RR,
  Worker,
  stdin_default as default,
  disconnect,
  emit,
  fork,
  isMaster,
  isPrimary,
  isWorker,
  on,
  once,
  removeListener,
  schedulingPolicy,
  settings,
  setupMaster,
  setupPrimary,
  worker,
  workers
};
