import { decodeBytes } from './byte-text.js';
import { asStdin, stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { compileRegex, RegexError } from './shell-regex.js';
import { hintFor, inputs, linesIn, reasonOf, reporter } from './shell-report.js';

const OUT_OF_RANGE = 'Numerical result out of range';
const isBlank = (char) => char === ' ' || char === '\t';

const eachFile = async (operands, ctx, report, use, missing = (name, error) => `${quotef(name)}: ${error}`) => {
  const read = inputs(ctx);
  for (const name of operands.length ? operands : ['-']) {
    const { text, error } = await read(name);
    if (error) report.error(missing(name, error));
    else await use(text, name);
  }
};

const NUMBERINGS = { b: 'body', f: 'footer', h: 'header' };
const PADDINGS = { ln: (text, width) => text.padEnd(width), rn: (text, width) => text.padStart(width), rz: (text, width) => (text[0] === '-' ? `-${text.slice(1).padStart(width - 1, '0')}` : text.padStart(width, '0')) };

export const nlCommand = async (args, ctx) => {
  const parsed = parseOptions('nl', args, { short: 'b:d:f:h:i:l:n:ps:v:w:', long: { 'body-numbering': 'b:', 'section-delimiter': 'd:', 'footer-numbering': 'f:', 'header-numbering': 'h:', 'line-increment': 'i:', 'join-blank-lines': 'l:', 'number-format': 'n:', 'no-renumber': 'p', 'number-separator': 's:', 'starting-line-number': 'v:', 'number-width': 'w:' }, usage: 'nl [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const styles = { b: 't', f: 'n', h: 'n' };
  const numbers = { i: 1, l: 1, v: 1, w: 6 };
  const kinds = { i: 'line number increment', l: 'line number of blank lines', v: 'starting line number', w: 'line number field width' };
  let format = 'rn';
  let complaints = '';
  for (const [flag, value] of parsed.flags) {
    if (Object.hasOwn(styles, flag)) {
      if (!/^[atn]$|^p/.test(value)) complaints += `nl: invalid ${NUMBERINGS[flag]} numbering style: ${gnuQuote(value)}\n`;
      else if (value[0] === 'p') {
        try {
          styles[flag] = compileRegex({ patterns: [value.slice(1)], syntax: 'basic' });
        } catch (error) {
          if (!(error instanceof RegexError)) throw error;
          return failed(`nl: ${error.message}\n`);
        }
      } else styles[flag] = value;
    } else if (Object.hasOwn(numbers, flag)) {
      if (!/^[-+]?\d+$/.test(value)) return failed(`nl: invalid ${kinds[flag]}: ${gnuQuote(value)}\n`);
      numbers[flag] = Number(value);
      if ('lw'.includes(flag) && numbers[flag] < 1) return failed(`nl: invalid ${kinds[flag]}: ${gnuQuote(value)}: ${OUT_OF_RANGE}\n`);
    } else if (flag === 'n') {
      if (Object.hasOwn(PADDINGS, value)) format = value;
      else complaints += `nl: invalid line numbering format: ${gnuQuote(value)}\n`;
    }
  }
  if (complaints) return failed(`${complaints}${hintFor('nl')}\n`);
  const separator = textBytes(parsed.has('s') ? parsed.get('s') : '\t');
  const given = parsed.has('d') ? textBytes(parsed.get('d')) : '\\:';
  const mark = given.length === 1 ? `${given}:` : given;
  const sections = mark ? { [mark.repeat(3)]: 'h', [mark.repeat(2)]: 'b', [mark]: 'f' } : {};
  const plain = ' '.repeat(numbers.w + separator.length);
  let section = 'b';
  let number = numbers.v;
  let blanks = 0;
  const report = reporter('nl', ctx);
  const numbered = (line) => {
    const style = styles[section];
    if (style === 'n') return false;
    if (style === 't') return line !== '';
    if (style !== 'a') return style.test(line);
    if (numbers.l === 1 || line !== '') blanks = numbers.l - 1;
    blanks++;
    if (blanks < numbers.l) return false;
    blanks = 0;
    return true;
  };
  await eachFile(parsed.operands, ctx, report, (text) => {
    report.out(linesIn(text).map((line) => {
      if (Object.hasOwn(sections, line)) {
        section = sections[line];
        if (!parsed.has('p')) number = numbers.v;
        return '\n';
      }
      if (!numbered(line)) return `${plain}${line}\n`;
      const shown = PADDINGS[format](String(number), numbers.w);
      number += numbers.i;
      return `${shown}${separator}${line}\n`;
    }).join(''));
  });
  return report.done();
};

const withLegacyWidth = (args, flag) => args.map((arg, at) => (/^-\d[\d,]*$/.test(arg) && !args.slice(0, at).includes('--') ? `-${flag}${arg.slice(1)}` : arg));

const foldLine = (line, width, { bytes, spaces }) => {
  const pieces = [];
  let piece = '';
  let column = 0;
  const advance = (from, char) => {
    if (bytes) return from + 1;
    if (char === '\b') return Math.max(0, from - 1);
    if (char === '\r') return 0;
    return char === '\t' ? from + 8 - (from % 8) : from + 1;
  };
  for (const char of line) {
    for (;;) {
      const next = advance(column, char);
      if (next <= width || piece === '') {
        column = next;
        piece += char;
        break;
      }
      const blank = spaces ? Math.max(piece.lastIndexOf(' '), piece.lastIndexOf('\t')) + 1 : 0;
      pieces.push(blank ? piece.slice(0, blank) : piece);
      piece = blank ? piece.slice(blank) : '';
      column = 0;
      for (const kept of piece) column = advance(column, kept);
    }
  }
  pieces.push(piece);
  return pieces.join('\n');
};

export const foldCommand = async (args, ctx) => {
  const parsed = parseOptions('fold', withLegacyWidth(args, 'w'), { short: 'bsw:', long: { bytes: 'b', spaces: 's', width: 'w:' }, usage: 'fold [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const given = parsed.has('w') ? parsed.get('w') : '80';
  if (!/^\d+$/.test(given) || Number(given) === 0) return failed(`fold: invalid number of columns: ${gnuQuote(given)}${Number(given) === 0 && given !== '' ? `: ${OUT_OF_RANGE}` : ''}\n`);
  const report = reporter('fold', ctx);
  const how = { bytes: parsed.has('b'), spaces: parsed.has('s') };
  await eachFile(parsed.operands, ctx, report, (text) => report.out(text.split('\n').map((line) => foldLine(line, Number(given), how)).join('\n')));
  return report.done();
};

const tabStops = (lists) => {
  const stops = [];
  let every = null;
  let after = null;
  for (const [, mark, digits, bad] of lists.join(',').matchAll(/([/+]?)(\d*)([^,\s]*)(?:[,\s]|$)/g)) {
    if (bad) return { error: /^[/+]/.test(bad) ? `${gnuQuote(bad[0])} specifier not at start of number: ${gnuQuote(bad)}` : `tab size contains invalid character(s): ${gnuQuote(bad)}` };
    if (!digits) continue;
    const stop = Number(digits);
    if (every !== null || after !== null) return { error: `${every === null ? "'+'" : "'/'"} specifier only allowed with the last value` };
    if (mark === '/') every = stop;
    else if (mark === '+') after = stop;
    else {
      if (stop === 0) return { error: 'tab size cannot be 0' };
      if (stops.length && stop <= stops.at(-1)) return { error: 'tab sizes must be ascending' };
      stops.push(stop);
    }
  }
  const only = stops.length === 0 ? every || after || 8 : stops.length === 1 && every === null && after === null ? stops[0] : null;
  return {
    next: (column) => {
      if (only !== null) return column + only - (column % only);
      const stop = stops.find((one) => column < one);
      if (stop !== undefined) return stop;
      if (every) return column + every - (column % every);
      return after ? column + after - ((column - stops.at(-1)) % after) : null;
    },
  };
};

export const expandCommand = async (args, ctx) => {
  const parsed = parseOptions('expand', withLegacyWidth(args, 't'), { short: 'it:', long: { initial: 'i', tabs: 't:' }, usage: 'expand [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { next, error } = tabStops(parsed.flags.filter(([flag]) => flag === 't').map(([, value]) => value));
  if (error) return failed(`expand: ${error}\n`);
  const expanded = (line) => {
    if (!line.includes('\t')) return line;
    let out = '';
    let column = 0;
    let converting = true;
    for (const char of line) {
      if (converting && char === '\t') {
        const stop = next(column) ?? column + 1;
        out += ' '.repeat(stop - column);
        column = stop;
      } else {
        out += char;
        column = char === '\b' ? Math.max(0, column - 1) : column + 1;
      }
      if (parsed.has('i') && !isBlank(char)) converting = false;
    }
    return out;
  };
  const report = reporter('expand', ctx);
  await eachFile(parsed.operands, ctx, report, (text) => report.out(text.split('\n').map(expanded).join('\n')));
  return report.done();
};

export const unexpandCommand = async (args, ctx) => {
  const parsed = parseOptions('unexpand', withLegacyWidth(args, 't'), { short: 'at:', long: { all: 'a', 'first-only': 'first-only', tabs: 't:' }, usage: 'unexpand [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { next, error } = tabStops(parsed.flags.filter(([flag]) => flag === 't').map(([, value]) => value));
  if (error) return failed(`unexpand: ${error}\n`);
  const whole = (parsed.has('a') || parsed.has('t')) && !parsed.has('first-only');
  const packed = (line) => {
    let out = '';
    let pending = [];
    let column = 0;
    let converting = true;
    let single = false;
    let afterBlank = true;
    const flush = () => {
      if (pending.length > 1 && single) pending[0] = '\t';
      out += pending.join('');
      pending = [];
      single = false;
    };
    for (const given of line) {
      let char = given;
      if (!converting) {
        out += char;
        continue;
      }
      const blank = isBlank(char);
      if (blank) {
        const stop = next(column);
        if (stop === null) converting = false;
        else {
          if (char === '\t') {
            column = stop;
            if (pending.length) pending[0] = '\t';
          } else {
            column++;
            if (!(afterBlank && column === stop)) {
              if (column === stop) single = true;
              pending.push(char);
              afterBlank = true;
              continue;
            }
            char = '\t';
            pending[0] = char;
          }
          pending = single ? pending.slice(0, 1) : [];
        }
      } else column = char === '\b' ? Math.max(0, column - 1) : column + 1;
      flush();
      afterBlank = blank;
      converting &&= whole || blank;
      out += char;
    }
    flush();
    return out;
  };
  const report = reporter('unexpand', ctx);
  await eachFile(parsed.operands, ctx, report, (text) => report.out(text.split('\n').map(packed).join('\n')));
  return report.done();
};

export const revCommand = async (args, ctx) => {
  const parsed = parseOptions('rev', args, { short: '0', long: { zero: '0' }, usage: 'rev [options] [file ...]' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const ending = parsed.has('0') ? '\0' : '\n';
  const report = reporter('rev', ctx);
  await eachFile(parsed.operands, ctx, report, (text) => report.out(textBytes(decodeBytes(stdinBytes(text)).split(ending).map((line) => Array.from(line).reverse().join('')).join(ending))), (name, error) => `cannot open ${name}: ${error}`);
  return report.done();
};

const visible = (char, tabs) => {
  const code = char.charCodeAt(0);
  if (code >= 128) return `M-${visible(String.fromCharCode(code - 128), true)}`;
  if (code === 127) return '^?';
  return code >= 32 || char === '\n' || (char === '\t' && !tabs) ? char : `^${String.fromCharCode(code + 64)}`;
};

export const catCommand = async (args, ctx) => {
  const parsed = parseOptions('cat', args, { short: 'AbeEnstTuv', long: { 'show-all': 'A', 'number-nonblank': 'b', 'show-ends': 'E', number: 'n', 'squeeze-blank': 's', 'show-tabs': 'T', 'show-nonprinting': 'v' }, usage: 'cat [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const any = (letters) => [...letters].some(parsed.has);
  const [ends, tabs, nonprinting, filled, squeezed] = [any('AeE'), any('AtT'), any('Aetv'), any('b'), any('s')];
  const numbered = any('nb');
  const viewing = ends || tabs || nonprinting || numbered || squeezed;
  const shownLine = (line) => (nonprinting ? line.replace(/[^\x20-\x7e]/g, (char) => (char === '\t' ? (tabs ? '^I' : char) : visible(char, tabs))) : tabs ? line.replaceAll('\t', '^I') : line);
  let starting = true;
  let blank = false;
  let number = 0;
  const view = (text) => {
    const out = [];
    const lines = text.split('\n');
    const rest = lines.pop();
    const begin = (line) => {
      if (!starting) return '';
      return numbered && !(filled && line === '') ? `${String(++number).padStart(6)}\t` : '';
    };
    for (const line of lines) {
      const empty = starting && line === '';
      if (empty && blank && squeezed) continue;
      blank = empty;
      const shown = shownLine(line);
      out.push(begin(line), ends && !nonprinting && shown.endsWith('\r') ? `${shown.slice(0, -1)}^M` : shown, ends ? '$\n' : '\n');
      starting = true;
    }
    if (rest) {
      out.push(begin(rest), shownLine(rest));
      starting = false;
      blank = false;
    }
    return out.join('');
  };
  const report = reporter('cat', ctx);
  await eachFile(parsed.operands, ctx, report, (text) => report.out(viewing ? view(text) : text));
  return report.done();
};

export const teeCommand = async (args, ctx) => {
  const parsed = parseOptions('tee', args, { short: 'aip', long: { append: 'a', 'ignore-interrupts': 'i', 'output-error': 'p::' }, usage: 'tee [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const report = reporter('tee', ctx);
  const bytes = stdinBytes(ctx.stdin ?? '');
  for (const name of parsed.operands) {
    const path = ctx.fs.resolvePath(ctx.cwd, name);
    try {
      if (parsed.has('a')) await ctx.fs.appendFile(path, bytes);
      else await ctx.fs.writeFile(path, bytes);
    } catch (error) {
      report.error(`${quotef(name)}: ${reasonOf(error)}`);
    }
  }
  report.out(asStdin(bytes));
  return report.done();
};

const SCAN = { o: 8, d: 10, x: 16 };
const STRINGS_USAGE = `Usage: strings [option(s)] [file(s)]
 Display printable strings in [file(s)] (stdin by default)
 The options are:
  -a  scan the whole file (the default)     -f  print the file name before each string
  -n <number>, -<number>  the shortest string to print, 4 unless given
  -t {o,d,x}, -o  print where each string starts, in base 8, 10 or 16
  -w  count all whitespace as printable     -s <string>  what to print after each string
  -e {s,S,b,l,B,L}  7-bit, 8-bit, 16-bit or 32-bit characters, big or little endian
`;
const WIDTHS = { s: [1], S: [1], b: [2, 'big'], l: [2, 'little'], B: [4, 'big'], L: [4, 'little'] };

export const stringsCommand = async (args, ctx) => {
  const parsed = parseOptions('strings', args.map((arg) => (/^-\d+$/.test(arg) ? `-n${arg.slice(1)}` : arg)), { short: 'adfn:t:owe:s:T:U:', long: { all: 'a', data: 'd', 'print-file-name': 'f', bytes: 'n:', radix: 't:', 'include-all-whitespace': 'w', encoding: 'e:', 'output-separator': 's:', target: 'T:', unicode: 'U:' } });
  if (parsed.help) return { stdout: STRINGS_USAGE, stderr: '', exitCode: 0 };
  if (parsed.failure) return failed(parsed.failure.stderr.replace(/Try 'strings --help'.*\n/, STRINGS_USAGE));
  const { flags, operands, has, get } = parsed;
  const least = has('n') ? get('n') : '4';
  if (!/^\d+$/.test(least)) return failed(`strings: invalid integer argument ${least}\n`);
  if (Number(least) < 1) return failed(`strings: minimum string length is too small: ${least}\n${STRINGS_USAGE}`);
  const radix = flags.filter(([flag]) => flag === 't' || flag === 'o').map(([flag, value]) => (flag === 'o' ? 'o' : value)).at(-1);
  if (radix !== undefined && !Object.hasOwn(SCAN, radix)) return failed(STRINGS_USAGE);
  const encoding = has('e') ? get('e') : 's';
  if (!Object.hasOwn(WIDTHS, encoding)) return failed(STRINGS_USAGE);
  const [size, endian] = WIDTHS[encoding];
  const ending = has('s') ? textBytes(get('s')) : '\n';
  const report = reporter('strings', ctx);
  const read = inputs(ctx);
  const printable = (code) => code === 9 || (code >= 32 && code <= 126) || (encoding === 'S' && code >= 128 && code <= 255) || (has('w') && code >= 10 && code <= 13);
  for (const name of operands.length ? operands : ['-']) {
    const { text, error } = await read(name);
    if (error) {
      report.error('');
      report.error(error === 'Is a directory' ? `Warning: ${gnuQuote(name)} is a directory` : `${gnuQuote(name)}: No such file`);
      continue;
    }
    const codeAt = (at) => {
      let code = 0;
      for (let byte = 0; byte < size; byte++) code = code * 256 + text.charCodeAt(at + (endian === 'little' ? size - 1 - byte : byte));
      return code;
    };
    const out = [];
    let run = '';
    let start = 0;
    const flush = () => {
      if (run.length >= Number(least)) out.push(`${has('f') ? `${name === '-' ? '{standard input}' : name}: ` : ''}${radix ? `${start.toString(SCAN[radix]).padStart(7)} ` : ''}${run}${ending}`);
      run = '';
    };
    for (let at = 0; at + size <= text.length;) {
      const code = codeAt(at);
      if (printable(code)) {
        if (!run) start = at;
        run += String.fromCharCode(code);
        at += size;
      } else {
        at += run ? size : 1;
        flush();
      }
    }
    flush();
    report.out(out.join(''));
  }
  return report.done();
};
