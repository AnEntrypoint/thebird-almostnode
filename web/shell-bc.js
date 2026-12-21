import { fileBytes, stdinBytes } from './shell-bytes.js';

const TEN = 10n;
const pow10 = (digits) => TEN ** BigInt(digits);
const num = (v, s = 0) => ({ v, s });
const ZERO = num(0n);
const ONE = num(1n);
const LINE = 68;

class BcError extends Error {}
class BcSyntax extends Error {}
class Halt extends Error {}
class Quit extends Error {}
class Signal {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
  }
}

const rescale = (a, s) => (s === a.s ? a : s > a.s ? num(a.v * pow10(s - a.s), s) : num(a.v / pow10(a.s - s), s));
const isZero = (a) => a.v === 0n;
const compare = (a, b) => {
  const s = Math.max(a.s, b.s);
  const [x, y] = [rescale(a, s).v, rescale(b, s).v];
  return x < y ? -1 : x > y ? 1 : 0;
};
const add = (a, b) => {
  const s = Math.max(a.s, b.s);
  return num(rescale(a, s).v + rescale(b, s).v, s);
};
const negate = (a) => num(-a.v, a.s);
const sub = (a, b) => add(a, negate(b));
const mulExact = (a, b) => num(a.v * b.v, a.s + b.s);
const mul = (a, b, scale) => rescale(mulExact(a, b), Math.min(a.s + b.s, Math.max(scale, a.s, b.s)));
const div = (a, b, scale) => {
  if (isZero(b)) throw new BcError('Divide by zero');
  return num((a.v * pow10(b.s + scale)) / (b.v * pow10(a.s)), scale);
};
const mod = (a, b, scale) => {
  if (isZero(b)) throw new BcError('Modulo by zero');
  const quotient = div(a, b, scale);
  const s = Math.max(scale + b.s, a.s);
  return rescale(sub(a, mulExact(quotient, b)), s);
};
const integerOf = (a) => a.v / pow10(a.s);
const power = (a, b, scale, warn) => {
  if (b.s > 0 && b.v % pow10(b.s) !== 0n) warn('non-zero scale in exponent');
  const exponent = integerOf(b);
  if (exponent === 0n) return ONE;
  const magnitude = exponent < 0n ? -exponent : exponent;
  let result = ONE;
  let base = a;
  let left = magnitude;
  while (left > 0n) {
    if (left & 1n) result = mulExact(result, base);
    left >>= 1n;
    if (left > 0n) base = mulExact(base, base);
  }
  if (exponent < 0n) return div(ONE, result, scale);
  const full = a.s * Number(magnitude);
  return rescale(result, Math.min(full, Math.max(scale, a.s)));
};
const isqrt = (n) => {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2) + 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
};
const sqrt = (a, scale) => {
  if (a.v < 0n) throw new BcError('Square root of a negative number');
  const s = Math.max(scale, a.s);
  return num(isqrt(a.v * pow10(2 * s - a.s)), s);
};
const lengthOf = (a) => {
  if (a.v === 0n) return a.s || 1;
  const digits = String(a.v < 0n ? -a.v : a.v).length;
  return Math.max(digits, a.s);
};

