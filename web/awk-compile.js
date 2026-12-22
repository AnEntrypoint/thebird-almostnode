import { AwkSyntax } from './awk-parse.js';

export const SPECIAL = new Set(['NR', 'NF', 'FNR', 'FS', 'OFS', 'ORS', 'RS', 'RT', 'SUBSEP', 'CONVFMT', 'OFMT', 'FILENAME', 'RSTART', 'RLENGTH', 'ARGC', 'IGNORECASE', 'FPAT', 'FIELDWIDTHS']);
const SPECIAL_ARRAYS = new Set(['ENVIRON', 'ARGV', 'PROCINFO']);
const WAITING = new Set(['system', 'close', 'fflush', 'strftime', 'mktime']);
const ARRAY_ARGS = { split: [1, 3], patsplit: [1, 3], match: [2], asort: [0, 1], asorti: [0, 1], isarray: [0] };
const REGEX_ARGS = { split: 2, patsplit: 2, match: 1, sub: 0, gsub: 0, gensub: 0 };
const MATHS = { sin: 'Math.sin', cos: 'Math.cos', exp: 'Math.exp', log: 'Math.log', sqrt: 'Math.sqrt', int: 'Math.trunc' };
const FUEL = 100000;

const walk = (node, visit) => {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  if (node.k) visit(node);
  for (const value of Object.values(node)) if (value !== null && typeof value === 'object') walk(value, visit);
};

const kindsOf = (program) => {
  const arrays = new Set([...SPECIAL_ARRAYS].map((name) => `/${name}`));
  const waiting = new Set();
  const links = [];
  const calls = [];
  const globals = new Set();
  const survey = (owner, params, tree) => {
    const symbol = (name) => {
      if (params.includes(name)) return `${owner}/${name}`;
      globals.add(name);
      return `/${name}`;
    };
    walk(tree, (node) => {
      if (node.k === 'var') symbol(node.name);
      if (node.k === 'index' || node.k === 'in' || node.k === 'delete') arrays.add(symbol(node.name));
      if (node.k === 'forin') {
        arrays.add(symbol(node.array));
        symbol(node.name);
      }
      if (['for', 'while', 'do', 'forin', 'getline'].includes(node.k) || (node.k === 'fn' && WAITING.has(node.name))) waiting.add(owner);
      if (node.k === 'fn') for (const at of ARRAY_ARGS[node.name] ?? []) if (node.args[at]?.k === 'var') arrays.add(symbol(node.args[at].name));
      if (node.k === 'call') {
        const target = program.functions.get(node.name);
        if (!target) return;
        calls.push([owner, node.name]);
        if (node.args.length > target.params.length) throw new AwkSyntax(`awk: line ${node.line}: too many arguments in call to ${node.name}\n`);
        node.args.forEach((arg, at) => {
          if (arg.k === 'var') links.push([symbol(arg.name), `${node.name}/${target.params[at]}`]);
        });
      }
    });
  };
  for (const { name, params, body } of program.functions.values()) survey(name, params, body);
  for (const key of ['begin', 'end', 'rules', 'beginFile', 'endFile']) survey('', [], program[key]);
  for (let changed = true; changed;) {
    changed = false;
    for (const [one, two] of links) {
      if (arrays.has(one) === arrays.has(two)) continue;
      arrays.add(one);
      arrays.add(two);
      changed = true;
    }
    for (const [caller, called] of calls) {
      if (!waiting.has(called) || waiting.has(caller)) continue;
      waiting.add(caller);
      changed = true;
    }
  }
  return { arrays, waiting, globals };
};

const quoted = (text) => JSON.stringify(text);

