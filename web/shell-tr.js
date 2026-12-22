import { textBytes, asStdin, stdinBytes } from './shell-bytes.js';
import { parseOptions } from './shell-options.js';
import { bytesResult } from './shell-sort.js';

const CLASSES = new Map([
  ['alnum', 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'],
  ['alpha', 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'],
  ['blank', ' \t'],
  ['cntrl', `${Array.from({ length: 32 }, (_, code) => String.fromCharCode(code)).join('')}\x7f`],
  ['digit', '0123456789'],
  ['graph', Array.from({ length: 94 }, (_, code) => String.fromCharCode(33 + code)).join('')],
  ['lower', 'abcdefghijklmnopqrstuvwxyz'],
  ['print', Array.from({ length: 95 }, (_, code) => String.fromCharCode(32 + code)).join('')],
  ['punct', '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'],
  ['space', ' \t\n\r\f\v'],
  ['upper', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  ['xdigit', '0123456789ABCDEFabcdef'],
]);
const ESCAPES = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\' };
const FILL = Symbol('fill');

const failure = (message, hint = '') => ({ stdout: '', stderr: `tr: ${message}\n${hint}`, exitCode: 1 });

const printable = (text) => text.replace(/[\\\n\t\r]/g, (char) => ({ '\\': '\\\\', '\n': '\\n', '\t': '\\t', '\r': '\\r' })[char]);

const escapeAt = (text, at) => {
  const octal = /^[0-7]{1,3}/.exec(text.slice(at + 1));
  if (octal) return { char: String.fromCharCode(parseInt(octal[0], 8) & 0xff), next: at + 1 + octal[0].length };
  if (at + 1 >= text.length) return { char: '\\', next: at + 1 };
  const char = text[at + 1];
  return { char: ESCAPES[char] ?? char, next: at + 2 };
};

const charAt = (text, at) => (text[at] === '\\' ? escapeAt(text, at) : { char: text[at], next: at + 1 });

const expand = (text, second) => {
  const out = [];
  let at = 0;
  while (at < text.length) {
    if (text[at] === '[') {
      const named = /^\[:([a-z]+):\]/.exec(text.slice(at));
      if (named && CLASSES.has(named[1])) {
        out.push(...CLASSES.get(named[1]));
        at += named[0].length;
        continue;
      }
      if (named) return { error: `invalid character class '${named[1]}'` };
      const equivalence = /^\[=(.)=\]/s.exec(text.slice(at));
      if (equivalence) {
        out.push(equivalence[1]);
        at += equivalence[0].length;
        continue;
      }
      if (at + 1 < text.length) {
        const { char, next } = charAt(text, at + 1);
        const repeat = /^\*([0-9]*)\]/.exec(text.slice(next));
        if (repeat) {
          const count = repeat[1] === '' ? 0 : parseInt(repeat[1], repeat[1].startsWith('0') ? 8 : 10);
          if (count === 0) {
            if (!second) return { error: 'the [c*] repeat construct may not appear in string1' };
            if (out.includes(FILL)) return { error: 'only one [c*] repeat construct may appear in string2' };
            out.push(FILL, char);
          } else out.push(...Array.from({ length: count }, () => char));
          at = next + repeat[0].length;
          continue;
        }
      }
    }
    const first = charAt(text, at);
    if (text[first.next] === '-' && first.next + 1 < text.length) {
      const last = charAt(text, first.next + 1);
      const from = first.char.charCodeAt(0);
      const to = last.char.charCodeAt(0);
      if (to < from) return { error: `range-endpoints of '${printable(`${first.char}-${last.char}`)}' are in reverse collating sequence order` };
      for (let code = from; code <= to; code++) out.push(String.fromCharCode(code));
      at = last.next;
      continue;
    }
    out.push(first.char);
    at = first.next;
  }
  return { chars: out };
};

const HINT = "Try 'tr --help' for more information.\n";

const operandError = (operands, has) => {
  const translating = !has('d') && !has('s');
  const both = has('d') && has('s');
  const most = has('d') && !both ? 1 : 2;
  if (operands.length === 0) return failure('missing operand', HINT);
  if (operands.length === 1 && (translating || both)) {
    const why = translating ? 'Two strings must be given when translating.' : 'Two strings must be given when both deleting and squeezing repeats.';
    return failure(`missing operand after '${operands[0]}'\n${why}`, HINT);
  }
  if (operands.length > most) return failure(`extra operand '${operands[most]}'${most === 1 ? '\nOnly one string may be given when deleting without squeezing repeats.' : ''}`, HINT);
  return null;
};

const squeezed = (text, chars) => text.replace(/([\s\S])\1+/g, (run, char) => (chars.has(char) ? char : run));

export const trCommand = async (args, ctx) => {
  const parsed = parseOptions('tr', args, { short: 'cCdst', long: { complement: 'c', delete: 'd', 'squeeze-repeats': 's', 'truncate-set1': 't' }, stop: true, usage: 'tr [OPTION]... STRING1 [STRING2]' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { operands, has } = parsed;
  const refused = operandError(operands, has);
  if (refused) return refused;
  const complement = has('c') || has('C');
  const sets = [];
  let stderr = '';
  for (const [index, operand] of operands.entries()) {
    if (/(?<!\\)(?:\\\\)*\\$/.test(operand)) stderr += 'tr: warning: an unescaped backslash at end of string is not portable\n';
    const expanded = expand(textBytes(operand), index === 1);
    if (expanded.error) return failure(expanded.error);
    sets.push(expanded.chars);
  }
  let [first, second] = sets;
  if (complement) {
    const listed = new Set(first);
    first = Array.from({ length: 256 }, (_, code) => String.fromCharCode(code)).filter((char) => !listed.has(char));
  }
  const fill = second?.indexOf(FILL) ?? -1;
  if (fill >= 0) second.splice(fill, 2, ...Array.from({ length: Math.max(0, first.length - second.length + 2) }, () => second[fill + 1]));
  let text = asStdin(stdinBytes(ctx.stdin ?? ''));
  if (has('d')) {
    const dropped = new Set(first);
    text = text.replace(/[\s\S]/g, (char) => (dropped.has(char) ? '' : char));
    return bytesResult(second ? squeezed(text, new Set(second)) : text, { stderr });
  }
  if (!second) return bytesResult(squeezed(text, new Set(first)), { stderr });
  if (has('t')) first = first.slice(0, second.length);
  else if (!second.length) return failure('when not truncating set1, string2 must be non-empty');
  const classes = [...operands[1].matchAll(/\[:([a-z]+):\]/g)].map(([, name]) => name);
  if (classes.some((name) => name !== 'upper' && name !== 'lower')) return failure("when translating, the only character classes that may appear in\nstring2 are 'upper' and 'lower'");
  const map = new Map();
  first.forEach((char, at) => map.set(char, second[Math.min(at, second.length - 1)]));
  text = text.replace(/[\s\S]/g, (char) => map.get(char) ?? char);
  return bytesResult(has('s') ? squeezed(text, new Set(second)) : text, { stderr });
};
