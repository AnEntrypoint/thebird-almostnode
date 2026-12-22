import { TarUsage } from './tar-options.js';

const CLASSES = { alpha: 'a-zA-Z', digit: '0-9', alnum: 'a-zA-Z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', cntrl: '\\x00-\\x1f\\x7f', print: '\\x20-\\x7e', graph: '\\x21-\\x7e' };
const escaped = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

const bracket = (text, at, negation) => {
  let end = at + 1;
  if (negation.includes(text[end])) end++;
  if (text[end] === ']') end++;
  while (end < text.length && text[end] !== ']') {
    if (text[end] === '[' && text[end + 1] === ':') {
      const close = text.indexOf(':]', end + 2);
      end = close === -1 ? end + 1 : close + 2;
    } else end++;
  }
  if (end >= text.length) return null;
  let body = text.slice(at + 1, end);
  const negated = negation.includes(body[0]);
  if (negated) body = body.slice(1);
  const source = body.split(/(\[:[a-z]+:\])/).map((part) => (/^\[:[a-z]+:\]$/.test(part) ? CLASSES[part.slice(2, -2)] ?? '' : part.replace(/[\\[\]^]/g, '\\$&'))).join('');
  return { source: `[${negated ? '^' : ''}${source}]`, end };
};

const globSource = (pattern, matchSlash) => {
  const any = matchSlash ? '[^]' : '[^/]';
  let source = '';
  for (let at = 0; at < pattern.length; at++) {
    const char = pattern[at];
    if (char === '*') source += `${any}*`;
    else if (char === '?') source += any;
    else if (char === '\\' && at + 1 < pattern.length) source += escaped(pattern[++at]);
    else {
      const set = char === '[' ? bracket(pattern, at, '!^') : null;
      source += set ? set.source : escaped(char);
      if (set) at = set.end;
    }
  }
  return source;
};

export const patternTest = ({ pattern, anchored, wildcards, matchSlash, ignoreCase, exact = false }) => {
  const body = wildcards ? globSource(pattern, matchSlash) : escaped(pattern);
  return new RegExp(`${anchored ? '^' : '(?:^|/)'}${body}${exact ? '' : '(?:/[^]*)?'}$`, ignoreCase ? 'i' : '');
};

export const regexSource = (text, extended) => {
  let source = '';
  let open = true;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === '\\' && at + 1 < text.length) {
      const next = text[++at];
      const operator = !extended && '(){}|+?'.includes(next);
      if (operator) source += next;
      else if (/[0-9nwWsSbBt]/.test(next)) source += `\\${next}`;
      else if (next === '<') source += '\\b(?=\\w)';
      else if (next === '>') source += '\\b(?<=\\w)';
      else source += escaped(next);
      open = operator && (next === '(' || next === '|');
      continue;
    }
    if (char === '[') {
      const set = bracket(text, at, '^');
      if (!set) return null;
      source += set.source;
      at = set.end;
    } else if (!extended && '(){}|+?'.includes(char)) source += `\\${char}`;
    else if (char === '*' && open) source += '\\*';
    else if (char === '^' && !open && !extended) source += '\\^';
    else if (char === '$' && !extended && at + 1 < text.length && !/^\\[)|]/.test(text.slice(at + 1))) source += '\\$';
    else if (char === '/') source += '\\/';
    else source += char;
    open = char === '^' ? open : extended && (char === '(' || char === '|');
  }
  return source;
};

const replacementParts = (text) => {
  const parts = [];
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === '&') parts.push({ group: 0 });
    else if (char === '\\' && at + 1 < text.length) {
      const next = text[++at];
      if (/\d/.test(next)) parts.push({ group: Number(next) });
      else if ('LUElu'.includes(next)) parts.push({ mark: next });
      else parts.push({ text: next === 'n' ? '\n' : next });
    } else parts.push({ text: char });
  }
  return parts;
};

