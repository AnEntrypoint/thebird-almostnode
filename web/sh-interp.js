import { parseScript, parseScriptPartial, syntaxText } from './shell-parse.js';
import { ArithError, createExpander, evaluateArith, globToRegExp, matchGlob, prepareSource } from './sh-expand.js';
import { BufferOut, ClosedOut, FileOut, Input, NullOut } from './coreutils/io.js';
import { fileTest, binaryTest } from './coreutils/test-cmd.js';
import { BUILTINS, SPECIAL_BUILTINS } from './coreutils/shbuiltins.js';
import { posix } from './shims/path.js';

export class ExitSignal {
  constructor(code) {
    this.code = code;
  }
}

export class ReturnSignal {
  constructor(code) {
    this.code = code;
  }
}

export class LoopSignal {
  constructor(kind, levels) {
    this.kind = kind;
    this.levels = levels;
  }
}

export class CancelSignal {}

export { Input, BufferOut };

const DECLARATION = new Set(['export', 'readonly', 'local', 'declare', 'typeset']);
const ASSIGN_WORD = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/;
const LEAD_ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)(\[[^\]]*\])?\+=/;
const NAME_OK = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'case', 'esac', 'for', 'select', 'while', 'until', 'do', 'done', 'in', 'function', 'time', '{', '}', '!', '[[', ']]', 'coproc']);
const BIN_DIRS = new Set(['/bin', '/usr/bin', '/usr/local/bin', '/sbin', '/usr/sbin']);

export const errorText = (error) => {
  switch (error?.code) {
    case 'ENOENT': return 'No such file or directory';
    case 'EISDIR': return 'Is a directory';
    case 'ENOTDIR': return 'Not a directory';
    case 'EEXIST': return 'File exists';
    case 'ENOTEMPTY': return 'Directory not empty';
    case 'EACCES': return 'Permission denied';
    case 'EPERM': return 'Operation not permitted';
    case 'EINVAL': return 'Invalid argument';
    default: return error?.message ?? String(error);
  }
};

const newVar = (s) => ({ s, arr: null, assoc: null, exported: false, readonly: false, integer: false, upper: false, lower: false });

export const cloneVar = (v) => ({ ...v, arr: v.arr ? [...v.arr] : null, assoc: v.assoc ? new Map(v.assoc) : null });

const parseCache = new Map();

const parseCached = (prepared) => {
  let ast = parseCache.get(prepared);
  if (!ast) {
    ast = parseScript(prepared, 1, false);
    if (parseCache.size > 400) parseCache.clear();
    parseCache.set(prepared, ast);
  }
  return ast;
};

const regexFromPosix = (source) => source.replace(/\[\[:(\w+):\]\]/g, (all, name) => {
  const map = { alpha: '[a-zA-Z]', digit: '[0-9]', alnum: '[a-zA-Z0-9]', upper: '[A-Z]', lower: '[a-z]', space: '\\s', blank: '[ \\t]', punct: '[!-\\/:-@\\[-`{-~]', xdigit: '[0-9A-Fa-f]', word: '\\w' };
  return map[name] ?? all;
}).replace(/\[:(\w+):\]/g, (all, name) => {
  const map = { alpha: 'a-zA-Z', digit: '0-9', alnum: 'a-zA-Z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', word: '\\w' };
  return map[name] ?? all;
});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

export class Shell {
  constructor(host, shared) {
    this.host = host;
    this.shared = shared ?? { signal: null, jobs: new Map(), jobSeq: 0, lastYield: Date.now(), pid: 4242, lastBg: undefined, depth: 0, sinks: [], temps: [], tempSeq: 0, startedAt: Date.now(), history: [] };
    this.vars = new Map();
    this.funcs = new Map();
    this.aliases = new Map();
    this.opts = { errexit: false, nounset: false, xtrace: false, noglob: false, noclobber: false, pipefail: false, extglob: true, nullglob: false, dotglob: false, globstar: false, nocasematch: false, nocaseglob: false, expand_aliases: true, allexport: false };
    this.cwd = '/';
    this.status = 0;
    this.positional = [];
    this.argv0 = 'bash';
    this.traps = new Map();
    this.frames = [];
    this.lineno = 0;
    this.substStatus = null;
    this.io = null;
    this.arrayArgs = [];
    this.noErrexit = 0;
    this.lastArg = '';
    this.umask = 0o022;
    this.dirStack = [];
    this.expand = createExpander(this.expanderHost());
  }

