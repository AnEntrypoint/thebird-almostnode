const HEADER = 8;
const WAIT_MS = 600_000;
const FIRST_REPLY = 1 << 18;
const OVERSIZE = 2;

let port;
let next = 0;
const calls = new Map();
const children = new Map();
const text = new TextDecoder();

export const attach = (value) => {
  port = value;
};

export const post = (message, transfer) => port.postMessage(message, transfer);

export const failure = ({ code, errno, message }, syscall, path) => Object.assign(new Error(message), { code, errno: -errno, syscall, ...(path !== undefined && { path }) });

export const call = (op, args, body) => new Promise((resolve, reject) => {
  const id = ++next;
  calls.set(id, { resolve, reject, op, args });
  port.postMessage({ type: 'fs', id, op, args, body });
});

export const callSync = (op, args, body) => {
  let message = { type: 'fs-sync', op, args, body };
  for (let size = FIRST_REPLY; ;) {
    const shared = new SharedArrayBuffer(HEADER + size);
    const state = new Int32Array(shared, 0, 2);
    port.postMessage({ ...message, shared });
    if (Atomics.wait(state, 0, 0, WAIT_MS) === 'timed-out') throw new Error(`the machine did not answer ${op} of ${args.path ?? args.fd ?? ''}`);
    const length = Atomics.load(state, 1);
    if (Atomics.load(state, 0) === OVERSIZE) {
      message = { type: 'fs-held' };
      size = length;
      continue;
    }
    const reply = new Uint8Array(shared, HEADER, length).slice();
    const headerLength = new DataView(reply.buffer).getUint32(0, true);
    const header = JSON.parse(text.decode(reply.subarray(4, 4 + headerLength)));
    if (header.error) throw failure(header.error, op, args.path);
    return { result: header.result, body: reply.subarray(4 + headerLength) };
  }
};

export const startChild = (spec, listeners) => {
  const cid = ++next;
  children.set(cid, listeners);
  port.postMessage({ type: 'spawn', cid, ...spec });
  return cid;
};

export const childSend = (type, cid, fields) => port.postMessage({ type, cid, ...fields });

export const answered = (message) => {
  if (message.type === 'fs-reply') {
    const waiting = calls.get(message.id);
    if (!waiting) return true;
    calls.delete(message.id);
    if (message.error) waiting.reject(failure(message.error, waiting.op, waiting.args.path));
    else waiting.resolve({ result: message.result, body: message.body });
    return true;
  }
  if (message.type !== 'child') return false;
  const listeners = children.get(message.cid);
  if (!listeners) return true;
  if (message.event === 'close' || message.event === 'error') children.delete(message.cid);
  listeners[message.event](message);
  return true;
};
