import { encodeText } from './byte-text.js';
import { compileRegex, RegexError } from './shell-regex.js';

export class ScriptError extends Error {}

const CONTROLS = { a: '\x07', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
const BASES = { d: [10, /^\d{1,3}/], o: [8, /^[0-7]{1,3}/], x: [16, /^[0-9a-fA-F]{1,2}/] };
const EXPECTED_SLASH = "expected \\ after `a', `c' or `i'";
const MISSING_FILE = 'missing filename in r/R/w/W commands';
const SANDBOXED = 'e/r/w commands disabled in sandbox mode';

const byteText = (value) => String.fromCharCode(value < 0x80 ? value : 0xdc00 + value);

const escapeAt = (text, at) => {
  const letter = text[at + 1];
  if (Object.hasOwn(CONTROLS, letter)) return { char: CONTROLS[letter], size: 2 };
  if (letter === 'c' && at + 2 < text.length) return { char: String.fromCharCode(text[at + 2].toUpperCase().charCodeAt(0) ^ 64), size: 3 };
  if (!Object.hasOwn(BASES, letter)) return null;
  const [base, digits] = BASES[letter];
  const found = digits.exec(text.slice(at + 2, at + 5))?.[0];
  return found ? { char: byteText(parseInt(found, base) & 0xff), size: 2 + found.length, coded: true } : { char: letter, size: 2 };
};

const bracketEnd = (text, start) => {
  let at = start + 1;
  if (text[at] === '^') at++;
  if (text[at] === ']') at++;
  while (at < text.length && text[at] !== ']') {
    const close = text[at] === '[' && /[:.=]/.test(text[at + 1] ?? '') ? text.indexOf(`${text[at + 1]}]`, at + 2) : -1;
    at = close === -1 ? at + 1 : close + 2;
  }
  return at;
};

const plainText = (text) => {
  let out = '';
  for (let at = 0; at < text.length;) {
    if (text[at] !== '\\') {
      out += text[at++];
      continue;
    }
    const found = escapeAt(text, at);
    out += found ? found.char : text[at + 1] ?? '';
    at += found ? found.size : 2;
  }
  return out;
};

const regexText = (text, posix) => {
  let out = '';
  let inside = -1;
  for (let at = 0; at < text.length;) {
    if (text[at] === '[' && at > inside) inside = bracketEnd(text, at);
    if (text[at] !== '\\' || at + 1 >= text.length) {
      out += text[at++];
      continue;
    }
    const found = escapeAt(text, at);
    if (found && (at > inside || found.coded || Object.hasOwn(CONTROLS, text[at + 1]))) {
      out += found.char;
      at += found.size;
    } else {
      out += at < inside ? '\\' : posix && '+?|'.includes(text[at + 1]) ? (text[at + 1] === '|' ? '\\|' : `[${text[at + 1]}]`) : `\\${text[at + 1]}`;
      at += at < inside ? 1 : 2;
    }
  }
  return out;
};

const replacementParts = (text) => {
  const parts = [];
  let literal = '';
  let highest = 0;
  const push = (part) => {
    if (literal) parts.push({ text: literal });
    literal = '';
    parts.push(part);
  };
  for (let at = 0; at < text.length;) {
    const next = text[at + 1];
    if (text[at] === '&') {
      push({ group: 0 });
      at++;
    } else if (text[at] !== '\\' || next === undefined) literal += text[at++];
    else if (/\d/.test(next)) {
      push({ group: Number(next) });
      highest = Math.max(highest, Number(next));
      at += 2;
    } else if ('ULEul'.includes(next)) {
      push({ mark: next });
      at += 2;
    } else {
      const found = escapeAt(text, at);
      literal += found ? found.char : next;
      at += found ? found.size : 2;
    }
  }
  if (literal) parts.push({ text: literal });
  return { parts, highest };
};

const PLAIN = new Set([...'=dDFgGhHnNpPzx']);

export const parseScript = (sources, { extended, sandbox, posix }) => {
  const commands = [];
  const blocks = [];
  const labels = new Map();
  let silent = false;
  let pending = null;

  for (const [index, source] of sources.entries()) {
    const { text } = source;
    let at = 0;
    const fail = (message, char = encodeText(text.slice(0, at)).length) => {
      throw new ScriptError(`${source.file === undefined ? `-e expression #${source.number}, char ${char}` : `file ${source.file} line ${text.slice(0, at).replace(/\n$/, '').split('\n').length}`}: ${message}`);
    };
    const next = () => (at < text.length ? text[at++] : null);
    const back = (char) => {
      if (char !== null) at--;
    };
    const nonblank = () => {
      let char = next();
      while (char === ' ' || char === '\t') char = next();
      return char;
    };
    const integer = (first) => {
      const digits = /^\d*/.exec(text.slice(at))[0];
      at += digits.length;
      return Number(first + digits);
    };
    const endOfCommand = () => {
      const char = nonblank();
      if (char === '}' || char === '#') back(char);
      else if (char !== null && char !== '\n' && char !== ';') fail('extra characters after command');
    };
    const delimited = (delimiter, regex) => {
      let out = '';
      let inside = -1;
      for (let char = next(); char !== null; char = next()) {
        const here = at - 1;
        if (regex && char === '[' && here > inside) inside = bracketEnd(text, here);
        if (here > inside && char === delimiter) return out;
        if (char === '\n' && (regex || here > inside)) {
          back(char);
          return null;
        }
        if (char === '\\') {
          const following = next();
          if (following === null) return null;
          if (following === 'n' && regex && delimiter !== 'n') out += '\n';
          else if (following === '\n') out += regex ? '\n' : '\\\n';
          else if (following === delimiter && !(!regex && following === '&')) out += here > inside ? following : `\\${following}`.slice(delimiter === '/' ? 1 : 0);
          else out += `\\${following}`;
        } else out += char;
      }
      return null;
    };
    const compiled = (pattern, flags) => {
      if (pattern === '') {
        if (flags.ignoreCase || flags.multiline) fail('no previous regular expression', 0);
        return null;
      }
      try {
        return compileRegex({ patterns: [regexText(pattern, posix && !extended)], syntax: extended ? 'extended' : 'basic', zero: true, strict: true, ...flags });
      } catch (error) {
        if (!(error instanceof RegexError)) throw error;
        return fail(error.message);
      }
    };
    const address = (first) => {
      if (first === '/' || first === '\\') {
        const pattern = delimited(first === '\\' ? next() : first, true);
        if (pattern === null) fail('unterminated address regex');
        const flags = {};
        for (;;) {
          const char = nonblank();
          if (char === 'I') flags.ignoreCase = true;
          else if (char === 'M') flags.multiline = true;
          else {
            back(char);
            return { type: 'regex', regex: compiled(pattern, flags) };
          }
        }
      }
      if (first !== null && /\d/.test(first)) {
        const line = integer(first);
        const char = nonblank();
        if (char !== '~') {
          back(char);
          return { type: 'line', line };
        }
        const digit = nonblank();
        if (digit !== null && /\d/.test(digit)) return { type: 'step', line, step: integer(digit) };
        back(digit);
        return { type: 'step', line, step: 0 };
      }
      if (first === '+' || first === '~') {
        const digit = nonblank();
        if (digit === null || !/\d/.test(digit)) {
          back(digit);
          return { type: first === '+' ? 'more' : 'multiple', count: 0 };
        }
        return { type: first === '+' ? 'more' : 'multiple', count: integer(digit) };
      }
      return first === '$' ? { type: 'last' } : null;
    };
    const label = () => {
      let name = '';
      let char = nonblank();
      while (char !== null && !/[\s;}]/.test(char)) {
        name += char;
        char = next();
      }
      back(char);
      return name;
    };
    const fileName = () => {
      let char = nonblank();
      let name = '';
      while (char !== null && char !== '\n') {
        name += char;
        char = next();
      }
      return name || fail(MISSING_FILE);
    };
    const readText = (command) => {
      let raw = '';
      for (let char = next(); char !== '\n'; char = next()) {
        if (char === null) break;
        raw += char;
        if (char !== '\\') continue;
        const following = next();
        if (following === null) {
          command.text += `${plainText(raw.slice(0, -1))}\n`;
          pending = index + 1 < sources.length ? command : null;
          return;
        }
        raw += following;
      }
      command.text += `${plainText(raw)}\n`;
      pending = null;
    };
    const substitution = (command) => {
      const delimiter = next();
      const pattern = delimiter === null || delimiter === '\n' || delimiter === '\\' ? null : delimited(delimiter, true);
      const replacement = pattern === null ? null : delimited(delimiter, false);
      if (replacement === null) fail("unterminated `s' command");
      const flags = {};
      let number = null;
      const once = (key, name) => (command[key] ? fail(`multiple \`${name}' options to \`s' command`) : (command[key] = true));
      for (let char = nonblank(); char !== null && char !== '\n' && char !== ';'; char = nonblank()) {
        if (char === 'i' || char === 'I') flags.ignoreCase = true;
        else if (char === 'm' || char === 'M') flags.multiline = true;
        else if (char === 'e') {
          if (sandbox) fail(SANDBOXED);
          command.evaluate = true;
        } else if (char === 'p') once('print', 'p');
        else if (char === 'g') once('global', 'g');
        else if (/\d/.test(char)) {
          if (number !== null) fail("multiple number options to `s' command");
          number = integer(char);
          if (number === 0) fail("number option to `s' command may not be zero");
        } else if (char === 'w') {
          if (sandbox) fail(SANDBOXED);
          command.file = fileName();
          break;
        } else if (char === '}' || char === '#') {
          back(char);
          break;
        } else fail("unknown option to `s'");
      }
      const { parts, highest } = replacementParts(replacement);
      Object.assign(command, { regex: compiled(pattern, flags), parts, number: number ?? 1 });
      if (command.regex && highest > command.regex.groups) fail(`invalid reference \\${highest} on \`s' command's RHS`);
    };
    const transliteration = (command) => {
      const delimiter = next();
      const from = delimiter === null ? null : delimited(delimiter, false);
      const to = from === null ? null : delimited(delimiter, false);
      if (to === null) fail("unterminated `y' command");
      const [left, right] = [[...plainText(from)], [...plainText(to)]];
      if (left.length !== right.length) fail("strings for `y' command are different lengths");
      command.map = new Map(left.map((char, position) => [char, right[position]]).reverse());
      endOfCommand();
    };

    if (pending) readText(pending);
    if (index === 0 && /^#n(?:\n|$)/.test(text)) silent = true;
    for (;;) {
      let char = next();
      while (char !== null && /[\s;]/.test(char)) char = next();
      if (char === null) break;
      const command = { from: address(char), to: null, negated: false };
      if (command.from) {
        if (command.from.type === 'more' || command.from.type === 'multiple') fail('invalid usage of +N or ~N as first address');
        char = nonblank();
        if (char === ',') {
          command.to = address(nonblank()) ?? fail("unexpected `,'");
          char = nonblank();
        }
        if (command.from.type === 'line' && command.from.line === 0 && command.to?.type !== 'regex') fail('invalid usage of line address 0');
      }
      if (char === '!') {
        command.negated = true;
        char = nonblank();
        if (char === '!') fail("multiple `!'s");
      }
      if (char === null) fail('missing command');
      command.name = char;
      if (char === '#') {
        if (command.from) fail("comments don't accept any addresses");
        while (char !== null && char !== '\n') char = next();
        continue;
      }
      if (char === 'v') {
        const wanted = label().split('.').map(Number);
        if (wanted[0] > 4 || (wanted[0] === 4 && wanted[1] > 9)) fail('expected newer version of sed');
        continue;
      }
      if (char === ':') {
        if (command.from) fail(": doesn't want any addresses");
        const name = label() || fail('":" lacks a label');
        labels.set(name, commands.length);
        continue;
      }
      if (char === '}') {
        if (!blocks.length) fail("unexpected `}'");
        if (command.from) fail("} doesn't want any addresses");
        commands[blocks.pop()].end = commands.length;
        endOfCommand();
        continue;
      }
      if (char === '{') blocks.push(commands.length);
      else if (PLAIN.has(char)) endOfCommand();
      else if ('aic'.includes(char)) {
        command.text = '';
        const first = nonblank();
        if (first === null || first === '\n') fail(EXPECTED_SLASH);
        if (first === '\\') {
          const lead = /^[ \t]*\n/.exec(text.slice(at));
          if (lead) at += lead[0].length;
          if (at >= text.length && !lead) pending = command;
          else readText(command);
        } else {
          back(first);
          readText(command);
        }
      } else if ('btT'.includes(char)) command.label = label();
      else if ('lLqQ'.includes(char)) {
        if (command.to && 'qQ'.includes(char)) fail('command only uses one address');
        const first = nonblank();
        command.value = first !== null && /\d/.test(first) ? integer(first) : null;
        if (command.value === null) back(first);
        endOfCommand();
      } else if ('rRwW'.includes(char)) {
        if (sandbox) fail(SANDBOXED);
        command.file = fileName();
      } else if (char === 'e') {
        if (sandbox) fail(SANDBOXED);
        const first = nonblank();
        back(first);
        const line = text.indexOf('\n', at);
        command.command = text.slice(at, line === -1 ? text.length : line);
        at = line === -1 ? text.length : line + 1;
      } else if (char === 's') substitution(command);
      else if (char === 'y') transliteration(command);
      else fail(`unknown command: \`${char}'`);
      commands.push(command);
    }
  }
  const last = sources.at(-1);
  const prefix = last.file === undefined ? `-e expression #${last.number}, char 0` : `file ${last.file} line ${last.text.split('\n').length}`;
  if (blocks.length) throw new ScriptError(`${prefix}: unmatched \`{'`);
  for (const command of commands) {
    if (!command.label) continue;
    if (!labels.has(command.label)) throw new ScriptError(`can't find label for jump to \`${command.label}'`);
    command.target = labels.get(command.label);
  }
  return { commands, silent };
};
