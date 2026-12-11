import { posixRegexSource, abs, complain, decode, parseOrFail, usage } from './util.js';

class SedError extends Error {}

const compile = (source, ere, flags) => {
  let re;
  try {
    re = new RegExp(posixRegexSource(source, { extended: ere }), flags);
  } catch (error) {
    throw new SedError(`-e expression #1, char 0: invalid regular expression: ${error.message}`);
  }
  return re;
};

const parseScript = (script, ere) => {
  const cmds = [];
  const stack = [];
  const labels = new Map();
  let i = 0;
  const n = script.length;
  const skipSpace = () => {
    while (i < n && (script[i] === ' ' || script[i] === '\t')) i++;
  };
  const readDelimited = (delim, regex) => {
    let out = '';
    while (i < n && script[i] !== delim) {
      if (script[i] === '\\' && i + 1 < n) {
        if (script[i + 1] === delim) {
          out += delim === '\n' ? '\\n' : (regex && '|+?(){}.*[]^$'.includes(delim) ? '\\' : '') + delim;
          i += 2;
          continue;
        }
        if (script[i + 1] === 'n' && regex) {
          out += '\n';
          i += 2;
          continue;
        }
        out += script[i] + script[i + 1];
        i += 2;
        continue;
      }
      if (regex && script[i] === '[') {
        let j = i + 1;
        if (script[j] === '^') j++;
        if (script[j] === ']') j++;
        while (j < n && script[j] !== ']') {
          if (script[j] === '[' && script[j + 1] === ':') {
            const close = script.indexOf(':]', j + 2);
            if (close > 0) {
              j = close + 2;
              continue;
            }
          }
          j++;
        }
        out += script.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      out += script[i++];
    }
    if (i >= n) throw new SedError('unterminated `s\' command');
    i++;
    return out;
  };
  const readAddr = () => {
    skipSpace();
    const c = script[i];
    if (c === undefined) return null;
    if (/\d/.test(c)) {
      let j = i;
      while (/\d/.test(script[j] ?? '')) j++;
      const num = Number(script.slice(i, j));
      i = j;
      if (script[i] === '~') {
        i++;
        let k = i;
        while (/\d/.test(script[k] ?? '')) k++;
        const step = Number(script.slice(i, k));
        i = k;
        return { t: 'step', first: num, step };
      }
      return { t: 'line', n: num };
    }
    if (c === '$') {
      i++;
      return { t: 'last' };
    }
    if (c === '/' || c === '\\') {
      let delim = '/';
      if (c === '\\') {
        delim = script[i + 1];
        i += 2;
      } else i++;
      const src = readDelimited(delim, true);
      let flags = '';
      while (script[i] === 'I' || script[i] === 'M') {
        flags += script[i] === 'I' ? 'i' : 'm';
        i++;
      }
      return { t: 're', src, flags };
    }
    if (c === '+' || c === '~') {
      i++;
      let j = i;
      while (/\d/.test(script[j] ?? '')) j++;
      const num = Number(script.slice(i, j));
      i = j;
      return { t: c === '+' ? 'plus' : 'mult', n: num };
    }
    return null;
  };
  const readText = () => {
    skipSpace();
    if (script[i] === '\\') {
      i++;
      skipSpace();
      if (script[i] === '\n') i++;
    }
    let out = '';
    while (i < n) {
      const c = script[i];
      if (c === '\\' && i + 1 < n) {
        out += script[i + 1] === 'n' ? '\n' : script[i + 1] === 't' ? '\t' : script[i + 1];
        i += 2;
      } else if (c === '\n') {
        i++;
        break;
      } else {
        out += c;
        i++;
      }
    }
    return out;
  };
  const readWord = () => {
    skipSpace();
    let out = '';
    while (i < n && script[i] !== '\n' && script[i] !== ';' && script[i] !== '}') out += script[i++];
    return out.trim();
  };
  const readFile = () => {
    skipSpace();
    let out = '';
    while (i < n && script[i] !== '\n') out += script[i++];
    return out.trim();
  };
  while (i < n) {
    while (i < n && /[\s;]/.test(script[i])) i++;
    if (i >= n) break;
    if (script[i] === '#') {
      while (i < n && script[i] !== '\n') i++;
      continue;
    }
    const cmd = { a1: null, a2: null, neg: false, t: '' };
    cmd.a1 = readAddr();
    if (cmd.a1) {
      skipSpace();
      if (script[i] === ',') {
        i++;
        cmd.a2 = readAddr();
        if (!cmd.a2) throw new SedError('unexpected `,\'');
      }
    }
    skipSpace();
    while (script[i] === '!') {
      cmd.neg = true;
      i++;
      skipSpace();
    }
    const c = script[i++];
    if (c === undefined) throw new SedError('missing command');
    cmd.t = c;
    if (c === '{') {
      stack.push(cmds.length);
      cmds.push(cmd);
      continue;
    }
    if (c === '}') {
      const open = stack.pop();
      if (open === undefined) throw new SedError('unexpected `}\'');
      cmds[open].end = cmds.length;
      cmds.push({ ...cmd, a1: null, a2: null, neg: false });
      continue;
    }
    if (c === 's') {
      const delim = script[i++];
      const pattern = readDelimited(delim, true);
      let repl = '';
      while (i < n && script[i] !== delim) {
        if (script[i] === '\\' && i + 1 < n) {
          repl += script[i] + script[i + 1];
          i += 2;
        } else repl += script[i++];
      }
      if (i >= n) throw new SedError('unterminated `s\' command');
      i++;
      let global = false;
      let print = 0;
      let nth = 1;
      let flags = '';
      let wfile = null;
      for (; i < n; i++) {
        const f = script[i];
        if (f === 'g') global = true;
        else if (f === 'p') print++;
        else if (f === 'i' || f === 'I') flags += 'i';
        else if (f === 'm' || f === 'M') flags += 'm';
        else if (f === 'e') continue;
        else if (/\d/.test(f)) {
          let j = i;
          while (/\d/.test(script[j] ?? '')) j++;
          nth = Number(script.slice(i, j));
          i = j - 1;
        } else if (f === 'w') {
          i++;
          wfile = readFile();
          break;
        } else break;
      }
      Object.assign(cmd, { pattern, repl, global, print, nth, flags, wfile });
      cmd.re = pattern === '' ? null : compile(pattern, ere, 'g' + flags);
    } else if (c === 'y') {
      const delim = script[i++];
      const from = readDelimited(delim, false).replace(/\\(.)/g, (m, ch) => (ch === 'n' ? '\n' : ch === 't' ? '\t' : ch));
      const to = readDelimited(delim, false).replace(/\\(.)/g, (m, ch) => (ch === 'n' ? '\n' : ch === 't' ? '\t' : ch));
      if ([...from].length !== [...to].length) throw new SedError('strings for `y\' command are different lengths');
      cmd.map = new Map([...from].map((ch, k) => [ch, [...to][k]]));
    } else if (c === 'a' || c === 'i' || c === 'c') cmd.text = readText();
    else if (c === 'b' || c === 't' || c === 'T') cmd.label = readWord();
    else if (c === ':') {
      cmd.label = readWord();
      labels.set(cmd.label, cmds.length);
    } else if (c === 'r' || c === 'R' || c === 'w' || c === 'W') cmd.file = readFile();
    else if (c === 'q' || c === 'Q' || c === 'l' || c === 'L') {
      skipSpace();
      let j = i;
      while (/\d/.test(script[j] ?? '')) j++;
      cmd.code = j > i ? Number(script.slice(i, j)) : 0;
      i = j;
    } else if (!'dDpPnNgGhHx=z'.includes(c)) throw new SedError(`unknown command: \`${c}'`);
    cmds.push(cmd);
  }
  if (stack.length) throw new SedError('unmatched `{\'');
  return { cmds, labels };
};

const expandReplacement = (repl, match, groups) => {
  let out = '';
  let mode = null;
  let once = null;
  const put = (text) => {
    let t = text;
    if (once === 'u') {
      t = t.charAt(0).toUpperCase() + t.slice(1);
      once = null;
    } else if (once === 'l') {
      t = t.charAt(0).toLowerCase() + t.slice(1);
      once = null;
    }
    if (mode === 'U') t = t.toUpperCase();
    else if (mode === 'L') t = t.toLowerCase();
    out += t;
  };
  for (let i = 0; i < repl.length; i++) {
    const c = repl[i];
    if (c === '\\' && i + 1 < repl.length) {
      const d = repl[++i];
      if (/[0-9]/.test(d)) put(d === '0' ? match : groups[Number(d) - 1] ?? '');
      else if (d === 'n') put('\n');
      else if (d === 't') put('\t');
      else if (d === 'U' || d === 'L') mode = d;
      else if (d === 'E') {
        mode = null;
        once = null;
      } else if (d === 'u' || d === 'l') once = d;
      else if (d === '\n') put('\n');
      else put(d);
    } else if (c === '&') put(match);
    else put(c);
  }
  return out;
};

const sedEscape = (text) => text.replace(/[\\\x00-\x1f]/g, (ch) => (ch === '\\' ? '\\\\' : ch === '\n' ? '\\n' : ch === '\t' ? '\\t' : ch === '\r' ? '\\r' : '\\' + ch.charCodeAt(0).toString(8).padStart(3, '0'))) + '$';

const execute = async (ctx, prog, lines, o, lastNoNewline) => {
  const { cmds, labels } = prog;
  let out = '';
  const total = lines.length;
  let idx = 0;
  let lineNo = o.startLine;
  let hold = '';
  let lastRe = null;
  let exitCode = null;
  const ranges = new Map();
  const wfiles = new Map();
  const matchAddr = (a, ps) => {
    if (a.t === 'line') return lineNo === a.n;
    if (a.t === 'last') return idx >= total;
    if (a.t === 'step') return a.step === 0 ? lineNo === a.first : lineNo >= a.first && (lineNo - a.first) % a.step === 0;
    if (a.t === 're') {
      const re = a.src === '' ? lastRe : (a.re ??= compile(a.src, o.ere, a.flags));
      if (!re) throw new SedError('no previous regular expression');
      lastRe = re;
      re.lastIndex = 0;
      return re.test(ps);
    }
    return false;
  };
  const matches = (cmd, cmdIndex, ps) => {
    let result;
    if (!cmd.a1) result = true;
    else if (!cmd.a2) result = matchAddr(cmd.a1, ps);
    else {
      let st = ranges.get(cmdIndex);
      if (!st) {
        st = { active: false, end: 0 };
        ranges.set(cmdIndex, st);
        if (cmd.a1.t === 'line' && cmd.a1.n === 0 && cmd.a2.t === 're') st.active = true;
      }
      if (st.active) {
        result = true;
        if (cmd.a2.t === 'line') {
          if (lineNo >= cmd.a2.n) st.active = false;
        } else if (cmd.a2.t === 'plus' || cmd.a2.t === 'mult') {
          if (lineNo >= st.end) st.active = false;
        } else if (cmd.a2.t === 'last') {
          if (idx >= total) st.active = false;
        } else if (matchAddr(cmd.a2, ps)) st.active = false;
      } else if (matchAddr(cmd.a1, ps)) {
        result = true;
        st.active = true;
        if (cmd.a2.t === 'line') st.active = cmd.a2.n > lineNo;
        else if (cmd.a2.t === 'plus') {
          st.end = lineNo + cmd.a2.n;
          st.active = cmd.a2.n > 0;
        } else if (cmd.a2.t === 'mult') {
          st.end = cmd.a2.n > 0 ? Math.ceil(lineNo / cmd.a2.n) * cmd.a2.n : lineNo;
          st.active = st.end > lineNo;
        } else if (cmd.a2.t === 'last') st.active = idx < total;
      } else result = false;
    }
    return cmd.neg ? !result : result;
  };
  const appended = [];
  const flushAppended = () => {
    for (const item of appended) {
      if (item.text !== undefined) out += item.text + '\n';
      else if (item.file !== undefined) {
        try {
          out += decode(ctx.fs.readFileSync(abs(ctx, item.file)));
        } catch {
          continue;
        }
      }
    }
    appended.length = 0;
  };
  let ps = '';
  let restart = false;
  while (idx < total || restart) {
    if (!restart) {
      ps = lines[idx++];
      lineNo++;
    }
    restart = false;
    let substituted = false;
    let pc = 0;
    let autoprint = !o.quiet;
    let quit = false;
    let deleted = false;
    cycle: while (pc < cmds.length) {
      await Promise.resolve();
      const cmd = cmds[pc];
      if (cmd.t === '}') {
        pc++;
        continue;
      }
      if (!matches(cmd, pc, ps)) {
        pc = cmd.t === '{' ? cmd.end + 1 : pc + 1;
        continue;
      }
      switch (cmd.t) {
        case '{':
          break;
        case 's': {
          let re = cmd.re;
          if (!re) {
            if (!lastRe) throw new SedError('no previous regular expression');
            re = new RegExp(lastRe.source, 'g' + cmd.flags);
          } else lastRe = re;
          re.lastIndex = 0;
          let count = 0;
          let changed = false;
          const result = ps.replace(re, (...args) => {
            const hasNamed = typeof args.at(-1) === 'object';
            const groups = args.slice(1, args.length - (hasNamed ? 3 : 2));
            const match = args[0];
            count++;
            if (count < cmd.nth || (!cmd.global && count > cmd.nth)) return match;
            changed = true;
            return expandReplacement(cmd.repl, match, groups.map((g) => g ?? ''));
          });
          if (changed) {
            ps = result;
            substituted = true;
            for (let p = 0; p < cmd.print; p++) out += ps + '\n';
            if (cmd.wfile) {
              if (cmd.wfile === '/dev/stdout') out += ps + '\n';
              else wfiles.set(cmd.wfile, (wfiles.get(cmd.wfile) ?? '') + ps + '\n');
            }
          }
          break;
        }
        case 'y':
          ps = [...ps].map((ch) => cmd.map.get(ch) ?? ch).join('');
          break;
        case 'd':
          deleted = true;
          break cycle;
        case 'D': {
          const nl = ps.indexOf('\n');
          if (nl < 0) {
            deleted = true;
            break cycle;
          }
          ps = ps.slice(nl + 1);
          flushAppended();
          restart = true;
          deleted = true;
          break cycle;
        }
        case 'p':
          out += ps + '\n';
          break;
        case 'P':
          out += ps.split('\n')[0] + '\n';
          break;
        case 'n':
          if (idx >= total) {
            if (o.posix) autoprint = false;
            quit = true;
            break cycle;
          }
          if (autoprint) out += ps + '\n';
          flushAppended();
          ps = lines[idx++];
          lineNo++;
          break;
        case 'N':
          if (idx >= total) {
            quit = true;
            break cycle;
          }
          ps += '\n' + lines[idx++];
          lineNo++;
          break;
        case 'g':
          ps = hold;
          break;
        case 'G':
          ps += '\n' + hold;
          break;
        case 'h':
          hold = ps;
          break;
        case 'H':
          hold += '\n' + ps;
          break;
        case 'x':
          [ps, hold] = [hold, ps];
          break;
        case 'z':
          ps = '';
          break;
        case '=':
          out += lineNo + '\n';
          break;
        case 'l':
          out += sedEscape(ps) + '\n';
          break;
        case 'a':
          appended.push({ text: cmd.text });
          break;
        case 'r':
          appended.push({ file: cmd.file });
          break;
        case 'i':
          out += cmd.text + '\n';
          break;
        case 'c':
          if (!cmd.a2 || !ranges.get(pc)?.active || cmd.neg) out += cmd.text + '\n';
          deleted = true;
          break cycle;
        case 'w':
          if (cmd.file === '/dev/stdout') out += ps + '\n';
          else wfiles.set(cmd.file, (wfiles.get(cmd.file) ?? '') + ps + '\n');
          break;
        case 'b':
          if (!cmd.label) pc = cmds.length;
          else if (labels.has(cmd.label)) {
            pc = labels.get(cmd.label);
            continue cycle;
          } else throw new SedError(`can't find label for jump to \`${cmd.label}'`);
          continue cycle;
        case 't':
        case 'T': {
          const take = cmd.t === 't' ? substituted : !substituted;
          if (cmd.t === 't') substituted = false;
          if (take) {
            if (!cmd.label) pc = cmds.length;
            else if (labels.has(cmd.label)) pc = labels.get(cmd.label);
            else throw new SedError(`can't find label for jump to \`${cmd.label}'`);
            continue cycle;
          }
          break;
        }
        case 'q':
          exitCode = cmd.code;
          quit = true;
          break cycle;
        case 'Q':
          exitCode = cmd.code;
          quit = true;
          deleted = true;
          break cycle;
        default:
          break;
      }
      pc++;
    }
    if (!deleted && autoprint) out += ps + '\n';
    flushAppended();
    if (quit) break;
  }
  for (const [file, data] of wfiles) ctx.fs.writeFileSync(abs(ctx, file), data);
  if (lastNoNewline && out.endsWith('\n') && idx >= total) out = out.slice(0, -1);
  return { out, exitCode };
};

const sed = async (ctx) => {
  let argv = ctx.argv;
  let inPlace = false;
  let suffix = '';
  argv = argv.map((a) => {
    if (a === '-i' || a === '--in-place') {
      inPlace = true;
      return null;
    }
    const m = /^-i(.+)$/.exec(a) ?? /^--in-place=(.*)$/.exec(a);
    if (m && !/^-i[nEersuz]*$/.test(a)) {
      inPlace = true;
      suffix = m[1];
      return null;
    }
    if (/^-[nEersuz]*i[nEersuz]*$/.test(a) && a.length > 2 && !/^-i/.test(a)) {
      inPlace = true;
      return a.replace('i', '');
    }
    return a;
  }).filter((a) => a !== null);
  const reparsed = parseOrFail({ ...ctx, argv }, 'sed', { flags: 'nEersuz', args: 'ef', long: { '--quiet': 'n', '--silent': 'n', '--expression': 'e:', '--file': 'f:', '--regexp-extended': 'E', '--separate': 's', '--posix': 'u' } });
  if (!reparsed) return 2;
  const { opts, lists } = reparsed;
  let { rest } = reparsed;
  const pieces = [];
  if (lists.e) pieces.push(...lists.e);
  if (lists.f) {
    for (const f of lists.f) {
      try {
        pieces.push(decode(ctx.fs.readFileSync(abs(ctx, f))).replace(/\n$/, ''));
      } catch (error) {
        complain(ctx, 'sed', f, error);
        return 1;
      }
    }
  }
  if (!pieces.length) {
    if (!rest.length) return usage(ctx, 'sed', 'no script specified');
    pieces.push(rest[0]);
    rest = rest.slice(1);
  }
  const o = { quiet: Boolean(opts.n), ere: Boolean(opts.E || opts.r), startLine: 0, posix: false };
  let prog;
  try {
    prog = parseScript(pieces.join('\n'), o.ere);
  } catch (error) {
    if (error instanceof SedError) {
      ctx.stderr(`sed: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
  const files = rest.length ? rest : ['-'];
  let status = 0;
  const split = (text) => {
    const lines = text.split('\n');
    const noNewline = lines.at(-1) !== '';
    if (!noNewline) lines.pop();
    return { lines, noNewline: noNewline && text !== '' };
  };
  const sources = [];
  for (const file of files) {
    if (file === '-') {
      sources.push({ name: '-', text: ctx.stdin });
      continue;
    }
    try {
      sources.push({ name: file, text: decode(ctx.fs.readFileSync(abs(ctx, file))) });
    } catch (error) {
      ctx.stderr(`sed: can't read ${file}: ${error.code === 'ENOENT' ? 'No such file or directory' : error.message}\n`);
      status = 2;
    }
  }
  try {
    if (inPlace || opts.s) {
      for (const source of sources) {
        const { lines, noNewline } = split(source.text);
        const result = await execute(ctx, prog, lines, { ...o, startLine: 0 }, noNewline);
        if (inPlace && source.name !== '-') {
          if (suffix) ctx.fs.writeFileSync(abs(ctx, source.name + suffix), source.text);
          ctx.fs.writeFileSync(abs(ctx, source.name), result.out);
        } else ctx.stdout(result.out);
        if (result.exitCode !== null) return result.exitCode;
      }
    } else {
      const merged = sources.map((s) => s.text.endsWith('\n') || s.text === '' ? s.text : s.text + '\n').join('');
      const lastSource = sources.at(-1);
      const noNewline = Boolean(lastSource) && lastSource.text !== '' && !lastSource.text.endsWith('\n');
      const { lines } = split(merged);
      const result = await execute(ctx, prog, lines, o, noNewline);
      ctx.stdout(result.out);
      if (result.exitCode) return result.exitCode;
    }
  } catch (error) {
    if (error instanceof SedError) {
      ctx.stderr(`sed: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
  return status;
};

export const sedCommands = { sed };
