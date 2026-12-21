import { posix } from 'gm-lib';

const CASE_MARKS = { U: '\uE000', L: '\uE001', E: '\uE002', u: '\uE003', l: '\uE004' };
const NEWLINE_MARK = '\uE010';
const MARKED = /[\uE000-\uE004]/;
const LONG_OPTIONS = { '--quiet': '-n', '--silent': '-n', '--regexp-extended': '-E', '--separate': '-s', '--null-data': '-z', '--zero-terminated': '-z', '--unbuffered': '-u', '--posix': null, '--sandbox': null, '--follow-symlinks': null, '--debug': null };
const ERE_SPECIAL = new Set(['(', ')', '{', '}', '|', '+', '?']);

const bracketEnd = (text, start) => {
  let at = start + 1;
  if (text[at] === '^') at++;
  if (text[at] === ']') at++;
  while (at < text.length && text[at] !== ']') {
    if (text[at] === '[' && /[:.=]/.test(text[at + 1] ?? '')) {
      const close = text.indexOf(`${text[at + 1]}]`, at + 2);
      at = close === -1 ? at + 1 : close + 2;
    } else at++;
  }
  return Math.min(at, text.length - 1);
};

export const ereToBre = (regex) => {
  let out = '';
  for (let at = 0; at < regex.length; at++) {
    const char = regex[at];
    if (char === '\\' && at + 1 < regex.length) {
      const next = regex[++at];
      out += ERE_SPECIAL.has(next) ? next : `\\${next}`;
    } else if (char === '[') {
      const end = bracketEnd(regex, at);
      out += regex.slice(at, end + 1);
      at = end;
    } else out += ERE_SPECIAL.has(char) ? `\\${char}` : char;
  }
  return out;
};

const readDelimited = (text, start, delimiter) => {
  let at = start;
  while (at < text.length && text[at] !== delimiter && text[at] !== '\n') {
    if (text[at] === '\\') at += 2;
    else if (text[at] === '[' && delimiter !== '[') at = bracketEnd(text, at) + 1;
    else at++;
  }
  return at;
};

const markCases = (replacement) => {
  let out = '';
  let marked = false;
  for (let at = 0; at < replacement.length; at++) {
    if (replacement[at] === '\\' && at + 1 < replacement.length) {
      const next = replacement[at + 1];
      if (Object.hasOwn(CASE_MARKS, next)) {
        out += CASE_MARKS[next];
        marked = true;
      } else out += `\\${next}`;
      at++;
    } else out += replacement[at];
  }
  return marked ? `${out}${CASE_MARKS.E}` : out;
};

