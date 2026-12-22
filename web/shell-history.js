import { reporter } from './shell-report.js';
import { textBytes } from './shell-bytes.js';

export const HISTORY_VARIABLE = '__thebird_history';
const LONGEST = 500;

const linesOf = (text) => {
  const { from, lines } = JSON.parse(text || '{"from":1,"lines":[]}');
  return { from, lines };
};

export const recorded = (env, line) => {
  const { from, lines } = linesOf(env[HISTORY_VARIABLE]);
  if (line.trim() === '') return env;
  const all = [...lines, line];
  const extra = Math.max(0, all.length - LONGEST);
  return { ...env, [HISTORY_VARIABLE]: JSON.stringify({ from: from + extra, lines: all.slice(extra) }) };
};

export const historyCommand = async (args, ctx) => {
  const { out, error, done } = reporter('bash: history', ctx);
  const { from, lines } = linesOf(ctx.env.get(HISTORY_VARIABLE));
  const save = (next) => ctx.env.set(HISTORY_VARIABLE, JSON.stringify(next));
  const [first, second] = args;
  if (first === '-c') {
    save({ from: 1, lines: [] });
    return done();
  }
  if (first === '-d') {
    const at = Number(second);
    const index = at < 0 ? lines.length + at : at - from;
    if (!/^-?\d+$/.test(second ?? '') || index < 0 || index >= lines.length) error(`${second ?? ''}: history position out of range`, 1);
    else save({ from, lines: lines.toSpliced(index, 1) });
    return done();
  }
  if (first === '-s') {
    save({ from, lines: [...lines, args.slice(1).join(' ')] });
    return done();
  }
  if (first !== undefined && /^-./.test(first)) {
    error(`${first.slice(0, 2)}: invalid option\nhistory: usage: history [-c] [-d offset] [n] or history -anrw [filename] or history -ps arg [arg...]`, 2);
    return done();
  }
  if (first !== undefined && !/^\d+$/.test(first)) {
    error(`${first}: numeric argument required`, 1);
    return done();
  }
  const count = first === undefined ? lines.length : Math.min(Number(first), lines.length);
  const start = lines.length - count;
  out(textBytes(lines.slice(start).map((line, at) => `${String(from + start + at).padStart(5)}  ${line}\n`).join('')));
  return done();
};
