import { BufferOut, CancelSignal, ExitSignal, Input, LoopSignal, ReturnSignal, cloneVar, errorText, newVar, quoteArg } from './io.js';
import { formatPrintf } from './printf.js';
import { evalTest } from './test-cmd.js';
import { evalEscapes, evaluateArith, quoteShell } from '../sh-expand.js';
import { posix } from '../shims/path.js';

const SIGNALS = ['EXIT', 'HUP', 'INT', 'QUIT', 'ILL', 'TRAP', 'ABRT', 'BUS', 'FPE', 'KILL', 'USR1', 'SEGV', 'USR2', 'PIPE', 'ALRM', 'TERM'];

const KEYWORDS = ['if', 'then', 'else', 'elif', 'fi', 'case', 'esac', 'for', 'select', 'while', 'until', 'do', 'done', 'in', 'function', 'time', '{', '}', '!', '[[', ']]', 'coproc'];

const dq = (value) => '"' + value.replace(/(["\\$`])/g, '\\$1') + '"';

const declarationLine = (name, v) => {
  const flags = (v.arr ? 'a' : v.assoc ? 'A' : '') + (v.integer ? 'i' : '') + (v.lower ? 'l' : '') + (v.upper ? 'u' : '') + (v.readonly ? 'r' : '') + (v.exported ? 'x' : '');
  const head = `declare -${flags || '-'} ${name}`;
  if (v.arr) return `${head}=(${Object.keys(v.arr).map((k) => `[${k}]=${dq(v.arr[k])}`).join(' ')})`;
  if (v.assoc) return `${head}=(${[...v.assoc].map(([k, value]) => `[${k}]=${dq(value)}`).join(' ')} )`;
  return v.s === undefined ? head : `${head}=${dq(v.s)}`;
};

const parseFlags = (args, allowed) => {
  const flags = {};
  let i = 0;
  for (; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      i++;
      break;
    }
    if (!/^[-+][A-Za-z]+$/.test(a)) break;
    for (const ch of a.slice(1)) {
      if (!allowed.includes(ch)) return { error: `${a}: invalid option` };
      flags[ch] = a[0] === '-';
    }
  }
  return { flags, rest: args.slice(i) };
};

async function declareImpl(args, io, mode) {
  const parsed = parseFlags(args, 'aAirxpfgluntF');
  if (parsed.error) {
    this.errBash(io, `${mode}: ${parsed.error}`);
    return 2;
  }
  const { flags, rest } = parsed;
  if (mode === 'local' && !this.frames.length) {
    this.errBash(io, 'local: can only be used in a function');
    return 1;
  }
  if (flags.f || flags.F) {
    for (const name of rest) if (!this.funcs.has(name)) return 1;
    if (!rest.length) for (const name of [...this.funcs.keys()].sort()) this.out(io, flags.F ? `declare -f ${name}\n` : `${name} ()\n{\n    :\n}\n`);
    return 0;
  }
  const show = flags.p || (!rest.length && (mode === 'declare' || mode === 'export' || mode === 'readonly' || mode === 'local'));
  if (show) {
    const entries = [...this.vars].filter(([, v]) => (mode === 'export' ? v.exported : mode === 'readonly' ? v.readonly : true)).sort(([a], [b]) => (a < b ? -1 : 1));
    const wanted = rest.length ? rest : null;
    for (const [name, v] of entries) {
      if (wanted && !wanted.includes(name)) continue;
      if (!wanted && mode === 'declare' && flags.x === true && !v.exported) continue;
      this.out(io, declarationLine(name, v) + '\n');
    }
    if (wanted) for (const name of wanted) if (!this.vars.has(name)) {
      this.errBash(io, `${mode}: ${name}: not found`);
      return 1;
    }
    return 0;
  }
  let status = 0;
  const arrayArgs = this.arrayArgs;
  for (const word of rest) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[([^\]]*)\])?(\+?=)?([^]*)$/.exec(word);
    if (!m) {
      this.errBash(io, `${mode}: \`${word}': not a valid identifier`);
      status = 1;
      continue;
    }
    const [, name, key, op, valueText] = m;
    if (mode === 'local' || (mode === 'declare' && this.frames.length && !flags.g)) {
      const frame = this.frames.at(-1);
      if (frame && !frame.locals.has(name)) {
        const previous = this.vars.get(name);
        frame.locals.set(name, previous ? cloneVar(previous) : undefined);
        const fresh = newVar(undefined);
        if (previous?.exported && mode !== 'local') fresh.exported = true;
        this.vars.set(name, fresh);
      }
    }
    let v = this.vars.get(name);
    if (!v) {
      v = newVar(undefined);
      this.vars.set(name, v);
    }
    if (flags.A) {
      v.assoc = new Map();
      v.arr = null;
      v.s = undefined;
    } else if (flags.a && !v.arr) {
      v.arr = v.s === undefined ? [] : [v.s];
      v.s = undefined;
    }
    if (flags.i !== undefined) v.integer = flags.i;
    if (flags.l !== undefined) v.lower = flags.l;
    if (flags.u !== undefined) v.upper = flags.u;
    const arrayArg = op !== undefined && valueText === '' && key === undefined ? arrayArgs.find((entry) => entry.name === name) : undefined;
    if (arrayArg) {
      const append = op === '+=';
      if (!(await this.assignArray(name, arrayArg.values, append))) status = 1;
    } else if (op !== undefined) {
      if (key !== undefined) this.setElement(name, this.isAssoc(name) ? key : String(evaluateArith(key, this.arithHost())), valueText, { append: op === '+=' });
      else if (!this.setScalar(name, valueText, { append: op === '+=' })) status = 1;
    }
    v = this.vars.get(name);
    if (flags.x !== undefined || mode === 'export') v.exported = mode === 'export' ? flags.n !== true : flags.x;
    if (flags.r || mode === 'readonly') v.readonly = true;
  }
  return status;
}