const DIGITS = '0123456789ABCDEF';
const toBase = (a, base) => {
  const negative = a.v < 0n;
  const magnitude = negative ? -a.v : a.v;
  const unit = pow10(a.s);
  let whole = magnitude / unit;
  let fraction = magnitude % unit;
  const wide = base > 16;
  const digit = (value) => (wide ? ` ${String(value).padStart(String(base - 1).length, '0')}` : DIGITS[value]);
  const big = BigInt(base);
  const head = [];
  if (whole === 0n) {
    if (wide || a.s === 0) head.push(digit(0));
  }
  while (whole > 0n) {
    head.unshift(digit(Number(whole % big)));
    whole /= big;
  }
  let text = head.join('');
  if (a.s > 0) {
    let precision = 1n;
    const parts = [];
    while (precision < unit) {
      fraction *= big;
      parts.push(digit(Number(fraction / unit)));
      fraction %= unit;
      precision *= big;
    }
    text += `.${parts.join('')}`;
  }
  if (a.v === 0n) text = wide ? digit(0) : '0';
  return negative && a.v !== 0n ? `-${text}` : text;
};
const show = (a, obase) => {
  let text;
  if (obase === 10) {
    if (a.v === 0n) text = '0';
    else {
      const negative = a.v < 0n;
      const digits = String(negative ? -a.v : a.v).padStart(a.s + 1, '0');
      const whole = digits.slice(0, digits.length - a.s).replace(/^0+(?=.)/, '');
      const fraction = digits.slice(digits.length - a.s);
      text = `${negative ? '-' : ''}${whole === '0' && a.s > 0 ? '' : whole}${a.s > 0 ? `.${fraction}` : ''}`;
    }
  } else text = toBase(a, obase);
  const lines = [];
  while (text.length > LINE) {
    lines.push(`${text.slice(0, LINE)}\\`);
    text = text.slice(LINE);
  }
  lines.push(text);
  return lines.join('\n');
};

const TOKEN = /[ \t\r\f\v]*(?:(\/\*[^]*?\*\/)|(#[^\n]*)|(\n)|("[^"]*")|([0-9A-F]+(?:\.[0-9A-F]*)?|\.[0-9A-F]+)|([a-z][a-z0-9_]*)|(\+\+|--|\^=|\*=|\/=|%=|\+=|-=|==|<=|>=|!=|&&|\|\||[-+*/%^=<>!(){}[\];,.])|(\\\n)|(\S))/gy;
const KEYWORDS = new Set(['if', 'else', 'while', 'for', 'break', 'continue', 'return', 'define', 'auto', 'print', 'quit', 'halt', 'length', 'sqrt', 'scale', 'ibase', 'obase', 'last', 'limits', 'read', 'warranty']);

const tokenize = (text) => {
  const tokens = [];
  let line = 1;
  TOKEN.lastIndex = 0;
  for (;;) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) {
      if (/^\s*\/\*/.test(text.slice(start))) tokens.push({ type: 'bad', line, text: '/*' });
      break;
    }
    const [whole, comment, hash, newline, string, number, name, op, continued, other] = match;
    const startLine = line;
    line += (whole.match(/\n/g) ?? []).length;
    if (comment || hash || continued) continue;
    if (newline) tokens.push({ type: 'nl', line: startLine, text: '\n' });
    else if (string) tokens.push({ type: 'string', line: startLine, text: string.slice(1, -1) });
    else if (number) tokens.push({ type: 'number', line, text: number });
    else if (name) tokens.push({ type: KEYWORDS.has(name) ? name : 'name', line, text: name });
    else if (op) tokens.push({ type: op, line, text: op });
    else if (other) tokens.push({ type: 'bad', line, text: other });
  }
  tokens.push({ type: 'eof', line, text: '' });
  return tokens;
};

