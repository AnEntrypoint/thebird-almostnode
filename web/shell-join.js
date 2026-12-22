import { textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { hintFor, inputs, linesIn, reporter } from './shell-report.js';

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const UNSORTED = 'input is not in sorted order';

class Unsorted extends Error {}

const twoFiles = async (names, ctx, report, ending) => {
  const read = inputs(ctx);
  const files = [];
  for (const name of names) {
    const { text, error } = await read(name);
    if (error) {
      report.error(`${quotef(name)}: ${error}`);
      return null;
    }
    files.push(linesIn(text, ending));
  }
  return files;
};

const operandProblem = (name, operands) => {
  const message = operands.length === 0 ? 'missing operand' : operands.length === 1 ? `missing operand after ${gnuQuote(operands[0])}` : operands.length > 2 ? `extra operand ${gnuQuote(operands[2])}` : null;
  return message && failed(`${name}: ${message}\n${hintFor(name)}\n`);
};

const checkMode = (flags) => flags.filter(([flag]) => flag === 'check' || flag === 'nocheck').at(-1)?.[0] ?? 'default';

export const commCommand = async (args, ctx) => {
  const parsed = parseOptions('comm', args, { short: '123z', long: { 'check-order': 'check', 'nocheck-order': 'nocheck', 'output-delimiter': 'delimiter:', total: 'total', 'zero-terminated': 'z' }, usage: 'comm [OPTION]... FILE1 FILE2' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, operands, has } = parsed;
  const problem = operandProblem('comm', operands);
  if (problem) return problem;
  const separators = new Set(flags.filter(([flag]) => flag === 'delimiter').map(([, value]) => value));
  if (separators.size > 1) return failed('comm: multiple output delimiters specified\n');
  const separator = separators.size ? textBytes([...separators][0]) || '\0' : '\t';
  const ending = has('z') ? '\0' : '\n';
  const order = checkMode(flags);
  const report = reporter('comm', ctx);
  const files = await twoFiles(operands, ctx, report, ending);
  if (!files) return report.done();
  const lead = ['', has('1') ? '' : separator, `${has('1') ? '' : separator}${has('2') ? '' : separator}`];
  const totals = [0, 0, 0];
  const at = [0, 0];
  const warned = [false, false];
  let unpaired = false;
  let rows = [];
  const flush = () => {
    report.out(rows.join(''));
    rows = [];
  };
  const write = (column, line) => {
    totals[column]++;
    if (!has(String(column + 1))) rows.push(lead[column] + line + ending);
  };
  const check = (file, position) => {
    if (order === 'nocheck' || warned[file] || !(order === 'check' || unpaired) || position < 1) return;
    if (compare(files[file][position - 1], files[file][position]) <= 0) return;
    flush();
    report.error(`file ${file + 1} is not in sorted order`);
    if (order === 'check') throw new Unsorted();
    warned[file] = true;
  };
  try {
    while (at[0] < files[0].length || at[1] < files[1].length) {
      const [one, two] = [files[0][at[0]], files[1][at[1]]];
      const difference = one === undefined ? 1 : two === undefined ? -1 : compare(one, two);
      if (difference === 0) write(2, two);
      else {
        unpaired = true;
        write(difference < 0 ? 0 : 1, difference < 0 ? one : two);
      }
      for (const file of [0, 1]) {
        if (file === 0 ? difference > 0 : difference < 0) continue;
        at[file]++;
        check(file, at[file] < files[file].length ? at[file] : at[file] - 1);
      }
    }
  } catch (error) {
    if (!(error instanceof Unsorted)) throw error;
    return report.done();
  }
  if (has('total')) rows.push(`${totals.join(separator)}${separator}total${ending}`);
  flush();
  if (warned.includes(true)) report.error(UNSORTED);
  return report.done();
};

const fieldNumber = (text) => (/^\d+$/.test(text) && Number(text) > 0 ? Number(text) - 1 : null);

const outputFields = (text) => {
  const fields = [];
  for (const spec of text.split(/[, \t]/).filter(Boolean)) {
    if (spec === '0') fields.push({ file: 0 });
    else if (!/^\d/.test(spec) || spec[0] === '0' || !(spec[1] === '.' || /^[12]/.test(spec))) return { error: /^[12]/.test(spec) || spec[0] === '0' ? `invalid field specifier: ${gnuQuote(spec)}` : `invalid file number in field spec: ${gnuQuote(spec)}` };
    else if (!/^[12]/.test(spec)) return { error: `invalid file number in field spec: ${gnuQuote(spec)}` };
    else if (spec[1] !== '.') return { error: `invalid field specifier: ${gnuQuote(spec)}` };
    else {
      const field = fieldNumber(spec.slice(2));
      if (field === null) return { error: `invalid field number: ${gnuQuote(spec.slice(2))}` };
      fields.push({ file: Number(spec[0]), field });
    }
  }
  return { fields };
};

export const joinCommand = async (args, ctx) => {
  const parsed = parseOptions('join', args, { short: 'a:e:i1:2:j:o:t:v:z', long: { 'ignore-case': 'i', 'check-order': 'check', 'nocheck-order': 'nocheck', header: 'header', 'zero-terminated': 'z' }, usage: 'join [OPTION]... FILE1 FILE2' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, has, get } = parsed;
  const operands = [...parsed.operands];
  const unpaired = [false, false];
  let pairs = true;
  let keys = [null, null];
  let formats = null;
  for (const [flag, value] of flags) {
    if (flag === 'a' || flag === 'v') {
      if (value !== '1' && value !== '2') return failed(`join: invalid field number: ${gnuQuote(value)}\n`);
      if (flag === 'v') pairs = false;
      unpaired[Number(value) - 1] = true;
    }
    if ('12j'.includes(flag)) {
      const field = fieldNumber(value);
      if (field === null) return failed(`join: invalid field number: ${gnuQuote(value)}\n`);
      for (const file of flag === 'j' ? [0, 1] : [Number(flag) - 1]) {
        if (keys[file] !== null && keys[file] !== field) return failed(`join: incompatible join fields ${keys[file] + 1}, ${field + 1}\n`);
        keys[file] = field;
      }
    }
    if (flag === 'o') formats = [...(formats ?? []), value];
  }
  if (formats) while (operands.length > 2) formats.push(operands.shift());
  keys = keys.map((key) => key ?? 0);
  const problem = operandProblem('join', operands);
  if (problem) return problem;
  if (operands[0] === '-' && operands[1] === '-') return failed('join: both files cannot be standard input\n');
  const automatic = formats?.[0] === 'auto';
  const { fields: layout, error: badField } = formats && !automatic ? outputFields(formats.join(',')) : {};
  if (badField) return failed(`join: ${badField}\n`);
  const ending = has('z') ? '\0' : '\n';
  const tab = has('t') ? get('t') === '\\0' ? '\0' : textBytes(get('t')) : null;
  if (tab !== null && tab.length > 1) return failed(`join: multi-character tab ${gnuQuote(get('t'))}\n`);
  const between = tab === null ? ' ' : tab || '\n';
  const filler = has('e') ? textBytes(get('e')) : '';
  const order = checkMode(flags);
  const report = reporter('join', ctx);
  const files = await twoFiles(operands, ctx, report, ending);
  if (!files) return report.done();

  const split = (line) => (tab === null ? line.split(/[ \t\n]+/).filter((field, index, all) => field !== '' || (index > 0 && index < all.length - 1)) : tab === '' ? [line] : line ? line.split(tab) : []);
  const records = files.map((lines) => lines.map(split));
  const folded = (text) => (has('i') ? text.toLowerCase() : text);
  const keyOf = (file, record) => folded(record[keys[file]] ?? '');
  const widths = automatic ? records.map((all) => all[0]?.length ?? 0) : null;
  const cell = (record, field) => record[field] || filler;
  let rows = [];
  const flush = () => {
    report.out(rows.join(''));
    rows = [];
  };
  const others = (file, record) => Array.from({ length: widths?.[file] ?? record.length }, (_, field) => field).filter((field) => field !== keys[file]).map((field) => cell(record, field));
  const write = (one, two) => {
    const joinCell = one ? cell(one, keys[0]) : cell(two, keys[1]);
    const cells = layout ? layout.map(({ file, field }) => (file === 0 ? joinCell : cell((file === 1 ? one : two) ?? [], field))) : [joinCell, ...(one || widths ? others(0, one ?? []) : []), ...(two || widths ? others(1, two ?? []) : [])];
    rows.push(cells.join(between) + ending);
  };
  const warned = [false, false];
  let seenUnpaired = false;
  const first = has('header') ? 1 : 0;
  const check = (file, position) => {
    if (order === 'nocheck' || warned[file] || !(order === 'check' || seenUnpaired) || position <= first || position >= records[file].length) return;
    if (compare(keyOf(file, records[file][position - 1]), keyOf(file, records[file][position])) <= 0) return;
    flush();
    report.error(`${quotef(operands[file])}:${position + 1}: is not sorted: ${files[file][position]}`);
    if (order === 'check') throw new Unsorted();
    warned[file] = true;
  };
  const at = [first, first];
  if (first && (records[0].length || records[1].length)) write(records[0][0] ?? null, records[1][0] ?? null);
  const step = (file) => {
    at[file]++;
    check(file, at[file]);
  };
  const live = (file) => at[file] < records[file].length;
  const current = (file) => records[file][at[file]];
  try {
    while (live(0) && live(1)) {
      const difference = compare(keyOf(0, current(0)), keyOf(1, current(1)));
      if (difference) {
        const file = difference < 0 ? 0 : 1;
        if (unpaired[file]) write(file ? null : current(0), file ? current(1) : null);
        step(file);
        seenUnpaired = true;
        continue;
      }
      const from = [...at];
      const key = keyOf(0, current(0));
      for (const file of [0, 1]) {
        do step(file);
        while (live(file) && keyOf(file, current(file)) === key);
      }
      if (!pairs) continue;
      for (let one = from[0]; one < at[0]; one++) for (let two = from[1]; two < at[1]; two++) write(records[0][one], records[1][two]);
    }
    for (const file of [0, 1]) {
      if (!live(file)) continue;
      while (live(file)) {
        if (unpaired[file]) write(file ? null : current(0), file ? current(1) : null);
        else if (warned[file] || order === 'nocheck') break;
        step(file);
      }
    }
  } catch (error) {
    if (!(error instanceof Unsorted)) throw error;
    return report.done();
  }
  flush();
  if (warned.includes(true)) report.error(UNSORTED);
  return report.done();
};
