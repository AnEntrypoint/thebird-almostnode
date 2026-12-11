import { evalEscapes, quoteShell } from '../sh-expand.js';

const SPEC = /%([-+ #0]*)(\*|\d+)?(?:\.(\*|\d+)?)?([diouxXeEfFgGcsbqaA%])/g;

const toBig = (text, report) => {
  const t = String(text ?? '').trim();
  if (t === '') return 0n;
  if (/^[+-]?\d+$/.test(t)) return BigInt(t);
  if (/^[+-]?0[xX][0-9a-fA-F]+$/.test(t)) return t[0] === '-' ? -BigInt(t.slice(1)) : BigInt(t.replace('+', ''));
  if (/^[+-]?0[0-7]+$/.test(t)) return t[0] === '-' ? -BigInt('0o' + t.slice(2)) : BigInt('0o' + t.replace(/^\+?0/, ''));
  if (/^['"]/.test(t)) return BigInt(t.codePointAt(1) ?? 0);
  if (/^[+-]?\d*\.\d+$/.test(t) || /^[+-]?\d+\.\d*$/.test(t)) {
    report(t);
    return BigInt(Math.trunc(Number(t)));
  }
  report(t);
  return 0n;
};

const toFloat = (text, report) => {
  const t = String(text ?? '').trim();
  if (t === '') return 0;
  if (/^['"]/.test(t)) return t.codePointAt(1) ?? 0;
  const n = Number(t);
  if (Number.isNaN(n)) {
    report(t);
    return 0;
  }
  return n;
};

const pad = (body, width, left, zero, sign = '') => {
  const total = sign.length + body.length;
  if (width === undefined || total >= width) return sign + body;
  if (left) return sign + body + ' '.repeat(width - total);
  if (zero) return sign + '0'.repeat(width - total) + body;
  return ' '.repeat(width - total) + sign + body;
};

const expFormat = (n, precision, upper) => {
  let text = n.toExponential(precision);
  text = text.replace(/e([+-])(\d)$/, 'e$10$2');
  return upper ? text.toUpperCase() : text;
};

const generalFormat = (n, precision, alt, upper) => {
  const p = precision === 0 ? 1 : precision;
  if (n === 0) return alt ? (0).toFixed(p - 1) : '0';
  const exp = Math.floor(Math.log10(Math.abs(Number(n.toExponential(p - 1)))));
  let text;
  if (exp < -4 || exp >= p) {
    text = expFormat(n, p - 1, false);
    if (!alt) text = text.replace(/\.?0+e/, 'e');
  } else {
    text = n.toFixed(Math.max(0, p - 1 - exp));
    if (!alt && text.includes('.')) text = text.replace(/\.?0+$/, '');
  }
  return upper ? text.toUpperCase() : text;
};

export const formatPrintf = (format, args) => {
  let out = '';
  let status = 0;
  let index = 0;
  let stopped = false;
  const report = (text) => {
    status = 1;
    out += '';
    errors.push(`printf: ${text}: invalid number\n`);
  };
  const errors = [];
  const pieces = [];
  let last = 0;
  for (const m of format.matchAll(SPEC)) {
    if (m.index > last) pieces.push({ lit: format.slice(last, m.index) });
    pieces.push({ flags: m[1], width: m[2], precision: m[3], conv: m[4], hasPrecision: m[0].includes('.') });
    last = m.index + m[0].length;
  }
  if (last < format.length) pieces.push({ lit: format.slice(last) });
  const specs = pieces.filter((piece) => piece.conv && piece.conv !== '%').length;
  const take = () => (index < args.length ? args[index++] : undefined);
  const pass = () => {
    for (const piece of pieces) {
      if (stopped) return;
      if (piece.lit !== undefined) {
        const r = evalEscapes(piece.lit);
        out += r.text;
        if (r.stop) stopped = true;
        continue;
      }
      if (piece.conv === '%') {
        out += '%';
        continue;
      }
      const flags = piece.flags;
      let width = piece.width === '*' ? Number(take() ?? 0) : piece.width === undefined ? undefined : Number(piece.width);
      let left = flags.includes('-');
      if (width !== undefined && width < 0) {
        left = true;
        width = -width;
      }
      let precision = piece.hasPrecision ? (piece.precision === '*' ? Number(take() ?? 0) : Number(piece.precision ?? 0)) : undefined;
      const zero = flags.includes('0') && !left;
      const arg = take();
      const conv = piece.conv;
      if (conv === 's') {
        let s = arg ?? '';
        if (precision !== undefined) s = [...s].slice(0, precision).join('');
        out += pad(s, width, left, false);
      } else if (conv === 'b') {
        const r = evalEscapes(arg ?? '', { zeroOctal: true });
        out += pad(r.text, width, left, false);
        if (r.stop) stopped = true;
      } else if (conv === 'q') out += pad(quoteShell(arg ?? ''), width, left, false);
      else if (conv === 'c') out += pad(arg === undefined ? '' : [...arg][0] ?? '', width, left, false);
      else if (conv === 'd' || conv === 'i') {
        const n = toBig(arg, report);
        let digits = (n < 0n ? -n : n).toString();
        if (precision !== undefined) digits = digits.padStart(precision, '0');
        const sign = n < 0n ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
        out += pad(digits, width, left, zero && precision === undefined, sign);
      } else if ('uoxX'.includes(conv)) {
        let n = toBig(arg, report);
        if (n < 0n) n = BigInt.asUintN(64, n);
        let digits = n.toString(conv === 'u' ? 10 : conv === 'o' ? 8 : 16);
        if (conv === 'X') digits = digits.toUpperCase();
        if (precision !== undefined) digits = digits.padStart(precision, '0');
        let prefix = '';
        if (flags.includes('#') && n !== 0n) prefix = conv === 'x' ? '0x' : conv === 'X' ? '0X' : conv === 'o' ? '0' : '';
        out += pad(digits, width, left, zero && precision === undefined, prefix);
      } else {
        const n = toFloat(arg, report);
        precision ??= 6;
        let body;
        if (!Number.isFinite(n)) body = Number.isNaN(n) ? 'nan' : 'inf';
        else if (conv === 'f' || conv === 'F') body = Math.abs(n).toFixed(precision);
        else if (conv === 'e' || conv === 'E') body = expFormat(Math.abs(n), precision, conv === 'E');
        else body = generalFormat(Math.abs(n), precision, flags.includes('#'), conv === 'G');
        const sign = n < 0 || Object.is(n, -0) ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
        out += pad(body, width, left, zero && Number.isFinite(n), sign);
      }
    }
  };
  pass();
  while (!stopped && specs > 0 && index < args.length) pass();
  return { text: out, status, errors: errors.join('') };
};