const parseProgram = (tokens) => {
  let at = 0;
  const peek = () => tokens[at];
  const next = () => tokens[at++];
  const fail = () => {
    throw new BcSyntax(String(peek().type === 'nl' ? peek().line + 1 : peek().line));
  };
  const expect = (type) => (peek().type === type ? next() : fail());
  const skipNewlines = () => {
    while (peek().type === 'nl') next();
  };

  const primary = () => {
    const token = peek();
    if (token.type === 'number') return { kind: 'number', text: next().text };
    if (token.type === '(') {
      next();
      const inner = expression();
      expect(')');
      return inner;
    }
    if (token.type === '-') {
      next();
      return { kind: 'negate', operand: unaryOperand() };
    }
    if (token.type === '++' || token.type === '--') {
      next();
      return { kind: 'pre', op: token.type, target: lvalue() };
    }
    if (token.type === 'length' || token.type === 'sqrt' || (token.type === 'scale' && tokens[at + 1]?.type === '(')) {
      next();
      expect('(');
      const operand = expression();
      expect(')');
      return { kind: 'builtin', name: token.type, operand };
    }
    if (token.type === 'name' && tokens[at + 1]?.type === '(') {
      next();
      next();
      const args = [];
      if (peek().type !== ')') {
        args.push(expression());
        while (peek().type === ',') {
          next();
          args.push(expression());
        }
      }
      expect(')');
      return { kind: 'call', name: token.text, args };
    }
    if (token.type === '.' ) {
      next();
      return { kind: 'var', name: 'last' };
    }
    if (['name', 'scale', 'ibase', 'obase', 'last'].includes(token.type)) {
      const target = lvalue();
      if (peek().type === '++' || peek().type === '--') return { kind: 'post', op: next().type, target };
      return target;
    }
    return fail();
  };
  const unaryOperand = () => primary();
  const lvalue = () => {
    const token = peek();
    if (token.type === '.') {
      next();
      return { kind: 'var', name: 'last' };
    }
    if (!['name', 'scale', 'ibase', 'obase', 'last'].includes(token.type)) return fail();
    next();
    if (token.type === 'name' && peek().type === '[') {
      next();
      const index = expression();
      expect(']');
      return { kind: 'element', name: token.text, index };
    }
    return { kind: 'var', name: token.text };
  };
  const powerLevel = () => {
    const base = primary();
    if (peek().type === '^') {
      next();
      return { kind: 'binary', op: '^', left: base, right: unaryLevel() };
    }
    return base;
  };
  const unaryLevel = () => powerLevel();
  const binaryLevel = (operators, lower) => () => {
    let left = lower();
    while (operators.includes(peek().type)) {
      const op = next().type;
      left = { kind: 'binary', op, left, right: lower() };
    }
    return left;
  };
  const multiplicative = binaryLevel(['*', '/', '%'], unaryLevel);
  const additive = binaryLevel(['+', '-'], multiplicative);
  const relational = () => {
    const left = additive();
    if (['<', '<=', '>', '>=', '==', '!='].includes(peek().type)) {
      const op = next().type;
      return { kind: 'binary', op, left, right: additive() };
    }
    return left;
  };
  const negation = () => {
    if (peek().type === '!') {
      next();
      return { kind: 'not', operand: negation() };
    }
    return relational();
  };
  const conjunction = binaryLevel(['&&'], negation);
  const disjunction = binaryLevel(['||'], conjunction);
  const expression = () => {
    const start = at;
    if (['name', 'scale', 'ibase', 'obase', 'last', '.'].includes(peek().type)) {
      let target = null;
      try {
        target = lvalue();
      } catch (error) {
        if (!(error instanceof BcSyntax)) throw error;
      }
      if (target && ['=', '+=', '-=', '*=', '/=', '%=', '^='].includes(peek().type)) {
        const op = next().type;
        return { kind: 'assign', op, target, value: expression() };
      }
      at = start;
    }
    return disjunction();
  };

  const statement = () => {
    const token = peek();
    if (token.type === '{') {
      next();
      const body = statements('}');
      expect('}');
      return { kind: 'block', body };
    }
    if (token.type === 'string') return { kind: 'string', text: next().text };
    if (token.type === 'print') {
      next();
      const items = [];
      do {
        if (items.length) next();
        items.push(peek().type === 'string' ? { kind: 'string', text: next().text } : expression());
      } while (peek().type === ',');
      return { kind: 'print', items };
    }
    if (token.type === 'if') {
      next();
      expect('(');
      const test = expression();
      expect(')');
      skipNewlines();
      const then = statement();
      let otherwise = null;
      const save = at;
      while (peek().type === 'nl' || peek().type === ';') next();
      if (peek().type === 'else') {
        next();
        skipNewlines();
        otherwise = statement();
      } else at = save;
      return { kind: 'if', test, then, otherwise };
    }
    if (token.type === 'while') {
      next();
      expect('(');
      const test = expression();
      expect(')');
      skipNewlines();
      return { kind: 'while', test, body: statement() };
    }
    if (token.type === 'for') {
      next();
      expect('(');
      const init = peek().type === ';' ? null : expression();
      expect(';');
      const test = peek().type === ';' ? null : expression();
      expect(';');
      const step = peek().type === ')' ? null : expression();
      expect(')');
      skipNewlines();
      return { kind: 'for', init, test, step, body: statement() };
    }
    if (token.type === 'break' || token.type === 'continue' || token.type === 'halt') {
      next();
      return { kind: token.type };
    }
    if (token.type === 'quit') throw new Quit();
    if (token.type === 'return') {
      next();
      if (['nl', ';', '}', 'eof'].includes(peek().type)) return { kind: 'return', value: null };
      return { kind: 'return', value: expression() };
    }
    if (token.type === 'define') {
      next();
      const name = expect('name').text;
      expect('(');
      const params = [];
      while (peek().type !== ')') {
        const param = expect('name').text;
        if (peek().type === '[') {
          next();
          expect(']');
          params.push({ name: param, array: true });
        } else params.push({ name: param, array: false });
        if (peek().type === ',') next();
        else break;
      }
      expect(')');
      skipNewlines();
      expect('{');
      skipNewlines();
      const autos = [];
      if (peek().type === 'auto') {
        next();
        do {
          if (autos.length) next();
          const auto = expect('name').text;
          if (peek().type === '[') {
            next();
            expect(']');
          }
          autos.push(auto);
        } while (peek().type === ',');
      }
      const body = statements('}');
      expect('}');
      return { kind: 'define', name, params, autos, body };
    }
    return { kind: 'expr', value: expression() };
  };
  const statements = (end) => {
    const list = [];
    for (;;) {
      while (peek().type === 'nl' || peek().type === ';') next();
      if (peek().type === end || peek().type === 'eof') return list;
      list.push(statement());
      if (![';', 'nl', end, 'eof'].includes(peek().type)) fail();
    }
  };
  return {
    nextTop: () => {
      while (peek().type === 'nl' || peek().type === ';') next();
      if (peek().type === 'eof') return null;
      const line = peek().line;
      const start = at;
      try {
        const parsed = statement();
        if (![';', 'nl', 'eof'].includes(peek().type)) fail();
        return { statement: parsed, line };
      } catch (error) {
        if (error instanceof Quit) return { quit: true };
        if (!(error instanceof BcSyntax)) throw error;
        const failedAt = Number(error.message);
        if (at === start) next();
        while (!['nl', 'eof'].includes(peek().type)) next();
        return { error: failedAt };
      }
    },
  };
};

