import { decodeBytes } from './byte-text.js';
import { stdinBytes, textBytes } from './shell-bytes.js';

const NO_NEWLINE = '\\ No newline at end of file\n';
const SPAN = 40;
const GUTTER = 3;
const PAINT = { header: '\x1b[1m', range: '\x1b[36m', old: '\x1b[31m', new: '\x1b[32m' };
const OFF = '\x1b[0m';

const CHAR_ESCAPES = { '\x07': '\\a', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\v': '\\v', '\f': '\\f', '\r': '\\r', '"': '\\"', '\\': '\\\\' };
export const escapedName = (name) => {
  const bytes = textBytes(name);
  if (!/[^\x21-\x7e]|["\\]/.test(bytes)) return bytes;
  return `"${bytes.replace(/[^\x20-\x7e]|["\\]/g, (char) => CHAR_ESCAPES[char] ?? `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`)}"`;
};

export const expandTabs = (text, size) => {
  if (!text.includes('\t')) return text;
  let column = 0;
  let out = '';
  for (const char of text) {
    if (char === '\t') {
      const wide = size - (column % size);
      out += ' '.repeat(wide);
      column += wide;
    } else {
      out += char;
      column = char === '\r' ? 0 : char === '\b' ? Math.max(0, column - 1) : column + 1;
    }
  }
  return out;
};

const painter = (color) => (kind, text) => {
  if (!color || !text) return text;
  return text.endsWith('\n') ? `${PAINT[kind]}${text.slice(0, -1)}${OFF}\n` : `${PAINT[kind]}${text}${OFF}`;
};

const span = (from, count, separator = ',') => (count > 1 ? `${from + 1}${separator}${from + count}` : String(from + count));

const rows = (side, how) => (at, flag) => {
  const line = side.lines[at];
  const shown = how.expand ? expandTabs(line, how.tabSize) : line;
  const gap = flag === '' ? '' : how.initialTab ? '\t' : ' ';
  const lead = how.trimBlank && line === '' && flag.trim() === '' ? flag.trimEnd() : `${flag}${gap}`;
  const last = at === side.lines.length - 1 && !side.complete;
  return { text: `${lead}${shown}${last ? '' : '\n'}`, note: last ? `\n${NO_NEWLINE}` : '' };
};

const normalOutput = (changes, left, right, how) => {
  const paint = painter(how.color);
  const [olds, news] = [rows(left, how), rows(right, how)];
  return changes.map(({ left: one, right: two, deleted, inserted }) => {
    const kind = deleted && inserted ? 'c' : deleted ? 'd' : 'a';
    const parts = [paint('range', `${span(one, deleted)}${kind}${span(two, inserted)}\n`)];
    for (let at = one; at < one + deleted; at++) {
      const { text, note } = olds(at, '<');
      parts.push(paint('old', text), note);
    }
    if (deleted && inserted) parts.push('---\n');
    for (let at = two; at < two + inserted; at++) {
      const { text, note } = news(at, '>');
      parts.push(paint('new', text), note);
    }
    return parts.join('');
  }).join('');
};

const grouped = (changes, context) => {
  const hunks = [];
  changes.forEach((change, at) => {
    const before = changes[at - 1];
    const apart = before ? change.left - (before.left + before.deleted) : Infinity;
    if (before && apart < (before.ignored || change.ignored ? context : 2 * context + 1)) hunks.at(-1).push(change);
    else hunks.push([change]);
  });
  return hunks.filter((hunk) => hunk.some((change) => !change.ignored));
};

const framed = (hunk, left, right, context) => {
  const [first, last] = [hunk[0], hunk.at(-1)];
  return {
    left: Math.max(0, first.left - context),
    right: Math.max(0, first.right - context),
    leftEnd: Math.min(left.lines.length, last.left + last.deleted + context),
    rightEnd: Math.min(right.lines.length, last.right + last.inserted + context),
  };
};

const functionBefore = (side, from, how) => {
  if (!how.functionLine) return '';
  for (let at = from - 1; at >= 0; at--) if (how.functionLine(side.lines[at])) return ` ${side.lines[at].trimStart().slice(0, SPAN).trimEnd()}`;
  return '';
};

const unifiedRange = (from, count) => (count === 1 ? String(from + 1) : count === 0 ? `${from},0` : `${from + 1},${count}`);

const unifiedOutput = (changes, left, right, how) => {
  const paint = painter(how.color);
  const [olds, news] = [rows(left, how), rows(right, how)];
  const line = (row, at, sign, kind) => {
    const { text, note } = row(at, '');
    const empty = text === '\n';
    const lead = sign === ' ' ? (how.trimBlank && empty ? '' : how.initialTab ? '\t' : ' ') : `${sign}${how.initialTab && !empty ? '\t' : ''}`;
    const shown = `${lead}${text}`;
    return `${kind ? paint(kind, shown) : shown}${note}`;
  };
  return grouped(changes, how.context).map((hunk) => {
    const frame = framed(hunk, left, right, how.context);
    const range = `@@ -${unifiedRange(frame.left, frame.leftEnd - frame.left)} +${unifiedRange(frame.right, frame.rightEnd - frame.right)} @@`;
    const parts = [how.color ? `${PAINT.range}${range}${OFF}` : range, functionBefore(left, frame.left, how), '\n'];
    let one = frame.left;
    for (const change of hunk) {
      for (; one < change.left; one++) parts.push(line(olds, one, ' '));
      for (let at = change.left; at < change.left + change.deleted; at++) parts.push(line(olds, at, '-', 'old'));
      for (let at = change.right; at < change.right + change.inserted; at++) parts.push(line(news, at, '+', 'new'));
      one = change.left + change.deleted;
    }
    for (; one < frame.leftEnd; one++) parts.push(line(olds, one, ' '));
    return parts.join('');
  }).join('');
};

const contextOutput = (changes, left, right, how) => {
  const paint = painter(how.color);
  const half = (side, hunk, [start, amount, other], from, to, sign, kind) => {
    const row = rows(side, how);
    const parts = [];
    let next = 0;
    for (let at = from; at < to; at++) {
      while (next < hunk.length && hunk[next][start] + hunk[next][amount] <= at) next++;
      const change = hunk[next];
      const flag = change && change[start] <= at ? (change[other] ? '!' : sign) : ' ';
      const { text, note } = row(at, flag);
      parts.push(paint(kind, text), note);
    }
    return parts.join('');
  };
  return grouped(changes, how.context).map((hunk) => {
    const frame = framed(hunk, left, right, how.context);
    const shown = hunk.filter((change) => !change.ignored || hunk.some((one) => !one.ignored));
    return [
      `***************${functionBefore(left, frame.left, how)}\n`,
      paint('range', `*** ${span(frame.left, frame.leftEnd - frame.left)} ****\n`),
      shown.some((change) => change.deleted) ? half(left, hunk, ['left', 'deleted', 'inserted'], frame.left, frame.leftEnd, '-', 'old') : '',
      paint('range', `--- ${span(frame.right, frame.rightEnd - frame.right)} ----\n`),
      shown.some((change) => change.inserted) ? half(right, hunk, ['right', 'inserted', 'deleted'], frame.right, frame.rightEnd, '+', 'new') : '',
    ].join('');
  }).join('');
};

const letterOf = ({ deleted, inserted }) => (deleted && inserted ? 'c' : deleted ? 'd' : 'a');

const edOutput = (changes, left, right, how) => [...changes].reverse().map((change) => {
  const parts = [`${span(change.left, change.deleted)}${letterOf(change)}\n`];
  if (!change.inserted) return parts[0];
  const row = rows(right, how);
  let inserting = true;
  for (let at = change.right; at < change.right + change.inserted; at++) {
    if (!inserting) parts.push('a\n');
    inserting = right.lines[at] !== '.';
    parts.push(inserting ? row(at, '').text.replace(/\n?$/, '\n') : '..\n.\ns/.//\n');
  }
  if (inserting) parts.push('.\n');
  return parts.join('');
}).join('');

const forwardOutput = (changes, left, right, how) => changes.map((change) => {
  const row = rows(right, how);
  const head = `${letterOf(change)}${span(change.left, change.deleted, ' ')}\n`;
  return change.inserted ? `${head}${Array.from({ length: change.inserted }, (_, at) => row(change.right + at, '').text.replace(/\n?$/, '\n')).join('')}.\n` : head;
}).join('');

const rcsOutput = (changes, left, right, how) => changes.map(({ left: one, right: two, deleted, inserted }) => {
  const row = rows(right, how);
  const cut = deleted ? `d${one + 1} ${deleted}\n` : '';
  return inserted ? `${cut}a${one + deleted} ${inserted}\n${Array.from({ length: inserted }, (_, at) => row(two + at, '').text).join('')}` : cut;
}).join('');

const sideOutput = (changes, left, right, how) => {
  const tab = how.expand ? 1 : how.tabSize;
  const wide = how.width;
  const gutter = tab + GUTTER;
  const rough = (wide >> 1) + (gutter >> 1) + (wide & gutter & 1);
  const offset = rough - (rough % tab);
  const half = Math.max(0, Math.min(offset - GUTTER, wide - offset));
  const second = half ? offset : wide;
  const move = (from, to) => {
    let out = '';
    let at = from;
    if (!how.expand) for (let stop = from + how.tabSize - (from % how.tabSize); stop <= to; stop += how.tabSize) {
      out += '\t';
      at = stop;
    }
    return out + ' '.repeat(Math.max(0, to - at));
  };
  const cut = (line, indent) => {
    let out = '';
    let [inner, outer] = [0, 0];
    for (const char of decodeBytes(stdinBytes(line))) {
      if (char === '\t') {
        const wideness = how.tabSize - (inner % how.tabSize);
        if (inner === outer) {
          const stop = outer + wideness;
          if (how.expand) {
            out += ' '.repeat(Math.max(0, Math.min(half, stop) - outer));
            outer = Math.min(half, stop);
          } else if (stop < half) {
            outer = stop;
            out += char;
          }
        }
        inner += wideness;
      } else if (char === '\r') {
        out += `\r${move(0, indent)}`;
        [inner, outer] = [0, 0];
      } else {
        inner += char < ' ' || char === '\x7f' ? 0 : 1;
        if (inner <= half) {
          outer = inner;
          out += textBytes(char);
        }
      }
    }
    return { out, column: outer };
  };
  const ended = (side, at) => at < side.lines.length - 1 || side.complete;
  const pair = (one, sign, two) => {
    let mark = sign;
    let out = '';
    let column = 0;
    let newline = false;
    if (one !== null) {
      newline = ended(left, one);
      ({ out, column } = cut(left.lines[one], 0));
    }
    if (mark !== ' ') {
      const middle = Math.floor((half + second - 1) / 2);
      out += move(column, middle);
      column = middle + 1;
      if (mark === '|' && newline !== ended(right, two)) mark = newline ? '/' : '\\';
      out += mark;
    }
    if (two !== null) {
      newline ||= ended(right, two);
      if (right.lines[two] !== '') out += move(column, second) + cut(right.lines[two], second).out;
    }
    const text = `${out}${newline ? '\n' : ''}`;
    if (!how.color || (mark !== '<' && mark !== '>')) return text;
    return `${PAINT[mark === '<' ? 'old' : 'new']}${text}${OFF}`;
  };
  const parts = [];
  let [one, two] = [0, 0];
  const common = (toOne, toTwo) => {
    if (!how.suppressCommon) {
      while (one < toOne && two < toTwo) parts.push(how.leftColumn ? pair(one++, '(', null) : pair(one++, ' ', two), ((two++), ''));
      while (two < toTwo) parts.push(pair(null, ')', two++));
      while (one < toOne) parts.push(pair(one++, '(', null));
    }
    [one, two] = [toOne, toTwo];
  };
  for (const change of changes) {
    common(change.left, change.right);
    const [endOne, endTwo] = [change.left + change.deleted, change.right + change.inserted];
    while (one < endOne && two < endTwo) parts.push(pair(one++, '|', two++));
    while (two < endTwo) parts.push(pair(null, '>', two++));
    while (one < endOne) parts.push(pair(one++, '<', null));
  }
  common(left.lines.length, right.lines.length);
  return parts.join('');
};

const SPEC = /^%([-'0]*)(\d*)(?:\.(\d*))?([doxX])/;

const numbered = ([, flags, width, precision, kind], value) => {
  const digits = kind === 'd' ? String(value) : kind === 'o' ? value.toString(8) : kind === 'x' ? value.toString(16) : value.toString(16).toUpperCase();
  const text = digits.padStart(Number(precision ?? 0), '0');
  return flags.includes('-') ? text.padEnd(Number(width || 0)) : text.padStart(Number(width || 0), flags.includes('0') && precision === undefined ? '0' : ' ');
};

const groupOutput = (changes, left, right, how) => {
  const character = (text) => {
    const found = /^%c'(\\([0-7]{1,3})|[^])'/.exec(text);
    return found ? { size: found[0].length, text: found[2] ? String.fromCharCode(Number.parseInt(found[2], 8)) : found[1] } : null;
  };
  const lineText = (side, at, format) => {
    const line = side.lines[at];
    const ending = at === side.lines.length - 1 && !side.complete ? '' : '\n';
    const shown = how.expand ? expandTabs(line, how.tabSize) : line;
    let out = '';
    for (let index = 0; index < format.length;) {
      const rest = format.slice(index);
      const spec = SPEC.exec(rest);
      const char = character(rest);
      if (rest.startsWith('%l')) [out, index] = [out + shown, index + 2];
      else if (rest.startsWith('%L')) [out, index] = [out + shown + ending, index + 2];
      else if (rest.startsWith('%%')) [out, index] = [`${out}%`, index + 2];
      else if (char) [out, index] = [out + char.text, index + char.size];
      else if (spec && rest[spec[0].length] === 'n') [out, index] = [out + numbered(spec, at + 1), index + spec[0].length + 1];
      else [out, index] = [out + rest[0], index + 1];
    }
    return out;
  };
  const lines = (side, from, to, format) => Array.from({ length: Math.max(0, to - from) }, (_, at) => lineText(side, from + at, format)).join('');
  const group = (format, [one, oneEnd, two, twoEnd]) => {
    const letter = (name) => {
      const [from, to] = name === name.toUpperCase() ? [two, twoEnd] : [one, oneEnd];
      return { e: from, f: from + 1, l: to, m: to + 1, n: to - from }[name.toLowerCase()];
    };
    const operand = (text) => (/^\d+$/.test(text) ? Number(text) : letter(text));
    const run = (start, stop) => {
      let out = '';
      let index = start;
      while (index < format.length && !stop.includes(format[index])) {
        const rest = format.slice(index);
        const choice = /^%\((\d+|[eflmnEFLMN])=(\d+|[eflmnEFLMN])\?/.exec(rest);
        const spec = SPEC.exec(rest);
        const char = character(rest);
        if (choice) {
          const yes = run(index + choice[0].length, ':)');
          const no = format[yes.index] === ':' ? run(yes.index + 1, ')') : { out: '', index: yes.index };
          [out, index] = [out + (operand(choice[1]) === operand(choice[2]) ? yes.out : no.out), no.index + 1];
        } else if (rest.startsWith('%<')) [out, index] = [out + lines(left, one, oneEnd, how.lineFormats.old), index + 2];
        else if (rest.startsWith('%>')) [out, index] = [out + lines(right, two, twoEnd, how.lineFormats.new), index + 2];
        else if (rest.startsWith('%=')) [out, index] = [out + lines(left, one, oneEnd, how.lineFormats.unchanged), index + 2];
        else if (rest.startsWith('%%')) [out, index] = [`${out}%`, index + 2];
        else if (char) [out, index] = [out + char.text, index + char.size];
        else if (spec && /[eflmnEFLMN]/.test(rest[spec[0].length] ?? '')) [out, index] = [out + numbered(spec, letter(rest[spec[0].length])), index + spec[0].length + 1];
        else [out, index] = [out + rest[0], index + 1];
      }
      return { out, index };
    };
    return run(0, '').out;
  };
  const parts = [];
  let [one, two] = [0, 0];
  for (const { left: from, right: to, deleted, inserted } of changes) {
    if (one < from || two < to) parts.push(group(how.groupFormats.unchanged, [one, from, two, to]));
    [one, two] = [from + deleted, to + inserted];
    parts.push(group(how.groupFormats[deleted && inserted ? 'changed' : deleted ? 'old' : 'new'], [from, one, to, two]));
  }
  if (one < left.lines.length || two < right.lines.length) parts.push(group(how.groupFormats.unchanged, [one, left.lines.length, two, right.lines.length]));
  return parts.join('');
};

export const OUTPUTS = { normal: normalOutput, unified: unifiedOutput, context: contextOutput, ed: edOutput, forward: forwardOutput, rcs: rcsOutput, side: sideOutput, group: groupOutput };

export const fileHeader = (sign, side, stamp, color) => painter(color)('header', `${sign} ${side.label ?? `${escapedName(side.name)}\t${stamp}`}\n`);
