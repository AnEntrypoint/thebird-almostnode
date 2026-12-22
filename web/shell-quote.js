const PLAIN = /^[\w./:=@%+,-]+$/;
const RESERVED = new Set(['time', 'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', 'function', 'select', 'coproc']);

export const shellQuote = (arg) => {
  const text = String(arg);
  return text !== '' && PLAIN.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`;
};

export const commandLineOf = ([name, ...args]) => [RESERVED.has(name) || name.includes('=') ? `'${name.replaceAll("'", "'\\''")}'` : shellQuote(name), ...args.map(shellQuote)].join(' ');

const NAMED = { '\x07': 'a', '\b': 'b', '\f': 'f', '\n': 'n', '\r': 'r', '\t': 't', '\v': 'v' };
const UNPRINTABLE = /[\p{Cc}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]/u;
const SHELL_SPECIAL = /[!"$&()*;<=>[^`|?\\]/;
const SHELL_NEEDS = /[ !"$&'()*;<=>[^`|?\\\n\r\t]|^[#~]|^[{}]$|^$/;

export const QUOTING_STYLES = ['literal', 'shell', 'shell-always', 'shell-escape', 'shell-escape-always', 'c', 'c-maybe', 'escape', 'locale', 'clocale'];

const bytesOf = (char) => (/^[\udc80-\udcff]$/.test(char) ? [char.charCodeAt(0) - 0xdc00] : [...new TextEncoder().encode(char)]);

const escaped = (char) => (char in NAMED ? `\\${NAMED[char]}` : bytesOf(char).map((byte) => `\\${byte.toString(8).padStart(3, '0')}`).join(''));

const cQuoted = (text, special) => Array.from(text, (char) => (UNPRINTABLE.test(char) ? escaped(char) : char === '\\' || special.includes(char) ? `\\${char}` : char)).join('');

const shellQuoted = (text, escapes) => {
  const odd = escapes && UNPRINTABLE.test(text);
  if (text.includes("'") && !SHELL_SPECIAL.test(text) && !UNPRINTABLE.test(text)) return `"${text}"`;
  let out = "'";
  let inside = false;
  for (const char of text) {
    if (odd && UNPRINTABLE.test(char)) {
      out += inside ? escaped(char) : `'$'${escaped(char)}`;
      inside = true;
      continue;
    }
    if (inside) out += "''";
    inside = false;
    out += char === "'" ? "'\\''" : char;
  }
  return `${out}'`;
};

export const quoteWith = (style, text, also = '') => {
  const escapes = style.startsWith('shell-escape');
  switch (style) {
    case 'shell':
    case 'shell-escape':
      return SHELL_NEEDS.test(text) || (escapes && UNPRINTABLE.test(text)) || (also && text.includes(also)) ? shellQuoted(text, escapes) : text;
    case 'shell-always':
    case 'shell-escape-always':
      return shellQuoted(text, escapes);
    case 'c':
      return `"${cQuoted(text, '"')}"`;
    case 'c-maybe':
      return UNPRINTABLE.test(text) || text.includes('"') ? `"${cQuoted(text, '"')}"` : text;
    case 'escape':
      return cQuoted(text, ` ${also}`);
    case 'locale':
    case 'clocale':
      return `'${cQuoted(text, '')}'`;
    default:
      return text;
  }
};

export const masked = (text) => Array.from(text, (char) => (UNPRINTABLE.test(char) ? '?' : char)).join('');