const parseNumber = (text, ibase) => {
  const [whole, fraction = ''] = text.split('.');
  if (ibase === 10 && /^[0-9]*$/.test(whole) && /^[0-9]*$/.test(fraction)) return num(BigInt(`${whole || '0'}${fraction}`), fraction.length);
  const base = BigInt(ibase);
  const value = (digit) => BigInt(Math.min(DIGITS.indexOf(digit), text.length === 1 ? 15 : ibase - 1));
  let integer = 0n;
  for (const digit of whole) integer = integer * base + value(digit);
  if (!fraction) return num(integer, 0);
  let numerator = 0n;
  let denominator = 1n;
  for (const digit of fraction) {
    numerator = numerator * base + value(digit);
    denominator *= base;
  }
  const s = fraction.length;
  return num(integer * pow10(s) + (numerator * pow10(s)) / denominator, s);
};

const fixed = (a, digits) => rescale(a, digits).v;
const fromFixed = (v, digits, scale) => rescale(num(v, digits), scale);

const expFixed = (x, p) => {
  const unit = pow10(p);
  if (x < 0n) return (unit * unit) / expFixed(-x, p);
  let halvings = 0;
  let y = x;
  while (y > unit) {
    y /= 2n;
    halvings += 1;
  }
  let sum = unit;
  let term = unit;
  for (let n = 1n; term !== 0n; n++) {
    term = (term * y) / (unit * n);
    sum += term;
  }
  for (let i = 0; i < halvings; i++) sum = (sum * sum) / unit;
  return sum;
};
const lnFixed = (x, p) => {
  const unit = pow10(p);
  let roots = 0;
  let y = x;
  while (y > 2n * unit || y < unit / 2n) {
    y = isqrt(y * unit);
    roots += 1;
  }
  const z = ((y - unit) * unit) / (y + unit);
  const z2 = (z * z) / unit;
  let sum = 0n;
  let term = z;
  for (let n = 1n; term !== 0n; n += 2n) {
    sum += term / n;
    term = (term * z2) / unit;
  }
  return 2n * sum * (1n << BigInt(roots));
};
const atanFixed = (x, p) => {
  const unit = pow10(p);
  if (x < 0n) return -atanFixed(-x, p);
  if (x > unit) return piFixed(p) / 2n - atanFixed((unit * unit) / x, p);
  let doublings = 0;
  let y = x;
  while (y > unit / 5n) {
    y = (y * unit) / (unit + isqrt(unit * unit + y * y));
    doublings += 1;
  }
  const y2 = (y * y) / unit;
  let sum = 0n;
  let term = y;
  for (let n = 1n, sign = 1n; term !== 0n; n += 2n, sign = -sign) {
    sum += (sign * term) / n;
    term = (term * y2) / unit;
  }
  return sum * (1n << BigInt(doublings));
};
const piFixed = (p) => {
  const unit = pow10(p);
  const arctanInverse = (k) => {
    const big = BigInt(k);
    let sum = 0n;
    let term = unit / big;
    for (let n = 1n, sign = 1n; term !== 0n; n += 2n, sign = -sign) {
      sum += (sign * term) / n;
      term /= big * big;
    }
    return sum;
  };
  return 16n * arctanInverse(5) - 4n * arctanInverse(239);
};
const sinFixed = (x, p) => {
  const unit = pow10(p);
  const twoPi = 2n * piFixed(p);
  let y = x % twoPi;
  const y2 = (y * y) / unit;
  let sum = 0n;
  let term = y;
  for (let n = 1n; term !== 0n; n += 2n) {
    sum += term;
    term = (-term * y2) / (unit * (n + 1n) * (n + 2n));
  }
  return sum;
};
const besselFixed = (n, x, p) => {
  const unit = pow10(p);
  const order = n < 0n ? -n : n;
  const half = x / 2n;
  let term = unit;
  for (let k = 1n; k <= order; k++) term = (term * half) / (unit * k);
  let sum = 0n;
  const square = (half * half) / unit;
  for (let k = 0n; term !== 0n; k++) {
    sum += term;
    term = (-term * square) / (unit * (k + 1n) * (k + 1n + order));
  }
  return n < 0n && order % 2n === 1n ? -sum : sum;
};

