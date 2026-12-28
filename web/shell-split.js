import { heredocDelimiter } from './shell-heredoc.js';
export const splitTop = (src, separators) => {
  const parts = [];
  let op = null;
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"') i++;
      continue;
    }
    if (c === '\\') i++;
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0) {
      const separator = separators.find((candidate) => src.startsWith(candidate, i));
      if (separator === undefined) continue;
      if (separator === '&' && (/[<>|]/.test(src[i - 1] ?? '') || src[i + 1] === '>')) continue;
      parts.push({ op, text: src.slice(start, i) });
      op = separator;
      i += separator.length - 1;
      start = i + 1;
    }
  }
  parts.push({ op, text: src.slice(start) });
  return parts;
};

const headerThenBody = (src, split) => {
  const newline = src.indexOf('\n');
  if (newline < 0 || heredocDelimiter(src.slice(0, newline)) === null) return split(src);
  const body = src.slice(newline);
  const parts = split(src.slice(0, newline));
  if (parts.length === 0) return parts;
  const last = parts[parts.length - 1];
  if (typeof last === 'string') parts[parts.length - 1] = last + body;
  else parts[parts.length - 1] = { ...last, text: last.text + body };
  return parts;
};

export const splitSegments = (src) => headerThenBody(src, (line) => splitTop(line, ['&&', '||', ';']).filter((part) => part.text.trim() !== ''));

export const needsExpansion = (text) => /["'$*?\\`{~]/.test(text);
