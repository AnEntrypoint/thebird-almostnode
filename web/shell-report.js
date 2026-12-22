import { asStdin, stdinBytes, textBytes } from './shell-bytes.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { reasonOf } from './shell-paths.js';
import { bytesResult } from './shell-sort.js';
import { readText } from './shell-text.js';

export { reasonOf };

export const hintFor = (name) => `Try '${name} --help' for more information.`;

export const reporter = (name, ctx) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const parts = [];
  let stderr = '';
  let status = 0;
  return {
    out: (text) => {
      parts.push(text);
    },
    error: (message, code = 1) => {
      const line = message ? `${name}: ${message}\n` : '';
      if (merged) parts.push(textBytes(line));
      else stderr += line;
      status = Math.max(status, code);
    },
    note: (text) => {
      if (merged) parts.push(textBytes(text));
      else stderr += text;
    },
    fail: (code = 1) => {
      status = Math.max(status, code);
    },
    done: (rest = {}) => bytesResult(parts.join(''), { stderr, exitCode: status, ...rest }),
  };
};

export const inputs = (ctx) => {
  let used = false;
  return async (name) => {
    if (name !== '-') return readText(name, ctx);
    if (used) return { text: '' };
    used = true;
    return { text: asStdin(stdinBytes(ctx.stdin ?? '')) };
  };
};

export const linesIn = (text, ending = '\n') => {
  const lines = text.split(ending);
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

export const asker = (name, ctx, report) => {
  let answers = null;
  return (question) => {
    report.note(`${name}: ${question}`);
    answers ??= asStdin(stdinBytes(ctx.stdin ?? '')).split('\n');
    return /^[yY]/.test(answers.shift() ?? '');
  };
};
