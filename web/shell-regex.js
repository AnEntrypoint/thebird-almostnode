const WORD_CHARS = '\\p{Alphabetic}\\p{Nd}_';
const WORD = `[${WORD_CHARS}]`;
const SPACE = '\\t-\\r \\u1680\\u2000-\\u2006\\u2008-\\u200a\\u2028\\u2029\\u205f\\u3000';
const CLASSES = {
  alpha: '\\p{Alphabetic}',
  digit: '0-9',
  alnum: '\\p{Alphabetic}\\p{Nd}',
  upper: '\\p{Lu}',
  lower: '\\p{Ll}',
  space: SPACE,
  blank: '\\t ',
  punct: '\\p{P}\\p{S}',
  xdigit: '0-9A-Fa-f',
  cntrl: '\\p{Cc}',
  print: ' -~\\u00a0-\\ud7ff\\ue000-\\u{10ffff}',
  graph: '!-~\\u00a1-\\ud7ff\\ue000-\\u{10ffff}',
};
const START = `(?<!${WORD})(?=${WORD})`;
const END = `(?<=${WORD})(?!${WORD})`;
const EDGE = `(?:${START}|${END})`;
const INNER = `(?:(?<=${WORD})(?=${WORD})|(?<!${WORD})(?!${WORD}))`;
const ESCAPES = { w: WORD, W: `[^${WORD_CHARS}]`, s: `[${SPACE}]`, S: `[^${SPACE}]`, '<': START, '>': END, b: EDGE, B: INNER, '`': '^', "'": '$' };
const ANCHORS = new Set(['<', '>', 'b', 'B', '`', "'"]);
const LIMIT = 32767;
const UNMATCHED_BRACKET = 'Unmatched [, [^, [:, [., or [=';
const BAD_INTERVAL = 'Invalid content of \\{\\}';
const ANY = '[^\\ud800-\\udfff]';
const ANY_IN_LINE = '[^\\n\\ud800-\\udfff]';

export const literalRegex = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

export class RegexError extends Error {}

const inClass = (char) => (/[^\p{Alphabetic}\p{Nd}_ ]/u.test(char) ? `\\u{${char.codePointAt(0).toString(16)}}` : char);

const bracketAt = (chars, start) => {
  let at = start + 1;
  if (at >= chars.length) throw new RegexError('Invalid regular expression');
  const negated = chars[at] === '^';
  if (negated) at++;
  const opening = at;
  let source = '';
  const element = () => {
    if (at >= chars.length) throw new RegexError(UNMATCHED_BRACKET);
    if (chars[at] !== '[' || !['.', '=', ':'].includes(chars[at + 1])) return { char: chars[at++] };
    const kind = chars[at + 1];
    let close = at + 2;
    while (close < chars.length && !(chars[close] === kind && chars[close + 1] === ']')) close++;
    if (close >= chars.length) throw new RegexError(UNMATCHED_BRACKET);
    const name = chars.slice(at + 2, close);
    at = close + 2;
    if (kind === ':') {
      if (!Object.hasOwn(CLASSES, name.join(''))) throw new RegexError('Invalid character class name');
      return { set: CLASSES[name.join('')] };
    }
    if (name.length !== 1) throw new RegexError('Invalid collation character');
    return { char: name[0] };
  };
  while (chars[at] !== ']' || at === opening) {
    const hyphen = chars[at] === '-' && at !== opening;
    const low = element();
    if (hyphen && chars[at] !== ']' && chars[at] !== '-') throw new RegexError(at >= chars.length ? UNMATCHED_BRACKET : 'Invalid range end');
    if (chars[at] !== '-' || chars[at + 1] === ']' || at + 1 >= chars.length) {
      source += low.set ?? inClass(low.char);
      continue;
    }
    at++;
    const high = element();
    if (low.set || high.set || low.char.codePointAt(0) > high.char.codePointAt(0)) throw new RegexError('Invalid range end');
    source += `${inClass(low.char)}-${inClass(high.char)}`;
  }
  if (!negated && at - opening > 2 && chars[opening] === ':' && chars[at - 1] === ':') throw new RegexError('character class syntax is [[:space:]], not [:space:]');
  return { source: `[${negated ? '^' : ''}${source}${negated ? '\\ud800-\\udfff' : ''}]`, next: at + 1 };
};

