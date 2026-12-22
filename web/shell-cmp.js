import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions, sizeOf } from './shell-options.js';
import { FILE_INPUT_VARIABLE } from './shell-order.js';
import { inputs } from './shell-report.js';

const HINT = "cmp: Try 'cmp --help' for more information.\n";

const newlines = (text, end) => {
  let count = 0;
  for (let at = text.indexOf('\n'); at !== -1 && at < end; at = text.indexOf('\n', at + 1)) count++;
  return count;
};

const shown = (char) => {
  const code = char.charCodeAt(0);
  if (code >= 128) return `M-${shown(String.fromCharCode(code - 128))}`;
  return code < 32 ? `^${String.fromCharCode(code + 64)}` : code === 127 ? '^?' : char;
};
const octal = (char) => char.charCodeAt(0).toString(8).padStart(3);

export const cmpCommand = async (args, ctx) => {
  const parsed = parseOptions('cmp', args, { short: 'bi:ln:sv', long: { 'print-bytes': 'b', 'ignore-initial': 'i:', verbose: 'l', bytes: 'n:', quiet: 's', silent: 's' }, status: 2, usage: 'cmp [OPTION]... FILE1 [FILE2 [SKIP1 [SKIP2]]]' });
  if (parsed.help) return parsed.help;
  if (parsed.failure) return failed(parsed.failure.stderr.replace(/^Try .*\n$/m, HINT), 2);
  const { operands, has, get } = parsed;
  const refuse = (message) => failed(`cmp: ${message}\n${HINT}`, 2);
  if (!operands.length) return refuse("missing operand after 'cmp'");
  if (operands.length > 4) return refuse(`extra operand ${gnuQuote(operands[4])}`);
  if (has('l') && has('s')) return refuse('options -l and -s are incompatible');
  const given = has('i') ? get('i') : null;
  const skips = given === null ? [0, 0] : (given.includes(':') ? given.split(':') : [given, given]).map(sizeOf);
  if (skips.length > 2 || skips.includes(null)) return refuse(`invalid --ignore-initial value ${gnuQuote(given)}`);
  for (const [at, text] of operands.slice(2).entries()) {
    const skip = sizeOf(text);
    if (skip === null) return refuse(`invalid --ignore-initial value ${gnuQuote(text)}`);
    skips[at] = Math.max(skips[at], skip);
  }
  const limit = has('n') ? sizeOf(get('n')) : Infinity;
  if (limit === null) return refuse(`invalid --bytes value ${gnuQuote(get('n'))}`);
  const names = [operands[0], operands[1] ?? '-'];
  if (names[0] === names[1] && names[0] === '-') return failed('', 0);
  const read = inputs(ctx);
  const texts = [];
  for (const [at, name] of names.entries()) {
    const { text, error } = await read(name);
    if (error) return failed(has('s') && error !== 'Is a directory' ? '' : `cmp: ${name}: ${error}\n`, 2);
    texts.push(text.slice(skips[at]));
  }
  const [first, second] = texts;
  const span = Math.min(first.length, second.length, limit);
  const known = names.map((name, at) => (name !== '-' || ctx.env.get(FILE_INPUT_VARIABLE) === '1' ? texts[at].length : Infinity));
  const width = String(Math.min(...known, limit)).replace('Infinity', '9223372036854775807').length;
  const rows = [];
  if (first.slice(0, span) !== second.slice(0, span)) {
    if (has('s')) return failed('', 1);
    for (let at = 0; at < span; at++) {
      const [one, two] = [first[at], second[at]];
      if (one === two) continue;
      if (!has('l')) return { stdout: `${names[0]} ${names[1]} differ: byte ${at + 1}, line ${newlines(first, at) + 1}${has('b') ? ` is ${octal(one)} ${shown(one)} ${octal(two)} ${shown(two)}` : ''}\n`, stderr: '', exitCode: 1 };
      rows.push(`${String(at + 1).padStart(width)} ${octal(one)} ${has('b') ? `${shown(one).padEnd(4)} ` : ''}${octal(two)}${has('b') ? ` ${shown(two)}` : ''}\n`);
    }
  }
  const stdout = rows.join('');
  if (first.length === second.length || span === limit) return { stdout, stderr: '', exitCode: rows.length ? 1 : 0 };
  if (has('s')) return failed('', 1);
  const [name, text] = first.length < second.length ? [names[0], first] : [names[1], second];
  const complete = text.endsWith('\n');
  const lines = newlines(text, text.length) + (complete ? 0 : 1);
  const where = text === '' ? 'which is empty' : `after byte ${text.length}${has('l') ? '' : `,${complete ? '' : ' in'} line ${lines}`}`;
  return { stdout, stderr: `cmp: EOF on ${name} ${where}\n`, exitCode: 1 };
};