export const compileAwk = (program, lines) => {
  const { arrays, waiting, globals } = kindsOf(program);
  const patterns = [];
  let scope = { name: '', params: [], temps: 0, waits: true };
  let ranges = 0;

  const temp = () => `t${scope.temps++}`;
  const isLocal = (name) => scope.params.includes(name);
  const isArray = (name) => arrays.has(isLocal(name) ? `${scope.name}/${name}` : `/${name}`);
  const misused = (name, kind) => {
    throw new AwkSyntax(`awk: line ${lines}: illegal reference to ${kind} ${name}\n`);
  };
  const arrayName = (name) => {
    if (!isLocal(name) && (SPECIAL.has(name) || program.functions.has(name))) misused(name, SPECIAL.has(name) ? 'variable' : 'function');
    return isLocal(name) ? `l_${name}` : SPECIAL_ARRAYS.has(name) ? `R.${name}` : `g_${name}`;
  };
  const scalarName = (name) => {
    if (isArray(name)) misused(name, 'array');
    if (!isLocal(name) && program.functions.has(name)) misused(name, 'function');
    return isLocal(name) ? `l_${name}` : SPECIAL.has(name) ? `R.${name}` : `g_${name}`;
  };
  const pattern = (text) => {
    let at = patterns.indexOf(text);
    if (at === -1) at = patterns.push(text) - 1;
    return `re${at}`;
  };

  const num = (node) => {
    const { c, t, raw } = gen(node);
    return t === 'n' ? c : t === 'b' ? `(${c}?1:0)` : `n(${raw ?? c})`;
  };
  const str = (node, how = 's') => {
    if (node.k === 'num' && Number.isInteger(node.v) && node.v < 1e15) return quoted(String(node.v));
    const { c, t, raw } = gen(node);
    return raw ?? (t === 's' ? c : t === 'b' ? `(${c}?"1":"0")` : `${how}(${c})`);
  };
  const val = (node) => {
    const { c, t } = gen(node);
    return t === 'b' ? `(${c}?1:0)` : c;
  };
  const truth = (node) => {
    const { c, t } = gen(node);
    return t === 'b' ? c : t === 'n' ? `(${c}!==0)` : t === 's' ? `(${c}!=="")` : `t(${c})`;
  };
  const key = (subs) => (subs.length === 1 ? (gen(subs[0]).t === 's' ? str(subs[0]) : `k(${val(subs[0])})`) : subs.map((sub) => str(sub)).join('+R.SUBSEP+'));
  const matcher = (node) => (node.k === 're' ? pattern(node.v) : node.k === 'group' ? matcher(node.e) : `rx(${str(node)})`);

  const read = (place, slot) => {
    if (place.k === 'var') return place.name === 'NF' && !isLocal('NF') ? { c: 'R.count()', t: 'n' } : { c: scalarName(place.name), t: 'v' };
    if (place.k === 'index') return { c: `at(${arrayName(place.name)},${slot ?? key(place.subs)})`, t: 'v' };
    const raw = `fld(${slot ?? num(place.e)})`;
    return { c: `look(${raw})`, t: 'v', raw };
  };
  const write = (place, value, slot) => {
    if (place.k === 'index') return `put(${arrayName(place.name)},${slot ?? key(place.subs)},${value})`;
    if (place.k === 'field') return `setf(${slot ?? num(place.e)},${value})`;
    const name = scalarName(place.name);
    if (name === 'R.NF') return `R.resize(${value})`;
    return name.startsWith('R.') ? `R.assign(${quoted(place.name)},${value})` : `(${name}=${value})`;
  };
  const slotFor = (place) => {
    if (place.k === 'var') return { slot: undefined, first: '' };
    const slot = temp();
    return { slot, first: `${slot}=${place.k === 'index' ? key(place.subs) : num(place.e)},` };
  };
  const asNumber = ({ c, t, raw }) => (t === 'n' ? c : `n(${raw ?? c})`);
  const arithmetic = (op, a, b) => (op === '^' ? `Math.pow(${a},${b})` : `(${a}${op}${b})`);
  const update = (place, op, amount) => {
    const { slot, first } = slotFor(place);
    return { c: `(${first}${write(place, arithmetic(op, asNumber(read(place, slot)), amount), slot)})`, t: 'n' };
  };
  const holding = (place, status, value) => {
    const held = temp();
    return { c: `((${held}=${status})>0?(${write(place, value)},${held}):${held})`, t: 'n' };
  };

  const comparison = ({ op, a, b }) => {
    const [one, two] = [gen(a), gen(b)];
    const sign = { '==': '===', '!=': '!==' }[op] ?? op;
    if ((one.t === 'n' || one.t === 'b') && (two.t === 'n' || two.t === 'b')) return { c: `(${num(a)}${sign}${num(b)})`, t: 'b' };
    if (one.t === 's' || two.t === 's') return { c: `(${str(a)}${sign}${str(b)})`, t: 'b' };
    return { c: `(cmp(${val(a)},${val(b)})${sign}0)`, t: 'b' };
  };

  const builtin = ({ name, args }) => {
    const array = (at) => {
      if (args[at]?.k !== 'var') throw new AwkSyntax(`awk: line ${lines}: type error in arg(${at + 1}) in call to ${name}\n`);
      return arrayName(args[at].name);
    };
    if (MATHS[name]) return { c: `${MATHS[name]}(${num(args[0])})`, t: 'n' };
    switch (name) {
      case 'length':
        if (!args.length) return { c: 'size(fld(0))', t: 'n' };
        if (args[0].k === 'var' && isArray(args[0].name)) return { c: `${arrayName(args[0].name)}.size`, t: 'n' };
        return { c: `size(${str(args[0])})`, t: 'n' };
      case 'substr':
        return { c: `sub3(${str(args[0])},${num(args[1])}${args[2] ? `,${num(args[2])}` : ''})`, t: 's' };
      case 'index':
        return { c: `R.index(${str(args[0])},${str(args[1])})`, t: 'n' };
      case 'tolower':
      case 'toupper':
        return { c: `R.${name}(${str(args[0])})`, t: 's' };
      case 'atan2':
        return { c: `Math.atan2(${num(args[0])},${num(args[1])})`, t: 'n' };
      case 'sprintf':
        return { c: `R.format(${str(args[0])},[${args.slice(1).map(val).join(',')}],"sprintf")`, t: 's' };
      case 'split':
      case 'patsplit': {
        const separator = args[2] === undefined ? 'undefined' : args[2].k === 're' ? pattern(args[2].v) : name === 'split' ? str(args[2]) : matcher(args[2]);
        return { c: `R.${name}(${str(args[0])},${array(1)},${separator}${args[3] ? `,${array(3)}` : ''})`, t: 'n' };
      }
      case 'match':
        return { c: `R.match(${str(args[0])},${matcher(args[1])}${args[2] ? `,${array(2)}` : ''})`, t: 'n' };
      case 'sub':
      case 'gsub': {
        const place = args[2] ?? { k: 'field', e: { k: 'num', v: 0 } };
        const target = place.k === 'group' ? place.e : place;
        const changed = (current) => `R.replace(${matcher(args[0])},${str(args[1])},${current},${name === 'gsub'})`;
        if (target.k !== 'var' && target.k !== 'index' && target.k !== 'field') return { c: changed(str(target)), t: 'n' };
        const { slot, first } = slotFor(target);
        const held = temp();
        const { c, raw } = read(target, slot);
        return { c: `(${first}(${held}=${changed(raw ?? `s(${c})`)})?(${write(target, 'R.result', slot)},${held}):0)`, t: 'n' };
      }
      case 'gensub':
        return { c: `R.gensub(${matcher(args[0])},${str(args[1])},${val(args[2])},${args[3] ? str(args[3]) : 'fld(0)'})`, t: 's' };
      case 'asort':
      case 'asorti':
        return { c: `R.sorted(${array(0)},${args[1] ? array(1) : 'null'},${args[2] ? str(args[2]) : '""'},${name === 'asorti'})`, t: 'n' };
      case 'isarray':
        return { c: String(args[0].k === 'var' && isArray(args[0].name)), t: 'b' };
      case 'typeof':
        return args[0].k === 'var' && isArray(args[0].name) ? { c: '"array"', t: 's' } : { c: args[0].k === 're' ? '"regexp"' : `R.kind(${val(args[0])})`, t: 's' };
      case 'and':
      case 'or':
      case 'xor':
      case 'lshift':
      case 'rshift':
      case 'compl':
        return { c: `R.bits(${quoted(name)},[${args.map(num).join(',')}])`, t: 'n' };
      case 'strftime':
        return { c: `(await R.strftime(${[args[0] ? str(args[0]) : 'undefined', args[1] ? num(args[1]) : 'undefined', args[2] ? truth(args[2]) : 'false'].join(',')}))`, t: 's' };
      default:
        return { c: `${WAITING.has(name) ? '(await ' : ''}R.${name}(${args.map((arg) => (name === 'srand' ? val(arg) : str(arg))).join(',')})${WAITING.has(name) ? ')' : ''}`, t: 'n' };
    }
  };

  const known = new WeakMap();
  const gen = (node) => {
    if (!known.has(node)) known.set(node, fresh(node));
    return known.get(node);
  };
  const fresh = (node) => {
    switch (node.k) {
      case 'num':
        return { c: node.v < 0 || Object.is(node.v, -0) ? `(${node.v})` : String(node.v), t: 'n' };
      case 'str':
        return { c: quoted(node.v), t: 's' };
      case 're':
        return { c: `${pattern(node.v)}.test(fld(0))`, t: 'b' };
      case 'group':
        return gen(node.e);
      case 'var':
      case 'index':
      case 'field':
        return read(node);
      case 'neg':
        return { c: `(-${num(node.e)})`, t: 'n' };
      case 'plus':
        return { c: num(node.e), t: 'n' };
      case 'not':
        return { c: `!${truth(node.e)}`, t: 'b' };
      case 'bin':
        return { c: arithmetic(node.op, num(node.a), num(node.b)), t: 'n' };
      case 'cat':
        return { c: `(${str(node.a)}+${str(node.b)})`, t: 's' };
      case 'cmp':
        return comparison(node);
      case 'match':
        return { c: `${node.negated ? '!' : ''}${matcher(node.b)}.test(${str(node.a)})`, t: 'b' };
      case 'and':
        return { c: `(${truth(node.a)}&&${truth(node.b)})`, t: 'b' };
      case 'or':
        return { c: `(${truth(node.a)}||${truth(node.b)})`, t: 'b' };
      case 'cond': {
        const [yes, no] = [gen(node.yes), gen(node.no)];
        const same = yes.t === no.t && yes.t !== 'b';
        return { c: `(${truth(node.test)}?${same ? yes.c : val(node.yes)}:${same ? no.c : val(node.no)})`, t: same ? yes.t : 'v' };
      }
      case 'in':
        return { c: `${arrayName(node.name)}.has(${key(node.subs)})`, t: 'b' };
      case 'assign': {
        if (node.op) return update(node.to, node.op, num(node.e));
        const { t } = gen(node.e);
        return { c: write(node.to, val(node.e)), t: t === 'n' || t === 'b' ? 'n' : t };
      }
      case 'step': {
        if (node.prefix) return update(node.to, '+', `(${node.by})`);
        const { slot, first } = slotFor(node.to);
        const held = temp();
        return { c: `(${first}${held}=${asNumber(read(node.to, slot))},${write(node.to, `${held}+(${node.by})`, slot)},${held})`, t: 'n' };
      }
      case 'fn':
        return builtin(node);
      case 'call': {
        const target = program.functions.get(node.name);
        if (!target) throw new AwkSyntax(`awk: line ${lines + 1}: function ${node.name} never defined\n`);
        const args = target.params.map((param, at) => {
          const arg = node.args[at];
          if (!arrays.has(`${node.name}/${param}`)) return arg ? val(arg) : 'undefined';
          if (!arg) return 'new Map()';
          if (arg.k !== 'var') throw new AwkSyntax(`awk: line ${node.line}: type error in arg(${at + 1}) in call to ${node.name}\n`);
          return arrayName(arg.name);
        });
        const call = `f_${node.name}(${args.join(',')})`;
        return { c: waiting.has(node.name) ? `(await ${call})` : call, t: 'v' };
      }
      case 'getline': {
        if (node.kind === 'main') return node.to ? holding(node.to, '(await R.readMain(true))', 'look(R.result)') : { c: '(await R.readMain(false))', t: 'n' };
        const status = `(await R.${node.kind === 'cmd' ? 'readCommand' : 'readFile'}(${str(node.from)},${node.to !== null}))`;
        return node.to ? holding(node.to, status, 'look(R.result)') : { c: status, t: 'n' };
      }
      default:
        throw new AwkSyntax(`awk: line ${lines}: syntax error\n`);
    }
  };

  const GUARD = `if(--fuel<0){fuel=${FUEL};await R.rest();}`;
  const effect = (node) => {
    if (node.k === 'group') return effect(node.e);
    return gen(node.k === 'step' ? { ...node, prefix: true } : node).c;
  };
  const nothing = (node) => (node === null ? '' : statement(node));
  const jump = (kind) => (scope.name || !scope.record ? `throw R.${kind};` : `return ${kind === 'NEXT' ? 1 : 2};`);
  const statement = (node) => {
    switch (node.k) {
      case 'block':
        return `{${node.stmts.map(statement).join('\n')}}`;
      case 'expr':
        return `${effect(node.e)};`;
      case 'print':
      case 'printf': {
        const text = node.k === 'print' ? `${node.args.length ? node.args.map((arg) => str(arg, 'p')).join('+s(R.OFS)+') : 'fld(0)'}+s(R.ORS)` : `R.format(${str(node.args[0])},[${node.args.slice(1).map(val).join(',')}],"printf")`;
        return node.to ? `R.send(${quoted(node.to.mode)},${str(node.to.e)},${text});` : `out(${text});`;
      }
      case 'if':
        return `if(${truth(node.test)}){${statement(node.yes)}}${node.no ? `else{${statement(node.no)}}` : ''}`;
      case 'while':
        return `while(${truth(node.test)}){${GUARD}${statement(node.body)}}`;
      case 'do':
        return `do{${GUARD}${statement(node.body)}}while(${truth(node.test)});`;
      case 'for':
        return `{${nothing(node.start)}for(;${node.test ? truth(node.test) : ''};${node.step ? inline(node.step) : ''}){${GUARD}${statement(node.body)}}}`;
      case 'forin': {
        const each = `e${scope.temps++}`;
        return `for(const ${each} of R.keys(${arrayName(node.array)})){${GUARD}${write({ k: 'var', name: node.name }, each)};${statement(node.body)}}`;
      }
      case 'switch': {
        const subject = temp();
        const tests = node.cases.map(({ test }, at) => (test ? `${test.k === 're' ? `${pattern(test.v)}.test(s(${subject}))` : `cmp(${subject},${val(test)})===0`}?${at}:` : '')).join('');
        const usual = node.cases.findIndex(({ test }) => !test);
        return `${subject}=${val(node.subject)};switch(${tests}${usual}){${node.cases.map(({ stmts }, at) => `case ${at}:${stmts.map(statement).join('\n')}`).join('\n')}}`;
      }
      case 'break':
      case 'continue':
        return `${node.k};`;
      case 'next':
        return jump('NEXT');
      case 'nextfile':
        return jump('NEXTFILE');
      case 'exit':
        return `throw R.exit(${node.e ? num(node.e) : ''});`;
      case 'return':
        return `return ${node.e ? val(node.e) : 'undefined'};`;
      case 'delete':
        return `${arrayName(node.name)}.${node.subs ? `delete(${key(node.subs)})` : 'clear()'};`;
      default:
        throw new AwkSyntax(`awk: line ${lines}: syntax error\n`);
    }
  };
  const inline = (node) => {
    if (node.k === 'expr') return effect(node.e);
    const code = statement(node);
    return code.includes('await ') ? `(await (async()=>{${code}})())` : `(()=>{${code}})()`;
  };

  const within = (own, run) => {
    const before = scope;
    scope = { params: [], temps: 0, ...own };
    const code = run();
    const temps = Array.from({ length: scope.temps }, (_, at) => `t${at}`);
    scope = before;
    return `${temps.length ? `let ${temps.join(',')};` : ''}${code}`;
  };
  const declared = [...program.functions.values()].map(({ name, params, body }) => {
    const code = within({ name, params }, () => statement(body));
    const made = params.filter((param) => arrays.has(`${name}/${param}`)).map((param) => `l_${param}??=new Map();`).join('');
    return `const f_${name}=${waiting.has(name) ? 'async' : ''}(${params.map((param) => `l_${param}`).join(',')})=>{${made}${code}};`;
  });
  const part = (blocks, record) => `async()=>{${within({ name: '', record }, () => blocks.map(statement).join('\n'))}}`;
  const slow = (() => {
    let waits = false;
    walk(program.rules, (node) => {
      if (['for', 'while', 'do', 'forin', 'getline'].includes(node.k) || (node.k === 'fn' && WAITING.has(node.name)) || (node.k === 'call' && waiting.has(node.name))) waits = true;
    });
    return waits;
  })();
  const rules = within({ name: '', record: true }, () => program.rules.map(({ from, to, body }) => {
    const action = body ? statement(body) : 'out(fld(0)+s(R.ORS));';
    if (!from) return action;
    if (!to) return `if(${truth(from)}){${action}}`;
    const on = `on${ranges++}`;
    return `if(${on}||${truth(from)}){${on}=!${truth(to)};${action}}`;
  }).join('\n'));
  const sections = { begin: part(program.begin), end: part(program.end), beginFile: part(program.beginFile), endFile: part(program.endFile) };
  const scalars = [...globals].filter((name) => !arrays.has(`/${name}`) && !SPECIAL.has(name) && !program.functions.has(name));
  const maps = [...globals].filter((name) => arrays.has(`/${name}`) && !SPECIAL_ARRAYS.has(name));
  const source = [
    '"use strict";',
    'const {n,s,p,t,k,at,put,look,cmp,size,sub3,rx,out,fld,setf}=R;',
    `let fuel=${FUEL}${scalars.map((name) => `,g_${name}`).join('')}${Array.from({ length: ranges }, (_, at) => `,on${at}=false`).join('')};`,
    ...maps.map((name) => `const g_${name}=new Map();`),
    ...patterns.map((text, at) => `const re${at}=rx(${quoted(text)});`),
    ...declared,
    `return {vars:{${scalars.map((name) => `${name}:(v)=>{g_${name}=v;}`).join(',')}},begin:${sections.begin},end:${sections.end},beginFile:${sections.beginFile},endFile:${sections.endFile},record:${slow ? 'async' : ''}()=>{${rules}}};`,
  ].join('\n');
  return { source, arrays: new Set(maps), start: new Function('R', source) };
};
