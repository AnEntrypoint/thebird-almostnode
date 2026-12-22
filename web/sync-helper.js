import { changedSince, currentRevision, putChanges, takeChanges } from './shims/fs.js';
import { lastPid, nextPid, reservePids } from './shell-live.js';
import { FRAMES, openWire, textOf, unpack, wireReader } from './sync-wire.js';

const GRACE_MS = 500;
const CHECK_MS = 1000;

let launch = null;
let helper = null;

export const provideHelper = (start) => {
  launch = start;
  helper = null;
};

export const canWait = () => launch !== null;

const openHelper = () => {
  if (helper) return helper;
  const shared = openWire();
  const { port1: port, port2 } = new MessageChannel();
  const close = launch(port2, shared);
  helper = { port, close, read: wireReader(shared), sent: null, unsent: [] };
  return helper;
};

const dropHelper = () => {
  helper.close();
  helper.port.close();
  helper = null;
};

export const runAndWait = (request, { receive, remaining }) => {
  const link = openHelper();
  const { sent } = link;
  const changes = takeChanges(sent === null ? null : [...link.unsent, ...changedSince(sent)]);
  const before = currentRevision();
  link.port.postMessage({ request: { ...request, lastPid: lastPid() }, changes }, changes.files.map(([, bytes]) => bytes.buffer));
  const started = performance.now();
  const lastMoment = started + remaining();
  let check = request.timeout > 0 ? started + request.timeout + GRACE_MS : Infinity;
  let stopping = false;
  let asked = null;
  for (;;) {
    const frame = link.read(Math.max(0, (asked ?? Math.min(lastMoment, check)) - performance.now()));
    if (frame === null) {
      if (asked !== null) {
        dropHelper();
        return { pid: nextPid(), status: null, signal: request.killSignal, problem: stopping ? null : 'ETIMEDOUT', input: null, stopped: stopping ? 'SIGTERM' : null };
      }
      asked = performance.now() + GRACE_MS;
      stopping = performance.now() >= lastMoment;
      link.port.postMessage(stopping ? { stop: 'SIGTERM' } : { ping: true });
    } else if (frame.kind === FRAMES.alive) {
      asked = null;
      check = performance.now() + CHECK_MS;
    } else if (frame.kind === FRAMES.killed) {
      dropHelper();
      return { pid: nextPid(), status: null, signal: 'SIGINT', problem: null, input: null, stopped: 'SIGINT' };
    } else if (frame.kind === FRAMES.failed) {
      dropHelper();
      throw new Error(textOf(frame.bytes));
    } else if (frame.kind === FRAMES.done) {
      const { value, blobs } = unpack(frame.bytes);
      const { outcome, changes: made } = value;
      link.unsent = changedSince(before);
      putChanges({ ...made, files: made.files.map(([path, mtimeMs], at) => [path, blobs[at], mtimeMs]) });
      link.sent = currentRevision();
      reservePids(value.lastPid);
      return { ...outcome, input: outcome.input ? blobs.at(-1) : null, stopped: outcome.stopped ?? (stopping ? 'SIGTERM' : null) };
    } else receive(frame.kind, frame.bytes);
  }
};