export const rewriteScript = (script, { extended }) => {
  let out = '';
  let at = 0;
  const copyTo = (end) => {
    out += script.slice(at, end);
    at = end;
  };
  const address = () => {
    const char = script[at];
    if (char === '/' || char === '\\') {
      const delimiter = char === '\\' ? script[at + 1] : '/';
      const start = at + (char === '\\' ? 2 : 1);
      const end = readDelimited(script, start, delimiter);
      out += script.slice(at, start) + (extended ? ereToBre(script.slice(start, end)) : script.slice(start, end));
      at = end;
      copyTo(at + 1);
      while (/[IM]/.test(script[at] ?? '')) copyTo(at + 1);
      return true;
    }
    if (/[\d$+~]/.test(char ?? '')) {
      let end = at + 1;
      while (/[\d~]/.test(script[end] ?? '')) end++;
      copyTo(end);
      return true;
    }
    return false;
  };
  while (at < script.length) {
    while (/[\s;}]/.test(script[at] ?? '')) copyTo(at + 1);
    if (at >= script.length) break;
    if (script[at] === '#') {
      const end = script.indexOf('\n', at);
      copyTo(end === -1 ? script.length : end);
      continue;
    }
    if (address()) {
      while (script[at] === ' ') copyTo(at + 1);
      if (script[at] === ',') {
        copyTo(at + 1);
        while (script[at] === ' ') copyTo(at + 1);
        address();
      }
    }
    while (/[\s!]/.test(script[at] ?? '') && script[at] !== '\n') copyTo(at + 1);
    const command = script[at];
    if (command === undefined) break;
    if (command === '{') {
      copyTo(at + 1);
      continue;
    }
    if (command === 's' || command === 'y') {
      const delimiter = script[at + 1];
      copyTo(at + 2);
      const patternEnd = readDelimited(script, at, delimiter);
      copyTo(patternEnd + 1);
      const replacementEnd = readDelimited(script, at, delimiter);
      out += command === 's' ? markCases(script.slice(at, replacementEnd)) : script.slice(at, replacementEnd);
      at = replacementEnd;
      copyTo(at + 1);
      while (at < script.length && !/[;\n}]/.test(script[at])) {
        if (script[at] === 'w') {
          const end = script.indexOf('\n', at);
          copyTo(end === -1 ? script.length : end);
          break;
        }
        copyTo(at + 1);
      }
      continue;
    }
    if (command === 'a' || command === 'i' || command === 'c') {
      copyTo(at + 1);
      if (script[at] === '\\' && script[at + 1] !== '\n' && at + 1 < script.length) {
        out += '\\\n';
        at += 1;
      }
      for (;;) {
        const end = script.indexOf('\n', at);
        if (end === -1) {
          copyTo(script.length);
          break;
        }
        const continued = script[end - 1] === '\\';
        copyTo(end + 1);
        if (!continued) break;
      }
      continue;
    }
    if (/[:rRwWe]/.test(command)) {
      const end = script.indexOf('\n', at);
      copyTo(end === -1 ? script.length : end);
      continue;
    }
    if (/[btT]/.test(command)) {
      let end = at + 1;
      while (end < script.length && !/[;\n}]/.test(script[end])) end++;
      copyTo(end);
      continue;
    }
    copyTo(at + 1);
  }
  return out;
};

export const applyCaseMarks = (text) => {
  if (!MARKED.test(text)) return text;
  let out = '';
  let mode = null;
  let once = null;
  for (const char of text) {
    if (char === CASE_MARKS.U || char === CASE_MARKS.L) mode = char === CASE_MARKS.U ? 'upper' : 'lower';
    else if (char === CASE_MARKS.E) [mode, once] = [null, null];
    else if (char === CASE_MARKS.u || char === CASE_MARKS.l) once = char === CASE_MARKS.u ? 'upper' : 'lower';
    else {
      const how = once ?? mode;
      once = null;
      out += how === 'upper' ? char.toUpperCase() : how === 'lower' ? char.toLowerCase() : char;
    }
  }
  return out;
};

