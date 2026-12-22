import { registerProcess, nextPid } from './shell-live.js';
import { TRAP_PREFIX, signalNumber } from './shell-trap.js';

export const SHELL_PID = '__thebird_shell_pid';
export const SHELL_PPID = '__thebird_shell_ppid';

const HARMLESS = new Set(['CHLD', 'CONT', 'URG', 'WINCH', 'STOP', 'TSTP', 'TTIN', 'TTOU']);
const PATIENCE_MS = 25;
const shells = new Map();

const held = (mail, name) => (mail.names ? mail.names.has(name) : mail.state?.env.has(TRAP_PREFIX + name) ?? false);

export const openShell = ({ name = null, inline = false, pid = nextPid(), ppid = 1, bashPid = pid, signals = bashPid, ends = true, attach = (control) => registerProcess(signals, control) } = {}) => {
  const mail = { queue: [], names: null, state: null };
  const controller = new AbortController();
  const waiting = new Set();
  let killed = null;
  let timer;
  const control = {
    kill: (spec) => {
      const number = signalNumber(spec);
      const signal = spec.replace(/^SIG/, '');
      if (number === null) return false;
      const trapped = signal !== 'KILL' && held(mail, signal);
      if (!trapped && HARMLESS.has(signal)) return 'handled';
      if (!trapped && !ends) return false;
      mail.queue.push({ name: signal, number });
      if (trapped) {
        for (const wake of [...waiting]) wake(number);
        return 'handled';
      }
      timer ??= setTimeout(() => {
        if (mail.queue.length === 0) return;
        killed = number;
        controller.abort();
      }, PATIENCE_MS);
      return 'terminated';
    },
  };
  const release = attach(control);
  const previous = shells.get(String(bashPid));
  const opened = {
    shell: { name, inline, pid, ppid, bashPid, mail },
    signal: controller.signal,
    killed: () => killed,
    interrupted: () => {
      let wake;
      const signalled = new Promise((resolve) => {
        wake = resolve;
        waiting.add(wake);
      });
      return { signalled, stop: () => waiting.delete(wake) };
    },
    close: () => {
      clearTimeout(timer);
      release();
      if (previous) shells.set(String(bashPid), previous);
      else shells.delete(String(bashPid));
    },
  };
  shells.set(String(bashPid), opened);
  return opened;
};

export const interruptible = async (pid, work) => {
  const waiting = shells.get(String(pid))?.interrupted();
  if (!waiting) return work;
  try {
    return await Promise.race([work, waiting.signalled.then((number) => ({ stdout: '', stderr: '', exitCode: 128 + number }))]);
  } finally {
    waiting.stop();
  }
};