const splitRead = (line, ifs, count) => {
  const isDelim = (c) => ifs.includes(c);
  const isWs = (c) => ifs.includes(c) && ' \t\n'.includes(c);
  const out = [];
  let i = 0;
  while (i < line.length && isWs(line[i])) i++;
  while (out.length < count - 1) {
    if (i >= line.length) {
      out.push('');
      continue;
    }
    let j = i;
    while (j < line.length && !isDelim(line[j])) j++;
    out.push(line.slice(i, j));
    i = j;
    if (i < line.length) {
      if (isWs(line[i])) {
        while (i < line.length && isWs(line[i])) i++;
        if (i < line.length && isDelim(line[i]) && !isWs(line[i])) {
          i++;
          while (i < line.length && isWs(line[i])) i++;
        }
      } else {
        i++;
        while (i < line.length && isWs(line[i])) i++;
      }
    }
  }
  let tail = line.slice(i);
  while (tail.length && isWs(tail.at(-1))) tail = tail.slice(0, -1);
  out.push(tail);
  return out;
};

const signalName = (spec) => {
  const text = String(spec).toUpperCase().replace(/^SIG/, '');
  if (/^\d+$/.test(text)) return SIGNALS[Number(text)] ?? text;
  return text;
};

const defaultCommandSets = (shell) => ({
  builtins: Object.keys(BUILTINS),
  commands: shell.host.commands.names(),
});

const lookupKind = (shell, name) => {
  if (shell.aliases.has(name)) return { kind: 'alias', value: shell.aliases.get(name) };
  if (KEYWORDS.includes(name)) return { kind: 'keyword' };
  if (shell.funcs.has(name)) return { kind: 'function' };
  if (BUILTINS[name] && !NOT_BUILTIN.has(name)) return { kind: 'builtin' };
  const entry = shell.host.commands.get(name);
  if (entry) return { kind: entry.page ? 'builtin' : 'file', path: entry.page ? name : `/usr/bin/${name}` };
  return null;
};

const NOT_BUILTIN = new Set(['env', 'which', 'nohup', 'timeout', 'nice', 'sh', 'bash', '__tbps']);

const helpText = {
  cd: 'cd: cd [dir]\n    Change the shell working directory.\n',
  echo: 'echo: echo [-neE] [arg ...]\n    Write arguments to the standard output.\n',
  export: 'export: export [-fn] [name[=value] ...]\n    Set export attribute for shell variables.\n',
  read: 'read: read [-r] [-p prompt] [-a array] [-d delim] [-n nchars] [name ...]\n    Read a line from the standard input and split it into fields.\n',
  test: 'test: test [expr]\n    Evaluate conditional expression.\n',
};

