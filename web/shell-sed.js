import { posix } from 'gm-lib';
import { decodeBytes, encodeText } from './byte-text.js';
import { parseScript, ScriptError } from './sed-script.js';
import { fileBytes, stdinBytes, textResult } from './shell-bytes.js';
import { failed, parseOptions } from './shell-options.js';
import * as fs from './shims/fs.js';
import { infoOf, linkOf } from './shell-paths.js';

const SPEC = {
  short: 'nre:f:Ei::l:suzV',
  long: { quiet: 'n', silent: 'n', debug: 'debug', expression: 'e:', file: 'f:', 'follow-symlinks': 'follow-symlinks', 'in-place': 'i::', 'line-length': 'l:', posix: 'posix', 'regexp-extended': 'E', separate: 's', sandbox: 'sandbox', unbuffered: 'u', 'null-data': 'z', 'zero-terminated': 'z', version: 'V' },
};
const USAGE = `Usage: sed [OPTION]... {script-only-if-no-other-script} [input-file]...

  -n  print only what the script prints    -e SCRIPT, -f FILE  add commands
  -E, -r  extended regular expressions     -i[SUFFIX]  edit files in place, with a backup
  -s  treat files separately               -z  lines end in NUL
  -l N  wrap length for the l command      -u, --posix, --debug, --follow-symlinks, --sandbox
`;
const WRAP = 70;
const MOST_OUTPUT = 50_000_000;
const YIELD_EVERY = 50000;
const LISTED = { '\\': '\\\\', '\x07': '\\a', '\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\v': '\\v' };

const unread = (name, reason) => `sed: can't read ${name}: ${reason}\n`;
const octal = (char) => Array.from(encodeText(char), (byte) => `\\${byte.toString(8).padStart(3, '0')}`);
const cased = (char, how) => {
  const changed = how === 'U' || how === 'u' ? char.toUpperCase() : char.toLowerCase();
  return [...changed].length === 1 ? changed : char;
};

class Quit extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const createSink = (ending, limit = Infinity) => {
  const parts = [];
  let missing = false;
  let size = 0;
  const put = (text) => {
    size += text.length;
    if (size > limit) throw new Quit(`stopped after ${limit} characters of output, the most the in-page shell collects`, 4);
    if (missing) parts.push(ending);
    missing = false;
    parts.push(text);
  };
  return {
    put,
    line: (text, ended) => {
      put(ended ? text + ending : text);
      missing = !ended;
    },
    text: () => parts.join(''),
  };
};

const inPlaceName = (path, suffix) => {
  const base = posix.basename(path);
  const name = suffix.includes('*') ? suffix.replaceAll('*', base) : base + suffix;
  return name.includes('/') ? name : posix.join(posix.dirname(path), name);
};

