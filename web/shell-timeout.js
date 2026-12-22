import { PROCESS_GROUP, nextPid, signalProcess } from './shell-live.js';
import { signalNumber, signalTitle } from './shell-trap.js';
import { gnuQuote, withoutAborted } from './shell-errors.js';
import { refusalOf } from './shell-run.js';
import { durationMs } from './shell-options.js';
import { PATH_COMMAND } from './shell-scripts.js';
import { childInput } from './shell-stdin.js';

const KILL = 9;
const CANCELLED = /cancelled\n$/;
const SAFE = /^[\w./:=@%+,-]+$/;

export const BOUNDED_VARIABLE = '__thebird_bounded';

const deadlines = new Map();

export const remainingTime = (ctx) => {
  let ends = Infinity;
  for (let at = deadlines.get(ctx.env.get(PROCESS_GROUP)); at; at = deadlines.get(at.outer)) ends = Math.min(ends, at.ends);
  return ends - performance.now();
};

const quote = (text) => (SAFE.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

const fail = (message, exitCode = 125) => ({ stdout: '', stderr: `timeout: ${message}\nTry 'timeout --help' for more information.\n`, exitCode });

const parseTimeoutArgs = (args) => {
  const options = { signal: 15, killAfter: null, preserve: false, verbose: false };
  let at = 0;
  const value = (arg, short, long) => {
    if (arg === short || arg === long) return args[++at];
    if (arg.startsWith(`${long}=`)) return arg.slice(long.length + 1);
    return arg.slice(short.length);
  };
  for (; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      at++;
      break;
    }
    if (arg === '--preserve-status') options.preserve = true;
    else if (arg === '--foreground') continue;
    else if (arg === '-v' || arg === '--verbose') options.verbose = true;
    else if (arg.startsWith('-s') || arg.startsWith('--signal')) {
      const spec = value(arg, '-s', '--signal');
      const number = spec === undefined ? null : signalNumber(spec);
      if (number === null) return { error: spec === undefined ? fail("option requires an argument -- 's'") : fail(`'${spec}': invalid signal`) };
      options.signal = number;
    } else if (arg.startsWith('-k') || arg.startsWith('--kill-after')) {
      const spec = value(arg, '-k', '--kill-after');
      const ms = spec === undefined ? null : durationMs(spec);
      if (ms === null) return { error: spec === undefined ? fail("option requires an argument -- 'k'") : fail(`invalid time interval '${spec}'`) };
      options.killAfter = ms;
    } else if (/^-\d/.test(arg) || !arg.startsWith('-') || arg === '-') break;
    else return { error: fail(`invalid option -- '${arg.replace(/^-+/, '')}'`) };
  }
  const rest = args.slice(at);
  if (rest.length < 2) return { error: { stdout: '', stderr: "Try 'timeout --help' for more information.\n", exitCode: 125 } };
  const ms = durationMs(rest[0]);
  if (ms === null) return { error: fail(`invalid time interval '${rest[0]}'`) };
  return { options, ms, command: rest[1], args: rest.slice(2) };
};

const unrun = (result, word) => {
  const refusal = refusalOf(result, word);
  return refusal ? { ...result, [refusal.stream]: `timeout: failed to run command ${gnuQuote(word)}: ${refusal.reason}\n` } : result;
};

const after = (ms) => {
  let timer;
  const done = new Promise((resolve) => {
    timer = setTimeout(() => resolve('timer'), ms);
  });
  return { done, cancel: () => clearTimeout(timer) };
};

export const timeoutFront = (name, execute) => {
  if (name !== 'timeout') return execute;
  return async (args, ctx) => {
    if (args[0] === '--help' || args[0] === '--version') return execute(args, ctx);
    const parsed = parseTimeoutArgs(args);
    if (parsed.error) return parsed.error;
    const { options, ms, command } = parsed;
    const group = `g${nextPid()}`;
    const ends = ms > 0 ? performance.now() + ms : Infinity;
    deadlines.set(group.slice(1), { ends, outer: ctx.env.get(PROCESS_GROUP) });
    const controller = new AbortController();
    const signal = ctx.signal ? AbortSignal.any([ctx.signal, controller.signal]) : controller.signal;
    const running = ctx.exec(`${PROCESS_GROUP}=${group.slice(1)} ${BOUNDED_VARIABLE}=1 ${quote(command)}`, { cwd: ctx.cwd, signal, ...childInput(ctx), args: parsed.args })
      .then((result) => ({ result }), (error) => ({ error }));
    let timedOut = false;
    let killed = false;
    let verbose = '';
    const send = (number) => {
      if (options.verbose) verbose += `timeout: sending signal ${signalTitle(number).slice(3)} to command '${command}'\n`;
    };
    if (ms > 0) {
      const timer = after(ms);
      const first = await Promise.race([running, timer.done]);
      timer.cancel();
      if (first !== 'timer') timedOut = performance.now() > ends;
      else {
        timedOut = true;
        send(options.signal);
        const handled = options.signal !== KILL && signalProcess(group, signalTitle(options.signal)) === 'handled';
        if (!handled) {
          killed = options.signal === KILL;
          controller.abort();
        } else if (options.killAfter !== null) {
          const grace = after(options.killAfter);
          const next = await Promise.race([running, grace.done]);
          grace.cancel();
          if (next === 'timer') {
            send(KILL);
            signalProcess(group, 'SIGKILL');
            killed = true;
            controller.abort();
          }
        }
      }
    }
    const settled = await running;
    deadlines.delete(group.slice(1));
    if (settled.error && !(timedOut && controller.signal.aborted)) throw settled.error;
    const result = settled.result ?? { stdout: '', stderr: '', exitCode: 128 + (killed ? KILL : options.signal) };
    if (!timedOut) return unrun(result, command === PATH_COMMAND ? parsed.args[0] : command);
    const status = controller.signal.aborted ? 128 + (killed ? KILL : options.signal) : result.exitCode;
    const exitCode = killed && !options.preserve ? 137 : options.preserve ? status : 124;
    const quiet = (text) => (controller.signal.aborted ? withoutAborted(text).replace(CANCELLED, '') : text);
    return { stdout: quiet(result.stdout ?? ''), stderr: `${quiet(result.stderr ?? '')}${verbose}`, exitCode, internalStdinConsumed: result.internalStdinConsumed };
  };
};