const MATH = {
  e: ([x], scale) => fromFixed(expFixed(fixed(x, scale + 12), scale + 12), scale + 12, scale),
  l: ([x], scale) => {
    if (x.v <= 0n) throw new BcError('Logarithm of a non-positive number');
    return fromFixed(lnFixed(fixed(x, scale + 12), scale + 12), scale + 12, scale);
  },
  s: ([x], scale) => fromFixed(sinFixed(fixed(x, scale + 12), scale + 12), scale + 12, scale),
  c: ([x], scale) => fromFixed(sinFixed(fixed(x, scale + 12) + piFixed(scale + 12) / 2n, scale + 12), scale + 12, scale),
  a: ([x], scale) => fromFixed(atanFixed(fixed(x, scale + 12), scale + 12), scale + 12, scale),
  j: ([n, x], scale) => fromFixed(besselFixed(integerOf(n), fixed(x, scale + 12), scale + 12), scale + 12, scale),
};

const unescape = (text) => text.replace(/\\(.)/g, (whole, code) => ({ n: '\n', t: '\t', a: '\x07', b: '\b', f: '\f', r: '\r', q: '"', '\\': '\\', e: '\\' })[code] ?? whole);

export const bcCommand = async (args, ctx) => {
  let math = false;
  const files = [];
  for (const arg of args) {
    if (arg === '--') continue;
    if (/^-[lqsiwvhc]+$/.test(arg) || ['--mathlib', '--quiet', '--standard', '--warn', '--interactive'].includes(arg)) {
      if (arg.includes('l') && !arg.startsWith('--') || arg === '--mathlib') math = true;
      continue;
    }
    if (arg.startsWith('-')) return { stdout: '', stderr: `bc: invalid option -- '${arg.replace(/^-+/, '')[0]}'\nusage: bc [options] [file ...]\n`, exitCode: 1 };
    files.push(arg);
  }
  const sources = [];
  for (const file of files) {
    const read = await fileBytes(file, ctx);
    if (read.error) return { stdout: '', stderr: `File ${file} is unavailable.\n`, exitCode: 1 };
    sources.push(new TextDecoder().decode(read.bytes));
  }
  sources.push(new TextDecoder().decode(stdinBytes(ctx.stdin)));
  let out = '';
  let err = '';
  const globals = new Map();
  const arrays = new Map();
  const functions = new Map();
  const frames = [];
  const state = { scale: math ? 20 : 0, ibase: 10, obase: 10, last: ZERO };
  const warn = (message) => {
    err += `Runtime warning (func=(main), adr=0): ${message}\n`;
  };
  const findScope = (name, kind) => {
    for (let i = frames.length - 1; i >= 0; i--) if (frames[i][kind].has(name)) return frames[i][kind];
    return kind === 'vars' ? globals : arrays;
  };
  const read = (target) => {
    if (target.kind === 'var') {
      if (Object.hasOwn(state, target.name)) return target.name === 'last' ? state.last : num(BigInt(state[target.name]));
      return findScope(target.name, 'vars').get(target.name) ?? ZERO;
    }
    const index = Number(integerOf(evaluate(target.index)));
    return findScope(target.name, 'arrays').get(target.name)?.get(index) ?? ZERO;
  };
  const write = (target, value) => {
    if (target.kind === 'var') {
      if (target.name === 'last') state.last = value;
      else if (Object.hasOwn(state, target.name)) {
        const integer = Number(integerOf(value));
        if (target.name === 'scale') state.scale = Math.max(0, integer);
        else if (target.name === 'ibase') state.ibase = Math.min(16, Math.max(2, integer));
        else state.obase = Math.max(2, integer);
      } else findScope(target.name, 'vars').set(target.name, value);
      return value;
    }
    const index = Number(integerOf(evaluate(target.index)));
    const scope = findScope(target.name, 'arrays');
    if (!scope.has(target.name)) scope.set(target.name, new Map());
    scope.get(target.name).set(index, value);
    return value;
  };
  const arithmetic = (op, a, b) => {
    switch (op) {
      case '+': return add(a, b);
      case '-': return sub(a, b);
      case '*': return mul(a, b, state.scale);
      case '/': return div(a, b, state.scale);
      case '%': return mod(a, b, state.scale);
      case '^': return power(a, b, state.scale, warn);
      default: throw new BcError(`unknown operator ${op}`);
    }
  };
  const call = (name, args) => {
    const fn = functions.get(name);
    if (!fn) {
      if (math && MATH[name]) return MATH[name](args, state.scale);
      throw new BcError(`Function ${name} not defined.`);
    }
    const frame = { vars: new Map(), arrays: new Map() };
    fn.params.forEach((param, i) => (param.array ? frame.arrays.set(param.name, new Map()) : frame.vars.set(param.name, args[i] ?? ZERO)));
    for (const auto of fn.autos) frame.vars.set(auto, ZERO);
    frames.push(frame);
    try {
      run(fn.body);
      return ZERO;
    } catch (signal) {
      if (signal instanceof Signal && signal.kind === 'return') return signal.value;
      throw signal;
    } finally {
      frames.pop();
    }
  };
  const evaluate = (node) => {
    switch (node.kind) {
      case 'number': return parseNumber(node.text, state.ibase);
      case 'var':
      case 'element': return read(node);
      case 'negate': return negate(evaluate(node.operand));
      case 'not': return isZero(evaluate(node.operand)) ? ONE : ZERO;
      case 'binary': {
        if (node.op === '&&') return !isZero(evaluate(node.left)) && !isZero(evaluate(node.right)) ? ONE : ZERO;
        if (node.op === '||') return !isZero(evaluate(node.left)) || !isZero(evaluate(node.right)) ? ONE : ZERO;
        const [a, b] = [evaluate(node.left), evaluate(node.right)];
        const order = ['<', '<=', '>', '>=', '==', '!='].includes(node.op) ? compare(a, b) : null;
        if (order !== null) return ({ '<': order < 0, '<=': order <= 0, '>': order > 0, '>=': order >= 0, '==': order === 0, '!=': order !== 0 })[node.op] ? ONE : ZERO;
        return arithmetic(node.op, a, b);
      }
      case 'assign': {
        const value = evaluate(node.value);
        return write(node.target, node.op === '=' ? value : arithmetic(node.op[0], read(node.target), value));
      }
      case 'pre': return write(node.target, (node.op === '++' ? add : sub)(read(node.target), ONE));
      case 'post': {
        const before = read(node.target);
        write(node.target, (node.op === '++' ? add : sub)(before, ONE));
        return before;
      }
      case 'builtin': {
        const value = evaluate(node.operand);
        if (node.name === 'sqrt') return sqrt(value, state.scale);
        if (node.name === 'length') return num(BigInt(lengthOf(value)));
        return num(BigInt(value.s));
      }
      case 'call': return call(node.name, node.args.map(evaluate));
      default: throw new BcError(`cannot evaluate ${node.kind}`);
    }
  };
  const print = (value) => {
    out += `${show(value, state.obase)}\n`;
    state.last = value;
  };
  const run = (list) => {
    for (const node of list) execute(node);
  };
  const execute = (node) => {
    switch (node.kind) {
      case 'expr': {
        const value = evaluate(node.value);
        if (node.value.kind !== 'assign') print(value);
        return;
      }
      case 'string': out += node.text; return;
      case 'print':
        for (const item of node.items) {
          if (item.kind === 'string') out += unescape(item.text);
          else {
            const value = evaluate(item);
            out += show(value, state.obase);
            state.last = value;
          }
        }
        return;
      case 'block': run(node.body); return;
      case 'if':
        if (!isZero(evaluate(node.test))) execute(node.then);
        else if (node.otherwise) execute(node.otherwise);
        return;
      case 'while':
        while (!isZero(evaluate(node.test))) {
          try {
            execute(node.body);
          } catch (signal) {
            if (signal instanceof Signal && signal.kind === 'break') break;
            if (!(signal instanceof Signal && signal.kind === 'continue')) throw signal;
          }
        }
        return;
      case 'for':
        for (node.init && evaluate(node.init); node.test ? !isZero(evaluate(node.test)) : true; node.step && evaluate(node.step)) {
          try {
            execute(node.body);
          } catch (signal) {
            if (signal instanceof Signal && signal.kind === 'break') break;
            if (!(signal instanceof Signal && signal.kind === 'continue')) throw signal;
          }
        }
        return;
      case 'break':
      case 'continue': throw new Signal(node.kind);
      case 'return': throw new Signal('return', node.value ? evaluate(node.value) : ZERO);
      case 'halt': throw new Halt();
      case 'define': functions.set(node.name, node); return;
      default: throw new BcError(`cannot execute ${node.kind}`);
    }
  };
  const program = parseProgram(tokenize(sources.join('\n')));
  for (;;) {
    const top = program.nextTop();
    if (top === null) break;
    if (top.error !== undefined) {
      err += `(standard_in) ${top.error}: syntax error\n`;
      continue;
    }
    if (top.quit) break;
    try {
      execute(top.statement);
    } catch (error) {
      if (error instanceof Halt) break;
      if (error instanceof BcError) {
        err += `Runtime error (func=(main), adr=0): ${error.message}\n`;
        continue;
      }
      if (error instanceof Signal) continue;
      throw error;
    }
  }
  return { stdout: out, stderr: err, exitCode: 0 };
};