  static create(host, { env = {}, cwd = '/workspace', shared } = {}) {
    const shell = new Shell(host, shared);
    shell.cwd = cwd;
    const base = { HOME: '/workspace', USER: 'user', LOGNAME: 'user', SHELL: '/bin/bash', PATH: '/usr/local/bin:/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'C.UTF-8', HOSTNAME: 'thebird', TMPDIR: '/tmp', PWD: cwd, OSTYPE: 'linux-gnu', HOSTTYPE: 'wasm32', MACHTYPE: 'wasm32-unknown-linux-gnu', BASH_VERSION: '5.2.0(1)-release', UID: '1000', EUID: '1000', PPID: '1', SHLVL: '1', COLORTERM: 'truecolor', ...env };
    for (const [name, value] of Object.entries(base)) {
      const v = newVar(String(value));
      v.exported = !['UID', 'EUID', 'PPID', 'BASH_VERSION', 'HOSTTYPE', 'MACHTYPE'].includes(name);
      shell.vars.set(name, v);
    }
    shell.vars.set('IFS', newVar(' \t\n'));
    shell.vars.set('OPTIND', newVar('1'));
    return shell;
  }

  fork() {
    const child = new Shell(this.host, this.shared);
    for (const [name, v] of this.vars) child.vars.set(name, cloneVar(v));
    child.funcs = new Map(this.funcs);
    child.aliases = new Map(this.aliases);
    child.opts = { ...this.opts };
    child.cwd = this.cwd;
    child.status = this.status;
    child.positional = [...this.positional];
    child.argv0 = this.argv0;
    child.traps = new Map(this.traps);
    child.frames = this.frames.map(() => ({ locals: new Map(), name: '' }));
    child.lineno = this.lineno;
    child.io = this.io;
    child.lastArg = this.lastArg;
    child.umask = this.umask;
    return child;
  }

  spawnChild(argv0, positional) {
    const child = new Shell(this.host, this.shared);
    for (const [name, v] of this.vars) {
      if (v.exported) {
        const copy = newVar(this.scalarOf(v));
        copy.exported = true;
        child.vars.set(name, copy);
      }
    }
    child.vars.set('IFS', newVar(' \t\n'));
    child.cwd = this.cwd;
    child.argv0 = argv0;
    child.positional = positional;
    child.io = this.io;
    child.opts = { ...this.opts, errexit: false, xtrace: this.opts.xtrace };
    child.umask = this.umask;
    child.aliases = new Map();
    return child;
  }

  scalarOf(v) {
    if (v.arr) return v.arr[0];
    if (v.assoc) return v.assoc.get('0');
    return v.s;
  }

  get fs() {
    return this.host.fs;
  }

  resolvePath(path) {
    return posix.resolve(this.cwd, path);
  }

  out(io, text) {
    io[1].write(text);
  }

  err(io, text) {
    io[2].write(text.endsWith('\n') ? text : text + '\n');
  }

  errBash(io, text) {
    this.err(io, `bash: ${text}`);
  }

  flagString() {
    const map = { errexit: 'e', noglob: 'f', nounset: 'u', xtrace: 'x', noclobber: 'C', allexport: 'a' };
    return 'hB' + Object.entries(map).filter(([name]) => this.opts[name]).map(([, flag]) => flag).join('');
  }

  getScalar(name) {
    switch (name) {
      case '?': return String(this.status);
      case '#': return String(this.positional.length);
      case '@': return this.positional.join(' ');
      case '*': return this.positional.join((this.getScalar('IFS') ?? ' ')[0] ?? '');
      case '$': return String(this.shared.pid);
      case '!': return this.shared.lastBg === undefined ? undefined : String(this.shared.lastBg);
      case '-': return this.flagString();
      case '0': return this.argv0;
      case '_': return this.lastArg;
      case 'RANDOM': return String(Math.floor(Math.random() * 32768));
      case 'SECONDS': return String(Math.floor((Date.now() - this.shared.startedAt) / 1000));
      case 'LINENO': return String(this.lineno);
      case 'EPOCHSECONDS': return String(Math.floor(Date.now() / 1000));
      case 'EPOCHREALTIME': return (Date.now() / 1000).toFixed(6);
      case 'BASHPID': return String(this.shared.pid);
      default:
    }
    if (/^[1-9][0-9]*$/.test(name)) return this.positional[Number(name) - 1];
    const v = this.vars.get(name);
    if (!v) return undefined;
    return this.scalarOf(v);
  }

  getList(name) {
    if (name === '@' || name === '*') return [...this.positional];
    const v = this.vars.get(name);
    if (!v) return [];
    if (v.arr) return Object.keys(v.arr).map((key) => v.arr[key]).filter((value) => value !== undefined);
    if (v.assoc) return [...v.assoc.values()];
    return v.s === undefined ? [] : [v.s];
  }

  getElement(name, key) {
    const v = this.vars.get(name);
    if (!v) return undefined;
    if (v.assoc) return v.assoc.get(key);
    if (v.arr) {
      let idx = Number(key);
      if (idx < 0) idx += v.arr.length;
      return v.arr[idx];
    }
    return key === '0' || key === '' ? v.s : undefined;
  }

  getKeys(name) {
    const v = this.vars.get(name);
    if (!v) return [];
    if (v.assoc) return [...v.assoc.keys()];
    if (v.arr) return Object.keys(v.arr);
    return v.s === undefined ? [] : ['0'];
  }

  isAssoc(name) {
    return Boolean(this.vars.get(name)?.assoc);
  }

  isSet(name) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\[(.*)\]$/.exec(name);
    if (m) return this.getElement(m[1], m[2]) !== undefined;
    return this.getScalar(name) !== undefined;
  }

  varNames(prefix) {
    return [...this.vars.keys()].filter((name) => name.startsWith(prefix)).sort();
  }

  assignable(name, io) {
    const v = this.vars.get(name);
    if (v?.readonly) {
      this.errBash(io ?? this.io, `${name}: readonly variable`);
      this.status = 1;
      return false;
    }
    return true;
  }

  setScalar(name, value, { append = false } = {}) {
    if (!this.assignable(name)) return false;
    let v = this.vars.get(name);
    if (!v) {
      v = newVar(undefined);
      if (this.opts.allexport) v.exported = true;
      this.vars.set(name, v);
    }
    let next = String(value);
    if (v.integer) {
      const base = append ? Number(this.scalarOf(v) || 0) : 0;
      next = String(base + evaluateArith(next, this.arithHost()));
    } else if (append) next = (this.scalarOf(v) ?? '') + next;
    if (v.upper) next = next.toUpperCase();
    if (v.lower) next = next.toLowerCase();
    if (v.arr) v.arr[0] = next;
    else if (v.assoc) v.assoc.set('0', next);
    else v.s = next;
    return true;
  }