const intervalAt = (chars, start, extended) => {
  let at = start;
  const number = () => {
    let digits = '';
    while (/^\d$/.test(chars[at] ?? '')) digits += chars[at++];
    return digits;
  };
  const closes = () => (extended ? chars[at] === '}' : chars[at] === '\\' && chars[at + 1] === '}');
  const broken = () => {
    if (extended) return null;
    throw new RegexError(at >= chars.length ? 'Unmatched \\{' : BAD_INTERVAL);
  };
  const first = number();
  if (chars[at] !== ',' && !closes()) return broken();
  if (first === '' && chars[at] !== ',') throw new RegexError(BAD_INTERVAL);
  const low = Number(first || 0);
  let high = low;
  if (chars[at] === ',') {
    at++;
    const second = number();
    if (!closes()) {
      if (chars[at] === ',') throw new RegexError(BAD_INTERVAL);
      return broken();
    }
    high = second === '' ? Infinity : Number(second);
  }
  if (low > high) throw new RegexError(BAD_INTERVAL);
  if (low > LIMIT || (high !== Infinity && high > LIMIT)) throw new RegexError('Regular expression too big');
  return { source: `{${low}${high === Infinity ? ',' : high === low ? '' : `,${high}`}}`, next: at + (extended ? 1 : 2) };
};

export const posixRegex = (pattern, { extended = false, groups = 0, zero = false, strict = false, multiline = false, warn = () => {} } = {}) => {
  const [lineStart, lineEnd] = multiline ? ['(?<![^\\n])', '(?![^\\n])'] : ['^', '$'];
  let ambiguous = false;
  const chars = [...pattern];
  const open = [];
  const finished = new Set();
  let count = 0;
  let source = '';
  let atom = null;
  let quantified = false;
  let at = 0;
  let begins = true;
  const add = (text) => {
    atom = source.length;
    quantified = false;
    source += text;
  };
  const fresh = () => {
    atom = null;
    quantified = false;
  };
  const repeat = (text) => {
    if (source[atom] === '(' && source[atom + 1] !== '?') ambiguous = true;
    if (quantified) source = `${source.slice(0, atom)}(?:${source.slice(atom)})`;
    source += text;
    quantified = true;
  };
  while (at < chars.length) {
    const char = chars[at];
    const escaped = char === '\\';
    if (escaped && at + 1 >= chars.length) throw new RegexError('Trailing backslash');
    const next = chars[at + 1];
    const operator = extended ? (!escaped && '(){|+?'.includes(char) ? char : null) : escaped && '(){|+?'.includes(next) ? next : null;
    const width = operator && !extended ? 2 : 1;
    const starting = begins;
    begins = false;
    if (operator === '(') {
      count++;
      open.push({ at: source.length, number: count });
      source += '(';
      fresh();
      begins = true;
      at += width;
    } else if (operator === ')' && open.length > 0) {
      const group = open.pop();
      source += ')';
      atom = group.at;
      quantified = false;
      finished.add(group.number);
      at += width;
    } else if (operator === ')') {
      if (!extended || strict) throw new RegexError('Unmatched ) or \\)');
      add('\\)');
      at += width;
    } else if (operator === '|') {
      ambiguous = true;
      source += '|';
      fresh();
      begins = true;
      at += width;
    } else if (operator === '{') {
      if (strict && ((atom === null && !(extended && !/^\d/.test(chars[at + 1] ?? ''))) || (quantified && !extended))) throw new RegexError('Invalid preceding regular expression');
      const interval = starting && !extended ? null : intervalAt(chars, at + width, extended);
      if (interval === null) {
        add('\\{');
        at += width;
      } else {
        if (atom !== null) repeat(interval.source);
        else {
          warn('{...} at start of expression');
          begins = starting;
        }
        at = interval.next;
      }
    } else if (operator || char === '*') {
      const sign = operator ?? '*';
      if (strict && (extended ? atom === null : quantified && sign === '*')) throw new RegexError('Invalid preceding regular expression');
      if (atom !== null) repeat(sign);
      else if (!extended) add(`\\${sign}`);
      else {
        warn(`${sign} at start of expression`);
        if (chars[at - 1] === '^' && source.endsWith('^')) source = `${source.slice(0, -1)}(?:^)${sign}`;
        begins = starting;
      }
      at += width;
    } else if (escaped) {
      if (/[1-9]/.test(next)) {
        if (!finished.has(Number(next))) throw new RegexError('Invalid back reference');
        add(`(?:\\${Number(next) + groups})`);
      } else if (Object.hasOwn(ESCAPES, next)) {
        add(ESCAPES[next]);
        if (ANCHORS.has(next)) fresh();
      } else add(literalRegex(next));
      at += 2;
    } else if (char === '[') {
      const set = bracketAt(chars, at);
      add(set.source);
      at = set.next;
    } else if (char === '^') {
      if (extended || starting) {
        source += lineStart;
        fresh();
        begins = extended;
        if (!extended && chars[at + 1] === '*') {
          add('\\*');
          at++;
        }
      } else add('\\^');
      at++;
    } else if (char === '$') {
      if (extended || at + 1 >= chars.length || (next === '\\' && (chars[at + 2] === ')' || chars[at + 2] === '|'))) {
        source += lineEnd;
        fresh();
      } else add('\\$');
      at++;
    } else {
      add(char === '.' ? (zero ? ANY : ANY_IN_LINE) : literalRegex(char));
      at++;
    }
  }
  if (open.length > 0) throw new RegexError('Unmatched ( or \\(');
  return { source, groups: count, ambiguous };
};

