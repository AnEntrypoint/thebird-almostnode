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
const LETTERS = { c: 'complement', C: 'complement', d: 'delete', s: 'squeeze', t: 'truncate' };
const LONG = { '--complement': 'complement', '--delete': 'delete', '--squeeze-repeats': 'squeeze', '--truncate-set1': 'truncate' };
const HINT = "Try 'tr --help' for more information.\n";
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
          if (!second) return { error: 'the [c*] repeat construct may not appear in string1' };
          const count = repeat[1] === '' ? 0 : parseInt(repeat[1], repeat[1].startsWith('0') ? 8 : 10);
          if (count === 0) {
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

const literal = (chars) => chars.map((char) => (char === '\\' || char === '-' || char === '[' ? `\\${char}` : char)).join('');

const parseTrArgs = (args) => {
  const flags = { complement: false, delete: false, squeeze: false, truncate: false };
  const operands = [];
  let at = 0;
  for (; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      at++;
      break;
    }
    if (Object.hasOwn(LONG, arg)) flags[LONG[arg]] = true;
    else if (/^-[cCdst]+$/.test(arg)) for (const letter of arg.slice(1)) flags[LETTERS[letter]] = true;
    else if (arg.startsWith('-') && arg.length > 1) return { passThrough: true };
    else operands.push(arg);
  }
  operands.push(...args.slice(at));
  return { flags, operands };
};

const operandError = ({ flags, operands }) => {
  const translating = !flags.delete && !flags.squeeze;
  const most = flags.delete === flags.squeeze ? 2 : (flags.delete ? 1 : 2);
  if (operands.length === 0) return failure('missing operand', HINT);
  if (operands.length === 1 && (translating || (flags.delete && flags.squeeze))) {
    const why = translating ? 'Two strings must be given when translating.' : 'Two strings must be given when both deleting and squeezing repeats.';
    return failure(`missing operand after '${operands[0]}'\n${why}`, HINT);
  }
  if (operands.length > most) {
    const why = flags.delete && !flags.squeeze ? '\nOnly one string may be given when deleting without squeezing repeats.' : '';
    return failure(`extra operand '${operands[most]}'${why}`, HINT);
  }
  return null;
};

export const trFront = (name, execute) => {
  if (name !== 'tr') return execute;
  return async (args, ctx) => {
    const parsed = parseTrArgs(args);
    if (parsed.passThrough) return execute(args, ctx);
    const refused = operandError(parsed);
    if (refused) return refused;
    const { flags, operands } = parsed;
    const sets = [];
    for (const [index, operand] of operands.entries()) {
      const expanded = expand(operand, index === 1);
      if (expanded.error) return failure(expanded.error);
      sets.push(expanded.chars);
    }
    const [first, second] = sets;
    if (second) {
      const fill = second.indexOf(FILL);
      if (fill >= 0) {
        const others = second.length - 2;
        const target = flags.complement ? 256 - new Set(first).size : first.length;
        second.splice(fill, 2, ...Array.from({ length: Math.max(0, target - others) }, () => second[fill + 1]));
      }
      if (!flags.delete) {
        if (second.length === 0 && !flags.truncate) return failure('when not truncating set1, string2 must be non-empty');
        if (flags.truncate && !flags.complement) first.splice(second.length);
      }
    }
    const letters = `${flags.complement ? 'c' : ''}${flags.delete ? 'd' : ''}${flags.squeeze ? 's' : ''}`;
    return execute([...(letters ? [`-${letters}`] : []), ...sets.map(literal)], ctx);
  };
};
