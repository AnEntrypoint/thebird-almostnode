import { awkString } from './awk-parse.js';
import { compileRegex, RegexError } from './shell-regex.js';

const OPERATORS = new Set('.[]()*+?{}|^$\\');
const GNU = { y: 'b', B: 'B', '<': '<', '>': '>', w: 'w', W: 'W', s: 's', S: 'S', '`': '`', "'": "'" };
const REASONS = [[/Unmatched \( /, "missing ')'"], [/Unmatched \[/, 'bad class -- [], [^] or ['], [/class name|range end|collation/, 'syntax error ^* or ^+'], [/Trailing backslash/, 'missing operand']];

const bracket = (text, start) => {
  const opening = /^\[\^?\]?/.exec(text.slice(start))[0];
  let out = opening;
  let at = start + opening.length;
  while (at < text.length && text[at] !== ']') {
    const named = /^\[([:.=])[^\]]*\1\]/.exec(text.slice(at));
    if (named) {
      out += named[0];
      at += named[0].length;
    } else if (text[at] === '\\' && at + 1 < text.length) {
      const [whole] = /^\\(?:[0-7]{1,3}|x[0-9a-fA-F]{1,2}|[^])/.exec(text.slice(at));
      const decoded = awkString(whole);
      out += `[.${decoded.length > 1 && decoded.startsWith('\\') ? decoded.slice(1) : decoded}.]`;
      at += whole.length;
    } else {
      const char = String.fromCodePoint(text.codePointAt(at));
      out += char === '[' ? '[.[.]' : char;
      at += char.length;
    }
  }
  return { out: `${out}]`, next: at + 1, closed: at < text.length };
};

const translated = (text) => {
  let out = '';
  let at = 0;
  while (at < text.length) {
    if (text[at] === '[') {
      const set = bracket(text, at);
      if (!set.closed) throw new RegexError('Unmatched [');
      out += set.out;
      at = set.next;
    } else if (text[at] === '\\') {
      const [whole] = /^\\(?:[0-7]{1,3}|x[0-9a-fA-F]{1,2}|[^]?)/.exec(text.slice(at));
      const next = whole[1];
      if (next === undefined) out += '\\\\';
      else if (Object.hasOwn(GNU, next)) out += `\\${GNU[next]}`;
      else if (OPERATORS.has(next)) out += whole;
      else {
        const decoded = awkString(whole);
        const char = decoded.length > 1 && decoded.startsWith('\\') ? decoded.slice(1) : decoded;
        out += OPERATORS.has(char) ? `\\${char}` : char;
      }
      at += whole.length;
    } else {
      const next = /^[^[\\]+/.exec(text.slice(at))[0];
      out += next;
      at += next.length;
    }
  }
  return out;
};

export class AwkRegexError extends Error {}

export const awkRegex = (text, ignoreCase = false) => {
  try {
    return compileRegex({ patterns: [translated(text)], syntax: 'extended', zero: true, ignoreCase });
  } catch (error) {
    if (!(error instanceof RegexError)) throw error;
    throw new AwkRegexError(`regular expression compile failed (${REASONS.find(([pattern]) => pattern.test(error.message))?.[1] ?? error.message})\n${text}`);
  }
};
