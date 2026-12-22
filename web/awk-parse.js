import { wholeText } from './byte-text.js';

const byteOf = (code) => String.fromCharCode(code < 0x80 ? code : 0xdc00 + code);
const SIMPLE = { '"': '"', '\\': '\\', '/': '/', a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
const ESCAPE = /^(?:([0-7]{1,3})|x([0-9a-fA-F]{1,2}))/;

export const awkString = (text) => wholeText(text.replace(/\\(\n|[0-7]{1,3}|x[0-9a-fA-F]{1,2}|[^])/g, (whole, rest) => {
  if (rest === '\n') return '';
  const [, octal, hex] = ESCAPE.exec(rest) ?? [];
  if (octal ?? hex) return byteOf((octal ? Number.parseInt(octal, 8) : Number.parseInt(hex, 16)) & 0xff);
  return SIMPLE[rest] ?? whole;
}));

const KEYWORDS = new Set(['BEGIN', 'END', 'function', 'func', 'if', 'else', 'while', 'for', 'do', 'break', 'continue', 'next', 'nextfile', 'exit', 'return', 'delete', 'in', 'getline', 'print', 'printf']);
export const BUILTINS = {
  length: [0, 1], substr: [2, 3], index: [2, 2], split: [2, 4], sub: [2, 3], gsub: [2, 3], match: [2, 3], sprintf: [1, Infinity],
  sin: [1, 1], cos: [1, 1], atan2: [2, 2], exp: [1, 1], log: [1, 1], sqrt: [1, 1], int: [1, 1], rand: [0, 0], srand: [0, 1],
  tolower: [1, 1], toupper: [1, 1], system: [1, 1], close: [1, 2], fflush: [0, 1],
  systime: [0, 0], mktime: [1, 2], strftime: [0, 3],
  gensub: [3, 4], strtonum: [1, 1], and: [2, Infinity], or: [2, Infinity], xor: [2, Infinity], lshift: [2, 2], rshift: [2, 2], compl: [1, 1],
  asort: [1, 3], asorti: [1, 3], typeof: [1, 1], isarray: [1, 1], patsplit: [2, 4],
};
const EXTRA = new Set(['systime', 'mktime', 'strftime', 'gensub', 'strtonum', 'and', 'or', 'xor', 'lshift', 'rshift', 'compl', 'asort', 'asorti', 'typeof', 'isarray', 'patsplit']);
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '^=', '**=']);
const COMPARE = new Set(['<', '<=', '!=', '==', '>', '>=']);
const OPERATOR = /&&|\|\||\+\+|--|\*\*=|\*\*|[-+*/%^]=|[<>=!]=|!~|>>|[-+*/%^<>=!~?:,;(){}[\]$|]/y;
const NUMBER = /0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
const NAME = /[A-Za-z_]\w*/y;
const BLANK = /(?:[ \t\r\f]+|\\\r?\n|#[^\n]*)+/y;

export class AwkSyntax extends Error {}

export const parseAwk = (source) => {
  const own = new Set([...source.matchAll(/\bfunc(?:tion)?[ \t]+([A-Za-z_]\w*)/g)].map(([, name]) => name));
  const functions = new Map();
  let at = 0;
  let line = 1;
  let token = null;
  let narrow = false;
  let inside = 'rule';
  let loops = 0;

  const refuse = (message, where = line) => {
    throw new AwkSyntax(`awk: line ${where}: ${message}\n`);
  };
  const matched = (pattern) => {
    pattern.lastIndex = at;
    return pattern.exec(source)?.[0] ?? null;
  };
  const newlinesIn = (text) => text.split('\n').length - 1;
  const scan = () => {
    const gap = matched(BLANK);
    if (gap) {
      at += gap.length;
      line += newlinesIn(gap);
    }
    const start = at;
    const make = (type, text, value = text) => {
      at = start + text.length;
      return { type, value, text, start, line };
    };
    if (at >= source.length) return { type: 'end', value: '', text: '', start, line };
    const char = source[at];
    if (char === '\n') {
      const made = make('newline', char);
      line++;
      return made;
    }
    if (char === '"') {
      let stop = at + 1;
      while (stop < source.length && source[stop] !== '"' && source[stop] !== '\n') stop += source[stop] === '\\' ? 2 : 1;
      if (source[stop] !== '"') refuse(`runaway string constant ${source.slice(at, stop).slice(0, 10)} ...`);
      const text = source.slice(at, stop + 1);
      line += newlinesIn(text);
      return make('string', text, awkString(text.slice(1, -1)));
    }
    const number = matched(NUMBER);
    if (number) return make('number', number, Number(number));
    const name = matched(NAME);
    if (name) {
      if (KEYWORDS.has(name)) return make(name === 'func' ? 'function' : name, name);
      const made = make(Object.hasOwn(BUILTINS, name) && !own.has(name) ? 'builtin' : 'name', name);
      made.calls = source[at] === '(';
      if (made.type === 'builtin' && EXTRA.has(name) && !/^[ \t]*\(/.test(source.slice(at))) made.type = 'name';
      return made;
    }
    const operator = matched(OPERATOR);
    if (operator) return make(operator, operator);
    throw new AwkSyntax(`awk: ${line}: unexpected character '${String.fromCodePoint(source.codePointAt(at))}'\n`);
  };
  const advance = () => {
    const passed = token;
    token = scan();
    return passed;
  };
  const mark = () => ({ at, line, token });
  const back = (state) => {
    ({ at, line, token } = state);
  };
  const unexpected = () => {
    if (token.type === 'end') refuse('missing } near end of file', token.line + 1);
    refuse(`syntax error at or near ${token.type === 'newline' ? 'end of line' : token.text}`, token.line);
  };
  const is = (type) => token.type === type;
  const take = (type) => {
    if (!is(type)) return false;
    advance();
    return true;
  };
  const expect = (type) => {
    if (is(type)) return advance();
    if (type === ')' && !is('end')) refuse(`missing ) near ${is('newline') ? 'end of line' : token.text}`, token.line);
    return unexpected();
  };
  const closing = () => {
    if (!take(')')) unexpected();
  };
  const newlines = () => {
    while (is('newline')) advance();
  };
  const endings = () => {
    while (is('newline') || is(';')) advance();
  };
  const wide = (run) => {
    const before = narrow;
    narrow = false;
    const result = run();
    narrow = before;
    return result;
  };

  const regex = () => {
    at = token.start + 1;
    let text = '';
    let set = false;
    for (;;) {
      const char = source[at];
      if (char === undefined || char === '\n') refuse(`runaway regular expression /${text.slice(0, 10)} ...`);
      if (char === '\\' && at + 1 < source.length) {
        text += source[at + 1] === '/' ? '/' : source.slice(at, at + 2);
        at += 2;
        continue;
      }
      if (char === '/' && !set) break;
      if (char === '[' && !set) {
        set = source.slice(at + 1).replace(/^\^?\]?/, '').split('\n')[0].includes(']');
        if (set) {
          const opening = /^\[\^?\]?/.exec(source.slice(at))[0];
          text += opening;
          at += opening.length;
          continue;
        }
      } else if (char === '[' && /^\[([:.=])[^\]\n]*\1\]/.test(source.slice(at))) {
        const named = /^\[([:.=])[^\]\n]*\1\]/.exec(source.slice(at))[0];
        text += named;
        at += named.length;
        continue;
      } else if (char === ']') set = false;
      text += char;
      at++;
    }
    at++;
    token = scan();
    return { k: 're', v: text };
  };

  const list = (close) => wide(() => {
    const items = [];
    newlines();
    while (!is(close)) {
      items.push(expression());
      newlines();
      if (!is(close)) {
        if (!is(',')) expect(close);
        advance();
        newlines();
        if (is(close)) unexpected();
      }
    }
    advance();
    return items;
  });

  const isPlace = (node) => node.k === 'var' || node.k === 'index' || node.k === 'field';
  const place = () => {
    if (take('$')) return { k: 'field', e: fieldOperand() };
    if (!is('name')) unexpected();
    const { value } = advance();
    if (!take('[')) return { k: 'var', name: value };
    const subs = list(']');
    if (!subs.length) unexpected();
    return { k: 'index', name: value, subs };
  };
  const fieldOperand = () => {
    for (const sign of ['++', '--']) if (take(sign)) return { k: 'step', by: sign === '++' ? 1 : -1, prefix: true, to: place() };
    if (is('-') || is('+') || is('!')) return { k: { '-': 'neg', '+': 'plus', '!': 'not' }[advance().type], e: fieldOperand() };
    return operand();
  };

  const getlineTail = (from) => {
    const to = is('$') || (is('name') && !token.calls) ? place() : null;
    if (from) return { k: 'getline', kind: 'cmd', from, to };
    if (take('<')) return { k: 'getline', kind: 'file', from: fieldOperand(), to };
    return { k: 'getline', kind: 'main', to };
  };

  const builtin = () => {
    const { value: name, line: where } = advance();
    if (!is('(')) {
      if (name === 'length') return { k: 'fn', name, args: [] };
      unexpected();
    }
    advance();
    const args = list(')');
    const [least, most] = BUILTINS[name];
    if (args.length < least || args.length > most) refuse(`wrong number of arguments in call to ${name}`, where);
    return { k: 'fn', name, args };
  };

  const operand = () => {
    switch (token.type) {
      case 'number':
        return { k: 'num', v: advance().value };
      case 'string':
        return { k: 'str', v: advance().value };
      case '/':
      case '/=':
        return regex();
      case 'builtin':
        return builtin();
      case '(': {
        advance();
        const items = list(')');
        if (!items.length) unexpected();
        if (items.length === 1) return { k: 'group', e: items[0] };
        if (!is('in')) unexpected();
        return { k: 'tuple', items };
      }
      case 'name':
        if (token.calls) {
          const { value: name, line: where } = advance();
          advance();
          return { k: 'call', name, args: list(')'), line: where };
        }
        return place();
      case '$':
        return place();
      default:
        return unexpected();
    }
  };

  const postfix = () => {
    if (is('getline')) {
      advance();
      return getlineTail(null);
    }
    if (is('-') || is('+') || is('!')) return unary();
    for (const sign of ['++', '--']) if (take(sign)) return { k: 'step', by: sign === '++' ? 1 : -1, prefix: true, to: place() };
    const node = operand();
    if (!isPlace(node)) return node;
    if (ASSIGN.has(token.type)) {
      const op = advance().type;
      newlines();
      return { k: 'assign', op: op === '**=' ? '^' : op.slice(0, -1), to: node, e: expression() };
    }
    for (const sign of ['++', '--']) if (take(sign)) return { k: 'step', by: sign === '++' ? 1 : -1, prefix: false, to: node };
    return node;
  };
  const power = () => {
    const base = postfix();
    if (!is('^') && !is('**')) return base;
    advance();
    newlines();
    const sign = is('-') || is('+') ? advance().type : null;
    const raised = power();
    return { k: 'bin', op: '^', a: base, b: sign === '-' ? { k: 'neg', e: raised } : raised };
  };
  const unary = () => {
    if (is('!')) {
      advance();
      return { k: 'not', e: unary() };
    }
    if (is('-') || is('+')) return { k: advance().type === '-' ? 'neg' : 'plus', e: unary() };
    return power();
  };
  const chain = (next, types) => () => {
    let left = next();
    while (types.includes(token.type)) {
      const op = advance().type;
      newlines();
      left = { k: 'bin', op, a: left, b: next() };
    }
    return left;
  };
  const product = chain(unary, ['*', '/', '%']);
  const additive = chain(product, ['+', '-']);
  const STARTS = new Set(['number', 'string', 'name', 'builtin', '$', '!', '(', '++', '--']);
  const concatenation = () => {
    let left = additive();
    while (STARTS.has(token.type)) left = { k: 'cat', a: left, b: additive() };
    return left;
  };
  const piped = (left) => {
    let node = left;
    while (is('|')) {
      const state = mark();
      advance();
      if (!is('getline')) {
        back(state);
        break;
      }
      advance();
      node = getlineTail(node);
    }
    return node;
  };
  const comparison = () => {
    const left = piped(concatenation());
    if (!COMPARE.has(token.type) || (narrow && is('>'))) return left;
    const op = advance().type;
    newlines();
    return piped({ k: 'cmp', op, a: left, b: concatenation() });
  };
  const matching = () => {
    let left = comparison();
    while (is('~') || is('!~')) {
      const negated = advance().type === '!~';
      newlines();
      left = { k: 'match', negated, a: left, b: comparison() };
    }
    return left;
  };
  const membership = () => {
    let left = matching();
    while (is('in')) {
      advance();
      const { value } = expect('name');
      left = { k: 'in', subs: left.k === 'tuple' ? left.items : [left], name: value };
    }
    if (left.k === 'tuple') unexpected();
    return left;
  };
  const logical = (next, type, kind) => () => {
    let left = next();
    while (is(type)) {
      advance();
      newlines();
      left = { k: kind, a: left, b: next() };
    }
    return left;
  };
  const conjunction = logical(membership, '&&', 'and');
  const disjunction = logical(conjunction, '||', 'or');
  const expression = () => {
    const test = disjunction();
    if (!is('?')) return test;
    advance();
    newlines();
    const yes = expression();
    newlines();
    expect(':');
    newlines();
    return { k: 'cond', test, yes, no: expression() };
  };

  const closes = () => is(';') || is('newline') || is('}') || is('end');
  const printed = () => closes() || is('>') || is('>>') || is('|');
  const output = () => {
    const kind = advance().type;
    let args = null;
    narrow = true;
    if (is('(')) {
      const state = mark();
      advance();
      const items = list(')');
      if (printed()) args = items;
      else back(state);
    }
    if (args === null) {
      args = [];
      while (!printed()) {
        args.push(expression());
        if (!is(',')) break;
        advance();
        newlines();
        if (printed()) unexpected();
      }
    }
    if (kind === 'printf' && !args.length) unexpected();
    let to = null;
    if (is('>') || is('>>') || is('|')) {
      const mode = advance().type;
      to = { mode, e: concatenation() };
    }
    narrow = false;
    return { k: kind, args, to };
  };

  const simple = () => {
    if (is('print') || is('printf')) return output();
    if (is('delete')) {
      advance();
      const bare = is('(');
      if (bare) advance();
      const { value } = expect('name');
      const subs = take('[') ? list(']') : null;
      if (bare) expect(')');
      return { k: 'delete', name: value, subs };
    }
    return { k: 'expr', e: expression() };
  };
  const finish = () => {
    if (is(';') || is('newline')) {
      advance();
      return;
    }
    if (!is('}') && !is('end')) unexpected();
  };
  const body = () => {
    loops++;
    newlines();
    const inner = statement();
    loops--;
    return inner;
  };
  const leave = (kind) => {
    const { line: where } = advance();
    if ((kind === 'next' || kind === 'nextfile') && (inside === 'BEGIN' || inside === 'END')) refuse(`improper use of ${kind}`, where);
    if ((kind === 'break' || kind === 'continue') && !loops) refuse(`${kind} statement outside of loop`, where);
    finish();
    return { k: kind };
  };
  const switching = () => {
    advance();
    expect('(');
    const subject = wide(expression);
    expect(')');
    newlines();
    expect('{');
    endings();
    const cases = [];
    loops++;
    while (!is('}')) {
      const label = expect('name').value;
      if (label !== 'case' && label !== 'default') unexpected();
      const test = label === 'case' ? (is('-') || is('+') ? unary() : operand()) : null;
      expect(':');
      endings();
      const stmts = [];
      while (!is('}') && !(is('name') && (token.value === 'case' || token.value === 'default'))) {
        stmts.push(statement());
        endings();
      }
      cases.push({ test, stmts });
    }
    advance();
    loops--;
    return { k: 'switch', subject, cases };
  };
  const statement = () => {
    switch (token.type) {
      case '{':
        return block();
      case ';':
        advance();
        return { k: 'block', stmts: [] };
      case 'if': {
        advance();
        expect('(');
        const test = wide(expression);
        closing();
        newlines();
        const yes = statement();
        const state = mark();
        endings();
        if (!take('else')) {
          back(state);
          return { k: 'if', test, yes, no: null };
        }
        newlines();
        return { k: 'if', test, yes, no: statement() };
      }
      case 'while': {
        advance();
        expect('(');
        const test = wide(expression);
        closing();
        if (take(';')) return { k: 'while', test, body: { k: 'block', stmts: [] } };
        return { k: 'while', test, body: body() };
      }
      case 'do': {
        advance();
        const inner = body();
        endings();
        expect('while');
        expect('(');
        const test = wide(expression);
        closing();
        finish();
        return { k: 'do', test, body: inner };
      }
      case 'for': {
        advance();
        expect('(');
        const state = mark();
        if (is('name') && !token.calls) {
          const name = advance().value;
          if (take('in') && is('name')) {
            const array = advance().value;
            if (take(')')) return { k: 'forin', name, array, body: body() };
          }
          back(state);
        }
        const start = is(';') ? null : simple();
        expect(';');
        newlines();
        const test = is(';') ? null : wide(expression);
        expect(';');
        newlines();
        const step = is(')') ? null : simple();
        closing();
        if (take(';')) return { k: 'for', start, test, step, body: { k: 'block', stmts: [] } };
        return { k: 'for', start, test, step, body: body() };
      }
      case 'break':
      case 'continue':
      case 'next':
      case 'nextfile':
        return leave(token.type);
      case 'exit':
      case 'return': {
        const { type: kind, line: where } = advance();
        if (kind === 'return' && inside !== 'function') refuse('return outside function body', where);
        const value = closes() ? null : expression();
        finish();
        return { k: kind, e: value };
      }
      default: {
        if (is('name') && token.value === 'switch' && /^[ \t]*\(/.test(source.slice(at)) && !own.has('switch')) return switching();
        const node = simple();
        finish();
        return node;
      }
    }
  };
  const block = () => {
    expect('{');
    const stmts = [];
    endings();
    while (!is('}')) {
      if (is('end')) unexpected();
      stmts.push(statement());
      endings();
    }
    advance();
    return { k: 'block', stmts };
  };

  const definition = () => {
    advance();
    if (!is('name') && !is('builtin')) unexpected();
    const { value: name, line: where } = advance();
    if (functions.has(name)) refuse(`function ${name} multiply defined`, where);
    expect('(');
    const params = [];
    newlines();
    while (!is(')')) {
      params.push(expect('name').value);
      newlines();
      if (!is(')')) {
        if (!is(',')) expect(')');
        advance();
        newlines();
      }
    }
    advance();
    newlines();
    inside = 'function';
    functions.set(name, { name, params, body: null });
    functions.get(name).body = block();
    inside = 'rule';
  };

  const program = { begin: [], end: [], rules: [], beginFile: [], endFile: [], functions };
  token = scan();
  endings();
  while (!is('end')) {
    if (is('}')) throw new AwkSyntax(`awk: line ${token.line}: extra '}'\n`);
    if (is('function')) definition();
    else if (is('BEGIN') || is('END')) {
      const kind = advance().type;
      inside = kind;
      if (!is('{')) unexpected();
      program[kind === 'BEGIN' ? 'begin' : 'end'].push(block());
      inside = 'rule';
    } else if (is('name') && (token.value === 'BEGINFILE' || token.value === 'ENDFILE') && /^[ \t]*\{/.test(source.slice(at))) {
      const kind = advance().value;
      program[kind === 'BEGINFILE' ? 'beginFile' : 'endFile'].push(block());
    } else if (is('{')) program.rules.push({ from: null, to: null, body: block() });
    else {
      const from = expression();
      let to = null;
      if (take(',')) {
        newlines();
        to = expression();
      }
      const action = is('{') ? block() : null;
      if (!action && !is(';') && !is('newline') && !is('end')) unexpected();
      program.rules.push({ from, to, body: action });
    }
    endings();
  }
  return program;
};
