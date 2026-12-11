import { formatPrintf } from './printf.js';
import { abs, decode, posixRegexSource, parseOpts } from './util.js';

class AwkError extends Error {}
class NextSignal {}
class NextFileSignal {}
class ExitSignalAwk {
  constructor(code) {
    this.code = code;
  }
}
class ReturnSignalAwk {
  constructor(value) {
    this.value = value;
  }
}
class BreakSignal {}
class ContinueSignal {}

class StrNum {
  constructor(s) {
    this.s = s;
    this.looks = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?\s*$/.test(s) || /^\s*[+-]?0[xX][0-9a-fA-F]+\s*$/.test(s);
  }
}

class AwkArray {
  constructor() {
    this.map = new Map();
  }
}

const KEYWORDS = new Set(['BEGIN', 'END', 'function', 'func', 'if', 'else', 'while', 'for', 'do', 'break', 'continue', 'next', 'nextfile', 'exit', 'return', 'delete', 'in', 'getline', 'print', 'printf']);
const BUILTIN_FUNCS = new Set(['length', 'substr', 'index', 'split', 'sub', 'gsub', 'match', 'sprintf', 'sin', 'cos', 'atan2', 'exp', 'log', 'sqrt', 'int', 'rand', 'srand', 'tolower', 'toupper', 'system', 'close', 'fflush', 'gensub', 'systime', 'strftime', 'and', 'or', 'xor', 'lshift', 'rshift', 'compl']);

const tokenize = (src) => {
  const tokens = [];
  let i = 0;
  const n = src.length;
  const operandEnds = new Set(['NAME', 'NUMBER', 'STRING', 'ERE', 'BUILTIN', ')', ']', '$', 'INCR']);
  const last = () => tokens.at(-1);
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r') {
      i++;
      continue;
    }
    if (c === '\\' && src[i + 1] === '\n') {
      i += 2;
      continue;
    }
    if (c === '\\' && src[i + 1] === '\r' && src[i + 2] === '\n') {
      i += 3;
      continue;
    }
    if (c === '\n') {
      tokens.push({ t: 'NEWLINE' });
      i++;
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '"') {
      let s = '';
      i++;
      while (i < n && src[i] !== '"') {
        if (src[i] === '\\' && i + 1 < n) {
          const d = src[i + 1];
          i += 2;
          if (d === 'n') s += '\n';
          else if (d === 't') s += '\t';
          else if (d === 'r') s += '\r';
          else if (d === '\\') s += '\\';
          else if (d === '"') s += '"';
          else if (d === '/') s += '/';
          else if (d === 'a') s += '\x07';
          else if (d === 'b') s += '\b';
          else if (d === 'f') s += '\f';
          else if (d === 'v') s += '\v';
          else if (/[0-7]/.test(d)) {
            let oct = d;
            while (oct.length < 3 && /[0-7]/.test(src[i] ?? '')) oct += src[i++];
            s += String.fromCharCode(parseInt(oct, 8));
          } else if (d === '\n') continue;
          else s += '\\' + d;
        } else s += src[i++];
      }
      if (i >= n) throw new AwkError('non-terminated string');
      i++;
      tokens.push({ t: 'STRING', v: s });
      continue;
    }
    if (c === '/' && !(last() && operandEnds.has(last().t))) {
      let s = '';
      i++;
      let inBracket = false;
      while (i < n && (src[i] !== '/' || inBracket)) {
        if (src[i] === '\n') throw new AwkError('non-terminated regular expression');
        if (src[i] === '\\' && i + 1 < n) {
          s += src[i] === '\\' && src[i + 1] === '/' ? '/' : src[i] + src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === '[') inBracket = true;
        else if (src[i] === ']') inBracket = false;
        s += src[i++];
      }
      i++;
      tokens.push({ t: 'ERE', v: s });
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(src.slice(i));
      tokens.push({ t: 'NUMBER', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      const word = m[0];
      i += word.length;
      if (KEYWORDS.has(word)) tokens.push({ t: word === 'func' ? 'function' : word });
      else if (BUILTIN_FUNCS.has(word)) tokens.push({ t: 'BUILTIN', v: word });
      else if (src[i] === '(') tokens.push({ t: 'FUNC_NAME', v: word });
      else tokens.push({ t: 'NAME', v: word });
      continue;
    }
    const ops = ['**=', '&&', '||', '==', '!=', '<=', '>=', '++', '--', '+=', '-=', '*=', '/=', '%=', '^=', '**', '>>', '!~'];
    const op = ops.find((candidate) => src.startsWith(candidate, i)) ?? c;
    if (op === '++' || op === '--') tokens.push({ t: 'INCR', v: op });
    else tokens.push({ t: op === '**' ? '^' : op === '**=' ? '^=' : op });
    i += op.length;
  }
  tokens.push({ t: 'NEWLINE' });
  tokens.push({ t: 'EOF' });
  return tokens;
};