const parseSedArgs = (args) => {
  const options = { extended: false, separate: false, nul: false, inPlace: null, scripts: [], scriptFiles: [], rest: [], files: [] };
  let scriptGiven = false;
  for (let at = 0; at < args.length; at++) {
    let arg = args[at];
    if (arg === '--') {
      options.files.push(...args.slice(at + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const [key, value] = arg.split(/=(.*)/s);
      if (key === '--expression') {
        options.scripts.push(value ?? args[++at]);
        scriptGiven = true;
        continue;
      }
      if (key === '--file') {
        options.scriptFiles.push(value ?? args[++at]);
        scriptGiven = true;
        continue;
      }
      if (key === '--in-place') {
        options.inPlace = value ?? '';
        continue;
      }
      if (key === '--line-length') continue;
      if (Object.hasOwn(LONG_OPTIONS, key)) {
        if (LONG_OPTIONS[key] === null) continue;
        arg = LONG_OPTIONS[key];
      } else {
        options.rest.push(arg);
        continue;
      }
    }
    if (arg.startsWith('-') && arg.length > 1) {
      for (let index = 1; index < arg.length; index++) {
        const flag = arg[index];
        if (flag === 'e' || flag === 'f' || flag === 'l') {
          const value = arg.slice(index + 1) || args[++at];
          if (flag === 'e') options.scripts.push(value);
          if (flag === 'f') options.scriptFiles.push(value);
          if (flag !== 'l') scriptGiven = true;
          break;
        }
        if (flag === 'i') {
          options.inPlace = arg.slice(index + 1);
          break;
        }
        if (flag === 'E' || flag === 'r') options.extended = true;
        else if (flag === 's') options.separate = true;
        else if (flag === 'z') options.nul = true;
        else if (flag === 'u') continue;
        else options.rest.push(`-${flag}`);
      }
      continue;
    }
    if (!scriptGiven) {
      options.scripts.push(arg);
      scriptGiven = true;
    } else options.files.push(arg);
  }
  return options;
};

const toNul = (text) => text.replace(/\n/g, NEWLINE_MARK).replace(/\0/g, '\n');
const fromNul = (text) => text.replace(/\n/g, '\0').replace(new RegExp(NEWLINE_MARK, 'g'), '\n');

export const sedFront = (name, execute) => {
  if (name !== 'sed') return execute;
  return async (args, ctx) => {
    const options = parseSedArgs(args);
    if (options.scripts.length === 0 && options.scriptFiles.length === 0) return execute(args, ctx);
    const read = async (path) => ctx.fs.readFile(posix.resolve(ctx.cwd, path));
    let scripts = [...options.scripts];
    for (const file of options.scriptFiles) {
      try {
        scripts.push(file === '-' ? ctx.stdin : await read(file));
      } catch {
        return { stdout: '', stderr: `sed: couldn't open file ${file}: No such file or directory\n`, exitCode: 1 };
      }
    }
    scripts = scripts.map((script) => rewriteScript(options.nul ? script.replace(/(?<!\\)((?:\\\\)*)\\n/g, `$1${NEWLINE_MARK}`) : script, options));
    const marked = scripts.some((script) => MARKED.test(script));
    const base = [...options.rest, ...(options.extended ? ['-E'] : []), ...scripts.flatMap((script) => ['-e', script])];
    const finish = (result) => {
      let stdout = marked ? applyCaseMarks(result.stdout) : result.stdout;
      if (options.nul) stdout = fromNul(stdout);
      return { ...result, stdout };
    };
    if (options.inPlace !== null) {
      const paths = options.files.map((file) => posix.resolve(ctx.cwd, file));
      if (options.inPlace) {
        for (const path of paths) {
          const backup = options.inPlace.includes('*') ? posix.join(posix.dirname(path), options.inPlace.replace(/\*/g, posix.basename(path))) : `${path}${options.inPlace}`;
          if (await ctx.fs.exists(path)) await ctx.fs.writeFile(backup, await ctx.fs.readFileBuffer?.(path) ?? await ctx.fs.readFile(path));
        }
      }
      let result;
      if (options.nul || marked) {
        result = { stdout: '', stderr: '', exitCode: 0 };
        for (const path of paths) {
          const input = await ctx.fs.readFile(path);
          const one = await execute([...base], { ...ctx, stdin: options.nul ? toNul(input) : input });
          if (one.exitCode !== 0) return one;
          await ctx.fs.writeFile(path, finish(one).stdout);
        }
        return result;
      }
      return execute(['-i', ...base, ...options.files], ctx);
    }
    if (options.nul || (options.separate && options.files.length > 1)) {
      const sources = options.files.length ? options.files : ['-'];
      let stdout = '';
      let stderr = '';
      let exitCode = 0;
      const inputs = [];
      for (const file of sources) {
        try {
          inputs.push(file === '-' ? ctx.stdin : await read(file));
        } catch {
          stderr += `sed: can't read ${file}: No such file or directory\n`;
          exitCode = 2;
        }
      }
      const runs = options.separate ? inputs : [inputs.join('')];
      for (const input of runs) {
        const one = finish(await execute([...base], { ...ctx, stdin: options.nul ? toNul(input) : input }));
        stdout += one.stdout;
        stderr += one.stderr;
        exitCode = one.exitCode || exitCode;
      }
      return { stdout, stderr, exitCode };
    }
    return finish(await execute([...base, ...options.files], ctx));
  };
};