export const BUILTINS = {
  ':'() {
    return 0;
  },
  true() {
    return 0;
  },
  false() {
    return 1;
  },
  echo(args, io) {
    let newline = true;
    let escapes = false;
    let i = 0;
    for (; i < args.length; i++) {
      const m = /^-([neE]+)$/.exec(args[i]);
      if (!m) break;
      for (const ch of m[1]) {
        if (ch === 'n') newline = false;
        else if (ch === 'e') escapes = true;
        else escapes = false;
      }
    }
    let text = args.slice(i).join(' ');
    if (escapes) {
      const r = evalEscapes(text, { zeroOctal: true });
      text = r.text;
      if (r.stop) newline = false;
    }
    this.out(io, newline ? text + '\n' : text);
    return 0;
  },
  printf(args, io) {
    let rest = args;
    let target = null;
    if (rest[0] === '-v') {
      target = rest[1];
      rest = rest.slice(2);
    }
    if (rest[0] === '--') rest = rest.slice(1);
    if (!rest.length) {
      this.errBash(io, 'printf: usage: printf [-v var] format [arguments]');
      return 2;
    }
    const result = formatPrintf(rest[0], rest.slice(1));
    if (result.errors) io[2].write(result.errors.replace(/^printf:/gm, 'bash: printf:'));
    if (target !== null) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\[(.*)\]$/.exec(target);
      if (m) this.setElement(m[1], m[2], result.text);
      else this.setScalar(target, result.text);
    } else this.out(io, result.text);
    return result.status;
  },
  pwd(args, io) {
    let path = this.cwd;
    if (args.includes('-P')) {
      try {
        path = this.fs.realpathSync(this.cwd);
      } catch {
        path = this.cwd;
      }
    }
    this.out(io, path + '\n');
    return 0;
  },
  cd(args, io) {
    const list = args.filter((a) => a !== '-L' && a !== '-P' && a !== '--');
    let target;
    let print = false;
    if (list.length === 0) target = this.getScalar('HOME');
    else if (list[0] === '-') {
      target = this.getScalar('OLDPWD');
      print = true;
    } else target = list[0];
    if (target === undefined || target === '') {
      this.errBash(io, 'cd: HOME not set');
      return 1;
    }
    const dest = posix.resolve(this.cwd, target);
    let info;
    try {
      info = this.fs.statSync(dest, { throwIfNoEntry: false });
    } catch {
      info = undefined;
    }
    if (!info) {
      this.errBash(io, `cd: ${list[0] ?? target}: No such file or directory`);
      return 1;
    }
    if (!info.isDirectory()) {
      this.errBash(io, `cd: ${list[0] ?? target}: Not a directory`);
      return 1;
    }
    this.setScalar('OLDPWD', this.cwd);
    this.cwd = dest;
    this.setScalar('PWD', dest);
    if (print) this.out(io, dest + '\n');
    return 0;
  },
  pushd(args, io) {
    const target = args[0];
    if (target === undefined) return 1;
    const prev = this.cwd;
    const code = BUILTINS.cd.call(this, [target], { ...io, 1: new BufferOut() });
    if (code !== 0) return code;
    this.dirStack.push(prev);
    this.out(io, [this.cwd, ...[...this.dirStack].reverse()].join(' ') + '\n');
    return 0;
  },
  popd(args, io) {
    const dir = this.dirStack.pop();
    if (dir === undefined) {
      this.errBash(io, 'popd: directory stack empty');
      return 1;
    }
    BUILTINS.cd.call(this, [dir], { ...io, 1: new BufferOut() });
    this.out(io, [this.cwd, ...[...this.dirStack].reverse()].join(' ') + '\n');
    return 0;
  },
  dirs(args, io) {
    this.out(io, [this.cwd, ...[...this.dirStack].reverse()].join(' ') + '\n');
    return 0;
  },
  test(args, io) {
    const result = evalTest(args, { fs: this.fs, cwd: this.cwd, isSet: (n) => this.isSet(n), optionOn: (n) => Boolean(this.opts[n]) });
    if (result.error) this.errBash(io, `test: ${result.error}`);
    return result.code;
  },
  '['(args, io) {
    if (args.at(-1) !== ']') {
      this.errBash(io, "[: missing `]'");
      return 2;
    }
    const result = evalTest(args.slice(0, -1), { fs: this.fs, cwd: this.cwd, isSet: (n) => this.isSet(n), optionOn: (n) => Boolean(this.opts[n]) });
    if (result.error) this.errBash(io, `[: ${result.error}`);
    return result.code;
  },
  export(args, io) {
    return declareImpl.call(this, args, io, 'export');
  },
  readonly(args, io) {
    return declareImpl.call(this, args, io, 'readonly');
  },
  declare(args, io) {
    return declareImpl.call(this, args, io, 'declare');
  },
  typeset(args, io) {
    return declareImpl.call(this, args, io, 'declare');
  },
  local(args, io) {
    return declareImpl.call(this, args, io, 'local');
  },
  unset(args, io) {
    const parsed = parseFlags(args, 'fvn');
    let status = 0;
    for (const name of parsed.rest ?? args) {
      if (parsed.flags?.f) {
        this.funcs.delete(name);
        continue;
      }
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\[(.*)\]$/.exec(name);
      if (m) {
        const v = this.vars.get(m[1]);
        if (v?.assoc) v.assoc.delete(m[2]);
        else if (v?.arr) delete v.arr[Number(m[2])];
      } else status = Math.max(status, this.unsetVar(name));
    }
    return status;
  },
  shift(args, io) {
    const n = args.length ? Number(args[0]) : 1;
    if (!Number.isInteger(n) || n < 0) {
      this.errBash(io, `shift: ${args[0]}: numeric argument required`);
      return 1;
    }
    if (n > this.positional.length) return 1;
    this.positional = this.positional.slice(n);
    return 0;
  },
  set(args, io) {
    if (!args.length) {
      for (const [name, v] of [...this.vars].sort(([a], [b]) => (a < b ? -1 : 1))) {
        if (v.arr || v.assoc) this.out(io, declarationLine(name, v).replace(/^declare -\S+ /, '') + '\n');
        else if (v.s !== undefined) this.out(io, `${name}=${quoteShell(v.s)}\n`);
      }
      return 0;
    }
    const letters = { e: 'errexit', u: 'nounset', x: 'xtrace', f: 'noglob', C: 'noclobber', a: 'allexport' };
    let i = 0;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '--') {
        this.positional = args.slice(i + 1);
        return 0;
      }
      if (a === '-o' || a === '+o') {
        const name = args[++i];
        if (name === undefined) {
          for (const opt of ['errexit', 'nounset', 'xtrace', 'noglob', 'noclobber', 'pipefail', 'allexport']) this.out(io, `${opt.padEnd(15)}\t${this.opts[opt] ? 'on' : 'off'}\n`);
          return 0;
        }
        if (!(name in this.opts) && !['pipefail', 'vi', 'emacs', 'monitor', 'braceexpand', 'history', 'ignoreeof', 'posix', 'physical', 'verbose'].includes(name)) {
          this.errBash(io, `set: ${name}: invalid option name`);
          return 1;
        }
        if (name in this.opts) this.opts[name] = a === '-o';
        continue;
      }
      if (/^[-+][A-Za-z]+$/.test(a)) {
        for (const ch of a.slice(1)) {
          if (letters[ch]) this.opts[letters[ch]] = a[0] === '-';
        }
        continue;
      }
      break;
    }
    if (i < args.length) this.positional = args.slice(i);
    return 0;
  },
  shopt(args, io) {
    const flags = { s: false, u: false, q: false, p: false };
    let i = 0;
    for (; i < args.length && /^-[suqpo]+$/.test(args[i]); i++) for (const ch of args[i].slice(1)) flags[ch] = true;
    const names = args.slice(i);
    if (!names.length) {
      for (const [name, value] of Object.entries(this.opts)) if (!['errexit', 'nounset', 'xtrace', 'noglob', 'noclobber', 'pipefail', 'allexport'].includes(name)) this.out(io, `${name.padEnd(15)}\t${value ? 'on' : 'off'}\n`);
      return 0;
    }
    let status = 0;
    for (const name of names) {
      if (!(name in this.opts)) {
        if (!flags.q) this.errBash(io, `shopt: ${name}: invalid shell option name`);
        status = 1;
      } else if (flags.s) this.opts[name] = true;
      else if (flags.u) this.opts[name] = false;
      else {
        if (!this.opts[name]) status = 1;
        if (!flags.q) this.out(io, `${name.padEnd(15)}\t${this.opts[name] ? 'on' : 'off'}\n`);
      }
    }
    return status;
  },
  async read(args, io) {
    let raw = false;
    let arrayName = null;
    let delim = '\n';
    let count = null;
    let exact = false;
    const names = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-r') raw = true;
      else if (a === '-a') arrayName = args[++i];
      else if (a === '-d') delim = args[++i] ?? '\n';
      else if (a === '-n') count = Number(args[++i]);
      else if (a === '-N') {
        count = Number(args[++i]);
        exact = true;
      } else if (a === '-p' || a === '-t' || a === '-u' || a === '-i') i++;
      else if (a === '-s' || a === '-e') continue;
      else if (/^-[A-Za-z]+$/.test(a)) {
        for (const ch of a.slice(1)) {
          if (ch === 'r') raw = true;
        }
      } else names.push(a);
    }
    const input = io[0];
    let line;
    let complete = true;
    if (count !== null) {
      const chunk = input.readChars(count);
      if (chunk === null) line = null;
      else line = chunk;
      if (!exact && line !== null) {
        const nl = line.indexOf('\n');
        if (nl >= 0) {
          input.pos -= line.length - nl;
          line = line.slice(0, nl);
        }
      }
    } else {
      let got = input.readLine(delim);
      if (got === null) line = null;
      else {
        line = got.line;
        complete = got.complete;
        while (!raw && complete && line.endsWith('\\')) {
          line = line.slice(0, -1);
          got = input.readLine(delim);
          if (got === null) break;
          line += got.line;
          complete = got.complete;
        }
        if (!raw) line = line.replace(/\\(.)/gs, '$1');
      }
    }
    const targets = names.length ? names : ['REPLY'];
    if (line === null) {
      for (const name of targets) this.setScalar(name, '');
      if (arrayName) {
        const v = this.vars.get(arrayName) ?? newVar(undefined);
        v.arr = [];
        this.vars.set(arrayName, v);
      }
      return 1;
    }
    const ifs = this.getScalar('IFS') ?? ' \t\n';
    if (arrayName) {
      const fields = ifs === '' ? [line] : splitRead(line, ifs, 1e9);
      const v = this.vars.get(arrayName) ?? newVar(undefined);
      v.arr = line === '' ? [] : fields.filter((_, idx, all) => idx < all.length - (fields.at(-1) === '' ? 1 : 0));
      v.s = undefined;
      this.vars.set(arrayName, v);
    } else if (!names.length) this.setScalar('REPLY', line);
    else {
      const fields = ifs === '' ? [line, ...names.slice(1).map(() => '')] : splitRead(line, ifs, targets.length);
      targets.forEach((name, idx) => this.setScalar(name, fields[idx] ?? ''));
    }
    return complete || count !== null ? 0 : 1;
  },
  mapfile(args, io) {
    let strip = false;
    let delim = '\n';
    let limit = Infinity;
    let skip = 0;
    const names = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-t') strip = true;
      else if (a === '-d') delim = args[++i] ?? '\n';
      else if (a === '-n') limit = Number(args[++i]);
      else if (a === '-s') skip = Number(args[++i]);
      else if (a === '-O' || a === '-u' || a === '-C' || a === '-c') i++;
      else if (!a.startsWith('-')) names.push(a);
    }
    const lines = [];
    for (;;) {
      const got = io[0].readLine(delim);
      if (got === null) break;
      lines.push(strip ? got.line : got.line + (got.complete ? delim : ''));
    }
    const v = this.vars.get(names[0] ?? 'MAPFILE') ?? newVar(undefined);
    v.arr = lines.slice(skip, skip + limit);
    v.s = undefined;
    this.vars.set(names[0] ?? 'MAPFILE', v);
    return 0;
  },
  getopts(args, io) {
    const [optstring, name, ...given] = args;
    if (optstring === undefined || name === undefined) {
      this.errBash(io, 'getopts: usage: getopts optstring name [arg ...]');
      return 2;
    }
    const params = given.length ? given : this.positional;
    const silent = optstring.startsWith(':');
    const spec = silent ? optstring.slice(1) : optstring;
    let optind = Number(this.getScalar('OPTIND') ?? 1);
    if (this.optFor !== optind) {
      this.optSub = 1;
      this.optFor = optind;
    }
    const finish = (value, arg) => {
      this.setScalar(name, value);
      if (arg === undefined) this.vars.delete('OPTARG');
      else this.setScalar('OPTARG', arg);
    };
    const arg = params[optind - 1];
    if (arg === undefined || arg === '-' || arg[0] !== '-') {
      finish('?');
      return 1;
    }
    if (arg === '--') {
      this.setScalar('OPTIND', String(optind + 1));
      finish('?');
      return 1;
    }
    const sub = this.optSub;
    const ch = arg[sub];
    const idx = spec.indexOf(ch);
    const advance = () => {
      if (sub + 1 < arg.length) this.optSub = sub + 1;
      else {
        optind += 1;
        this.optSub = 1;
      }
    };
    if (idx < 0 || ch === ':') {
      advance();
      if (silent) finish('?', ch);
      else {
        this.errBash(io, `illegal option -- ${ch}`);
        finish('?');
      }
    } else if (spec[idx + 1] === ':') {
      if (sub + 1 < arg.length) {
        finish(ch, arg.slice(sub + 1));
        optind += 1;
        this.optSub = 1;
      } else if (optind < params.length) {
        finish(ch, params[optind]);
        optind += 2;
        this.optSub = 1;
      } else {
        optind += 1;
        this.optSub = 1;
        if (silent) finish(':', ch);
        else {
          this.errBash(io, `option requires an argument -- ${ch}`);
          finish('?');
        }
      }
    } else {
      advance();
      finish(ch);
    }
    this.optFor = optind;
    this.setScalar('OPTIND', String(optind));
    return 0;
  },
  let(args, io) {
    let last = 0;
    for (const expr of args) {
      try {
        last = evaluateArith(expr, this.arithHost());
      } catch (error) {
        this.errBash(io, `let: ${error.message}`);
        return 1;
      }
    }
    return last !== 0 ? 0 : 1;
  },
  async eval(args, io) {
    if (!args.length) return 0;
    return this.runSource(args.join(' '), io);
  },
  async source(args, io) {
    if (!args.length) {
      this.errBash(io, 'source: filename argument required');
      return 2;
    }
    const full = this.resolvePath(args[0]);
    let text;
    try {
      text = new TextDecoder().decode(this.fs.readFileSync(full));
    } catch (error) {
      this.errBash(io, `${args[0]}: ${errorText(error)}`);
      return 1;
    }
    const savedPositional = this.positional;
    if (args.length > 1) this.positional = args.slice(1);
    try {
      return await this.runSource(text, io);
    } catch (error) {
      if (error instanceof ReturnSignal) return error.code;
      throw error;
    } finally {
      if (args.length > 1) this.positional = savedPositional;
    }
  },
  exit(args) {
    const code = args.length ? Number(args[0]) & 255 : this.status;
    throw new ExitSignal(Number.isNaN(code) ? 2 : code);
  },
  logout(args) {
    throw new ExitSignal(0);
  },
  return(args) {
    const code = args.length ? Number(args[0]) & 255 : this.status;
    throw new ReturnSignal(Number.isNaN(code) ? 2 : code);
  },
  break(args) {
    throw new LoopSignal('break', Math.max(1, Number(args[0] ?? 1)));
  },
  continue(args) {
    throw new LoopSignal('continue', Math.max(1, Number(args[0] ?? 1)));
  },
  alias(args, io) {
    if (!args.length) {
      for (const [name, value] of [...this.aliases].sort(([a], [b]) => (a < b ? -1 : 1))) this.out(io, `alias ${name}=${quoteShell(value)}\n`);
      return 0;
    }
    let status = 0;
    for (const arg of args) {
      if (arg === '-p') continue;
      const at = arg.indexOf('=');
      if (at < 0) {
        if (this.aliases.has(arg)) this.out(io, `alias ${arg}=${quoteShell(this.aliases.get(arg))}\n`);
        else {
          this.errBash(io, `alias: ${arg}: not found`);
          status = 1;
        }
      } else this.aliases.set(arg.slice(0, at), arg.slice(at + 1));
    }
    return status;
  },
  unalias(args, io) {
    if (args[0] === '-a') {
      this.aliases.clear();
      return 0;
    }
    let status = 0;
    for (const name of args) {
      if (!this.aliases.delete(name)) {
        this.errBash(io, `unalias: ${name}: not found`);
        status = 1;
      }
    }
    return status;
  },
  type(args, io) {
    let status = 0;
    const flags = { t: false, p: false, a: false };
    const names = [];
    for (const a of args) {
      if (/^-[tpaPf]+$/.test(a)) for (const ch of a.slice(1)) flags[ch] = true;
      else names.push(a);
    }
    for (const name of names) {
      const found = lookupKind(this, name);
      if (!found) {
        if (!flags.t) this.errBash(io, `type: ${name}: not found`);
        status = 1;
        continue;
      }
      if (flags.t) this.out(io, found.kind + '\n');
      else if (flags.p) {
        if (found.kind === 'file') this.out(io, found.path + '\n');
      } else if (found.kind === 'alias') this.out(io, `${name} is aliased to \`${found.value}'\n`);
      else if (found.kind === 'keyword') this.out(io, `${name} is a shell keyword\n`);
      else if (found.kind === 'function') this.out(io, `${name} is a function\n`);
      else if (found.kind === 'builtin') this.out(io, `${name} is a shell builtin\n`);
      else this.out(io, `${name} is ${found.path}\n`);
    }
    return status;
  },
  which(args, io) {
    let status = 0;
    for (const name of args) {
      if (name.startsWith('-')) continue;
      const found = lookupKind(this, name);
      if (!found || found.kind === 'keyword' || found.kind === 'alias' || found.kind === 'function') {
        status = 1;
        continue;
      }
      this.out(io, (found.path ?? `/usr/bin/${name}`) + '\n');
    }
    return status;
  },
  command(args, io) {
    let i = 0;
    const flags = {};
    for (; i < args.length && /^-[vVp]+$/.test(args[i]); i++) for (const ch of args[i].slice(1)) flags[ch] = true;
    const rest = args.slice(i);
    if (flags.v || flags.V) {
      let status = 0;
      for (const name of rest) {
        const found = lookupKind(this, name);
        if (!found) {
          if (flags.V) this.errBash(io, `command: ${name}: not found`);
          status = 1;
        } else if (flags.V) BUILTINS.type.call(this, [name], io);
        else this.out(io, (found.kind === 'file' ? found.path : found.kind === 'alias' ? `alias ${name}='${found.value}'` : name) + '\n');
      }
      return status;
    }
    if (!rest.length) return 0;
    return this.dispatch(rest, io, { functions: false });
  },
  builtin(args, io) {
    if (!args.length) return 0;
    if (!BUILTINS[args[0]] || NOT_BUILTIN.has(args[0])) {
      this.errBash(io, `builtin: ${args[0]}: not a shell builtin`);
      return 1;
    }
    return BUILTINS[args[0]].call(this, args.slice(1), io);
  },
  hash() {
    return 0;
  },
  enable() {
    return 0;
  },
  complete() {
    return 0;
  },
  bind() {
    return 0;
  },
  compgen(args, io) {
    let kind = null;
    let prefix = '';
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-A') kind = args[++i];
      else if (a === '-c') kind = 'command';
      else if (a === '-b') kind = 'builtin';
      else if (a === '-a') kind = 'alias';
      else if (a === '-v') kind = 'variable';
      else if (a === '-k') kind = 'keyword';
      else if (!a.startsWith('-')) prefix = a;
    }
    const sets = defaultCommandSets(this);
    let names = [];
    if (kind === 'command') names = [...new Set([...sets.builtins, ...sets.commands, ...this.funcs.keys(), ...this.aliases.keys()])];
    else if (kind === 'builtin') names = sets.builtins;
    else if (kind === 'alias') names = [...this.aliases.keys()];
    else if (kind === 'function') names = [...this.funcs.keys()];
    else if (kind === 'variable') names = [...this.vars.keys()];
    else if (kind === 'keyword') names = KEYWORDS;
    else if (kind === 'file' || kind === 'directory') {
      try {
        names = this.fs.readdirSync(this.cwd);
      } catch {
        names = [];
      }
    }
    const hits = names.filter((name) => name.startsWith(prefix)).sort();
    for (const name of hits) this.out(io, name + '\n');
    return hits.length ? 0 : 1;
  },
  trap(args, io) {
    if (!args.length || args[0] === '-p') {
      for (const [sig, handler] of this.traps) this.out(io, `trap -- ${quoteShell(handler)} ${sig === 'EXIT' ? 'EXIT' : 'SIG' + sig}\n`);
      return 0;
    }
    if (args[0] === '-l') {
      this.out(io, SIGNALS.slice(1).map((s, k) => `${k + 1}) SIG${s}`).join('\t') + '\n');
      return 0;
    }
    let handler = args[0];
    let sigs = args.slice(1);
    if (args.length === 1) {
      sigs = args;
      handler = '-';
    }
    for (const spec of sigs) {
      const sig = signalName(spec);
      if (handler === '-') this.traps.delete(sig);
      else this.traps.set(sig, handler);
    }
    return 0;
  },
  async wait(args, io) {
    const jobs = this.shared.jobs;
    const targets = args.length ? args.map((a) => {
      const n = Number(String(a).replace('%', ''));
      return [...jobs.values()].find((j) => j.id === n || j.pid === n);
    }).filter(Boolean) : [...jobs.values()];
    let status = 0;
    for (const job of targets) {
      await job.promise;
      if (!job.flushed) {
        job.flushed = true;
        if (job.out.text()) io[1].write(job.out.text());
        if (job.err.text()) io[2].write(job.err.text());
      }
      status = job.status ?? 0;
    }
    if (!args.length) status = 0;
    return status;
  },
  jobs(args, io) {
    for (const job of this.shared.jobs.values()) {
      if (job.flushed && job.done) continue;
      this.out(io, `[${job.id}]${' '.repeat(2)}${job.done ? 'Done' : 'Running'}${' '.repeat(job.done ? 20 : 17)}${job.command}${job.done ? '' : ' &'}\n`);
    }
    return 0;
  },
  kill(args, io) {
    const targets = args.filter((a) => !a.startsWith('-'));
    if (args.includes('-l')) {
      this.out(io, SIGNALS.slice(1).map((s, k) => `${k + 1}) SIG${s}`).join('\n') + '\n');
      return 0;
    }
    let status = 0;
    for (const t of targets) {
      const n = Number(String(t).replace('%', ''));
      const job = [...this.shared.jobs.values()].find((j) => j.id === n || j.pid === n);
      if (!job) {
        this.errBash(io, `kill: (${t}) - No such process`);
        status = 1;
      }
    }
    return status;
  },
  disown() {
    return 0;
  },
  fg(args, io) {
    return BUILTINS.wait.call(this, args, io);
  },
  bg() {
    return 0;
  },
  history(args, io) {
    let items = [];
    try {
      items = JSON.parse(globalThis.localStorage?.getItem('thebird.history') ?? '[]');
    } catch {
      items = [];
    }
    if (args[0] === '-c') return 0;
    const count = /^\d+$/.test(args[0] ?? '') ? Number(args[0]) : items.length;
    const start = Math.max(0, items.length - count);
    items.slice(start).forEach((line, k) => this.out(io, `${String(start + k + 1).padStart(5)}  ${line}\n`));
    return 0;
  },
  help(args, io) {
    if (args.length) {
      let status = 0;
      for (const name of args) {
        if (helpText[name]) this.out(io, helpText[name]);
        else if (BUILTINS[name]) this.out(io, `${name}: ${name} [arg ...]\n    Shell builtin.\n`);
        else {
          this.errBash(io, `help: no help topics match \`${name}'.`);
          status = 1;
        }
      }
      return status;
    }
    this.out(io, 'thebird bash, an in-page shell\nThese shell commands are defined internally:\n\n' + Object.keys(BUILTINS).filter((n) => !NOT_BUILTIN.has(n) && !n.startsWith('__')).sort().join(' ') + '\n');
    return 0;
  },
  umask(args, io) {
    if (!args.length || args[0] === '-S') {
      const m = this.umask;
      if (args[0] === '-S') {
        const part = (bits) => (bits & 4 ? '' : 'r') + (bits & 2 ? '' : 'w') + (bits & 1 ? '' : 'x');
        this.out(io, `u=${part((m >> 6) & 7)},g=${part((m >> 3) & 7)},o=${part(m & 7)}\n`);
      } else this.out(io, '0' + m.toString(8).padStart(3, '0') + '\n');
      return 0;
    }
    if (!/^[0-7]+$/.test(args[0])) {
      this.errBash(io, `umask: ${args[0]}: invalid octal number`);
      return 1;
    }
    this.umask = parseInt(args[0], 8);
    return 0;
  },
  times(args, io) {
    this.out(io, '0m0.000s 0m0.000s\n0m0.000s 0m0.000s\n');
    return 0;
  },
  ulimit(args, io) {
    this.out(io, 'unlimited\n');
    return 0;
  },
  caller() {
    return 1;
  },
  suspend() {
    return 0;
  },
  async exec(args, io) {
    if (!args.length) return 0;
    const code = await this.dispatch(args, io, { functions: false });
    throw new ExitSignal(code);
  },
  async time(args, io) {
    const began = Date.now();
    const code = args.length ? await this.dispatch(args, io) : 0;
    const secs = (Date.now() - began) / 1000;
    const fmt = (s) => `${Math.floor(s / 60)}m${(s % 60).toFixed(3)}s`;
    io[2].write(`\nreal\t${fmt(secs)}\nuser\t0m0.000s\nsys\t0m0.000s\n`);
    return code;
  },
  async nohup(args, io) {
    return args.length ? this.dispatch(args, io) : 0;
  },
  async nice(args, io) {
    let rest = args;
    if (rest[0] === '-n') rest = rest.slice(2);
    else if (/^-\d+$/.test(rest[0] ?? '')) rest = rest.slice(1);
    return rest.length ? this.dispatch(rest, io) : 0;
  },
  async timeout(args, io) {
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) i += args[i] === '-s' || args[i] === '-k' ? 2 : 1;
    const spec = args[i];
    const rest = args.slice(i + 1);
    const m = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(spec ?? '');
    if (!m || !rest.length) {
      this.errBash(io, 'timeout: invalid time interval');
      return 125;
    }
    const ms = Number(m[1]) * { '': 1000, s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]];
    const controller = new AbortController();
    const parent = this.shared.signal;
    const onAbort = () => controller.abort();
    parent?.addEventListener('abort', onAbort);
    const child = this.fork();
    child.shared = { ...this.shared, signal: controller.signal };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
    try {
      const code = await child.dispatch(rest, io);
      return timedOut ? 124 : code;
    } catch (error) {
      if (error instanceof CancelSignal && timedOut) return 124;
      throw error;
    } finally {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    }
  },
  async env(args, io) {
    const child = this.fork();
    let i = 0;
    let clean = false;
    const unset = [];
    const sets = [];
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '-i' || a === '-') clean = true;
      else if (a === '-u') unset.push(args[++i]);
      else if (a === '--') {
        i++;
        break;
      } else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) sets.push(a);
      else if (a.startsWith('-') && a.length > 1) continue;
      else break;
    }
    if (clean) for (const [name, v] of [...child.vars]) if (v.exported) child.vars.delete(name);
    for (const name of unset) child.vars.delete(name);
    for (const assign of sets) {
      const at = assign.indexOf('=');
      child.setScalar(assign.slice(0, at), assign.slice(at + 1));
      child.vars.get(assign.slice(0, at)).exported = true;
    }
    const rest = args.slice(i);
    if (!rest.length) {
      for (const [name, value] of Object.entries(child.exportedEnv())) this.out(io, `${name}=${value}\n`);
      return 0;
    }
    try {
      return await child.dispatch(rest, io);
    } catch (error) {
      if (error instanceof ExitSignal) return error.code;
      throw error;
    }
  },
  async sh(args, io) {
    return runShell.call(this, args, io, 'sh');
  },
  async bash(args, io) {
    return runShell.call(this, args, io, 'bash');
  },
  async __tbps(args) {
    const child = this.fork();
    const out = new BufferOut();
    await child.runScope(args[0] ?? '', { 0: new Input(''), 1: out, 2: this.io[2] });
    const n = this.shared.tempSeq++;
    const dir = '/tmp/.tbps';
    this.fs.mkdirSync(dir, { recursive: true });
    const path = `${dir}/${this.shared.pid}-${n}`;
    this.fs.writeFileSync(path, out.text());
    this.shared.temps.push(path);
    this.out(this.io, path);
    return 0;
  },
};