const PERL_WORD = '0-9A-Za-z_';
const PERL_CLASSES = { alpha: 'A-Za-z', digit: '0-9', alnum: '0-9A-Za-z', upper: 'A-Z', lower: 'a-z', space: '\\t-\\r ', blank: '\\t ', punct: '!-\\/:-@\\[-`\\{-~', xdigit: '0-9A-Fa-f', cntrl: '\\0-\\u{1f}\\u{7f}', print: ' -~', graph: '!-~', ascii: '\\0-\\u{7f}', word: PERL_WORD };
const PERL_SETS = { w: PERL_WORD, d: '0-9', s: '\\t-\\r ', h: '\\t \\u00a0\\u1680\\u2000-\\u200a\\u202f\\u205f\\u3000', v: '\\n-\\r\\u0085\\u2028\\u2029' };
const PERL_CHARS = { a: '\\u{7}', e: '\\u{1b}', f: '\\f', n: '\\n', r: '\\r', t: '\\t' };
const PERL_PARTS = { A: '^', z: '$', Z: '$', G: '', R: '(?:\\r\\n|[\\n-\\r\\u0085\\u2028\\u2029])', N: '[^\\n]', X: '(?:\\r\\n|\\P{M}\\p{M}*|\\p{M}+)', b: `(?:(?<![${PERL_WORD}])(?=[${PERL_WORD}])|(?<=[${PERL_WORD}])(?![${PERL_WORD}]))`, B: `(?:(?<=[${PERL_WORD}])(?=[${PERL_WORD}])|(?<![${PERL_WORD}])(?![${PERL_WORD}]))` };
const codeText = (hex) => {
  const code = Number.parseInt(hex || '0', 16);
  if (code > 0x10ffff) throw new RegexError('character code point value in \\x{} or \\o{} is too large');
  return `\\u{${code.toString(16)}}`;
};

