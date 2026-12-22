import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions, sizeOf } from './shell-options.js';
import { beneath, childrenOf, look, millis, reasonOf } from './shell-paths.js';
import { hintFor, inputs, linesIn, reporter } from './shell-report.js';
import { lsStamp, lsTimeStyle } from './shell-times.js';
import { patternTest } from './tar-names.js';
import { clockOf } from './zoned-date.js';

const BLOCK = 4096;
const STEPS = { 1024: 'KMGTPE', 1000: 'kMGTPE' };

export const humanSize = (bytes, base) => {
  let [value, step] = [bytes, 0];
  while (value >= base) {
    value /= base;
    step++;
  }
  if (!step) return String(Math.ceil(value));
  const tenths = Math.ceil(value * 10) / 10;
  if (tenths < 10) return `${tenths.toFixed(1)}${STEPS[base][step - 1]}`;
  return Math.ceil(value) >= base && step < 6 ? `1.0${STEPS[base][step]}` : `${Math.ceil(value)}${STEPS[base][step - 1]}`;
};

export const blockUnit = (text) => {
  if (/^h(?:uman-readable)?$/.test(text)) return { base: 1024 };
  if (text === 'si') return { base: 1000 };
  const size = sizeOf(/^\d/.test(text) ? text : `1${text}`);
  return size ? { size, suffix: /^\d/.test(text) ? '' : text.replace(/iB$/, '').replace(/^KB$/, 'kB') } : null;
};

const DU = {
  short: '0abB:cDd:hHklLmPsSt:xX:',
  long: { all: 'a', 'apparent-size': 'apparent', 'block-size': 'B:', bytes: 'b', 'count-links': 'l', 'dereference-args': 'D', dereference: 'L', exclude: 'exclude:', 'exclude-from': 'X:', 'files0-from': 'files0-from:', 'human-readable': 'h', inodes: 'inodes', 'max-depth': 'd:', 'no-dereference': 'P', null: '0', 'one-file-system': 'x', 'separate-dirs': 'S', si: 'si', summarize: 's', threshold: 't:', time: 'time::', 'time-style': 'time-style:', total: 'c' },
  usage: 'du [OPTION]... [FILE]...\n  or:  du [OPTION]... --files0-from=F',
};