async function runShell(args, io, label) {
  let i = 0;
  let command = null;
  const sets = [];
  let readStdin = false;
  for (; i < args.length; i++) {
    const a = args[i];
    if (a === '-c') {
      command = args[++i];
      i++;
      break;
    }
    if (a === '-o') sets.push(['-o', args[++i]]);
    else if (a === '--') {
      i++;
      break;
    } else if (a === '-s') readStdin = true;
    else if (/^[-+][A-Za-z]+$/.test(a)) {
      if (a.includes('c')) {
        command = args[++i];
        i++;
        break;
      }
      sets.push([a]);
    } else break;
  }
  let text;
  let argv0 = label;
  let positional;
  if (command !== null) {
    if (command === undefined) {
      this.errBash(io, `${label}: -c: option requires an argument`);
      return 2;
    }
    text = command;
    argv0 = args[i] ?? label;
    positional = args.slice(i + 1);
  } else if (i < args.length && !readStdin) {
    const full = this.resolvePath(args[i]);
    try {
      text = new TextDecoder().decode(this.fs.readFileSync(full));
    } catch (error) {
      this.errBash(io, `${args[i]}: ${errorText(error)}`);
      return 127;
    }
    argv0 = args[i];
    positional = args.slice(i + 1);
  } else {
    text = io[0].readAll();
    positional = args.slice(i);
  }
  const child = this.spawnChild(argv0, positional);
  for (const entry of sets) {
    if (entry[0] === '-o' || entry[0] === '+o') BUILTINS.set.call(child, entry, io);
    else BUILTINS.set.call(child, [entry[0]], io);
  }
  child.status = 0;
  const status = await child.runScope(text, io);
  try {
    await child.runTrapExit(io);
  } catch (error) {
    if (!(error instanceof ExitSignal)) throw error;
  }
  return status;
}

BUILTINS['.'] = BUILTINS.source;

export { quoteArg };