const perlEscape = (rest, inside) => {
  const next = rest[0];
  if (next === undefined) throw new RegexError('\\ at end of pattern');
  const hex = /^x(?:\{([0-9a-fA-F]*)\}|([0-9a-fA-F]{0,2}))/.exec(rest);
  if (hex) return { source: codeText(hex[1] ?? hex[2]), size: hex[0].length };
  const octal = /^(?:o\{([0-7]+)\}|(0[0-7]{0,2}))/.exec(rest);
  if (octal) return { source: codeText(Number.parseInt(octal[1] ?? octal[2], 8).toString(16)), size: octal[0].length };
  if (next === 'c' && rest[1]) return { source: codeText((rest[1].toUpperCase().charCodeAt(0) ^ 64).toString(16)), size: 2 };
  const property = /^[pP](?:\{(\^?)([^}]*)\}|([A-Z]))/.exec(rest);
  if (property) {
    const flipped = (next === 'P') !== (property[1] === '^');
    const name = (property[2] ?? property[3]).replace(/&$|^Any$/, (found) => (found === '&' ? 'C' : 'Any'));
    return { source: `\\${flipped ? 'P' : 'p'}{${name === 'LC' || !/^[A-Z][a-z]{3,}$/.test(name) || name === 'Any' ? name : `Script=${name}`}}`, size: property[0].length, set: true };
  }
  if (Object.hasOwn(PERL_CHARS, next)) return { source: PERL_CHARS[next], size: 1 };
  if (inside && next === 'b') return { source: '\\u{8}', size: 1 };
  if (Object.hasOwn(PERL_SETS, next)) return { source: inside ? PERL_SETS[next] : `[${PERL_SETS[next]}]`, size: 1, set: true };
  const opposite = next.toLowerCase();
  if (next !== opposite && Object.hasOwn(PERL_SETS, opposite)) return { source: `[^${PERL_SETS[opposite]}]`, size: 1, set: true };
  if (!inside && Object.hasOwn(PERL_PARTS, next)) return { source: PERL_PARTS[next], size: 1 };
  if (/[a-zA-Z0-9]/.test(next)) throw new RegexError('unrecognized character follows \\');
  const char = String.fromCodePoint(rest.codePointAt(0));
  return { source: inside ? inClass(char) : literalRegex(char), size: char.length };
};

const perlBracket = (text, start) => {
  let at = start + 1;
  const negated = text[at] === '^';
  if (negated) at++;
  const opening = at;
  let source = '';
  const element = () => {
    const named = /^\[:(\^?)([a-z]*):\]/.exec(text.slice(at));
    if (named) {
      at += named[0].length;
      const set = PERL_CLASSES[named[2]];
      if (!set) throw new RegexError('unknown POSIX class name');
      return { source: named[1] ? `[^${set}]` : set, set: true };
    }
    if (text[at] === '\\') {
      const found = perlEscape(text.slice(at + 1), true);
      at += found.size + 1;
      return found;
    }
    const char = String.fromCodePoint(text.codePointAt(at));
    at += char.length;
    return { source: inClass(char) };
  };
  while (text[at] !== ']' || at === opening) {
    if (at >= text.length) throw new RegexError('missing terminating ] for character class');
    const low = element();
    if (low.set || text[at] !== '-' || text[at + 1] === ']' || at + 1 >= text.length) {
      source += low.source;
      continue;
    }
    at++;
    const high = element();
    source += high.set ? `${low.source}\\u{2d}${high.source}` : `${low.source}-${high.source}`;
  }
  return { source: `[${negated ? '^' : ''}${source}]`, next: at + 1 };
};

