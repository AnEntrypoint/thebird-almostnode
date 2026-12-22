import { decodeBytes } from './byte-text.js';
import { stdinBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { FILE_INPUT_VARIABLE } from './shell-order.js';
import { hintFor, inputs, reporter } from './shell-report.js';

const COLUMNS = ['l', 'w', 'm', 'c', 'L'];
const UNKNOWN_WIDTH = 7;
const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1f64f}\u{1f900}-\u{1f9ff}\u{20000}-\u{3fffd}]/u;
const widthOf = (char) => (/[\p{Cc}\p{Cn}\p{Cs}\p{Mn}\p{Me}\p{Cf}]/u.test(char) ? 0 : WIDE.test(char) ? 2 : 1);

export const textWidth = (text) => (/^[ -~]*$/.test(text) ? text.length : Array.from(text).reduce((sum, char) => sum + widthOf(char), 0));

const occurrences = (text, char) => {
  let count = 0;
  for (let at = text.indexOf(char); at !== -1; at = text.indexOf(char, at + 1)) count++;
  return count;
};

const lineWidth = (text) => {
  let most = 0;
  let column = 0;
  for (const char of text) {
    if (char === '\n' || char === '\r' || char === '\f') {
      most = Math.max(most, column);
      column = 0;
    } else if (char === '\t') column += 8 - (column % 8);
    else column += char >= ' ' && char <= '~' ? 1 : widthOf(char);
  }
  return Math.max(most, column);
};

const countsOf = (raw, wanted) => {
  const text = wanted.some((column) => 'wmL'.includes(column)) ? decodeBytes(stdinBytes(raw)) : '';
  const count = {
    l: () => occurrences(raw, '\n'),
    w: () => text.match(/[^\s\u2007\u202f\u2060]+/gu)?.length ?? 0,
    m: () => Array.from(text).filter((char) => !/[\udc80-\udcff]/.test(char) || char.length > 1).length,
    c: () => raw.length,
    L: () => lineWidth(text),
  };
  return Object.fromEntries(wanted.map((column) => [column, count[column]()]));
};

export const wcCommand = async (args, ctx) => {
  const parsed = parseOptions('wc', args, { short: 'clLmw', long: { bytes: 'c', chars: 'm', lines: 'l', words: 'w', 'max-line-length': 'L', 'files0-from': 'files0-from:', total: 'total:' }, usage: 'wc [OPTION]... [FILE]...\n  or:  wc [OPTION]... --files0-from=F' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { has, get } = parsed;
  let { operands } = parsed;
  const total = has('total') ? ['auto', 'always', 'only', 'never'].find((mode) => mode.startsWith(get('total')) && get('total')) : 'auto';
  if (!total) return failed(`wc: invalid argument ${gnuQuote(get('total'))} for '--total'\nValid arguments are:\n  - 'auto'\n  - 'always'\n  - 'only'\n  - 'never'\n${hintFor('wc')}\n`);
  const picked = COLUMNS.filter(has);
  const wanted = picked.length ? picked : ['l', 'w', 'c'];
  const read = inputs(ctx);
  const report = reporter('wc', ctx);
  if (has('files0-from')) {
    if (operands.length) return failed(`wc: extra operand ${gnuQuote(operands[0])}\nfile operands cannot be combined with --files0-from\n${hintFor('wc')}\n`);
    const list = await read(get('files0-from'));
    if (list.error) return failed(`wc: cannot open ${gnuQuote(get('files0-from'))} for reading: ${list.error}\n`);
    operands = decodeBytes(stdinBytes(list.text)).split('\0');
    if (operands.at(-1) === '') operands.pop();
  }
  const names = operands.length || has('files0-from') ? operands : ['-'];

  const files = [];
  for (const [at, name] of names.entries()) {
    if (name === '') {
      files.push({ name, error: `${get('files0-from')}:${at + 1}: invalid zero-length file name`, skipped: true });
      continue;
    }
    const found = await read(name);
    files.push({ name, ...found });
  }
  const regular = (file) => (file.name === '-' ? ctx.env.get(FILE_INPUT_VARIABLE) === '1' : !file.error && !file.name.startsWith('/dev/'));
  const width = () => {
    if (total === 'only' || (files.length === 1 && wanted.length === 1)) return 1;
    if (!files.length) return 1;
    const known = files.filter((file) => !file.error || file.error === 'Is a directory');
    const size = known.filter(regular).reduce((sum, file) => sum + file.text.length, 0);
    return Math.max(String(size).length, known.every(regular) ? 1 : UNKNOWN_WIDTH);
  };
  const columns = width();
  const sums = Object.fromEntries(COLUMNS.map((column) => [column, 0]));
  const row = (counts, name) => `${wanted.map((column) => String(counts[column]).padStart(columns)).join(' ')}${name === '' ? '' : ` ${name}`}\n`;
  for (const file of files) {
    if (file.error) report.error(file.skipped ? file.error : `${quotef(file.name)}: ${file.error}`);
    if (file.error && file.error !== 'Is a directory') continue;
    const counts = countsOf(file.text ?? '', wanted);
    for (const column of wanted) sums[column] = column === 'L' ? Math.max(sums.L, counts.L) : sums[column] + counts[column];
    if (total !== 'only') report.out(row(counts, operands.length ? quotef(file.name) : ''));
  }
  if (total === 'only' || total === 'always' || (total === 'auto' && files.length > 1)) report.out(row(sums, total === 'only' ? '' : 'total'));
  return report.done();
};
