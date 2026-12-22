import { textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { hintFor, inputs, linesIn, reporter } from './shell-report.js';

class ListError extends Error {}

const rangesOf = (list, positions) => {
  const refuse = (fields, bytes) => {
    throw new ListError(positions ? bytes : fields);
  };
  const ranges = [];
  if (list === '') refuse('missing list of fields', 'missing list of byte/character positions');
  for (const piece of list.split(/[, \t]/)) {
    const bad = /[^\d-]/.exec(piece);
    if (bad) {
      const rest = piece.slice(bad.index);
      refuse(`invalid field value ${gnuQuote(rest)}`, `invalid byte/character position ${gnuQuote(rest)}`);
    }
    const parts = piece.split('-');
    if (parts.length > 2) refuse('invalid field range', 'invalid byte or character range');
    const [low, high] = parts;
    if (Number(low) === 0 && (low !== '' || parts.length === 1)) refuse('fields are numbered from 1', 'byte/character positions are numbered from 1');
    if (parts.length === 1) ranges.push([Number(low), Number(low)]);
    else {
      if (low === '' && high === '') throw new ListError('invalid range with no endpoint: -');
      const start = low === '' ? 1 : Number(low);
      const end = high === '' ? Infinity : Number(high);
      if (end < start) throw new ListError('invalid decreasing range');
      ranges.push([start, end]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [low, high] of ranges) {
    const last = merged.at(-1);
    if (last && low <= last[1]) last[1] = Math.max(last[1], high);
    else merged.push([low, high]);
  }
  return merged;
};

const complementOf = (ranges) => {
  const kept = [];
  let next = 1;
  for (const [low, high] of ranges) {
    if (low > next) kept.push([next, low - 1]);
    next = high + 1;
  }
  if (next !== Infinity) kept.push([next, Infinity]);
  return kept;
};

export const cutCommand = async (args, ctx) => {
  const parsed = parseOptions('cut', args, { short: 'b:c:d:f:nsz', long: { bytes: 'b:', characters: 'c:', delimiter: 'd:', fields: 'f:', complement: 'complement', 'only-delimited': 's', 'output-delimiter': 'output-delimiter:', 'zero-terminated': 'z' }, usage: 'cut OPTION... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, operands, has, get } = parsed;
  const refuse = (message) => failed(`cut: ${message}\n${hintFor('cut')}\n`);
  const lists = flags.filter(([flag]) => 'bcf'.includes(flag));
  for (const [index, [flag, value]] of flags.entries()) {
    if ('bcf'.includes(flag) && flags.slice(0, index).some(([other]) => 'bcf'.includes(other))) return refuse('only one list may be specified');
    if (flag === 'd' && textBytes(value).length > 1) return refuse('the delimiter must be a single character');
  }
  if (!lists.length) return refuse('you must specify a list of bytes, characters, or fields');
  const byFields = lists[0][0] === 'f';
  if (!byFields && has('d')) return refuse('an input delimiter may be specified only when operating on fields');
  if (!byFields && has('s')) return refuse('suppressing non-delimited lines makes sense\n\tonly when operating on fields');
  let ranges;
  try {
    ranges = rangesOf(lists[0][1], !byFields);
  } catch (error) {
    if (!(error instanceof ListError)) throw error;
    return refuse(error.message);
  }
  if (has('complement')) ranges = complementOf(ranges);
  const ending = has('z') ? '\0' : '\n';
  const delimiter = has('d') ? textBytes(get('d')) || '\0' : '\t';
  const joiner = has('output-delimiter') ? textBytes(get('output-delimiter')) || '\0' : byFields ? delimiter : '';
  const report = reporter('cut', ctx);
  const pick = (line) => {
    if (!byFields) return ranges.filter(([low]) => low <= line.length).map(([low, high]) => line.slice(low - 1, high)).join(joiner);
    if (!line.includes(delimiter)) return has('s') ? null : line;
    const fields = line.split(delimiter);
    return ranges.flatMap(([low, high]) => fields.slice(low - 1, high)).join(joiner);
  };
  const read = inputs(ctx);
  for (const name of operands.length ? operands : ['-']) {
    const { text, error } = await read(name);
    if (error) {
      report.error(`${quotef(name)}: ${error}`);
      continue;
    }
    const lines = byFields && delimiter === ending ? [text.endsWith(ending) ? text.slice(0, -1) : text].filter(() => text) : linesIn(text, ending);
    const kept = lines.map(pick).filter((line) => line !== null);
    if (kept.length) report.out(kept.join(ending) + ending);
  }
  return report.done();
};

const DELIMITERS = { 0: '', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\' };

const delimitersOf = (text) => {
  const list = [];
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== '\\') list.push(text[at]);
    else if (at + 1 === text.length) return null;
    else list.push(DELIMITERS[text[++at]] ?? text[at]);
  }
  return list.length ? list : [''];
};

export const pasteCommand = async (args, ctx) => {
  const parsed = parseOptions('paste', args, { short: 'd:sz', long: { delimiters: 'd:', serial: 's', 'zero-terminated': 'z' }, usage: 'paste [OPTION]... [FILE]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const names = parsed.operands.length ? parsed.operands : ['-'];
  const delimiters = delimitersOf(parsed.has('d') ? textBytes(parsed.get('d')) : '\t');
  if (!delimiters) return failed(`paste: delimiter list ends with an unescaped backslash: ${parsed.get('d')}\n`);
  const ending = parsed.has('z') ? '\0' : '\n';
  const report = reporter('paste', ctx);
  const read = inputs(ctx);
  const joined = (cells) => cells.map((cell, at) => (at ? delimiters[(at - 1) % delimiters.length] : '') + cell).join('');
  if (parsed.has('s')) {
    for (const name of names) {
      const { text, error } = await read(name);
      if (error) report.error(`${quotef(name)}: ${error}`);
      else report.out(joined(linesIn(text, ending)) + ending);
    }
    return report.done();
  }
  const shared = [];
  const columns = [];
  for (const name of names) {
    if (name === '-' && shared.length) {
      columns.push(shared[0]);
      continue;
    }
    const { text, error } = await read(name);
    if (error) {
      report.error(`${quotef(name)}: ${error}`);
      return report.done();
    }
    const column = { lines: linesIn(text, ending), at: 0 };
    if (name === '-') shared.push(column);
    columns.push(column);
  }
  const rows = [];
  while (columns.some((column) => column.at < column.lines.length)) rows.push(joined(columns.map((column) => column.lines[column.at++] ?? '')) + ending);
  report.out(rows.join(''));
  return report.done();
};