export const perlRegex = (pattern) => {
  const numbers = [0];
  const pieces = [];
  const open = [];
  let count = 0;
  let flags = '';
  let kept = -1;
  let at = 0;
  const spaced = () => (open.at(-1)?.flags ?? flags).includes('x');
  const capture = () => {
    count++;
    numbers.push(count);
  };
  while (at < pattern.length) {
    const rest = pattern.slice(at);
    const char = String.fromCodePoint(pattern.codePointAt(at));
    if (char === '\\') {
      const quoted = /^\\Q([^]*?)(?:\\E|$)/.exec(rest);
      const back = /^\\(?:([1-9]\d*)|g\{?(-?\d+)\}?)/.exec(rest);
      const named = /^\\(?:k[<{']|g\{)([A-Za-z_]\w*)[>}']/.exec(rest);
      if (quoted) {
        pieces.push(literalRegex(quoted[1]));
        at += quoted[0].length;
      } else if (rest.startsWith('\\E')) at += 2;
      else if (rest.startsWith('\\K')) {
        kept = pieces.length;
        at += 2;
      } else if (back) {
        const given = Number(back[1] ?? back[2]);
        pieces.push({ back: given < 0 ? numbers.length + given : given });
        at += back[0].length;
      } else if (named) {
        pieces.push(`\\k<${named[1]}>`);
        at += named[0].length;
      } else {
        const found = perlEscape(rest.slice(1), false);
        pieces.push(found.source);
        at += found.size + 1;
      }
      continue;
    }
    if (char === '[') {
      const set = perlBracket(pattern, at);
      pieces.push(set.source);
      at = set.next;
      continue;
    }
    if (spaced() && /\s/.test(char)) {
      at++;
      continue;
    }
    if (spaced() && char === '#') {
      const line = rest.indexOf('\n');
      at = line === -1 ? pattern.length : at + line + 1;
      continue;
    }
    if (char === '(') {
      const comment = /^\(\?#[^)]*\)/.exec(rest);
      const setting = /^\(\?([imsxUJn]*)(?:-([imsxUJn]*))?([):])/.exec(rest);
      const named = /^\(\?P?<([A-Za-z_]\w*)>|^\(\?'([A-Za-z_]\w*)'/.exec(rest);
      const recalled = /^\(\?P=([A-Za-z_]\w*)\)/.exec(rest);
      const inherited = open.at(-1)?.flags ?? flags;
      if (comment) at += comment[0].length;
      else if (recalled) {
        pieces.push(`\\k<${recalled[1]}>`);
        at += recalled[0].length;
      } else if (setting) {
        const now = [...new Set(inherited + setting[1])].filter((flag) => !(setting[2] ?? '').includes(flag)).join('');
        const on = setting[1].replace(/[^ims]/g, '');
        const off = (setting[2] ?? '').replace(/[^ims]/g, '');
        at += setting[0].length;
        if (setting[3] === ')') {
          if (open.length === 0 && pieces.length === 0) flags = now;
          else if (on || off) {
            pieces.push(`(?${on}${off ? `-${off}` : ''}:`);
            const holder = open.at(-1);
            if (holder) Object.assign(holder, { flags: now, close: `)${holder.close}` });
            else open.push({ flags: now, close: ')', implied: true });
          } else if (open.length) open.at(-1).flags = now;
          else flags = now;
        } else {
          pieces.push(on || off ? `(?${on}${off ? `-${off}` : ''}:` : '(?:');
          open.push({ flags: now, close: ')' });
        }
      } else if (rest.startsWith('(?>')) {
        count++;
        pieces.push('(?=(');
        open.push({ flags: inherited, close: `))\\${count}` });
        at += 3;
      } else if (rest.startsWith('(?|')) {
        pieces.push('(?:');
        open.push({ flags: inherited, close: ')' });
        at += 3;
      } else if (named) {
        capture();
        pieces.push(`(?<${named[1] ?? named[2]}>`);
        open.push({ flags: inherited, close: ')' });
        at += named[0].length;
      } else if (/^\(\?P?</.test(rest) && !/^\(\?<[=!]/.test(rest)) throw new RegexError('syntax error in subpattern name (missing terminator?)');
      else {
        const look = /^\(\?<?[=!]/.exec(rest);
        if (!look && rest[1] === '?') throw new RegexError('unrecognized character after (? or (?-');
        if (!look) capture();
        pieces.push(look ? look[0] : '(');
        open.push({ flags: inherited, close: ')' });
        at += look ? look[0].length : 1;
      }
      continue;
    }
    if (char === ')') {
      while (open.at(-1)?.implied) pieces.push(open.pop().close);
      if (!open.length) throw new RegexError('unmatched closing parenthesis');
      pieces.push(open.pop().close);
      at++;
      continue;
    }
    const quantifier = /^(?:[*+?]|\{\d+(?:,\d*)?\})([?+]?)/.exec(rest);
    if (quantifier) {
      if (!pieces.length || /^\((?!\?[=!<])|^\|$/.test(pieces.at(-1))) throw new RegexError('quantifier does not follow a repeatable item');
      pieces.push(quantifier[1] === '+' ? quantifier[0].slice(0, -1) : quantifier[0]);
      at += quantifier[0].length;
      continue;
    }
    pieces.push(char === '.' ? ((open.at(-1)?.flags ?? flags).includes('s') ? ANY : ANY_IN_LINE) : '^$|'.includes(char) ? char : literalRegex(char));
    at += char.length;
  }
  while (open.at(-1)?.implied) pieces.push(open.pop().close);
  if (open.length) throw new RegexError('missing closing parenthesis');
  const parts = pieces.map((piece) => {
    if (piece.back === undefined) return piece;
    if (!(piece.back in numbers) || piece.back < 1) throw new RegexError('reference to non-existent subpattern');
    return `(?:\\${numbers[piece.back]})`;
  });
  const source = kept === -1 ? parts.join('') : `(?<=${parts.slice(0, kept).join('')})(?:${parts.slice(kept).join('')})`;
  return { source, groups: count, flags: flags.replace(/[^im]/g, '') };
};

const PERL_FAILURES = [
  [/Range out of order/i, 'range out of order in character class'],
  [/Nothing to repeat/i, 'quantifier does not follow a repeatable item'],
  [/property name/i, 'unknown property after \\P or \\p'],
  [/named reference|named capture referenced/i, 'reference to non-existent subpattern'],
  [/numbers out of order/i, 'numbers out of order in {} quantifier'],
  [/Duplicate capture group name/i, 'two named subpatterns have the same name (PCRE2_DUPNAMES not set)'],
];

const built = (source, flags, perl) => {
  try {
    return new RegExp(source, flags);
  } catch (error) {
    throw new RegexError((perl ? PERL_FAILURES.find(([pattern]) => pattern.test(error.message))?.[1] : null) ?? 'Regular expression too big');
  }
};

export const compileRegex = ({ patterns, syntax = 'basic', ignoreCase = false, word = false, line = false, zero = false, strict = false, multiline = false, warn }) => {
  if (patterns.length === 0) return { literals: [], test: () => false, find: () => null };
  let flags = `${syntax === 'perl' ? 'u' : 'v'}${ignoreCase ? 'i' : ''}`;
  let groups = 0;
  let ambiguous = syntax !== 'perl' && patterns.length > 1;
  const sources = patterns.map((pattern) => {
    if (syntax === 'fixed') return literalRegex(pattern);
    const parsed = syntax === 'perl' ? perlRegex(pattern) : posixRegex(pattern, { extended: syntax === 'extended', groups, zero, strict, multiline, warn });
    if (parsed.ambiguous) ambiguous = true;
    groups += parsed.groups;
    for (const flag of parsed.flags ?? '') if (!flags.includes(flag)) flags += flag;
    return parsed.source;
  });
  const joined = sources.length === 1 ? sources[0] : sources.map((source) => `(?:${source})`).join('|');
  const edge = syntax === 'perl' ? `[${PERL_WORD}]` : WORD;
  const source = line ? `^(?:${joined})$` : word ? `(?<!${edge})(?:${joined})(?!${edge})` : joined;
  const regex = built(source, `${flags}g`, syntax === 'perl');
  const longer = new Map();
  const longerThan = (rest) => {
    if (!longer.has(rest)) longer.set(rest, built(`(?:${source})(?![^]{${rest}})`, `${flags}y`, false));
    return longer.get(rest);
  };
  const plain = !ignoreCase && patterns.every((pattern) => syntax === 'fixed' || !/[\\^$.*+?()[\]{}|]/.test(pattern));
  const exec = (text, from) => {
    regex.lastIndex = from;
    const found = regex.exec(text);
    if (!found) return null;
    let best = found;
    let end = found.index + found[0].length;
    while (ambiguous && end < text.length) {
      const rest = [...text.slice(end)].length;
      if (rest > LIMIT) break;
      const more = longerThan(rest);
      more.lastIndex = found.index;
      const better = more.exec(text);
      if (!better) break;
      best = better;
      end = found.index + better[0].length;
    }
    return { index: found.index, end, groups: best };
  };
  return {
    groups,
    exec,
    literals: plain ? patterns : null,
    test: (text) => {
      regex.lastIndex = 0;
      return regex.test(text);
    },
    find: (text, from = 0) => {
      const found = exec(text, from);
      return found && { start: found.index, end: found.end };
    },
  };
};