export const duCommand = async (args, ctx) => {
  const parsed = parseOptions('du', args, DU);
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, has, get } = parsed;
  const refuse = (message) => failed(`du: ${message}\n${hintFor('du')}\n`);
  let unit = { size: 1024, suffix: '' };
  let apparent = false;
  for (const [flag, value] of flags) {
    if (flag === 'b') [apparent, unit] = [true, { size: 1, suffix: '' }];
    else if (flag === 'apparent') apparent = true;
    else if (flag === 'k') unit = { size: 1024, suffix: '' };
    else if (flag === 'm') unit = { size: 1048576, suffix: '' };
    else if (flag === 'h') unit = { base: 1024 };
    else if (flag === 'si') unit = { base: 1000 };
    else if (flag === 'B') {
      unit = blockUnit(value);
      if (!unit) return failed(`du: invalid ${args.some((arg) => arg.startsWith('--b')) ? '--block-size' : '-B'} argument ${gnuQuote(value)}\n`);
    }
  }
  if (has('d') && !/^\d+$/.test(get('d'))) return refuse(`invalid maximum depth ${gnuQuote(get('d'))}`);
  if (has('a') && has('s')) return refuse('cannot both summarize and show all entries');
  if (has('s') && has('d') && Number(get('d')) > 0) return refuse(`warning: summarizing conflicts with --max-depth=${Number(get('d'))}`);
  const deepest = has('s') ? 0 : has('d') ? Number(get('d')) : Infinity;
  const threshold = has('t') ? sizeOf(get('t').replace(/^-/, '')) : 0;
  if (threshold === null) return failed(`du: invalid --threshold argument ${gnuQuote(get('t'))}\n`);
  if (get('t') === '-0') return failed("du: invalid --threshold argument '-0'\n");
  const below = has('t') && get('t').startsWith('-');
  const style = has('time-style') ? lsTimeStyle(get('time-style')) : 'long-iso';
  if (style === null) return failed(`du: invalid argument ${gnuQuote(get('time-style'))} for 'time style'\n`);
  const report = reporter('du', ctx);
  if (has('s') && has('d')) report.note('du: warning: summarizing is the same as using --max-depth=0\n');
  const read = inputs(ctx);
  const patterns = flags.filter(([flag]) => flag === 'exclude').map(([, value]) => value);
  for (const [, file] of flags.filter(([flag]) => flag === 'X')) {
    const { text, error } = await read(file);
    if (error) return refuse(`${file}: ${error}`);
    patterns.push(...linesIn(text));
  }
  const tests = patterns.map((pattern) => patternTest({ pattern, anchored: false, wildcards: true, matchSlash: true, exact: true }));
  const excluded = (name) => tests.some((test) => test.test(name));
  let names = parsed.operands;
  if (has('files0-from')) {
    if (names.length) return failed(`du: extra operand ${gnuQuote(names[0])}\nfile operands cannot be combined with --files0-from\n${hintFor('du')}\n`);
    const { text, error } = await read(get('files0-from'));
    if (error) return failed(`du: cannot open ${gnuQuote(get('files0-from'))} for reading: ${error}\n`);
    names = linesIn(text, '\0');
  } else if (!names.length) names = ['.'];

  const amount = (bytes) => (unit.base ? humanSize(bytes, unit.base) : has('inodes') ? String(bytes) : `${Math.ceil(bytes / unit.size)}${unit.suffix}`);
  const ending = has('0') ? '\0' : '\n';
  const say = (one, name) => {
    if (below ? one.size > threshold : one.size < threshold) return;
    report.out(`${amount(one.size)}\t${has('time') ? `${lsStamp(one.time, style, undefined, clockOf(ctx.env))}\t` : ''}${name}${ending}`);
  };
  const word = get('time') ?? '';
  const timeOf = (info) => (/^[au]/.test(word) ? info.atime?.getTime() ?? millis(info) : /^[cs]/.test(word) ? info.ctime?.getTime() ?? millis(info) : millis(info));
  const seen = new Set();
  const measure = async (name, path, info, depth) => {
    const key = info.nlink > 1 && !info.isDirectory ? info.ino : path;
    if (!has('l') || info.isDirectory) {
      if (seen.has(key)) return null;
      seen.add(key);
    }
    const size = has('inodes') ? 1 : apparent ? (info.isDirectory ? 0 : info.size) : info.isDirectory ? BLOCK : info.isSymbolicLink ? 0 : Math.ceil(info.size / BLOCK) * BLOCK;
    const own = { size, time: timeOf(info) };
    if (!info.isDirectory) {
      if ((has('a') && depth <= deepest) || depth === 0) say(own, name);
      return own;
    }
    const total = { ...own };
    const shown = { ...own };
    const add = (sum, one) => {
      sum.size += one.size;
      sum.time = Math.max(sum.time, one.time);
    };
    let children = [];
    try {
      children = await childrenOf(ctx, path);
    } catch (error) {
      report.error(`cannot read directory ${gnuQuote(name)}: ${reasonOf(error)}`);
    }
    for (const child of children) {
      const inner = beneath(name, child);
      if (excluded(inner)) continue;
      const where = beneath(path, child);
      const link = await ctx.fs.lstat(where).catch(() => null);
      const held = link?.isSymbolicLink && has('L') ? await ctx.fs.stat(where).catch(() => null) : link;
      if (!held) {
        report.error(`cannot access ${gnuQuote(inner)}: No such file or directory`);
        continue;
      }
      const one = await measure(inner, where, held, depth + 1);
      if (!one) continue;
      add(total, one);
      if (!held.isDirectory) add(shown, one);
    }
    if (depth <= deepest) say(has('S') ? shown : total, name);
    return total;
  };
  const whole = { size: 0, time: -Infinity };
  for (const name of names) {
    if (excluded(name)) continue;
    const { path, info, reason } = await look(ctx, name, { follow: has('L') || has('D') || has('H') });
    if (!info) {
      report.error(`cannot access ${gnuQuote(name)}: ${reason}`);
      continue;
    }
    const one = await measure(name.replace(/([^/])\/+$/, '$1/'), path, info, 0);
    if (one) [whole.size, whole.time] = [whole.size + one.size, Math.max(whole.time, one.time)];
  }
  if (has('c')) say({ ...whole, time: Number.isFinite(whole.time) ? whole.time : 0 }, 'total');
  return report.done(has('files0-from') ? {} : { internalStdinConsumed: 0 });
};
