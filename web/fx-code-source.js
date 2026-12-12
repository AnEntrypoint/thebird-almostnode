const MAX_CONSOLE_LINES = 200;
const MAX_CONSOLE_LINE_BYTES = 512;
const MAX_CONSOLE_BYTES = 8192;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const LEADING_IMPORTS = /^(?:\s*import\s*(?:[\w$*{}\s,]+?\s*from\s*)?(['"])[^'"\n]+\1\s*;?)*/;

export const consoleSink = () => {
  const lines = [];
  let bytes = 0;
  let dropped = 0;
  const show = (value) => (typeof value === 'string' ? value : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));
  const write = (...parts) => {
    let line = parts.map(show).join(' ');
    const encoded = encoder.encode(line);
    if (encoded.length > MAX_CONSOLE_LINE_BYTES) line = decoder.decode(encoded.subarray(0, MAX_CONSOLE_LINE_BYTES)).replace(/�+$/, '');
    const size = encoder.encode(line).length + 1;
    if (lines.length >= MAX_CONSOLE_LINES || bytes + size > MAX_CONSOLE_BYTES) {
      dropped += 1;
      return;
    }
    lines.push(line);
    bytes += size;
  };
  return { api: { log: write, info: write, debug: write, warn: write, error: write }, text: () => lines.map((line) => `${line}\n`).join(''), dropped: () => dropped };
};

export const plainValue = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value) ?? 'null'));

export const fxModuleId = (id) => `fx@${id}`;

export const fxRunId = (id) => `fxrun@${id}`;

export const wrapBody = ({ body, format, id }) => {
  const own = fxModuleId(id);
  const run = fxRunId(id);
  const bind = `const __fxrun = require(${JSON.stringify(run)});\n`;
  const call = (inner) => `((fx, console, require) => (async () => {\n${inner}\n})().then(__fxrun.done, __fxrun.fail))(require(${JSON.stringify(own)}), __fxrun.console, __fxrun.shadow(require));\n`;
  if (format !== 'esm') return `${bind}${call(body)}`;
  const imports = LEADING_IMPORTS.exec(body)[0];
  const rewritten = imports.replace(/(['"])fx(\/[^'"\n]*)?\1/g, (_, quote, rest = '') => `${quote}${own}${rest}${quote}`);
  return `${rewritten}\n${bind}${call(body.slice(imports.length))}`;
};
