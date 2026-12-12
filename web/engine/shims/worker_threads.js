import { EventEmitter } from "./events.js";
const isMainThread = true;
const parentPort = null;
const workerData = null;
const threadId = 0;
class Worker extends EventEmitter {
  threadId = 0;
  resourceLimits = {};
  constructor(filename, options) {
    super();
    console.warn("Worker threads are not fully supported in browser environment");
  }
  postMessage(value, transferList) {
  }
  terminate() {
    return Promise.resolve(0);
  }
  ref() {
  }
  unref() {
  }
  getHeapSnapshot() {
    return Promise.resolve({});
  }
}
class MessageChannel {
  port1 = new MessagePort();
  port2 = new MessagePort();
}
class MessagePort extends EventEmitter {
  postMessage(value, transferList) {
  }
  start() {
  }
  close() {
  }
  ref() {
  }
  unref() {
  }
}
class BroadcastChannel extends EventEmitter {
  name;
  constructor(name) {
    super();
    this.name = name;
  }
  postMessage(message) {
  }
  close() {
  }
  ref() {
  }
  unref() {
  }
}
function moveMessagePortToContext(port, contextifiedSandbox) {
  return port;
}
function receiveMessageOnPort(port) {
  return void 0;
}
const SHARE_ENV =  Symbol.for("nodejs.worker_threads.SHARE_ENV");
function markAsUntransferable(object) {
}
function getEnvironmentData(key) {
  return void 0;
}
function setEnvironmentData(key, value) {
}
var stdin_default = {
  isMainThread,
  parentPort,
  workerData,
  threadId,
  Worker,
  MessageChannel,
  MessagePort,
  BroadcastChannel,
  moveMessagePortToContext,
  receiveMessageOnPort,
  SHARE_ENV,
  markAsUntransferable,
  getEnvironmentData,
  setEnvironmentData
};
export {
  BroadcastChannel,
  MessageChannel,
  MessagePort,
  SHARE_ENV,
  Worker,
  stdin_default as default,
  getEnvironmentData,
  isMainThread,
  markAsUntransferable,
  moveMessagePortToContext,
  parentPort,
  receiveMessageOnPort,
  setEnvironmentData,
  threadId,
  workerData
};