const parseProgram = (src) => {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const is = (t) => tokens[pos].t === t;
  const accept = (t) => {
    if (is(t)) {
      pos++;
      return true;
    }
    return false;
  };
  const expect = (t) => {
    if (!is(t)) throw new AwkError(`syntax error: expected ${t} near ${tokens[pos].t}${tokens[pos].v !== undefined ? ' ' + tokens[pos].v : ''}`);
    return next();
  };
  const skipNewlines = () => {
    while (is('NEWLINE')) pos++;
  };
  const skipTerminators = () => {
    while (is('NEWLINE') || is(';')) pos++;
  };

  const primaryStart = () => ['NUMBER', 'STRING', 'ERE', 'NAME', 'FUNC_NAME', 'BUILTIN', '$', '!', '(', '-', '+', 'INCR', 'getline'].includes(peek().t);

  let noIn = false;
  let noGt = false;

  const parseExprList = () => {
    const list = [parseExpr()];
    while (accept(',')) {
      skipNewlines();
      list.push(parseExpr());
    }
    return list;
  };

  const lvalueOk = (node) => node.t === 'var' || node.t === 'index' || node.t === 'field';

  function parseExpr() {
    return parseTernary();
  }

  function parseTernary() {
    const cond = parseOr();
    if (is('?')) {
      pos++;
      skipNewlines();
      const a = parseTernary();
      skipNewlines();
      expect(':');
      skipNewlines();
      const b = parseTernary();
      return { t: 'cond', cond, a, b };
    }
    if (lvalueOk(cond) && ['=', '+=', '-=', '*=', '/=', '%=', '^='].includes(peek().t)) {
      const op = next().t;
      skipNewlines();
      return { t: 'assign', op, target: cond, value: parseTernary() };
    }
    return cond;
  }

  function parseOr() {
    let left = parseAnd();
    while (is('||')) {
      pos++;
      skipNewlines();
      left = { t: 'or', l: left, r: parseAnd() };
    }
    return left;
  }

  function parseAnd() {
    let left = parseIn();
    while (is('&&')) {
      pos++;
      skipNewlines();
      left = { t: 'and', l: left, r: parseIn() };
    }
    return left;
  }

  function parseIn() {
    let left = parseMatch();
    while (is('in') && !noIn) {
      pos++;
      const name = expect('NAME').v;
      left = { t: 'in', key: left, array: name };
    }
    return left;
  }

  function parseMatch() {
    let left = parseCompare();
    while (is('~') || is('!~')) {
      const op = next().t;
      left = { t: 'match', neg: op === '!~', l: left, r: parseCompare() };
    }
    return left;
  }

  function parseCompare() {
    let left = parseConcat();
    for (;;) {
      const t = peek().t;
      if (['<', '<=', '==', '!=', '>='].includes(t) || (t === '>' && !noGt)) {
        pos++;
        left = { t: 'cmp', op: t, l: left, r: parseConcat() };
      } else if (t === '|' && tokens[pos + 1]?.t === 'getline') {
        pos += 2;
        left = { t: 'cmdgetline', cmd: left, target: lvalueFollows() ? parsePostfix() : null };
      } else break;
    }
    return left;
  }

  const lvalueFollows = () => is('NAME') || is('$');

  function parseConcat() {
    let left = parseAdditive();
    while (primaryStart() && !is('-') && !is('+') && !is('getline') && !(is('!') ) && !(is('in'))) {
      left = { t: 'concat', l: left, r: parseAdditive() };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMul();
    while (is('+') || is('-')) {
      const op = next().t;
      left = { t: 'bin', op, l: left, r: parseMul() };
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (is('*') || is('/') || is('%')) {
      const op = next().t;
      left = { t: 'bin', op, l: left, r: parseUnary() };
    }
    return left;
  }

  function parseUnary() {
    if (is('!')) {
      pos++;
      return { t: 'not', e: parseUnary() };
    }
    if (is('-')) {
      pos++;
      return { t: 'neg', e: parseUnary() };
    }
    if (is('+')) {
      pos++;
      return { t: 'pos', e: parseUnary() };
    }
    return parsePow();
  }

  function parsePow() {
    const base = parsePostfix();
    if (is('^')) {
      pos++;
      const exp = is('-') || is('+') || is('!') ? parseUnary() : parsePow();
      return { t: 'bin', op: '^', l: base, r: exp };
    }
    return base;
  }

  function parsePostfix() {
    if (is('INCR')) {
      const op = next().v;
      const target = parsePrimary();
      return { t: 'incr', op, prefix: true, target };
    }
    const node = parsePrimary();
    if (lvalueOk(node) && is('INCR')) {
      const op = next().v;
      return { t: 'incr', op, prefix: false, target: node };
    }
    return node;
  }

  function parsePrimary() {
    const tok = next();
    switch (tok.t) {
      case 'NUMBER': return { t: 'num', v: tok.v };
      case 'STRING': return { t: 'str', v: tok.v };
      case 'ERE': return { t: 'regex', v: tok.v };
      case '$': {
        const target = is('INCR') ? parsePostfix() : parsePrimaryNoPostfix();
        return { t: 'field', e: target };
      }
      case '(': {
        const savedIn = noIn;
        const savedGt = noGt;
        noIn = false;
        noGt = false;
        skipNewlines();
        const list = parseExprList();
        skipNewlines();
        expect(')');
        noIn = savedIn;
        noGt = savedGt;
        if (list.length > 1) {
          if (is('in')) {
            pos++;
            return { t: 'in', key: { t: 'multikey', list }, array: expect('NAME').v };
          }
          return { t: 'group', list };
        }
        return { t: 'paren', e: list[0] };
      }
      case 'NAME': {
        if (is('[')) {
          pos++;
          const savedIn = noIn;
          const savedGt = noGt;
          noIn = false;
          noGt = false;
          const subs = parseExprList();
          expect(']');
          noIn = savedIn;
          noGt = savedGt;
          return { t: 'index', name: tok.v, subs };
        }
        return { t: 'var', name: tok.v };
      }
      case 'FUNC_NAME': {
        expect('(');
        const args = [];
        skipNewlines();
        if (!is(')')) {
          args.push(parseExpr());
          while (accept(',')) {
            skipNewlines();
            args.push(parseExpr());
          }
        }
        skipNewlines();
        expect(')');
        return { t: 'call', name: tok.v, args };
      }
      case 'BUILTIN': {
        let args = [];
        if (is('(')) {
          pos++;
          skipNewlines();
          if (!is(')')) {
            const savedGt = noGt;
            noGt = false;
            args = parseExprList();
            noGt = savedGt;
          }
          skipNewlines();
          expect(')');
        } else if (tok.v !== 'length') throw new AwkError(`syntax error: ${tok.v} requires arguments`);
        return { t: 'builtin', name: tok.v, args };
      }
      case 'getline': {
        const target = lvalueFollows() ? parsePrimaryNoPostfix() : null;
        let file = null;
        if (is('<')) {
          pos++;
          file = parsePrimaryNoPostfix();
        }
        return { t: 'getline', target, file };
      }
      case '-': return { t: 'neg', e: parseUnary() };
      case '+': return { t: 'pos', e: parseUnary() };
      case '!': return { t: 'not', e: parseUnary() };
      default:
        throw new AwkError(`syntax error near ${tok.t}${tok.v !== undefined ? ' ' + tok.v : ''}`);
    }
  }

  function parsePrimaryNoPostfix() {
    if (is('INCR')) return parsePostfix();
    return parsePrimary();
  }

  function simpleEnd() {
    if (is(';') || is('NEWLINE')) {
      pos++;
      return;
    }
    if (is('}') || is('EOF')) return;
    throw new AwkError(`syntax error near ${peek().t}${peek().v !== undefined ? ' ' + peek().v : ''}`);
  }

  function parseSimpleStatement() {
    const tok = peek();
    if (tok.t === 'print' || tok.t === 'printf') {
      pos++;
      noGt = true;
      let args = [];
      if (!is(';') && !is('NEWLINE') && !is('}') && !is('>') && !is('>>') && !is('|')) args = parseExprList();
      noGt = false;
      if (args.length === 1 && args[0].t === 'group') args = args[0].list;
      let redirect = null;
      if (is('>') || is('>>') || is('|')) {
        const mode = next().t;
        noGt = true;
        const target = parseConcat();
        noGt = false;
        redirect = { mode, target };
      }
      return { t: tok.t, args, redirect };
    }
    if (tok.t === 'delete') {
      pos++;
      const name = expect('NAME').v;
      if (is('[')) {
        pos++;
        const subs = parseExprList();
        expect(']');
        return { t: 'delete', name, subs };
      }
      return { t: 'delete', name, subs: null };
    }
    if (tok.t === 'next' || tok.t === 'nextfile' || tok.t === 'break' || tok.t === 'continue') {
      pos++;
      return { t: tok.t };
    }
    if (tok.t === 'exit' || tok.t === 'return') {
      pos++;
      let value = null;
      if (!is(';') && !is('NEWLINE') && !is('}') && !is('EOF')) value = parseExpr();
      return { t: tok.t, value };
    }
    return { t: 'expr', e: parseExpr() };
  }

  function parseBlock() {
    expect('{');
    const body = [];
    skipTerminators();
    while (!is('}')) {
      if (is('EOF')) throw new AwkError('syntax error: unexpected end of program');
      body.push(parseStatement());
      skipTerminators();
    }
    expect('}');
    return { t: 'block', body };
  }

  function parseStatement() {
    skipNewlines();
    const tok = peek();
    if (tok.t === '{') return parseBlock();
    if (tok.t === ';') {
      pos++;
      return { t: 'block', body: [] };
    }
    if (tok.t === 'if') {
      pos++;
      expect('(');
      const cond = parseExpr();
      expect(')');
      skipNewlines();
      const then = parseStatement();
      const save = pos;
      skipTerminators();
      if (is('else')) {
        pos++;
        skipNewlines();
        return { t: 'if', cond, then, otherwise: parseStatement() };
      }
      pos = save;
      return { t: 'if', cond, then, otherwise: null };
    }
    if (tok.t === 'while') {
      pos++;
      expect('(');
      const cond = parseExpr();
      expect(')');
      if (is(';')) {
        pos++;
        return { t: 'while', cond, body: { t: 'block', body: [] } };
      }
      skipNewlines();
      return { t: 'while', cond, body: parseStatement() };
    }
    if (tok.t === 'do') {
      pos++;
      skipNewlines();
      const body = parseStatement();
      skipTerminators();
      expect('while');
      expect('(');
      const cond = parseExpr();
      expect(')');
      simpleEnd();
      return { t: 'dowhile', cond, body };
    }
    if (tok.t === 'for') {
      pos++;
      expect('(');
      if (is('NAME') && tokens[pos + 1].t === 'in' && tokens[pos + 2].t === 'NAME' && tokens[pos + 3].t === ')') {
        const name = next().v;
        pos++;
        const array = next().v;
        pos++;
        skipNewlines();
        return { t: 'forin', name, array, body: parseStatement() };
      }
      let init = null;
      let cond = null;
      let step = null;
      if (!is(';')) init = parseSimpleStatement();
      expect(';');
      skipNewlines();
      if (!is(';')) cond = parseExpr();
      expect(';');
      skipNewlines();
      if (!is(')')) step = parseSimpleStatement();
      expect(')');
      if (is(';')) {
        pos++;
        return { t: 'for', init, cond, step, body: { t: 'block', body: [] } };
      }
      skipNewlines();
      return { t: 'for', init, cond, step, body: parseStatement() };
    }
    const stmt = parseSimpleStatement();
    simpleEnd();
    return stmt;
  }

  const program = { begin: [], end: [], rules: [], funcs: new Map() };
  skipTerminators();
  while (!is('EOF')) {
    if (is('function')) {
      pos++;
      const nameTok = next();
      const name = nameTok.v;
      expect('(');
      const params = [];
      skipNewlines();
      while (!is(')')) {
        params.push(expect('NAME').v);
        skipNewlines();
        if (!accept(',')) break;
        skipNewlines();
      }
      expect(')');
      skipNewlines();
      program.funcs.set(name, { params, body: parseBlock() });
    } else if (is('BEGIN')) {
      pos++;
      skipNewlines();
      program.begin.push(parseBlock());
    } else if (is('END')) {
      pos++;
      skipNewlines();
      program.end.push(parseBlock());
    } else {
      let pattern = null;
      let pattern2 = null;
      if (!is('{')) {
        pattern = parseExpr();
        if (accept(',')) {
          skipNewlines();
          pattern2 = parseExpr();
        }
      }
      const action = is('{') ? parseBlock() : null;
      program.rules.push({ pattern, pattern2, action, active: false });
    }
    skipTerminators();
  }
  return program;
};

const formatNumber = (n, fmt = '%.6g') => {
  if (Number.isNaN(n)) return 'nan';
  if (!Number.isFinite(n)) return n < 0 ? '-inf' : 'inf';
  if (Number.isInteger(n) && Math.abs(n) < 1e16) return String(n);
  return formatPrintf(fmt, [String(n)]).text;
};

const regexCache = new Map();
const regexFor = (source, flags = '') => {
  const key = flags + '/' + source;
  let re = regexCache.get(key);
  if (!re) {
    try {
      re = new RegExp(posixRegexSource(source, { extended: true }), flags);
    } catch (error) {
      throw new AwkError(`invalid regular expression: ${error.message}`);
    }
    regexCache.set(key, re);
  }
  return re;
};

const runAwk = async (ctx, program, options) => {
  const globals = new Map();
  const files = new Map();
  const readers = new Map();
  const pipes = new Map();
  const cell = (name) => {
    let c = globals.get(name);
    if (!c) {
      c = { v: undefined };
      globals.set(name, c);
    }
    return c;
  };
  const stdoutWrite = (text) => ctx.stdout(text);
  const state = { fields: [], nf: 0, record: '', splitDone: true, nr: 0, fnr: 0, filename: '', exitCode: 0, randSeed: 1, rand: Math.random };
  const specials = { FS: cell('FS'), OFS: cell('OFS'), ORS: cell('ORS'), RS: cell('RS'), SUBSEP: cell('SUBSEP'), CONVFMT: cell('CONVFMT'), OFMT: cell('OFMT'), RSTART: cell('RSTART'), RLENGTH: cell('RLENGTH'), FILENAME: cell('FILENAME') };
  specials.FS.v = ' ';
  specials.OFS.v = ' ';
  specials.ORS.v = '\n';
  specials.RS.v = '\n';
  specials.SUBSEP.v = '\x1c';
  specials.CONVFMT.v = '%.6g';
  specials.OFMT.v = '%.6g';
  specials.RSTART.v = 0;
  specials.RLENGTH.v = -1;
  const environ = new AwkArray();
  for (const [k, v] of Object.entries(ctx.env)) environ.map.set(k, new StrNum(v));
  cell('ENVIRON').v = environ;
  const argvArr = new AwkArray();
  argvArr.map.set('0', 'awk');
  options.operands.forEach((operand, k) => argvArr.map.set(String(k + 1), new StrNum(operand)));
  cell('ARGV').v = argvArr;
  cell('ARGC').v = options.operands.length + 1;
  for (const [name, value] of options.assigns) cell(name).v = new StrNum(value);

  const toStr = (v, fmt) => {
    if (v === undefined || v === null) return '';
    if (typeof v === 'string') return v;
    if (v instanceof StrNum) return v.s;
    if (typeof v === 'number') return formatNumber(v, fmt ?? toStr(specials.CONVFMT.v));
    if (v instanceof AwkArray) throw new AwkError("can't read value of array");
    return String(v);
  };
  const toNum = (v) => {
    if (v === undefined || v === null) return 0;
    if (typeof v === 'number') return v;
    const s = v instanceof StrNum ? v.s : String(v);
    const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
    if (m) return Number(m[1]);
    const h = /^\s*([+-]?)0[xX]([0-9a-fA-F]+)/.exec(s);
    if (h) return 0;
    const word = /^\s*([+-]?)(inf|nan)/i.exec(s);
    if (word && word[1]) return word[2].toLowerCase() === 'inf' ? (word[1] === '-' ? -Infinity : Infinity) : NaN;
    return 0;
  };
  const toBool = (v) => {
    if (v === undefined) return false;
    if (typeof v === 'number') return v !== 0;
    if (v instanceof StrNum) return v.looks ? toNum(v) !== 0 : v.s !== '';
    return v !== '';
  };
  const isNumeric = (v) => typeof v === 'number' || v === undefined || (v instanceof StrNum && v.looks);
  const compareValues = (a, b) => {
    if (isNumeric(a) && isNumeric(b)) {
      const x = toNum(a);
      const y = toNum(b);
      return x < y ? -1 : x > y ? 1 : 0;
    }
    const x = toStr(a);
    const y = toStr(b);
    return x < y ? -1 : x > y ? 1 : 0;
  };

  const splitRecord = () => {
    if (state.splitDone) return;
    state.splitDone = true;
    state.fields = splitFields(state.record, toStr(specials.FS.v));
    state.nf = state.fields.length;
  };
  const splitFields = (text, fs) => {
    if (text === '') return [];
    if (fs === ' ') return text.split(/[ \t\n]+/).filter((x, i, arr) => !(x === '' && (i === 0 || i === arr.length - 1))).map((s) => new StrNum(s));
    if (fs === '\t' || (fs.length === 1 && fs !== '\\')) return text.split(fs).map((s) => new StrNum(s));
    return text.split(regexFor(fs)).map((s) => new StrNum(s ?? ''));
  };
  const rebuildRecord = () => {
    state.record = state.fields.slice(0, state.nf).map((f) => toStr(f)).join(toStr(specials.OFS.v));
  };
  const setRecord = (text) => {
    state.record = text;
    state.splitDone = false;
  };
  const getField = (idx) => {
    if (idx === 0) return new StrNum(state.record);
    splitRecord();
    if (idx < 0) throw new AwkError(`attempt to access field ${idx}`);
    return state.fields[idx - 1] ?? new StrNum('');
  };
  const setField = (idx, value) => {
    if (idx === 0) {
      setRecord(toStr(value));
      return;
    }
    splitRecord();
    while (state.fields.length < idx) state.fields.push(new StrNum(''));
    state.fields[idx - 1] = new StrNum(toStr(value));
    if (idx > state.nf) state.nf = idx;
    rebuildRecord();
  };

  const frames = [];
  const lookup = (name) => {
    const frame = frames.at(-1);
    if (frame && frame.has(name)) return frame.get(name);
    return cell(name);
  };
  const getVar = (name) => {
    if (name === 'NF') {
      splitRecord();
      return state.nf;
    }
    if (name === 'NR') return state.nr;
    if (name === 'FNR') return state.fnr;
    const v = lookup(name).v;
    if (v instanceof AwkArray) throw new AwkError(`can't read value of ${name}; it's an array name.`);
    return v;
  };
  const setVar = (name, value) => {
    if (name === 'NF') {
      splitRecord();
      const n = Math.max(0, Math.trunc(toNum(value)));
      while (state.fields.length < n) state.fields.push(new StrNum(''));
      state.fields.length = n;
      state.nf = n;
      rebuildRecord();
      return;
    }
    if (name === 'NR') {
      state.nr = toNum(value);
      return;
    }
    if (name === 'FNR') {
      state.fnr = toNum(value);
      return;
    }
    lookup(name).v = value;
  };
  const getArray = (name) => {
    const c = lookup(name);
    if (c.v === undefined) c.v = new AwkArray();
    if (!(c.v instanceof AwkArray)) throw new AwkError(`can't use scalar ${name} as array`);
    return c.v;
  };
  const keyOf = async (subs, env) => {
    const parts = [];
    for (const sub of subs) parts.push(toStr(await ev(sub, env), '%.6g'));
    return parts.join(toStr(specials.SUBSEP.v));
  };

  const outputTo = async (redirect, text, env) => {
    if (!redirect) {
      stdoutWrite(text);
      return;
    }
    const target = toStr(await ev(redirect.target, env));
    if (redirect.mode === '|') {
      pipes.set(target, (pipes.get(target) ?? '') + text);
      return;
    }
    if (target === '/dev/stdout' || target === '-') {
      stdoutWrite(text);
      return;
    }
    if (target === '/dev/stderr') {
      ctx.stderr(text);
      return;
    }
    if (!files.has(target)) {
      files.set(target, { text: '', append: redirect.mode === '>>' });
      if (redirect.mode === '>') ctx.fs.writeFileSync(abs(ctx, target), '');
    }
    files.get(target).text += text;
  };

  const awkSprintf = (args) => {
    const format = toStr(args[0]);
    let idx = 1;
    let out = '';
    const re = /%(?:%|([-+ #0]*)(\*|\d+)?(?:\.(\*|\d+)?)?([diouxXeEfFgGcs]))/g;
    let last = 0;
    for (const m of format.matchAll(re)) {
      out += format.slice(last, m.index);
      last = m.index + m[0].length;
      if (m[0] === '%%') {
        out += '%';
        continue;
      }
      let width = m[2];
      let precision = m[3];
      if (width === '*') width = String(Math.trunc(toNum(args[idx++])));
      if (precision === '*') precision = String(Math.trunc(toNum(args[idx++])));
      const hasPrec = m[0].includes('.');
      const spec = '%' + (m[1] ?? '') + (width ?? '') + (hasPrec ? '.' + (precision ?? '') : '') + m[4];
      const arg = args[idx++];
      const conv = m[4];
      let text;
      if (conv === 's') text = toStr(arg);
      else if (conv === 'c') {
        text = typeof arg === 'number' || (arg instanceof StrNum && arg.looks) ? String.fromCodePoint(Math.trunc(toNum(arg))) : toStr(arg);
      } else if ('diouxX'.includes(conv)) {
        const n = toNum(arg);
        text = Number.isFinite(n) ? String(Math.trunc(n)) : String(n);
      } else text = String(toNum(arg));
      out += formatPrintf(spec, [text]).text;
    }
    return out + format.slice(last);
  };

  const readRecords = (text) => {
    const rs = toStr(specials.RS.v);
    if (text === '') return [];
    let parts;
    if (rs === '\n') {
      parts = text.split('\n');
      if (parts.at(-1) === '') parts.pop();
    } else if (rs === '') {
      parts = text.replace(/^\n+/, '').split(/\n{2,}/);
      if (parts.at(-1) === '' || parts.at(-1) === '\n') parts.pop();
      if (parts.length && parts.at(-1).endsWith('\n')) parts[parts.length - 1] = parts.at(-1).replace(/\n+$/, '');
    } else if (rs.length === 1) {
      parts = text.split(rs);
      if (parts.at(-1) === '' || parts.at(-1) === '\n') parts.pop();
    } else {
      parts = text.split(regexFor(rs));
      if (parts.at(-1) === '' || parts.at(-1) === '\n') parts.pop();
    }
    return parts;
  };

  const substitute = async (node, env, global) => {
    const [reNode, replNode, targetNode] = node.args;
    const re = reNode.t === 'regex' ? regexFor(reNode.v, 'g') : regexFor(toStr(await ev(reNode, env)), 'g');
    const repl = toStr(await ev(replNode, env));
    const target = targetNode ?? { t: 'field', e: { t: 'num', v: 0 } };
    const original = toStr(await ev(target, env));
    let count = 0;
    const result = original.replace(re, (...args) => {
      const match = args[0];
      if (!global && count > 0) return match;
      count++;
      let out = '';
      for (let i = 0; i < repl.length; i++) {
        if (repl[i] === '\\' && repl[i + 1] === '&') {
          out += '&';
          i++;
        } else if (repl[i] === '\\' && repl[i + 1] === '\\') {
          out += '\\';
          i++;
        } else if (repl[i] === '&') out += match;
        else out += repl[i];
      }
      return out;
    });
    if (count > 0 && lvalueNode(target)) await assignTo(target, new StrNum(result).looks ? new StrNum(result) : result, env);
    return count;
  };
  const lvalueNode = (node) => node.t === 'var' || node.t === 'index' || node.t === 'field';

  const assignTo = async (target, value, env) => {
    if (target.t === 'var') setVar(target.name, value);
    else if (target.t === 'index') getArray(target.name).map.set(await keyOf(target.subs, env), value);
    else if (target.t === 'field') setField(Math.trunc(toNum(await ev(target.e, env))), value);
    return value;
  };

  const readInputLine = async () => {
    for (;;) {
      if (!state.current) {
        if (state.argIndex >= options.operands.length + 1) return false;
        const operands = [...argvArr.map.entries()].filter(([k]) => k !== '0').sort((a, b) => Number(a[0]) - Number(b[0])).map(([, v]) => toStr(v));
        if (state.argIndex > operands.length) return false;
        const arg = operands[state.argIndex - 1];
        state.argIndex++;
        if (arg === undefined || arg === '') continue;
        const assign = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(arg);
        if (assign) {
          setVar(assign[1], new StrNum(assign[2].replace(/\\(.)/g, (m, ch) => ({ n: '\n', t: '\t', '\\': '\\' }[ch] ?? ch))));
          continue;
        }
        let text;
        if (arg === '-') text = ctx.stdin;
        else {
          try {
            text = decode(ctx.fs.readFileSync(abs(ctx, arg)));
          } catch {
            ctx.stderr(`awk: cannot open "${arg}" (No such file or directory)\n`);
            state.exitCode = 2;
            continue;
          }
        }
        state.current = { records: readRecords(text), index: 0 };
        state.fnr = 0;
        specials.FILENAME.v = arg === '-' ? '' : arg;
        state.usedInput = true;
      }
      if (state.current.index < state.current.records.length) {
        const record = state.current.records[state.current.index++];
        state.nr++;
        state.fnr++;
        setRecord(record);
        return true;
      }
      state.current = null;
    }
  };
  state.argIndex = 1;
  state.current = null;
  state.usedInput = false;
  const hasFileOperands = options.operands.some((operand) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(operand));
  if (!hasFileOperands) {
    const text = ctx.stdin;
    state.stdinPending = text;
    options.operands.push('-');
    argvArr.map.set(String(options.operands.length), new StrNum('-'));
    cell('ARGC').v = options.operands.length + 1;
  }

  const getlineFrom = async (node, env) => {
    if (node.file) {
      const name = toStr(await ev(node.file, env));
      let reader = readers.get(name);
      if (!reader) {
        let text;
        try {
          text = name === '-' || name === '/dev/stdin' ? ctx.stdin : decode(ctx.fs.readFileSync(abs(ctx, name)));
        } catch {
          return -1;
        }
        reader = { records: readRecords(text), index: 0 };
        readers.set(name, reader);
      }
      if (reader.index >= reader.records.length) return 0;
      const record = reader.records[reader.index++];
      if (node.target) await assignTo(node.target, new StrNum(record), env);
      else setRecord(record);
      return 1;
    }
    const ok = await readInputLine();
    if (!ok) return 0;
    if (node.target) {
      await assignTo(node.target, new StrNum(state.record), env);
    }
    return 1;
  };

  const callUser = async (name, argNodes, env) => {
    const fn = program.funcs.get(name);
    if (!fn) throw new AwkError(`calling undefined function ${name}`);
    if (frames.length > 200) throw new AwkError('function call nesting too deep');
    const frame = new Map();
    for (let k = 0; k < fn.params.length; k++) {
      const node = argNodes[k];
      if (node === undefined) frame.set(fn.params[k], { v: undefined });
      else if (node.t === 'var') {
        const source = lookup(node.name);
        if (source.v instanceof AwkArray || source.v === undefined) frame.set(fn.params[k], source);
        else frame.set(fn.params[k], { v: await ev(node, env) });
      } else frame.set(fn.params[k], { v: await ev(node, env) });
    }
    frames.push(frame);
    try {
      await exec(fn.body, env);
      return undefined;
    } catch (error) {
      if (error instanceof ReturnSignalAwk) return error.value;
      throw error;
    } finally {
      frames.pop();
    }
  };

  const callBuiltin = async (node, env) => {
    const { name, args } = node;
    const val = async (k) => ev(args[k], env);
    switch (name) {
      case 'length': {
        if (!args.length) return state.record.length === 0 ? 0 : [...(getField(0).s)].length;
        if (args[0].t === 'var') {
          const c = lookup(args[0].name);
          if (c.v instanceof AwkArray) return c.v.map.size;
        }
        return [...toStr(await val(0))].length;
      }
      case 'substr': {
        const s = [...toStr(await val(0))];
        let start = Math.round(toNum(await val(1)));
        let len = args.length > 2 ? Math.round(toNum(await val(2))) : Infinity;
        if (Number.isNaN(start)) start = 1;
        let end = len === Infinity ? s.length + 1 : start + len;
        if (start < 1) start = 1;
        if (end > s.length + 1) end = s.length + 1;
        return end > start ? s.slice(start - 1, end - 1).join('') : '';
      }
      case 'index': {
        const hay = toStr(await val(0));
        const needle = toStr(await val(1));
        return hay.indexOf(needle) + 1;
      }
      case 'split': {
        const text = toStr(await val(0));
        const arr = getArray(args[1].name);
        let fs = args.length > 2 ? (args[2].t === 'regex' ? args[2].v : toStr(await val(2))) : toStr(specials.FS.v);
        if (args.length > 2 && args[2].t === 'regex') fs = fs.length === 1 ? '[' + fs + ']' : fs;
        arr.map.clear();
        const parts = splitFields(text, fs);
        parts.forEach((p, k) => arr.map.set(String(k + 1), p));
        return parts.length;
      }
      case 'sub': return substitute(node, env, false);
      case 'gsub': return substitute(node, env, true);
      case 'match': {
        const s = toStr(await val(0));
        const re = args[1].t === 'regex' ? regexFor(args[1].v) : regexFor(toStr(await val(1)));
        const m = re.exec(s);
        specials.RSTART.v = m ? m.index + 1 : 0;
        specials.RLENGTH.v = m ? m[0].length : -1;
        if (args[2] && args[2].t === 'var') {
          const arr = getArray(args[2].name);
          arr.map.clear();
          if (m) m.forEach((g, k) => arr.map.set(String(k), new StrNum(g ?? '')));
        }
        return specials.RSTART.v;
      }
      case 'sprintf': {
        const values = [];
        for (let k = 0; k < args.length; k++) values.push(await val(k));
        return awkSprintf(values);
      }
      case 'sin': return Math.sin(toNum(await val(0)));
      case 'cos': return Math.cos(toNum(await val(0)));
      case 'atan2': return Math.atan2(toNum(await val(0)), toNum(await val(1)));
      case 'exp': return Math.exp(toNum(await val(0)));
      case 'log': return Math.log(toNum(await val(0)));
      case 'sqrt': return Math.sqrt(toNum(await val(0)));
      case 'int': return Math.trunc(toNum(await val(0)));
      case 'rand': {
        state.randSeed = (state.randSeed * 1103515245 + 12345) & 0x7fffffff;
        return state.randSeed / 0x80000000;
      }
      case 'srand': {
        const prev = state.seed ?? 0;
        state.seed = args.length ? toNum(await val(0)) : Math.floor(Date.now() / 1000);
        state.randSeed = state.seed || 1;
        return prev;
      }
      case 'tolower': return toStr(await val(0)).toLowerCase();
      case 'toupper': return toStr(await val(0)).toUpperCase();
      case 'system': {
        const command = toStr(await val(0));
        return ctx.exec(['sh', '-c', command]);
      }
      case 'close': {
        const target = toStr(await val(0));
        readers.delete(target);
        return 0;
      }
      case 'fflush': return 0;
      case 'systime': return Math.floor(Date.now() / 1000);
      case 'and': return Number(BigInt(Math.trunc(toNum(await val(0)))) & BigInt(Math.trunc(toNum(await val(1)))));
      case 'or': return Number(BigInt(Math.trunc(toNum(await val(0)))) | BigInt(Math.trunc(toNum(await val(1)))));
      case 'xor': return Number(BigInt(Math.trunc(toNum(await val(0)))) ^ BigInt(Math.trunc(toNum(await val(1)))));
      case 'lshift': return toNum(await val(0)) * 2 ** toNum(await val(1));
      case 'rshift': return Math.floor(toNum(await val(0)) / 2 ** toNum(await val(1)));
      case 'compl': return ~Math.trunc(toNum(await val(0)));
      default: throw new AwkError(`function ${name} is not supported`);
    }
  };

  const ev = async (node, env) => {
    switch (node.t) {
      case 'num': return node.v;
      case 'str': return node.v;
      case 'regex': return regexFor(node.v).test(state.record) ? 1 : 0;
      case 'paren': return ev(node.e, env);
      case 'group': return (await Promise.all(node.list.map((e) => ev(e, env)))).map((v) => toStr(v)).join(toStr(specials.SUBSEP.v));
      case 'var': return getVar(node.name);
      case 'field': return getField(Math.trunc(toNum(await ev(node.e, env))));
      case 'index': {
        const arr = getArray(node.name);
        const key = await keyOf(node.subs, env);
        if (!arr.map.has(key)) arr.map.set(key, undefined);
        return arr.map.get(key);
      }
      case 'assign': {
        let value = await ev(node.value, env);
        if (node.op !== '=') {
          const current = toNum(await ev(node.target, env));
          const rhs = toNum(value);
          const op = node.op[0];
          value = op === '+' ? current + rhs : op === '-' ? current - rhs : op === '*' ? current * rhs : op === '/' ? (rhs === 0 ? divZero() : current / rhs) : op === '%' ? (rhs === 0 ? divZero() : current % rhs) : current ** rhs;
        } else if (value instanceof StrNum) value = new StrNum(value.s);
        return assignTo(node.target, value, env);
      }
      case 'cond': return toBool(await ev(node.cond, env)) ? ev(node.a, env) : ev(node.b, env);
      case 'or': return toBool(await ev(node.l, env)) || toBool(await ev(node.r, env)) ? 1 : 0;
      case 'and': return toBool(await ev(node.l, env)) && toBool(await ev(node.r, env)) ? 1 : 0;
      case 'not': return toBool(await ev(node.e, env)) ? 0 : 1;
      case 'neg': return -toNum(await ev(node.e, env));
      case 'pos': return toNum(await ev(node.e, env));
      case 'in': {
        const key = node.key.t === 'multikey' ? await keyOf(node.key.list, env) : toStr(await ev(node.key, env), '%.6g');
        return getArray(node.array).map.has(key) ? 1 : 0;
      }
      case 'match': {
        const left = toStr(await ev(node.l, env));
        const re = node.r.t === 'regex' ? regexFor(node.r.v) : regexFor(toStr(await ev(node.r, env)));
        return re.test(left) !== node.neg ? 1 : 0;
      }
      case 'cmp': {
        const r = compareValues(await ev(node.l, env), await ev(node.r, env));
        return ({ '<': r < 0, '<=': r <= 0, '==': r === 0, '!=': r !== 0, '>': r > 0, '>=': r >= 0 }[node.op]) ? 1 : 0;
      }
      case 'concat': return toStr(await ev(node.l, env)) + toStr(await ev(node.r, env));
      case 'bin': {
        const a = toNum(await ev(node.l, env));
        const b = toNum(await ev(node.r, env));
        switch (node.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return b === 0 ? divZero() : a / b;
          case '%': return b === 0 ? divZero() : a % b;
          default: return a ** b;
        }
      }
      case 'incr': {
        const before = toNum(await ev(node.target, env));
        const after = node.op === '++' ? before + 1 : before - 1;
        await assignTo(node.target, after, env);
        return node.prefix ? after : before;
      }
      case 'call': return callUser(node.name, node.args, env);
      case 'builtin': return callBuiltin(node, env);
      case 'getline': return getlineFrom(node, env);
      case 'cmdgetline': {
        const cmd = toStr(await ev(node.cmd, env));
        let reader = readers.get('|' + cmd);
        if (!reader) {
          const result = await ctx.exec(['sh', '-c', cmd], { capture: true, stdin: '' });
          reader = { records: readRecords(result.stdout), index: 0 };
          readers.set('|' + cmd, reader);
        }
        if (reader.index >= reader.records.length) return 0;
        const record = reader.records[reader.index++];
        if (node.target) await assignTo(node.target, new StrNum(record), env);
        else {
          setRecord(record);
          state.nr++;
        }
        return 1;
      }
      default: throw new AwkError(`cannot evaluate ${node.t}`);
    }
  };
  const divZero = () => {
    throw new AwkError('division by zero');
  };

  let steps = 0;
  const exec = async (stmt, env) => {
    if (++steps % 2000 === 0) {
      if (ctx.signal?.aborted) throw Object.assign(new Error('cancelled'), { cancelled: true });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    switch (stmt.t) {
      case 'block':
        for (const s of stmt.body) await exec(s, env);
        return;
      case 'expr':
        await ev(stmt.e, env);
        return;
      case 'print': {
        const parts = [];
        if (!stmt.args.length) parts.push(state.record);
        else for (const a of stmt.args) {
          const v = await ev(a, env);
          parts.push(typeof v === 'number' ? toStr(v, toStr(specials.OFMT.v)) : toStr(v));
        }
        await outputTo(stmt.redirect, parts.join(toStr(specials.OFS.v)) + toStr(specials.ORS.v), env);
        return;
      }
      case 'printf': {
        const values = [];
        for (const a of stmt.args) values.push(await ev(a, env));
        await outputTo(stmt.redirect, awkSprintf(values), env);
        return;
      }
      case 'if':
        if (toBool(await ev(stmt.cond, env))) await exec(stmt.then, env);
        else if (stmt.otherwise) await exec(stmt.otherwise, env);
        return;
      case 'while':
        while (toBool(await ev(stmt.cond, env))) {
          try {
            await exec(stmt.body, env);
          } catch (error) {
            if (error instanceof BreakSignal) break;
            if (error instanceof ContinueSignal) continue;
            throw error;
          }
        }
        return;
      case 'dowhile':
        do {
          try {
            await exec(stmt.body, env);
          } catch (error) {
            if (error instanceof BreakSignal) break;
            if (error instanceof ContinueSignal) continue;
            throw error;
          }
        } while (toBool(await ev(stmt.cond, env)));
        return;
      case 'for':
        if (stmt.init) await exec(stmt.init, env);
        while (!stmt.cond || toBool(await ev(stmt.cond, env))) {
          try {
            await exec(stmt.body, env);
          } catch (error) {
            if (error instanceof BreakSignal) break;
            if (!(error instanceof ContinueSignal)) throw error;
          }
          if (stmt.step) await exec(stmt.step, env);
        }
        return;
      case 'forin': {
        const arr = getArray(stmt.array);
        for (const key of [...arr.map.keys()]) {
          if (!arr.map.has(key)) continue;
          setVar(stmt.name, new StrNum(key));
          try {
            await exec(stmt.body, env);
          } catch (error) {
            if (error instanceof BreakSignal) break;
            if (!(error instanceof ContinueSignal)) throw error;
          }
        }
        return;
      }
      case 'break': throw new BreakSignal();
      case 'continue': throw new ContinueSignal();
      case 'next': throw new NextSignal();
      case 'nextfile':
        state.current = null;
        throw new NextSignal();
      case 'exit':
        throw new ExitSignalAwk(stmt.value ? Math.trunc(toNum(await ev(stmt.value, env))) : null);
      case 'return': throw new ReturnSignalAwk(stmt.value ? await ev(stmt.value, env) : undefined);
      case 'delete': {
        const arr = getArray(stmt.name);
        if (stmt.subs) arr.map.delete(await keyOf(stmt.subs, env));
        else arr.map.clear();
        return;
      }
      default: throw new AwkError(`cannot execute ${stmt.t}`);
    }
  };

  let exitRequested = null;
  const runBlocks = async (blocks) => {
    for (const block of blocks) await exec(block, null);
  };
  const guard = async (fn) => {
    try {
      await fn();
    } catch (error) {
      if (error instanceof ExitSignalAwk) {
        exitRequested = error.code ?? exitRequested ?? 0;
        return true;
      }
      if (error instanceof NextSignal || error instanceof BreakSignal || error instanceof ContinueSignal) return false;
      throw error;
    }
    return false;
  };
  let stop = await guard(() => runBlocks(program.begin));
  if (!stop && (program.rules.length || program.end.length)) {
    while (!stop && (await readInputLine())) {
      for (const rule of program.rules) {
        let hit;
        if (!rule.pattern) hit = true;
        else if (rule.pattern2) {
          if (rule.active) {
            hit = true;
            if (toBool(await ev(rule.pattern2, null))) rule.active = false;
          } else if (toBool(await ev(rule.pattern, null))) {
            hit = true;
            rule.active = !toBool(await ev(rule.pattern2, null));
          } else hit = false;
        } else hit = toBool(await ev(rule.pattern, null));
        if (!hit) continue;
        let skip = false;
        const result = await (async () => {
          try {
            if (rule.action) await exec(rule.action, null);
            else stdoutWrite(state.record + toStr(specials.ORS.v));
            return false;
          } catch (error) {
            if (error instanceof NextSignal) {
              skip = true;
              return false;
            }
            if (error instanceof ExitSignalAwk) {
              exitRequested = error.code ?? exitRequested ?? 0;
              return true;
            }
            throw error;
          }
        })();
        if (result) {
          stop = true;
          break;
        }
        if (skip) break;
      }
    }
  }
  if (exitRequested === null || program.end.length) {
    await guard(() => runBlocks(program.end));
  }
  for (const [target, entry] of files) {
    ctx.fs.appendFileSync(abs(ctx, target), entry.text);
  }
  for (const [cmd, input] of pipes) await ctx.exec(['sh', '-c', cmd], { stdin: input });
  return exitRequested ?? state.exitCode;
};

export const awk = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'V', args: 'Ffv', permute: false, long: { '--field-separator': 'F:', '--file': 'f:', '--assign': 'v:', '--version': 'V' } });
  if (parsed.error) {
    ctx.stderr(`awk: ${parsed.error}\n`);
    return 2;
  }
  const { opts, lists } = parsed;
  if (opts.V) {
    ctx.stdout('awk version 20240728 (thebird)\n');
    return 0;
  }
  let rest = parsed.rest;
  let source;
  if (lists.f) {
    try {
      source = lists.f.map((f) => decode(ctx.fs.readFileSync(abs(ctx, f)))).join('\n');
    } catch (error) {
      ctx.stderr(`awk: can't open file ${lists.f[0]}\n`);
      return 2;
    }
  } else {
    if (!rest.length) {
      ctx.stderr('usage: awk [-F fs][-v var=value][prog | -f progfile][file ...]\n');
      return 2;
    }
    source = rest[0];
    rest = rest.slice(1);
  }
  let program;
  try {
    program = parseProgram(source);
  } catch (error) {
    if (error instanceof AwkError) {
      ctx.stderr(`awk: ${error.message}\n`);
      return 2;
    }
    throw error;
  }
  const assigns = (lists.v ?? []).map((assign) => {
    const at = assign.indexOf('=');
    return [assign.slice(0, at), assign.slice(at + 1).replace(/\\(.)/g, (m, ch) => ({ n: '\n', t: '\t', '\\': '\\' }[ch] ?? ch))];
  });
  const options = { assigns, operands: rest.slice() };
  if (opts.F !== undefined) assigns.push(['FS', opts.F === 't' ? '\t' : opts.F.replace(/\\t/g, '\t')]);
  try {
    return await runAwk(ctx, program, options);
  } catch (error) {
    if (error instanceof AwkError) {
      ctx.stderr(`awk: ${error.message}\n`);
      return 2;
    }
    throw error;
  }
};

export const awkCommands = { awk, gawk: awk, mawk: awk, nawk: awk };