  setElement(name, key, value, { append = false } = {}) {
    if (!this.assignable(name)) return false;
    let v = this.vars.get(name);
    if (!v) {
      v = newVar(undefined);
      v.arr = [];
      this.vars.set(name, v);
    }
    let next = String(value);
    if (v.assoc) {
      if (append) next = (v.assoc.get(key) ?? '') + next;
      v.assoc.set(key, next);
      return true;
    }
    if (!v.arr) {
      v.arr = v.s === undefined ? [] : [v.s];
      v.s = undefined;
    }
    let idx = Math.trunc(Number(key));
    if (!Number.isFinite(idx)) idx = 0;
    if (idx < 0) idx += v.arr.length;
    if (append) next = (v.arr[idx] ?? '') + next;
    v.arr[idx] = next;
    return true;
  }

  unsetVar(name) {
    const v = this.vars.get(name);
    if (v?.readonly) {
      this.errBash(this.io, `unset: ${name}: cannot unset: readonly variable`);
      return 1;
    }
    this.vars.delete(name);
    return 0;
  }

  exportedEnv() {
    const env = {};
    for (const [name, v] of this.vars) if (v.exported) {
      const value = this.scalarOf(v);
      if (value !== undefined) env[name] = value;
    }
    return env;
  }

  arithHost() {
    return {
      get: (name) => this.getScalar(name),
      set: (name, value) => this.setScalar(name, value),
      getIdx: (name, raw) => this.getElement(name, this.isAssoc(name) ? raw : String(this.arithSync(raw))),
      setIdx: (name, raw, value) => this.setElement(name, this.isAssoc(name) ? raw : String(this.arithSync(raw)), value),
    };
  }

  arithSync(text) {
    return evaluateArith(text, this.arithHost());
  }

  tilde(user) {
    if (user === '') return this.getScalar('HOME') ?? '/';
    if (user === '+') return this.cwd;
    if (user === '-') return this.getScalar('OLDPWD');
    if (user === (this.getScalar('USER') ?? 'user')) return this.getScalar('HOME');
    if (user === 'root') return '/root';
    return undefined;
  }

  expanderHost() {
    return {
      getVar: (name) => this.getScalar(name),
      getScalar: (name) => this.getScalar(name),
      getList: (name) => this.getList(name),
      getElement: (name, key) => this.getElement(name, key),
      getKeys: (name) => this.getKeys(name),
      isAssoc: (name) => this.isAssoc(name),
      varNames: (prefix) => this.varNames(prefix),
      setScalar: (name, value) => this.setScalar(name, value),
      setElement: (name, key, value) => this.setElement(name, key, value),
      subst: (src) => this.subst(src),
      arithHost: () => this.arithHost(),
      opts: () => this.opts,
      globEnv: () => ({ cwd: this.cwd, fs: this.fs, dotglob: this.opts.dotglob, nocase: this.opts.nocaseglob, extglob: this.opts.extglob, globstar: this.opts.globstar }),
      tilde: (user) => this.tilde(user),
      fail: (message) => {
        this.errBash(this.io ?? { 2: new NullOut() }, message);
        this.status = 1;
        throw new ExitSignal(1);
      },
    };
  }

