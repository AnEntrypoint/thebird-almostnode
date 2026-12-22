import { CurlError } from './curl-args.js';

const bad = (reason, url, at) => {
  throw new CurlError(3, `${reason} in URL position ${at + 1}:\n${url}\n${' '.repeat(at)}^`);
};

const numbers = (from, to, step) => {
  const width = from.length > 1 && from.startsWith('0') ? from.length : 0;
  const made = [];
  for (let value = Number(from); value <= Number(to); value += step) made.push(String(value).padStart(width, '0'));
  return made;
};

const letters = (from, to, step) => {
  const made = [];
  for (let code = from.charCodeAt(0); code <= to.charCodeAt(0); code += step) made.push(String.fromCharCode(code));
  return made;
};

const rangeOf = (url, at) => {
  const found = /^\[(?:(\d+)-(\d+)|([a-zA-Z])-([a-zA-Z]))(?::(\d+))?\]/.exec(url.slice(at));
  if (!found) {
    if (/^\[[0-9a-fA-F:.%]*\]/.test(url.slice(at))) return null;
    bad('bad range specification', url, at + 1);
  }
  const [text, low, high, first, last, step = '1'] = found;
  const size = Number(step);
  const backward = low === undefined ? first > last : Number(low) > Number(high);
  if (backward || size === 0) bad('bad range', url, at + text.length);
  return { size: text.length, choices: low === undefined ? letters(first, last, size) : numbers(low, high, size) };
};

const setOf = (url, at) => {
  const end = url.indexOf('}', at);
  if (end === -1) bad('unmatched brace', url, at);
  return { size: end + 1 - at, choices: url.slice(at + 1, end).split(',') };
};

export const expandUrl = (url) => {
  const pieces = [];
  let text = '';
  for (let at = 0; at < url.length; at++) {
    if (url[at] === '\\' && /[{}[\]]/.test(url[at + 1] ?? '')) {
      text += url[++at];
      continue;
    }
    const found = url[at] === '{' ? setOf(url, at) : url[at] === '[' ? rangeOf(url, at) : null;
    if (!found) {
      text += url[at];
      continue;
    }
    pieces.push(text, found.choices);
    text = '';
    at += found.size - 1;
  }
  let made = [{ url: '', picks: [] }];
  for (const piece of [...pieces, text]) {
    made = made.flatMap(({ url: before, picks }) => (typeof piece === 'string'
      ? [{ url: before + piece, picks }]
      : piece.map((choice) => ({ url: before + choice, picks: [...picks, choice] }))));
  }
  return made;
};

export const fillName = (name, picks) => name.replace(/#(\d+)/g, (whole, number) => picks[Number(number) - 1] ?? whole);