export const sedCommand = async (args, ctx) => {
  const parsed = parseOptions('sed', args, SPEC);
  if (parsed.help) return { stdout: USAGE, stderr: '', exitCode: 0 };
  if (parsed.failure) return failed(parsed.failure.stderr.replace(/Try 'sed --help'.*\n$/, USAGE), 1);
  const { flags, has, get } = parsed;
  const at = (name) => posix.resolve(ctx.cwd, name);
  const operands = [...parsed.operands];
  const input = () => decodeBytes(stdinBytes(ctx.stdin ?? ''));
  let stdinUsed = false;

  const sources = [];
  let number = 0;
  for (const [flag, value] of flags) {
    if (flag === 'e') sources.push({ text: value, number: ++number });
    if (flag !== 'f') continue;
    if (value === '-') {
      sources.push({ text: input(), file: '-' });
      stdinUsed = true;
      continue;
    }
    const read = await fileBytes(value, ctx);
    if (read.error) return failed(read.error === 'Is a directory' ? `sed: couldn't read ${value}: ${read.error}\n` : `sed: couldn't open file ${value}: ${read.error}\n`, 4);
    sources.push({ text: decodeBytes(read.bytes).replace(/^#![^\n]*(?=\n|$)/, '#!'), file: value });
  }
  if (!sources.length) {
    if (!operands.length) return failed(USAGE, 1);
    sources.push({ text: operands.shift(), number: 1 });
  }

  let script;
  try {
    script = parseScript(sources, { extended: has('E') || has('r'), sandbox: has('sandbox'), posix: has('posix') });
  } catch (error) {
    if (!(error instanceof ScriptError)) throw error;
    return failed(`sed: ${error.message}\n`, /^can't find label/.test(error.message) ? 4 : 1);
  }
  const { commands } = script;
  const quiet = has('n') || script.silent;
  const editing = has('i');
  const separate = editing || has('s');
  const ending = has('z') ? '\0' : '\n';
  const limit = ctx.limits?.maxStringLength ?? Infinity;
  const stdout = createSink(ending, Math.min(ctx.limits?.maxOutputSize ?? MOST_OUTPUT, MOST_OUTPUT));
  let stderr = '';
  let status = 0;
  let out = stdout;

  const sinks = new Map([['/dev/stdout', stdout]]);
  const stderrSink = createSink(ending);
  sinks.set('/dev/stderr', stderrSink);
  const sinkOf = (name) => sinks.get(name === '/dev/stdout' || name === '/dev/stderr' ? name : at(name));
  for (const command of commands) {
    if (!command.file || !(command.name === 's' || command.name === 'w' || command.name === 'W') || sinkOf(command.file)) continue;
    try {
      await ctx.fs.writeFile(at(command.file), '');
    } catch (error) {
      return failed(`sed: couldn't open file ${command.file}: ${/EISDIR/.test(error?.message ?? '') ? 'Is a directory' : /EACCES/.test(error?.message ?? '') ? 'Permission denied' : 'No such file or directory'}\n`, 4);
    }
    sinks.set(at(command.file), createSink(ending));
  }

  if (editing && !operands.length) return failed('sed: no input files\n', 4);
  const names = operands.length ? operands : ['-'];
  const files = [];
  for (const name of names) {
    if (name === '-' && !editing) {
      files.push({ name, text: stdinUsed ? '' : input() });
      stdinUsed = true;
      continue;
    }
    const read = await fileBytes(name, ctx);
    files.push({ name, ...(read.error ? { error: read.error, text: '' } : { text: decodeBytes(read.bytes) }) });
  }

  let fileAt = -1;
  let current = { text: '', at: 0, name: '-' };
  let line = 0;
  let space = '';
  let hold = '';
  let ended = true;
  let queue = [];
  let last = null;
  let steps = 0;
  let substituted = false;
  const readLines = new Map();
  const cached = new Map();

  const reset = () => {
    line = 0;
    readLines.clear();
    for (const command of commands) command.active = command.from?.type === 'line' && command.from.line === 0;
  };
  reset();

  const save = async () => {
    if (!editing || !current.path) return;
    const { path, name } = current;
    const own = linkOf(path);
    const linked = own?.isSymbolicLink();
    const target = linked && has('follow-symlinks') ? fs.realpathSync(path) : path;
    const mode = infoOf(path)?.mode;
    if (get('i')) await ctx.fs.writeFile(inPlaceName(target, get('i')), encodeText(current.text));
    try {
      if ((linked && target === path) || (!linked && own?.nlink > 1)) fs.unlinkSync(path);
      await ctx.fs.writeFile(target, encodeText(out.text()));
      if (mode !== undefined) await ctx.fs.chmod(target, mode & 0o7777);
    } catch (error) {
      throw new Quit(`couldn't open temporary file ${posix.join(posix.dirname(name), 'sed')}: ${/EACCES|EROFS/.test(error?.message ?? '') ? 'Permission denied' : error?.message}`, 4);
    }
    current.path = null;
    out = stdout;
  };

  const open = async () => {
    while (++fileAt < files.length) {
      const file = files[fileAt];
      if (editing && file.error === 'Is a directory') {
        stderr += `sed: couldn't edit ${file.name}: not a regular file\n`;
        status = 4;
      } else if (file.error === 'Is a directory') throw new Quit(`read error on ${file.name}: Is a directory`, 4);
      else if (file.error) {
        stderr += unread(file.name, file.error);
        status = 2;
      } else {
        await save();
        current = { text: file.text, at: 0, name: file.name, path: editing ? at(file.name) : null };
        if (editing) out = createSink(ending);
        if (separate) reset();
        if (current.text) return true;
      }
    }
    return false;
  };
  const more = () => current.at < current.text.length || files.slice(fileAt + 1).some((file) => file.text !== '');
  const isLast = () => (separate ? current.at >= current.text.length : !more());
  const read = async () => {
    if (current.at >= current.text.length && !(await open())) return false;
    const end = current.text.indexOf(ending, current.at);
    ended = end !== -1;
    const text = current.text.slice(current.at, ended ? end : undefined);
    current.at = ended ? end + 1 : current.text.length;
    line++;
    space = text;
    return true;
  };

  const regexOf = (regex) => {
    last = regex ?? last;
    if (!last) throw new Quit(`-e expression #${sources.at(-1).number ?? 1}, char 0: no previous regular expression`, 1);
    return last;
  };
  const matches = (address) => {
    if (address.type === 'regex') return regexOf(address.regex).test(space);
    if (address.type === 'line') return line === address.line;
    if (address.type === 'last') return isLast();
    return address.step === 0 ? line === address.line : line >= address.line && (line - address.line) % address.step === 0;
  };
  const selected = (command) => {
    const { from, to } = command;
    if (!from) return true;
    if (!to) return matches(from);
    if (command.active) {
      if (to.type === 'regex' || to.type === 'last' || to.type === 'step') {
        if (matches(to)) command.active = false;
        return true;
      }
      if (line >= command.finish) command.active = false;
      return line <= command.finish;
    }
    if (!matches(from)) return false;
    if (to.type === 'line') command.finish = to.line;
    else if (to.type === 'more') command.finish = line + to.count;
    else if (to.type === 'multiple') command.finish = to.count ? Math.ceil(line / to.count) * to.count : line;
    else command.finish = Infinity;
    if (to.type === 'last' && isLast()) return true;
    command.active = command.finish > line;
    return true;
  };

  const contentOf = async (name) => {
    if (name === '/dev/stdin') {
      const text = stdinUsed ? '' : input();
      stdinUsed = true;
      return text;
    }
    if (sinkOf(name)) return sinkOf(name).text();
    if (!cached.has(name)) {
      const found = await fileBytes(name, ctx);
      cached.set(name, found.error ? '' : decodeBytes(found.bytes));
    }
    return cached.get(name);
  };
  const flush = async () => {
    for (const item of queue) {
      if (item.text !== undefined) out.put(item.text);
      else {
        const text = await contentOf(item.file);
        if (text) out.put(text);
      }
    }
    queue = [];
  };
  const finishCycle = async () => {
    if (!quiet) out.line(space, ended);
    if (queue.length) await flush();
  };
  const runShell = async (command) => {
    const ran = await ctx.exec(`sh -c '${command.replaceAll("'", "'\\''")}'`, { cwd: ctx.cwd, env: Object.fromEntries(ctx.env) });
    stderr += ran.stderr ?? '';
    cached.clear();
    return ran.stdoutKind === 'bytes' ? decodeBytes(stdinBytes(ran.stdout)) : ran.stdout;
  };

  const replacementFor = (parts, groups) => {
    let result = '';
    let mode = null;
    let once = null;
    for (const part of parts) {
      if (part.mark) {
        if (part.mark === 'E') mode = null;
        else if (part.mark === 'U' || part.mark === 'L') mode = part.mark;
        else once = part.mark;
        continue;
      }
      let text = part.text ?? groups[part.group] ?? '';
      if (!text) continue;
      if (once) {
        const first = String.fromCodePoint(text.codePointAt(0));
        const rest = text.slice(first.length);
        text = cased(first, once) + (mode ? Array.from(rest, (char) => cased(char, mode)).join('') : rest);
        once = null;
      } else if (mode) text = Array.from(text, (char) => cased(char, mode)).join('');
      result += text;
    }
    return result;
  };
  const substitute = async (command) => {
    const regex = regexOf(command.regex);
    let result = '';
    let start = 0;
    let previous = -1;
    let count = 0;
    let replaced = false;
    while (start <= space.length) {
      const found = regex.exec(space, start);
      if (!found) break;
      const { index, end, groups } = found;
      result += space.slice(start, index);
      const empty = index === end;
      if (!(empty && index === previous)) {
        count++;
        if (count < command.number) result += space.slice(index, end);
        else {
          replaced = true;
          result += replacementFor(command.parts, groups);
          if (!command.global) {
            start = end;
            break;
          }
        }
      }
      previous = end;
      start = end;
      if (!empty) continue;
      if (start >= space.length) {
        start++;
        break;
      }
      const char = String.fromCodePoint(space.codePointAt(start));
      result += char;
      start += char.length;
    }
    if (!replaced) return;
    space = result + space.slice(start);
    if (space.length > limit) throw new Quit("couldn't re-allocate memory", 4);
    substituted = true;
    if (command.evaluate) {
      const shown = await runShell(space);
      space = shown.endsWith(ending) ? shown.slice(0, -1) : shown;
    }
    if (command.print) out.line(space, ended);
    if (command.file) (command.file === '/dev/stdout' ? out === stdout ? out : stdout : sinkOf(command.file)).line(space, ended);
  };

  const listing = (width) => {
    let shown = '';
    let used = 0;
    const add = (piece) => {
      if (width > 0 && used + piece.length > width - 1) {
        shown += '\\\n';
        used = 0;
      }
      shown += piece;
      used += piece.length;
    };
    for (const char of space) {
      if (Object.hasOwn(LISTED, char)) add(LISTED[char]);
      else if (char >= ' ' && char <= '~') add(char);
      else octal(char).forEach(add);
    }
    return `${shown}$\n`;
  };
  const wrapOf = (value) => value ?? (has('l') ? Number(get('l')) || 0 : WRAP);

  const cycle = async () => {
    for (let index = 0; index < commands.length;) {
      if (++steps % YIELD_EVERY === 0) {
        await new Promise((resolve) => setTimeout(resolve));
        if (ctx.signal?.aborted) throw new Quit('', 130);
      }
      const command = commands[index];
      index++;
      if (selected(command) === command.negated) {
        if (command.name === '{') index = command.end;
        continue;
      }
      switch (command.name) {
        case 's':
          await substitute(command);
          break;
        case 'p':
          out.line(space, ended);
          break;
        case 'd':
          return 'next';
        case 'D': {
          const newline = space.indexOf(ending);
          if (newline === -1) return 'next';
          space = space.slice(newline + 1);
          return 'again';
        }
        case 'n':
        case 'N': {
          const joined = command.name === 'N' ? space : null;
          if (!more()) {
            return 'end';
          }
          if (joined === null && !quiet) out.line(space, ended);
          if (queue.length) await flush();
          await read();
          if (joined !== null) space = joined + ending + space;
          break;
        }
        case 'g':
          space = hold;
          break;
        case 'G':
          space += ending + hold;
          break;
        case 'h':
          hold = space;
          break;
        case 'H':
          hold += ending + space;
          break;
        case 'x':
          [space, hold] = [hold, space];
          break;
        case 'P': {
          const newline = space.indexOf(ending);
          out.line(newline === -1 ? space : space.slice(0, newline), newline === -1 ? ended : true);
          break;
        }
        case '=':
          out.put(`${line}\n`);
          break;
        case 'F':
          out.put(`${current.name}\n`);
          break;
        case 'l':
          out.put(listing(wrapOf(command.value)));
          break;
        case 'z':
          space = '';
          break;
        case 'a':
          queue.push({ text: command.text });
          break;
        case 'i':
          out.put(command.text);
          break;
        case 'c':
          if (!command.to || !command.active || command.negated) out.put(command.text);
          return 'next';
        case 'r':
          queue.push({ file: command.file });
          break;
        case 'R': {
          if (!readLines.has(command.file)) readLines.set(command.file, (await contentOf(command.file)).split(ending));
          const lines = readLines.get(command.file);
          if (lines.length > 1 || lines[0]) queue.push({ text: lines.shift() + ending });
          break;
        }
        case 'w':
          sinkOf(command.file).line(space, ended);
          break;
        case 'W':
          sinkOf(command.file).line(space.split(ending)[0], true);
          break;
        case 'y':
          space = Array.from(space, (char) => command.map.get(char) ?? char).join('');
          break;
        case 'e':
          if (command.command) out.put(await runShell(command.command));
          else {
            const shown = await runShell(space);
            space = shown.endsWith(ending) ? shown.slice(0, -1) : shown;
          }
          break;
        case 'q':
        case 'Q':
          if (command.name === 'q') await finishCycle();
          status = command.value ?? status;
          return 'quit';
        case 'b':
          index = command.target ?? commands.length;
          break;
        case 't':
        case 'T':
          if (substituted === (command.name === 't')) index = command.target ?? commands.length;
          substituted = false;
          break;
        default:
          break;
      }
    }
    return 'end';
  };

  let quit = false;
  try {
    let again = false;
    while (again || (await read())) {
      if (!again) substituted = false;
      const outcome = await cycle();
      again = outcome === 'again';
      if (outcome === 'quit') {
        quit = true;
        break;
      }
      if (outcome === 'end') await finishCycle();
      else if (queue.length) await flush();
    }
    await save();
  } catch (error) {
    if (!(error instanceof Quit)) throw error;
    if (error.message) stderr += `sed: ${error.message}\n`;
    status = error.status;
  }
  for (const [path, sink] of sinks) {
    if (path !== '/dev/stdout' && path !== '/dev/stderr') await ctx.fs.writeFile(path, encodeText(sink.text()));
  }
  const own = current.name === '-' && !editing ? encodeText(current.text.slice(0, current.at)).length : undefined;
  const taken = !stdinUsed ? 0 : quit && own !== undefined ? own : undefined;
  return textResult(stdout.text(), { stderr: stderr + stderrSink.text(), exitCode: status, ...(taken === undefined ? {} : { internalStdinConsumed: taken }) });
};