  async tick() {
    const { signal } = this.shared;
    if (signal?.aborted) throw new CancelSignal();
    const now = Date.now();
    if (now - this.shared.lastYield > 25) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      this.shared.lastYield = Date.now();
      if (signal?.aborted) throw new CancelSignal();
    }
  }

  async subst(src) {
    const io = this.io ?? { 0: new Input(''), 1: new NullOut(), 2: new NullOut() };
    const child = this.fork();
    const out = new BufferOut();
    const status = await child.runScope(src, { 0: io[0], 1: out, 2: io[2] }, { subst: true });
    this.substStatus = status;
    return out.text().replace(/\n+$/, '');
  }

  async runScope(src, io, { subst = false } = {}) {
    try {
      return await this.runSource(src, io, { subst });
    } catch (error) {
      if (error instanceof ExitSignal || error instanceof ReturnSignal) return error.code;
      if (error instanceof LoopSignal) return 0;
      throw error;
    }
  }

  async runSource(src, io, { subst = false } = {}) {
    const prepared = prepareSource(src);
    let list;
    let syntaxFailure = null;
    try {
      list = parseCached(prepared);
    } catch (error) {
      const partial = parseScriptPartial(prepared);
      list = partial.list;
      syntaxFailure = syntaxText(prepared) ?? `bash: ${error.message}\n`;
    }
    const prev = this.io;
    this.io = io;
    let status = this.status;
    try {
      status = await this.execList(list, io);
      if (syntaxFailure) {
        io[2].write(syntaxFailure);
        status = 2;
        this.status = 2;
      }
    } finally {
      this.io = prev;
    }
    return status;
  }

  async runTrapExit(io) {
    const handler = this.traps.get('EXIT');
    if (handler === undefined || handler === '') return;
    this.traps.delete('EXIT');
    const saved = this.status;
    try {
      await this.runSource(handler, io);
    } finally {
      this.status = saved;
    }
  }

  async execList(list, io) {
    let status = this.status;
    const items = list.items;
    for (let k = 0; k < items.length; k++) {
      const item = items[k];
      if (item.op === '&&' && status !== 0) continue;
      if (item.op === '||' && status === 0) continue;
      await this.tick();
      const nextOp = items[k + 1]?.op;
      const guarded = nextOp === '&&' || nextOp === '||';
      if (guarded) this.noErrexit++;
      try {
        status = item.background ? await this.startJob(item, io) : await this.execPipeline(item.pipe, io);
      } finally {
        if (guarded) this.noErrexit--;
      }
      this.status = status;
      if (status !== 0 && !guarded && !item.pipe.negate && this.noErrexit === 0) {
        if (this.traps.has('ERR')) await this.runSource(this.traps.get('ERR'), io);
        if (this.opts.errexit) throw new ExitSignal(status);
      }
    }
    return status;
  }

  async execCond(list, io) {
    this.noErrexit++;
    try {
      return await this.execList(list, io);
    } finally {
      this.noErrexit--;
    }
  }

  describe(item) {
    const cmd = item.pipe?.cmds?.[0];
    if (cmd?.type === 'simple') return cmd.words.map((parts) => parts.map((part) => part.s ?? '').join('')).join(' ');
    return cmd?.type ?? '';
  }

  async startJob(item, io) {
    const id = ++this.shared.jobSeq;
    const child = this.fork();
    const out = new BufferOut();
    const err = new BufferOut();
    const jobIo = { 0: new Input(''), 1: out, 2: err };
    const job = { id, command: this.describe(item), out, err, status: null, done: false, flushed: false, pid: 5000 + id };
    this.shared.jobs.set(id, job);
    this.shared.lastBg = job.pid;
    job.promise = (async () => {
      try {
        child.io = jobIo;
        job.status = await child.execPipeline(item.pipe, jobIo);
      } catch (error) {
        if (error instanceof ExitSignal || error instanceof ReturnSignal) job.status = error.code;
        else if (error instanceof CancelSignal) job.status = 130;
        else {
          err.write(`bash: ${error?.message ?? error}\n`);
          job.status = 1;
        }
      } finally {
        job.done = true;
      }
    })();
    return 0;
  }

  async execPipeline(pipe, io) {
    const cmds = pipe.cmds;
    let status;
    if (cmds.length === 0) status = 0;
    else if (cmds.length === 1) status = await this.execCommand(cmds[0], io);
    else {
      let input = io[0];
      const statuses = [];
      for (let i = 0; i < cmds.length; i++) {
        await this.tick();
        const last = i === cmds.length - 1;
        const sink = last ? io[1] : new BufferOut();
        const stageIo = { ...io, 0: input, 1: sink };
        if (cmds[i].mergeStderr) stageIo[2] = sink;
        const stage = this.fork();
        let code;
        try {
          stage.io = stageIo;
          code = await stage.execCommand(cmds[i], stageIo);
        } catch (error) {
          if (error instanceof ExitSignal || error instanceof ReturnSignal) code = error.code;
          else if (error instanceof LoopSignal) code = 0;
          else throw error;
        }
        statuses.push(code);
        if (!last) input = new Input(sink.text());
      }
      this.setPipeStatus(statuses);
      status = statuses.at(-1);
      if (this.opts.pipefail) {
        const failing = statuses.filter((code) => code !== 0);
        if (failing.length) status = failing.at(-1);
      }
    }
    if (cmds.length <= 1) this.setPipeStatus([status]);
    if (pipe.negate) status = status === 0 ? 1 : 0;
    return status;
  }

  setPipeStatus(statuses) {
    const v = newVar(undefined);
    v.arr = statuses.map(String);
    this.vars.set('PIPESTATUS', v);
  }

  async openRedirects(redirects, baseIo) {
    if (!redirects?.length) return { io: baseIo, sinks: [], ok: true };
    const io = { ...baseIo };
    const sinks = [];
    const fail = (message) => {
      this.errBash(baseIo, message);
      return { io, sinks, ok: false };
    };
    const openFile = (target, append, kind = '>') => {
      if (target === '') return { error: ': ambiguous redirect' };
      if (target === '/dev/null' || target === '/dev/zero') return { sink: new NullOut() };
      if (target === '/dev/stdout') return { sink: io[1] };
      if (target === '/dev/stderr' || target === '/dev/tty') return { sink: io[2] };
      const full = this.resolvePath(target);
      try {
        const info = this.fs.statSync(full, { throwIfNoEntry: false });
        if (info?.isDirectory()) return { error: `${target}: Is a directory` };
        if (this.opts.noclobber && info && !append && kind === '>') return { error: `${target}: cannot overwrite existing file` };
        if (!append || !info) this.fs.writeFileSync(full, '');
      } catch (error) {
        return { error: `${target}: ${errorText(error)}` };
      }
      const sink = new FileOut(this.fs, full);
      sinks.push(sink);
      return { sink };
    };
    for (const r of redirects) {
      const op = r.op;
      if (op === '2>&1') {
        io[2] = io[1];
        continue;
      }
      if (op === '<<' || op === '<<-' || /^\d<<-?$/.test(op)) {
        const text = await this.expand.body(r.body ?? []);
        io[/^\d/.test(op) ? Number(op[0]) : 0] = new Input(text);
        if (r.warning) baseIo[2].write(r.warning);
        continue;
      }
      const target = await this.expand.string(r.target);
      if (op === '&>' || op === '&>>') {
        const res = openFile(target, op === '&>>');
        if (res.error) return fail(res.error);
        io[1] = res.sink;
        io[2] = res.sink;
        continue;
      }
      const m = /^(\d)?(>>|>&|>|<<<|<&|<>|<)$/.exec(op);
      if (!m) return fail(`${op}: unsupported redirection`);
      const kind = m[2];
      const fd = m[1] === undefined ? (kind.startsWith('<') ? 0 : 1) : Number(m[1]);
      if (kind === '>' || kind === '>>') {
        const res = openFile(target, kind === '>>');
        if (res.error) return fail(res.error);
        io[fd] = res.sink;
      } else if (kind === '>&') {
        if (target === '-') io[fd] = new ClosedOut();
        else if (/^\d+$/.test(target)) {
          const src = io[Number(target)];
          if (!src) return fail(`${target}: Bad file descriptor`);
          io[fd] = src;
        } else {
          const res = openFile(target, false);
          if (res.error) return fail(res.error);
          io[1] = res.sink;
          io[2] = res.sink;
        }
      } else if (kind === '<&') {
        if (target === '-') io[fd] = new ClosedOut();
        else if (/^\d+$/.test(target) && io[Number(target)]) io[fd] = io[Number(target)];
        else return fail(`${target}: Bad file descriptor`);
      } else if (kind === '<<<') io[fd] = new Input(target + '\n');
      else {
        const input = this.readRedirectInput(target);
        if (input.error) return fail(input.error);
        io[fd] = new Input(input.text);
      }
    }
    return { io, sinks, ok: true };
  }

  readRedirectInput(target) {
    if (target === '/dev/null') return { text: '' };
    if (target === '/dev/stdin') return { text: this.io?.[0]?.readAll() ?? '' };
    if (target === '') return { error: ': ambiguous redirect' };
    try {
      const full = this.resolvePath(target);
      return { text: new TextDecoder().decode(this.fs.readFileSync(full)) };
    } catch (error) {
      return { error: `${target}: ${errorText(error)}` };
    }
  }

  async closeSinks(sinks) {
    for (const sink of sinks) sink.close();
  }

  async execCommand(cmd, io) {
    const prev = this.io;
    this.io = io;
    try {
      return await this.execCommandInner(cmd, io);
    } catch (error) {
      if (error instanceof ArithError) {
        this.errBash(io, error.message);
        return 1;
      }
      throw error;
    } finally {
      this.io = prev;
    }
  }

  async execCommandInner(cmd, io) {
    switch (cmd.type) {
      case 'simple': return this.execSimple(cmd, io);
      case 'funcdef':
        this.funcs.set(cmd.name, cmd.body);
        return 0;
      default:
    }
    const opened = await this.openRedirects(cmd.redirects, io);
    if (!opened.ok) {
      await this.closeSinks(opened.sinks);
      return 1;
    }
    const inner = opened.io;
    const prev = this.io;
    this.io = inner;
    try {
      switch (cmd.type) {
        case 'cond': return await this.execConditional(cmd, inner);
        case 'if': return await this.execIf(cmd, inner);
        case 'for': return await this.execFor(cmd, inner);
        case 'arithfor': return await this.execArithFor(cmd, inner);
        case 'while': return await this.execWhile(cmd, inner);
        case 'case': return await this.execCase(cmd, inner);
        case 'arith': return await this.execArith(cmd);
        case 'subshell': return await this.execSubshell(cmd, inner);
        case 'group': return await this.execList(cmd.list, inner);
        case 'select':
          this.errBash(inner, 'select: not supported');
          return 2;
        default:
          this.errBash(inner, `unsupported command type ${cmd.type}`);
          return 2;
      }
    } finally {
      this.io = prev;
      await this.closeSinks(opened.sinks);
    }
  }

  async execArith(cmd) {
    const text = await this.expand.expandText(cmd.src);
    const value = evaluateArith(text, this.arithHost());
    return value !== 0 ? 0 : 1;
  }

  async execSubshell(cmd, io) {
    const child = this.fork();
    child.io = io;
    try {
      return await child.execList(cmd.list, io);
    } catch (error) {
      if (error instanceof ExitSignal || error instanceof ReturnSignal) return error.code;
      if (error instanceof LoopSignal) return 0;
      throw error;
    }
  }

  async execIf(cmd, io) {
    for (const branch of cmd.branches) {
      const status = await this.execCond(branch.cond, io);
      if (status === 0) return this.execList(branch.body, io);
    }
    if (cmd.elseBody) return this.execList(cmd.elseBody, io);
    return 0;
  }

  async loopBody(body, io) {
    try {
      await this.execList(body, io);
      return null;
    } catch (error) {
      if (error instanceof LoopSignal) {
        if (error.levels > 1) throw new LoopSignal(error.kind, error.levels - 1);
        return error.kind;
      }
      throw error;
    }
  }

  async execFor(cmd, io) {
    const items = cmd.words === null ? [...this.positional] : await this.expand.words(cmd.words);
    let status = 0;
    for (const item of items) {
      await this.tick();
      if (!this.setScalar(cmd.name, item)) return 1;
      const kind = await this.loopBody(cmd.body, io);
      status = this.status;
      if (kind === 'break') break;
    }
    return status;
  }

  async arithText(text) {
    const expanded = await this.expand.expandText(text);
    return evaluateArith(expanded, this.arithHost());
  }

  async execArithFor(cmd, io) {
    if (cmd.init) await this.arithText(cmd.init);
    let status = 0;
    for (;;) {
      await this.tick();
      if (cmd.condition && (await this.arithText(cmd.condition)) === 0) break;
      const kind = await this.loopBody(cmd.body, io);
      status = this.status;
      if (kind === 'break') break;
      if (cmd.step) await this.arithText(cmd.step);
    }
    return status;
  }

  async execWhile(cmd, io) {
    let status = 0;
    for (;;) {
      await this.tick();
      const cond = await this.execCond(cmd.cond, io);
      if ((cond === 0) === cmd.negate) break;
      const kind = await this.loopBody(cmd.body, io);
      status = this.status;
      if (kind === 'break') break;
    }
    return status;
  }

  async execCase(cmd, io) {
    const word = await this.expand.string(cmd.word);
    for (const arm of cmd.arms) {
      for (const parts of arm.patterns) {
        const pat = await this.expand.pattern(parts);
        if (matchGlob(pat, word, { extglob: true, nocase: this.opts.nocasematch })) return this.execList(arm.body, io);
      }
    }
    return 0;
  }

  async condString(parts) {
    return this.expand.string(parts);
  }

  async condPattern(parts) {
    return this.expand.pattern(parts);
  }

  async evalCond(node) {
    switch (node.type) {
      case 'not': return !(await this.evalCond(node.expr));
      case 'and': return (await this.evalCond(node.left)) && (await this.evalCond(node.right));
      case 'or': return (await this.evalCond(node.left)) || (await this.evalCond(node.right));
      case 'word': return (await this.condString(node.parts)) !== '';
      case 'unary': {
        const operand = await this.condString(node.parts);
        return fileTest(node.op, operand, { fs: this.fs, cwd: this.cwd, isSet: (name) => this.isSet(name), optionOn: (name) => Boolean(this.opts[name]) });
      }
      case 'binary': return this.evalCondBinary(node);
      default: return false;
    }
  }

  async evalCondBinary(node) {
    const { op } = node;
    const left = await this.condString(node.left);
    if (op === '==' || op === '=' || op === '!=') {
      const pat = await this.condPattern(node.right);
      const hit = matchGlob(pat, left, { extglob: true, nocase: this.opts.nocasematch });
      return op === '!=' ? !hit : hit;
    }
    if (op === '=~') return this.evalRegex(left, node.right);
    if (op === '<' || op === '>') {
      const right = await this.condString(node.right);
      return op === '<' ? left < right : left > right;
    }
    const right = await this.condString(node.right);
    if (['-eq', '-ne', '-lt', '-le', '-gt', '-ge'].includes(op)) {
      const a = String(evaluateArith(await this.expand.expandText(left), this.arithHost()));
      const b = String(evaluateArith(await this.expand.expandText(right), this.arithHost()));
      return binaryTest(op, a, b, { fs: this.fs, cwd: this.cwd });
    }
    return binaryTest(op, left, right, { fs: this.fs, cwd: this.cwd });
  }

  async evalRegex(left, parts) {
    let source = '';
    for (const part of parts) {
      if (part.k === 'sq') source += escapeRegex(part.s);
      else if (part.k === 'dq') source += escapeRegex(await this.expand.string(part.parts));
      else source += await this.expand.string([part]);
    }
    let re;
    try {
      re = new RegExp(regexFromPosix(source), this.opts.nocasematch ? 'i' : '');
    } catch {
      this.errBash(this.io, `[[: invalid regular expression \`${source}'`);
      throw new ExitSignal(2);
    }
    const m = re.exec(left);
    const v = newVar(undefined);
    v.arr = m ? [...m].map((x) => x ?? '') : [];
    this.vars.set('BASH_REMATCH', v);
    return Boolean(m);
  }

  async execConditional(cmd, io) {
    try {
      return (await this.evalCond(cmd.expr)) ? 0 : 1;
    } catch (error) {
      if (error instanceof ExitSignal) return error.code;
      if (error instanceof ArithError) {
        this.errBash(io, `[[: ${error.message}`);
        return 1;
      }
      throw error;
    }
  }

  async applyAssign(assign, { temp = false } = {}) {
    const { name } = assign;
    if (assign.array) {
      const values = [];
      let append = false;
      const entries = assign.array.slice();
      if (entries[0] && entries[0].length === 1 && entries[0][0].k === 'lit' && entries[0][0].s === '__TBAPP') {
        append = true;
        entries.shift();
      }
      return this.assignArray(name, entries, append, values);
    }
    if (assign.index !== undefined) {
      const raw = await this.expand.string(assign.index);
      const key = this.isAssoc(name) ? raw : String(evaluateArith(await this.expand.expandText(raw), this.arithHost()));
      const value = await this.expand.assignment(assign.value);
      const ok = this.setElement(name, key, value);
      if (temp) this.vars.get(name).exported = true;
      return ok;
    }
    const value = await this.expand.assignment(assign.value);
    const ok = this.setScalar(name, value, { append: Boolean(assign.append) });
    if (temp && ok) this.vars.get(name).exported = true;
    return ok;
  }

  async assignArray(name, entries, append, ignored) {
    if (!this.assignable(name)) return false;
    let v = this.vars.get(name);
    if (!v) {
      v = newVar(undefined);
      this.vars.set(name, v);
    }
    const items = [];
    for (const parts of entries) {
      const first = parts[0];
      const keyed = first?.k === 'lit' ? /^\[([^\]]*)\]=/.exec(first.s) : null;
      if (keyed) {
        const rest = first.s.slice(keyed[0].length);
        const valueParts = [...(rest ? [{ k: 'lit', s: rest }] : []), ...parts.slice(1)];
        items.push({ key: keyed[1], value: await this.expand.assignment(valueParts) });
      } else for (const word of await this.expand.words([parts])) items.push({ key: null, value: word });
    }
    if (v.assoc) {
      if (!append) v.assoc.clear();
      for (let i = 0; i < items.length; i++) {
        if (items[i].key !== null) v.assoc.set(items[i].key, items[i].value);
        else if (i + 1 < items.length) {
          v.assoc.set(items[i].value, items[i + 1].value);
          i++;
        }
      }
      return true;
    }
    const base = append ? (v.arr ? v.arr.slice() : v.s === undefined ? [] : [v.s]) : [];
    let next = base.length;
    for (const item of items) {
      if (item.key !== null) {
        const idx = evaluateArith(item.key, this.arithHost());
        base[idx] = item.value;
        next = idx + 1;
      } else base[next++] = item.value;
    }
    v.arr = base;
    v.s = undefined;
    return true;
  }

  leadAssignments(words) {
    const assigns = [];
    let at = 0;
    for (; at < words.length; at++) {
      const first = words[at][0];
      if (first?.k !== 'lit') break;
      const m = LEAD_ASSIGN.exec(first.s);
      if (m) {
        const rest = first.s.slice(m[0].length);
        const value = [...(rest ? [{ k: 'lit', s: rest }] : []), ...words[at].slice(1)];
        if (m[2]) assigns.push({ name: m[1], index: [{ k: 'lit', s: m[2].slice(1, -1) }], value, append: true });
        else assigns.push({ name: m[1], value, append: true });
        continue;
      }
      const plain = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(first.s);
      if (plain && assigns.length) {
        const rest = first.s.slice(plain[0].length);
        assigns.push({ name: plain[1], value: [...(rest ? [{ k: 'lit', s: rest }] : []), ...words[at].slice(1)] });
        continue;
      }
      break;
    }
    return { assigns, rest: words.slice(at) };
  }

  async expandCommandWords(words) {
    const first = words[0]?.length === 1 && words[0][0].k === 'lit' ? words[0][0].s : null;
    if (first !== null && DECLARATION.has(first)) {
      const out = [first];
      for (const parts of words.slice(1)) {
        const lead = parts[0];
        if (lead?.k === 'lit' && ASSIGN_WORD.test(lead.s)) out.push(await this.expand.assignment(parts));
        else out.push(...await this.expand.words([parts]));
      }
      return out;
    }
    return this.expand.words(words);
  }

  async aliasExpand(words) {
    const seen = new Set();
    let current = words;
    for (let guard = 0; guard < 8; guard++) {
      const lead = current[0];
      if (!lead || lead.length !== 1 || lead[0].k !== 'lit') return { words: current, source: null };
      const name = lead[0].s;
      if (seen.has(name) || !this.aliases.has(name) || KEYWORDS.has(name)) return { words: current, source: null };
      seen.add(name);
      const value = this.aliases.get(name);
      let parsed;
      try {
        parsed = parseCached(prepareSource(value));
      } catch {
        return { words: current, source: null };
      }
      const only = parsed.items.length === 1 && parsed.items[0].pipe.cmds.length === 1 && parsed.items[0].pipe.cmds[0].type === 'simple' && !parsed.items[0].pipe.cmds[0].redirects.length && !parsed.items[0].pipe.cmds[0].assigns.length;
      if (only) current = [...parsed.items[0].pipe.cmds[0].words, ...current.slice(1)];
      else return { words: current, source: value, rest: current.slice(1) };
    }
    return { words: current, source: null };
  }

  async execSimple(cmd, io) {
    if (cmd.line) this.lineno = cmd.line;
    this.substStatus = null;
    const lead = this.leadAssignments(cmd.words);
    const assigns = [...cmd.assigns, ...lead.assigns];
    let words = lead.rest;
    if (words.length && this.opts.expand_aliases) {
      const expanded = await this.aliasExpand(words);
      if (expanded.source !== null) {
        const restArgs = await this.expand.words(expanded.rest);
        const line = expanded.source + ' ' + restArgs.map((a) => quoteArg(a)).join(' ');
        const opened = await this.openRedirects(cmd.redirects, io);
        if (!opened.ok) return 1;
        try {
          return await this.runSource(line, opened.io);
        } finally {
          await this.closeSinks(opened.sinks);
        }
      }
      words = expanded.words;
    }
    const argv = words.length ? await this.expandCommandWords(words) : [];
    if (!argv.length) {
      let ok = true;
      for (const assign of assigns) {
        if (!(await this.applyAssign(assign))) ok = false;
      }
      const opened = await this.openRedirects(cmd.redirects, io);
      await this.closeSinks(opened.sinks);
      if (!opened.ok) return 1;
      if (!ok) return 1;
      return this.substStatus ?? 0;
    }
    const opened = await this.openRedirects(cmd.redirects, io);
    if (!opened.ok) {
      await this.closeSinks(opened.sinks);
      return 1;
    }
    const saved = new Map();
    try {
      for (const assign of assigns) {
        if (!saved.has(assign.name)) {
          const existing = this.vars.get(assign.name);
          saved.set(assign.name, existing ? cloneVar(existing) : undefined);
        }
        await this.applyAssign(assign, { temp: true });
      }
      this.arrayArgs = cmd.arrayArgs ?? [];
      if (this.opts.xtrace) opened.io[2].write('+ ' + argv.map((a) => quoteArg(a)).join(' ') + '\n');
      const status = await this.dispatch(argv, opened.io);
      this.lastArg = argv.at(-1);
      return status;
    } finally {
      for (const [name, v] of saved) {
        if (v === undefined) this.vars.delete(name);
        else this.vars.set(name, v);
      }
      await this.closeSinks(opened.sinks);
    }
  }

  async dispatch(argv, io, { functions = true, builtins = true } = {}) {
    const name = argv[0];
    const args = argv.slice(1);
    if (functions && this.funcs.has(name)) return this.callFunction(name, args, io);
    if (builtins && BUILTINS[name]) return BUILTINS[name].call(this, args, io);
    const entry = this.host.commands.get(name);
    if (entry) return this.runCommand(entry.fn, name, args, io);
    if (name.includes('/')) return this.runPath(name, args, io);
    this.errBash(io, `${name}: command not found`);
    return 127;
  }

  commandContext(name, args, io) {
    let cachedStdin;
    const ctx = {
      name,
      argv: args,
      env: this.exportedEnv(),
      cwd: this.cwd,
      signal: this.shared.signal,
      fs: this.fs,
      stdout: (text) => io[1].write(String(text)),
      stderr: (text) => io[2].write(String(text)),
      exec: (cmdArgv, options = {}) => this.execFor(cmdArgv, io, options),
      shell: this,
    };
    Object.defineProperty(ctx, 'stdin', {
      enumerable: true,
      get() {
        if (cachedStdin === undefined) cachedStdin = io[0].readAll();
        return cachedStdin;
      },
    });
    Object.defineProperty(ctx, 'input', { enumerable: false, value: io[0] });
    return ctx;
  }

  async execFor(cmdArgv, io, { stdin, capture = false } = {}) {
    const child = this.fork();
    const out = capture ? new BufferOut() : io[1];
    const err = capture ? new BufferOut() : io[2];
    const childIo = { 0: stdin === undefined ? io[0] : new Input(stdin), 1: out, 2: err };
    child.io = childIo;
    let code;
    try {
      code = await child.dispatch(cmdArgv, childIo);
    } catch (error) {
      if (error instanceof ExitSignal || error instanceof ReturnSignal) code = error.code;
      else throw error;
    }
    if (capture) return { code, stdout: out.text(), stderr: err.text() };
    return code;
  }

  async runCommand(fn, name, args, io) {
    const ctx = this.commandContext(name, args, io);
    try {
      const result = await fn(ctx);
      if (typeof result === 'number') return result;
      if (typeof result === 'string') {
        io[1].write(result.endsWith('\n') || result === '' ? result : result + '\n');
        return 0;
      }
      if (result && typeof result === 'object' && 'exitCode' in result) {
        if (result.stdout) io[1].write(result.stdout);
        if (result.stderr) io[2].write(result.stderr);
        return result.exitCode ?? 0;
      }
      return 0;
    } catch (error) {
      if (error instanceof ExitSignal || error instanceof ReturnSignal || error instanceof LoopSignal || error instanceof CancelSignal) throw error;
      if (this.shared.signal?.aborted || error?.cancelled) throw new CancelSignal();
      const text = error?.stdout ?? `${name}: ${error?.message ?? error}\n`;
      io[2].write(text.endsWith('\n') ? text : text + '\n');
      return typeof error?.exitCode === 'number' ? error.exitCode : 1;
    }
  }

  async callFunction(name, args, io) {
    if (this.shared.depth > 400) {
      this.errBash(io, `${name}: maximum function nesting level exceeded`);
      return 1;
    }
    const body = this.funcs.get(name);
    const savedPositional = this.positional;
    const frame = { locals: new Map(), name };
    this.positional = args;
    this.frames.push(frame);
    this.shared.depth++;
    const fn = newVar(undefined);
    fn.arr = this.frames.map((f) => f.name).reverse();
    const prevFn = this.vars.get('FUNCNAME');
    this.vars.set('FUNCNAME', fn);
    try {
      return await this.execCommand(body, io);
    } catch (error) {
      if (error instanceof ReturnSignal) return error.code;
      throw error;
    } finally {
      this.shared.depth--;
      this.positional = savedPositional;
      this.frames.pop();
      for (const [local, old] of frame.locals) {
        if (old === undefined) this.vars.delete(local);
        else this.vars.set(local, old);
      }
      if (prevFn) this.vars.set('FUNCNAME', prevFn);
      else this.vars.delete('FUNCNAME');
    }
  }

  async runPath(name, args, io) {
    const full = this.resolvePath(name);
    let info;
    try {
      info = this.fs.statSync(full, { throwIfNoEntry: false });
    } catch {
      info = undefined;
    }
    if (!info) {
      const base = posix.basename(name);
      const entry = this.host.commands.get(base);
      if (entry && BIN_DIRS.has(posix.dirname(name))) return this.runCommand(entry.fn, base, args, io);
      if (BUILTINS[base] && BIN_DIRS.has(posix.dirname(name))) return BUILTINS[base].call(this, args, io);
      this.errBash(io, `${name}: No such file or directory`);
      return 127;
    }
    if (info.isDirectory()) {
      this.errBash(io, `${name}: Is a directory`);
      return 126;
    }
    if (!(info.mode & 0o111)) {
      this.errBash(io, `${name}: Permission denied`);
      return 126;
    }
    return this.runScriptFile(full, name, args, io);
  }

  async runScriptFile(full, name, args, io) {
    const text = new TextDecoder().decode(this.fs.readFileSync(full));
    const shebang = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(text);
    if (shebang) {
      const interp = posix.basename(shebang[1] === '/usr/bin/env' || posix.basename(shebang[1]) === 'env' ? shebang[2] ?? 'sh' : shebang[1]);
      if (!['sh', 'bash', 'dash', 'zsh', 'ash'].includes(interp)) {
        const entry = this.host.commands.get(interp);
        if (entry) return this.runCommand(entry.fn, interp, [full, ...args], io);
      }
    }
    const child = this.spawnChild(name, args);
    child.status = 0;
    const status = await child.runScope(text, io);
    await child.runTrapExit(io).catch(() => {});
    return status;
  }
}

export const quoteArg = (value) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : "'" + value.replace(/'/g, "'\\''") + "'");

export { SPECIAL_BUILTINS, globToRegExp };
