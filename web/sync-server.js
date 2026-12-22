import { createShell } from './bash-shell.js';
import { createChildProcess } from './node-child.js';
import { encodeText } from './byte-text.js';
import { extendFsShim } from './node-fs.js';
import { givenInput } from './process-input.js';
import { asStdin } from './shell-bytes.js';
import { changedSince, currentRevision, mkdirSync, putChanges, takeChanges } from './shims/fs.js';
import { lastPid, reservePids } from './shell-live.js';
import { BOUNDED_VARIABLE } from './shell-timeout.js';
import { UMASK_VARIABLE } from './shell-umask.js';
import { FRAMES, failWire, pack, wireWriter } from './sync-wire.js';

const perform = ({ exec, vfs }, request, { send, stoppable }) => new Promise((resolve) => {
  const { file, args, cwd, envPairs, input, stdio, counted, timeout, killSignal, maxBuffer, pid } = request;
  const given = input === null ? null : givenInput(asStdin(input));
  const shim = { promises: {} };
  const release = extendFsShim(shim, { vfs, cwd: () => cwd, commands: vfs.commands });
  let problem = null;
  let size = 0;
  const stop = (name, reason = null) => {
    problem ??= reason;
    child.kill(name);
  };
  const write = (fd) => (text) => {
    const bytes = encodeText(text);
    send(fd, bytes);
    if (!counted.includes(fd)) return;
    size += bytes.length;
    if (maxBuffer > 0 && size > maxBuffer) stop(killSignal, 'ENOBUFS');
  };
  const { module } = createChildProcess({ run: exec, program: () => ({ env: {}, pid, cwd: () => cwd, emitWarning() {} }), fs: () => shim, input: () => given, write: { 1: write(1), 2: write(2) } });
  const child = new module.ChildProcess();
  const timer = timeout > 0 ? setTimeout(() => stop(killSignal, 'ETIMEDOUT'), timeout) : null;
  const finish = (outcome) => {
    clearTimeout(timer);
    stoppable(null);
    release();
    resolve({ pid: child.pid ?? 0, problem, ...outcome, left: given?.take() ?? null });
  };
  child.on('error', ({ code }) => finish({ status: null, signal: null, problem: code }));
  child.on('exit', (status, signal) => finish({ status, signal }));
  stoppable((name) => stop(name));
  child.spawn({ file, args, cwd, envPairs, stdio });
});

export const serveChildren = async (port, shared) => {
  const send = wireWriter(shared);
  const { engine } = await createShell();
  let stop = null;
  let interrupted = false;
  let last = currentRevision();
  const serve = async ({ request, changes }) => {
    const late = changedSince(last);
    putChanges(changes);
    mkdirSync('/tmp', { recursive: true });
    reservePids(request.lastPid);
    const base = currentRevision();
    interrupted = false;
    const outcome = await engine.within((shell) => perform(shell, request, { send, stoppable: (next) => {
      stop = next;
    } }), { [UMASK_VARIABLE]: request.umask, [BOUNDED_VARIABLE]: '1' });
    const made = takeChanges([...late, ...changedSince(base)]);
    last = currentRevision();
    const { left, ...ended } = outcome;
    const input = left !== null && left.length > 0;
    send(FRAMES.done, pack({ outcome: { ...ended, input, stopped: interrupted ? 'SIGINT' : null }, lastPid: lastPid(), changes: { ...made, files: made.files.map(([path, , mtimeMs]) => [path, mtimeMs]) } }, [...made.files.map(([, bytes]) => bytes), ...(input ? [left] : [])]));
  };
  port.onmessage = ({ data }) => {
    if (data.ping) send(FRAMES.alive, new Uint8Array(0));
    else if (data.stop) stop?.(data.stop);
    else serve(data).catch((error) => failWire(shared, String(error?.stack ?? error)));
  };
  return {
    interrupt: () => {
      interrupted = stop !== null;
      stop?.('SIGINT');
    },
  };
};