const filled = (parts, groups) => {
  let text = '';
  let span = null;
  let once = null;
  for (const part of parts) {
    if (part.mark) {
      if (part.mark === 'l' || part.mark === 'u') once = part.mark;
      else span = part.mark === 'E' ? null : part.mark;
      continue;
    }
    let piece = part.text ?? groups[part.group] ?? '';
    if (span) piece = span === 'U' ? piece.toUpperCase() : piece.toLowerCase();
    if (once && piece) {
      piece = (once === 'u' ? piece[0].toUpperCase() : piece[0].toLowerCase()) + piece.slice(1);
      once = null;
    }
    text += piece;
  }
  return text;
};

const INVALID = () => new TarUsage('Invalid transform expression', 2);

const parseTransform = (expression) => {
  const rules = [];
  let scopes = { r: true, s: true, h: true };
  let at = 0;
  const scoped = (given, flags) => [...flags].reduce((all, flag) => ('rsh'.includes(flag.toLowerCase()) ? { ...all, [flag.toLowerCase()]: flag === flag.toLowerCase() } : all), given);
  const section = (delimiter) => {
    let text = '';
    while (at < expression.length && expression[at] !== delimiter) {
      if (expression[at] === '\\' && expression[at + 1] === delimiter) at++;
      else if (expression[at] === '\\') text += expression[at++];
      text += expression[at++] ?? '';
    }
    if (at >= expression.length) throw INVALID();
    at++;
    return text;
  };
  while (at < expression.length) {
    if (expression[at] === ';' || expression[at] === ' ') {
      at++;
      continue;
    }
    const defaults = /^flags=([rRsShH]+)/.exec(expression.slice(at));
    if (defaults) {
      const none = /[rsh]/.test(defaults[1]) ? { r: false, s: false, h: false } : { r: true, s: true, h: true };
      scopes = scoped(none, defaults[1]);
      at += defaults[0].length;
      continue;
    }
    if (expression[at] !== 's' || at + 1 >= expression.length) throw INVALID();
    const delimiter = expression[at + 1];
    at += 2;
    const from = section(delimiter);
    const to = section(delimiter);
    const flags = /^[gixrRsShH\d]*/.exec(expression.slice(at))[0];
    at += flags.length;
    if (at < expression.length && expression[at] !== ';' && expression[at] !== ' ') throw INVALID();
    const source = regexSource(from, flags.includes('x'));
    if (source === null) throw INVALID();
    let regex;
    try {
      regex = new RegExp(source, flags.includes('i') ? 'gi' : 'g');
    } catch {
      throw INVALID();
    }
    rules.push({ regex, parts: replacementParts(to), first: Number(/\d+/.exec(flags)?.[0] ?? 1), every: flags.includes('g'), scopes: scoped(scopes, flags) });
  }
  return rules;
};

export const transformer = (expressions) => {
  const rules = expressions.flatMap(parseTransform);
  return (name, scope) => rules.reduce((text, rule) => {
    if (!rule.scopes[scope]) return text;
    let seen = 0;
    return text.replace(rule.regex, (...found) => {
      seen++;
      const groups = found.slice(0, found.findIndex((value) => typeof value === 'number'));
      return seen === rule.first || (rule.every && seen > rule.first) ? filled(rule.parts, groups) : found[0];
    });
  }, name);
};

export const shownName = (name) => name.replace(/[\x00-\x1f\x7f\\]/g, (char) => ({ '\n': '\\n', '\t': '\\t', '\r': '\\r', '\\': '\\\\', '\b': '\\b', '\f': '\\f', '\v': '\\v', '\x07': '\\a' })[char] ?? `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`);

export const memberName = (path) => {
  const parts = path.split('/');
  const last = parts.lastIndexOf('..');
  let rest = last === -1 ? path : parts.slice(last + 1).join('/');
  rest = rest.replace(/^\/+/, '');
  return { name: rest || '.', removed: path.slice(0, path.length - rest.length) };
};
