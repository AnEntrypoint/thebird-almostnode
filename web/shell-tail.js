import { liveWriter } from './shell-live.js';
import { readerOf } from './shell-reader.js';
import { pathFrom } from './shims/fs.js';

const POLL_MS = 200;
const PIPE_CLOSED = 141;
const VALUED = new Set(['-n', '-c', '--lines', '--bytes']);
const DROPPED_VALUED = new Set(['-s', '--sleep-interval', '--pid', '--max-unchanged-stats']);
const DROPPED = new Set(['--retry']);

const followFlag = (arg) => arg === '--follow' || arg.startsWith('--follow=') || (/^-[A-Za-z]+$/.test(arg) && /[fF]/.test(arg));

export const tailFollow = (run) => (name, execute) => {
  if (name !== 'tail') return execute;
  return async (args, ctx) => {
    if (!args.some(followFlag)) return execute(args, ctx);
    const rest = [];
    const files = [];
    for (let at = 0; at < args.length; at++) {
      const arg = args[at];
      const long = arg.startsWith('--') ? arg.split('=')[0] : arg;
      if (followFlag(arg)) {
        const kept = arg.startsWith('--') ? '' : arg.slice(1).replace(/[fF]/g, '');
        if (kept) rest.push(`-${kept}`);
      } else if (DROPPED.has(arg)) continue;
      else if (DROPPED_VALUED.has(long)) {
        if (!arg.includes('=')) at++;
      } else if (VALUED.has(arg)) {
        rest.push(arg, args[++at]);
      } else {
        rest.push(arg);
        if (!arg.startsWith('-') || arg === '-') files.push(arg);
      }
    }
    const first = await execute(rest, ctx);
    const followed = files.filter((file) => file !== '-');
    if (followed.length === 0 || first.exitCode !== 0) return first;
    const paths = followed.map((file) => pathFrom(ctx.cwd, file));
    const seen = new Map();
    for (const path of paths) seen.set(path, (await ctx.fs.readFile(path).catch(() => '')).length);
    const live = liveWriter((path, text) => ctx.fs.appendFile(path, text), ctx);
    live?.onChunk('stdout', first.stdout);
    let stdout = first.stdout;
    let last = paths.at(-1);
    const signal = ctx.signal;
    const reader = readerOf(ctx);
    reader?.read(stdout);
    while (!signal?.aborted && !run.aborted) {
      if (reader?.satisfied()) return { ...first, stdout, exitCode: PIPE_CLOSED };
      await run.sleep(POLL_MS, signal);
      for (const path of paths) {
        const text = await ctx.fs.readFile(path).catch(() => null);
        if (text === null) continue;
        const before = seen.get(path);
        const added = text.length < before ? text : text.slice(before);
        seen.set(path, text.length);
        if (added === '') continue;
        const shown = `${paths.length > 1 && path !== last ? `\n==> ${followed[paths.indexOf(path)]} <==\n` : ''}${added}`;
        last = path;
        live?.onChunk('stdout', shown);
        stdout += shown;
        reader?.read(shown);
      }
    }
    return live ? live.settle({ ...first, stdout }) : { ...first, stdout };
  };
};
