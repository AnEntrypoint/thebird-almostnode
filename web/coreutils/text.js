import { posix } from '../shims/path.js';
import { evalEscapes } from '../sh-expand.js';
import { abs, compileRegex, complain, gatherInputs, globRegex, joinLines, parseOrFail, readText, splitLines, statOf, usage } from './util.js';


const parseKey = (spec) => {
  const m = /^(\d+)(?:\.(\d+))?([A-Za-z]*)(?:,(\d+)(?:\.(\d+))?([A-Za-z]*))?$/.exec(spec);
  if (!m) return null;
  return { from: Number(m[1]), fromChar: m[2] ? Number(m[2]) : null, to: m[4] ? Number(m[4]) : null, toChar: m[5] ? Number(m[5]) : null, flags: m[3] + (m[6] ?? '') };
};

const numericValue = (text) => {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(text);
  return m ? Number(m[1]) : 0;
};

const humanValue = (text) => {
  const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*([KMGTPEZY]?)/i.exec(text);
  if (!m) return 0;
  const idx = 'KMGTPEZY'.indexOf(m[2].toUpperCase());
  return Number(m[1]) * 1024 ** (idx + 1);
};

const versionCompare = (a, b) => {
  const pa = a.match(/\d+|\D+/g) ?? [];
  const pb = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? '';
    const y = pb[i] ?? '';
    if (x === y) continue;
    if (/^\d/.test(x) && /^\d/.test(y)) return Number(x) - Number(y);
    return x < y ? -1 : 1;
  }
  return 0;
};

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const sort = (ctx) => {
  const parsed = parseOrFail(ctx, 'sort', { flags: 'rnufbdghMVcCsRz', args: 'ktoST', long: { '--reverse': 'r', '--numeric-sort': 'n', '--unique': 'u', '--ignore-case': 'f', '--key': 'k:', '--field-separator': 't:', '--output': 'o:', '--human-numeric-sort': 'h', '--version-sort': 'V', '--stable': 's', '--check': 'c', '--ignore-leading-blanks': 'b', '--month-sort': 'M', '--random-sort': 'R', '--zero-terminated': 'z' } });
  if (!parsed) return 2;
  const { opts, rest, lists } = parsed;
  const sep = opts.t === undefined ? null : opts.t === '\\t' ? '\t' : opts.t;
  const globalFlags = ['r', 'n', 'f', 'b', 'd', 'g', 'h', 'M', 'V'].filter((f) => opts[f]).join('');
  const keys = (lists.k ?? []).map(parseKey);
  if (keys.some((k) => !k)) return usage(ctx, 'sort', 'invalid key specification');
  if (!keys.length) keys.push({ from: 1, fromChar: null, to: null, toChar: null, flags: '', whole: true });
  const delim = opts.z ? '\0' : '\n';
  const { inputs, status } = gatherInputs(ctx, 'sort', rest);
  const text = inputs.map((i) => i.text).join('');
  const lines = text === '' ? [] : text.split(delim);
  if (lines.at(-1) === '') lines.pop();
  const fieldsOf = (line) => {
    if (sep !== null) return line.split(sep);
    return line.match(/\s*\S*/g).filter((x, i, a) => !(i === a.length - 1 && x === ''));
  };
  const extract = (line, key) => {
    if (key.whole) return line;
    const fields = fieldsOf(line);
    const startField = key.from - 1;
    const endField = key.to === null ? fields.length - 1 : key.to - 1;
    let s = fields.slice(startField, endField + 1).join(sep ?? '');
    if (key.fromChar && fields[startField] !== undefined) {
      const lead = sep === null ? fields[startField].length - fields[startField].trimStart().length : 0;
      const prefix = key.fromChar - 1 + (key.flags.includes('b') ? lead : 0);
      s = fields[startField].slice(prefix) + (endField > startField ? (sep ?? '') + fields.slice(startField + 1, endField + 1).join(sep ?? '') : '');
    }
    if (key.toChar && key.to !== null && fields[endField] !== undefined) {
      const before = fields.slice(startField, endField).join(sep ?? '') + (endField > startField ? sep ?? '' : '');
      s = (key.from === key.to && key.fromChar ? fields[endField].slice(key.fromChar - 1, key.toChar) : before + fields[endField].slice(0, key.toChar));
    }
    return s;
  };
  const compareKey = (a, b, key) => {
    const flags = key.whole ? globalFlags : key.flags || globalFlags;
    let x = key.whole ? a : extract(a, key);
    let y = key.whole ? b : extract(b, key);
    if (flags.includes('b')) {
      x = x.trimStart();
      y = y.trimStart();
    }
    if (flags.includes('d')) {
      x = x.replace(/[^A-Za-z0-9\s]/g, '');
      y = y.replace(/[^A-Za-z0-9\s]/g, '');
    }
    if (flags.includes('f')) {
      x = x.toUpperCase();
      y = y.toUpperCase();
    }
    let r;
    if (flags.includes('n') || flags.includes('g')) r = numericValue(x) - numericValue(y);
    else if (flags.includes('h')) r = humanValue(x) - humanValue(y);
    else if (flags.includes('M')) r = MONTH_NAMES.indexOf(x.trim().slice(0, 3).toUpperCase()) - MONTH_NAMES.indexOf(y.trim().slice(0, 3).toUpperCase());
    else if (flags.includes('V')) r = versionCompare(x, y);
    else r = x < y ? -1 : x > y ? 1 : 0;
    if (Number.isNaN(r)) r = 0;
    return flags.includes('r') ? -r : r;
  };
  const compare = (a, b) => {
    for (const key of keys) {
      const r = compareKey(a, b, key);
      if (r !== 0) return r;
    }
    return 0;
  };
  if (opts.c || opts.C) {
    for (let i = 1; i < lines.length; i++) {
      if (compare(lines[i - 1], lines[i]) > 0) {
        if (!opts.C) ctx.stderr(`sort: -:${i + 1}: disorder: ${lines[i]}\n`);
        return 1;
      }
    }
    return status;
  }
  let sorted;
  if (opts.R) sorted = lines.map((line) => [Math.random(), line]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  else {
    sorted = lines.slice().sort((a, b) => compare(a, b) || (opts.s || opts.u ? 0 : a < b ? -1 : a > b ? 1 : 0));
    if (globalFlags.includes('r') && !opts.s && !opts.u && keys.length === 1 && keys[0].whole) sorted = lines.slice().sort((a, b) => compare(a, b) || (a < b ? 1 : a > b ? -1 : 0));
  }
  if (opts.u) sorted = sorted.filter((line, i) => i === 0 || compare(sorted[i - 1], line) !== 0);
  const out = sorted.length ? sorted.join(delim) + delim : '';
  if (opts.o) {
    try {
      ctx.fs.writeFileSync(abs(ctx, opts.o), out);
    } catch (error) {
      complain(ctx, 'sort', opts.o, error);
      return 2;
    }
  } else ctx.stdout(out);
  return status;
};

const uniq = (ctx) => {
  const parsed = parseOrFail(ctx, 'uniq', { flags: 'cduiz', args: 'fsw', long: { '--count': 'c', '--repeated': 'd', '--unique': 'u', '--ignore-case': 'i' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  const { inputs, status } = gatherInputs(ctx, 'uniq', rest.slice(0, 1));
  const lines = splitLines(inputs.map((i) => i.text).join(''));
  const skipFields = Number(opts.f ?? 0);
  const skipChars = Number(opts.s ?? 0);
  const checkChars = opts.w === undefined ? Infinity : Number(opts.w);
  const keyOf = (line) => {
    let k = line;
    if (skipFields) k = k.replace(new RegExp(`^(?:\\s*\\S+){0,${skipFields}}`), '');
    k = k.slice(skipChars).slice(0, checkChars);
    return opts.i ? k.toLowerCase() : k;
  };
  const groups = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last && keyOf(last.line) === keyOf(line)) last.count++;
    else groups.push({ line, count: 1 });
  }
  let out = '';
  for (const g of groups) {
    if (opts.d && g.count < 2) continue;
    if (opts.u && g.count > 1) continue;
    out += (opts.c ? String(g.count).padStart(7) + ' ' : '') + g.line + '\n';
  }
  if (rest[1]) ctx.fs.writeFileSync(abs(ctx, rest[1]), out);
  else ctx.stdout(out);
  return status;
};

const rangeList = (spec) => {
  const ranges = [];
  for (const part of spec.split(',')) {
    const m = /^(\d*)(-?)(\d*)$/.exec(part);
    if (!m || (m[1] === '' && m[3] === '')) return null;
    const from = m[1] === '' ? 1 : Number(m[1]);
    const to = m[2] === '' ? from : m[3] === '' ? Infinity : Number(m[3]);
    ranges.push([from, to]);
  }
  return ranges;
};

const cut = (ctx) => {
  const parsed = parseOrFail(ctx, 'cut', { flags: 'sz', args: 'fdcb', long: { '--fields': 'f:', '--delimiter': 'd:', '--characters': 'c:', '--bytes': 'b:', '--only-delimited': 's', '--complement': 'C', '--output-delimiter': 'O:' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  const spec = opts.f ?? opts.c ?? opts.b;
  if (spec === undefined) return usage(ctx, 'cut', 'you must specify a list of bytes, characters, or fields');
  const ranges = rangeList(spec);
  if (!ranges) return usage(ctx, 'cut', `invalid byte, character or field list`);
  const inRange = (n) => ranges.some(([a, b]) => n >= a && n <= b) !== Boolean(opts.C);
  const delim = opts.d ?? '\t';
  const outDelim = opts.O ?? delim;
  const { inputs, status } = gatherInputs(ctx, 'cut', rest);
  for (const input of inputs) {
    for (const line of splitLines(input.text)) {
      if (opts.f !== undefined) {
        if (!line.includes(delim)) {
          if (!opts.s) ctx.stdout(line + '\n');
          continue;
        }
        const fields = line.split(delim);
        ctx.stdout(fields.filter((_, i) => inRange(i + 1)).join(outDelim) + '\n');
      } else {
        const chars = opts.b !== undefined ? [...new TextEncoder().encode(line)].map((b) => String.fromCharCode(b)) : [...line];
        const picked = chars.filter((_, i) => inRange(i + 1)).join('');
        ctx.stdout((opts.b !== undefined ? new TextDecoder().decode(Uint8Array.from(picked, (c) => c.charCodeAt(0))) : picked) + '\n');
      }
    }
  }
  return status;
};

const expandTrSet = (spec) => {
  const out = [];
  const text = evalEscapes(spec.replace(/\\-/g, '\\x2d')).text;
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === '[' && chars[i + 1] === ':') {
      const name = chars.slice(i + 2).join('').split(':]')[0];
      const classes = { alpha: /[A-Za-z]/, digit: /[0-9]/, alnum: /[A-Za-z0-9]/, upper: /[A-Z]/, lower: /[a-z]/, space: /[ \t\n\r\f\v]/, blank: /[ \t]/, punct: /[!-/:-@[-`{-~]/, print: /[ -~]/, graph: /[!-~]/, cntrl: /[\x00-\x1f\x7f]/, xdigit: /[0-9A-Fa-f]/ };
      if (classes[name]) {
        for (let code = 0; code < 256; code++) if (classes[name].test(String.fromCharCode(code))) out.push(String.fromCharCode(code));
        i += name.length + 3;
        continue;
      }
    }
    if (chars[i + 1] === '-' && i + 2 < chars.length) {
      const from = chars[i].codePointAt(0);
      const to = chars[i + 2].codePointAt(0);
      for (let code = from; code <= to; code++) out.push(String.fromCodePoint(code));
      i += 2;
    } else out.push(chars[i]);
  }
  return out;
};

const tr = (ctx) => {
  const parsed = parseOrFail(ctx, 'tr', { flags: 'cdst', long: { '--delete': 'd', '--squeeze-repeats': 's', '--complement': 'c', '--truncate-set1': 't' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  if (!rest.length) return usage(ctx, 'tr', 'missing operand');
  let set1 = expandTrSet(rest[0]);
  const set2 = rest[1] !== undefined ? expandTrSet(rest[1]) : [];
  if (opts.c) {
    const present = new Set(set1);
    const all = [];
    for (let code = 0; code < 256; code++) {
      const ch = String.fromCharCode(code);
      if (!present.has(ch)) all.push(ch);
    }
    set1 = all;
  }
  const isMember = opts.c ? (() => {
    const original = new Set(expandTrSet(rest[0]));
    return (ch) => !original.has(ch);
  })() : (() => {
    const s = new Set(set1);
    return (ch) => s.has(ch);
  })();
  if (!opts.d && !opts.s && rest[1] === undefined) return usage(ctx, 'tr', `missing operand after '${rest[0]}'`);
  const map = new Map();
  if (!opts.d && set2.length) {
    set1.forEach((ch, i) => {
      if (!map.has(ch)) map.set(ch, set2[Math.min(i, set2.length - 1)]);
    });
  }
  const squeezeSet = new Set(opts.s ? (opts.d || !set2.length ? set1 : set2) : []);
  let out = '';
  let prev = null;
  for (const ch of ctx.stdin) {
    if (opts.d && isMember(ch)) continue;
    let next = ch;
    if (!opts.d && set2.length) {
      if (opts.c) next = isMember(ch) ? set2.at(-1) : ch;
      else if (map.has(ch)) next = map.get(ch);
    }
    if (opts.s && squeezeSet.has(next) && prev === next) continue;
    out += next;
    prev = next;
  }
  ctx.stdout(out);
  return 0;
};

const grepWalk = (ctx, dir, shown, visit, o) => {
  let names;
  try {
    names = ctx.fs.readdirSync(dir);
  } catch (error) {
    complain(ctx, 'grep', shown, error);
    return;
  }
  for (const name of names) {
    const full = posix.join(dir, name);
    const display = shown === '' ? name : shown.endsWith('/') ? shown + name : `${shown}/${name}`;
    const info = statOf(ctx, full, false);
    if (!info) continue;
    if (info.isDirectory() && !info.isSymbolicLink()) {
      if (o.excludeDir.some((re) => re.test(name))) continue;
      grepWalk(ctx, full, display, visit, o);
    } else if (info.isFile() || info.isSymbolicLink()) visit(full, display);
  }
};

const grep = (mode) => async (ctx) => {
  const parsed = parseOrFail(ctx, 'grep', { flags: 'EFGPivnclLwxHhorRqsaIzTbUVy', args: 'ABCmefd', numeric: 'C', long: { '--ignore-case': 'i', '--invert-match': 'v', '--line-number': 'n', '--count': 'c', '--recursive': 'r', '--files-with-matches': 'l', '--files-without-match': 'L', '--word-regexp': 'w', '--line-regexp': 'x', '--with-filename': 'H', '--no-filename': 'h', '--only-matching': 'o', '--quiet': 'q', '--silent': 'q', '--no-messages': 's', '--extended-regexp': 'E', '--fixed-strings': 'F', '--basic-regexp': 'G', '--perl-regexp': 'P', '--regexp': 'e:', '--file': 'f:', '--max-count': 'm:', '--after-context': 'A:', '--before-context': 'B:', '--context': 'C:', '--include': 'I:', '--exclude': 'X:', '--exclude-dir': 'D:', '--color': 'color', '--colour': 'color', '--text': 'a', '--dereference-recursive': 'R', '--null': 'Z', '--initial-tab': 'T', '--byte-offset': 'b' } });
  if (!parsed) return 2;
  const { opts, lists } = parsed;
  let { rest } = parsed;
  const sources = [...(lists.e ?? [])];
  if (opts.f) {
    for (const f of lists.f) {
      try {
        sources.push(...splitLines(readText(ctx, f)).concat(readText(ctx, f) === '' ? [] : []));
      } catch (error) {
        complain(ctx, 'grep', f, error);
        return 2;
      }
    }
  }
  if (!lists.e && !lists.f) {
    if (!rest.length) return usage(ctx, 'grep', 'no pattern given');
    sources.push(...rest[0].split('\n'));
    rest = rest.slice(1);
  } else if (!sources.length && lists.f) sources.push('');
  const extended = mode === 'egrep' || opts.E;
  const fixed = mode === 'fgrep' || opts.F;
  let re;
  try {
    if (opts.P) re = new RegExp(sources.length === 1 ? sources[0] : sources.map((s) => `(?:${s})`).join('|'), (opts.i ? 'i' : '') + 'g');
    else {
      const parts = sources.map((s) => compileRegex(s, { extended, fixed, ignoreCase: opts.i, word: false }).source);
      let source = parts.length === 1 ? parts[0] : parts.map((p) => `(?:${p})`).join('|');
      if (opts.w) source = `(?<![A-Za-z0-9_])(?:${source})(?![A-Za-z0-9_])`;
      if (opts.x) source = `^(?:${source})$`;
      re = new RegExp(source, (opts.i ? 'i' : '') + 'g');
    }
  } catch (error) {
    ctx.stderr(`grep: ${error.message}\n`);
    return 2;
  }
  const after = Number(opts.A ?? opts.C ?? 0);
  const before = Number(opts.B ?? opts.C ?? 0);
  const maxCount = opts.m === undefined ? Infinity : Number(opts.m);
  const recursive = opts.r || opts.R;
  const includes = (lists.I ?? []).map(globRegex);
  const excludes = (lists.X ?? []).map(globRegex);
  const excludeDir = (lists.D ?? []).map(globRegex);
  const targets = rest.length ? rest : recursive ? [''] : ['-'];
  const showName = opts.H || (!opts.h && (targets.length > 1 || recursive));
  const anyDir = recursive;
  let matchedAny = false;
  let errors = false;
  const quiet = Boolean(opts.q);
  const process = (text, name) => {
    const display = name;
    if (!opts.a && text.includes('\0') && !opts.z) {
      re.lastIndex = 0;
      if (splitLines(text).some((line) => { re.lastIndex = 0; return re.test(line); }) !== Boolean(opts.v)) {
        matchedAny = true;
        if (!quiet && !opts.c && !opts.l && !opts.L) ctx.stdout(`Binary file ${display} matches\n`);
      }
      return;
    }
    const lines = opts.z ? text.split('\0') : splitLines(text);
    const hit = lines.map((line) => {
      re.lastIndex = 0;
      return re.test(line) !== Boolean(opts.v);
    });
    let count = 0;
    const printable = new Set();
    const isMatch = [];
    for (let i = 0; i < lines.length && count < maxCount; i++) {
      if (!hit[i]) continue;
      count++;
      isMatch[i] = true;
      for (let k = Math.max(0, i - before); k <= Math.min(lines.length - 1, i + after); k++) printable.add(k);
    }
    if (count) matchedAny = true;
    if (quiet) return;
    if (opts.l) {
      if (count) ctx.stdout(display + (opts.Z ? '\0' : '\n'));
      return;
    }
    if (opts.L) {
      if (!count) ctx.stdout(display + '\n');
      return;
    }
    if (opts.c) {
      ctx.stdout((showName ? display + (opts.Z ? '\0' : ':') : '') + count + '\n');
      return;
    }
    let lastPrinted = -2;
    const indices = [...printable].sort((a, b) => a - b);
    for (const i of indices) {
      if ((after || before) && lastPrinted >= 0 && i > lastPrinted + 1) ctx.stdout('--\n');
      lastPrinted = i;
      const mark = isMatch[i] ? ':' : '-';
      const prefix = (showName ? display + (opts.Z ? '\0' : mark) : '') + (opts.n ? `${i + 1}${mark}` : '');
      if (opts.o && isMatch[i] && !opts.v) {
        re.lastIndex = 0;
        for (const m of lines[i].matchAll(re)) if (m[0] !== '') ctx.stdout(prefix + m[0] + '\n');
      } else if (!opts.o) ctx.stdout(prefix + lines[i] + '\n');
    }
  };
  const visitFile = (full, display) => {
    const base = posix.basename(full);
    if (includes.length && !includes.some((r) => r.test(base))) return;
    if (excludes.some((r) => r.test(base))) return;
    let text;
    try {
      text = new TextDecoder().decode(ctx.fs.readFileSync(full));
    } catch (error) {
      if (!opts.s) complain(ctx, 'grep', display, error);
      errors = true;
      return;
    }
    process(text, display);
  };
  for (const target of targets) {
    if (target === '-') {
      process(ctx.stdin, '(standard input)');
      continue;
    }
    const info = statOf(ctx, target === '' ? '.' : target);
    if (!info) {
      if (!opts.s) ctx.stderr(`grep: ${target}: No such file or directory\n`);
      errors = true;
      continue;
    }
    if (info.isDirectory()) {
      if (anyDir) grepWalk(ctx, abs(ctx, target), target, (full, display) => visitFile(full, display), { excludeDir });
      else if (!opts.s) {
        ctx.stderr(`grep: ${target}: Is a directory\n`);
        errors = true;
      }
    } else visitFile(abs(ctx, target), target);
    if (quiet && matchedAny) return 0;
  }
  if (errors && !(quiet && matchedAny)) return 2;
  return matchedAny ? 0 : 1;
};

const nl = (ctx) => {
  const parsed = parseOrFail(ctx, 'nl', { flags: 'ba', args: 'bwnsvi' });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  const style = opts.b ?? 't';
  const width = Number(opts.w ?? 6);
  const format = opts.n ?? 'rn';
  const sep = opts.s ?? '\t';
  let n = Number(opts.v ?? 1);
  const step = Number(opts.i ?? 1);
  const { inputs, status } = gatherInputs(ctx, 'nl', rest);
  for (const input of inputs) {
    for (const line of splitLines(input.text)) {
      const number = style === 'a' || (style === 't' && line !== '');
      if (!number) {
        ctx.stdout(' '.repeat(width + sep.length) + line + '\n');
        continue;
      }
      const label = format === 'ln' ? String(n).padEnd(width) : format === 'rz' ? String(n).padStart(width, '0') : String(n).padStart(width);
      ctx.stdout(label + sep + line + '\n');
      n += step;
    }
  }
  return status;
};

const rev = (ctx) => {
  const { inputs, status } = gatherInputs(ctx, 'rev', ctx.argv);
  for (const input of inputs) for (const line of splitLines(input.text)) ctx.stdout([...line].reverse().join('') + '\n');
  return status;
};

const tac = (ctx) => {
  const { inputs, status } = gatherInputs(ctx, 'tac', ctx.argv.filter((a) => !a.startsWith('-')));
  for (const input of inputs) ctx.stdout(joinLines(splitLines(input.text).reverse()));
  return status;
};

const paste = (ctx) => {
  const parsed = parseOrFail(ctx, 'paste', { flags: 'sz', args: 'd', long: { '--delimiters': 'd:', '--serial': 's' } });
  if (!parsed) return 2;
  const delims = [...(parsed.opts.d ?? '\t').replace(/\\t/g, '\t').replace(/\\n/g, '\n')];
  const { inputs, status } = gatherInputs(ctx, 'paste', parsed.rest);
  const columns = inputs.map((input) => splitLines(input.text));
  if (parsed.opts.s) {
    for (const col of columns) {
      let out = '';
      col.forEach((cell, i) => {
        out += (i ? delims[(i - 1) % delims.length] : '') + cell;
      });
      ctx.stdout(out + '\n');
    }
    return status;
  }
  const rows = Math.max(0, ...columns.map((c) => c.length));
  for (let r = 0; r < rows; r++) {
    let out = '';
    columns.forEach((col, i) => {
      out += (i ? delims[(i - 1) % delims.length] : '') + (col[r] ?? '');
    });
    ctx.stdout(out + '\n');
  }
  return status;
};

const comm = (ctx) => {
  const parsed = parseOrFail(ctx, 'comm', { flags: '123i' });
  if (!parsed) return 2;
  if (parsed.rest.length !== 2) return usage(ctx, 'comm', 'missing operand');
  const { inputs, status } = gatherInputs(ctx, 'comm', parsed.rest);
  if (inputs.length < 2) return status || 1;
  const a = splitLines(inputs[0].text);
  const b = splitLines(inputs[1].text);
  const o = parsed.opts;
  let i = 0;
  let j = 0;
  const emit = (col, line) => {
    if (o[String(col)]) return;
    const tabs = '\t'.repeat((col > 1 && !o['1'] ? 1 : 0) + (col > 2 && !o['2'] ? 1 : 0));
    ctx.stdout(tabs + line + '\n');
  };
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && a[i] < b[j])) emit(1, a[i++]);
    else if (i >= a.length || b[j] < a[i]) emit(2, b[j++]);
    else {
      emit(3, a[i]);
      i++;
      j++;
    }
  }
  return status;
};

const column = (ctx) => {
  const parsed = parseOrFail(ctx, 'column', { flags: 'tn', args: 'sosw', long: { '--table': 't', '--separator': 's:' } });
  if (!parsed) return 2;
  const { inputs, status } = gatherInputs(ctx, 'column', parsed.rest);
  const lines = inputs.flatMap((i) => splitLines(i.text));
  if (parsed.opts.t) {
    const sepRe = parsed.opts.s !== undefined ? new RegExp(`[${parsed.opts.s.replace(/[\]\\^-]/g, '\\$&')}]`) : /\s+/;
    const rows = lines.map((line) => (parsed.opts.s !== undefined ? line.split(sepRe) : line.trim().split(sepRe)));
    const widths = [];
    for (const row of rows) row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, [...cell].length);
    });
    for (const row of rows) ctx.stdout(row.map((cell, i) => (i === row.length - 1 ? cell : cell.padEnd(widths[i] + 2))).join('') + '\n');
    return status;
  }
  const width = Number(ctx.env.COLUMNS ?? 80);
  const cell = Math.max(0, ...lines.map((l) => [...l].length)) + 2;
  const perRow = Math.max(1, Math.floor(width / cell));
  const rowCount = Math.ceil(lines.length / perRow);
  for (let r = 0; r < rowCount; r++) {
    let out = '';
    for (let c = 0; c < perRow; c++) {
      const item = lines[c * rowCount + r];
      if (item !== undefined) out += item.padEnd(cell);
    }
    ctx.stdout(out.trimEnd() + '\n');
  }
  return status;
};

const fold = (ctx) => {
  const parsed = parseOrFail(ctx, 'fold', { flags: 'sb', args: 'w', numeric: 'w' });
  if (!parsed) return 2;
  const width = Number(parsed.opts.w ?? 80);
  const { inputs, status } = gatherInputs(ctx, 'fold', parsed.rest);
  for (const input of inputs) {
    for (const line of splitLines(input.text)) {
      let rest = line;
      while ([...rest].length > width) {
        let cut = width;
        if (parsed.opts.s) {
          const space = rest.slice(0, width).lastIndexOf(' ');
          if (space > 0) cut = space + 1;
        }
        ctx.stdout(rest.slice(0, cut) + '\n');
        rest = rest.slice(cut);
      }
      ctx.stdout(rest + '\n');
    }
  }
  return status;
};

const shuf = (ctx) => {
  const parsed = parseOrFail(ctx, 'shuf', { flags: 'e', args: 'ni', long: { '--head-count': 'n:', '--input-range': 'i:' } });
  if (!parsed) return 2;
  let lines;
  if (parsed.opts.e) lines = parsed.rest;
  else if (parsed.opts.i) {
    const [a, b] = parsed.opts.i.split('-').map(Number);
    lines = Array.from({ length: b - a + 1 }, (_, k) => String(a + k));
  } else lines = splitLines(gatherInputs(ctx, 'shuf', parsed.rest).inputs.map((i) => i.text).join(''));
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
  const limit = parsed.opts.n === undefined ? lines.length : Number(parsed.opts.n);
  ctx.stdout(joinLines(lines.slice(0, limit)));
  return 0;
};

const expand = (ctx) => {
  const parsed = parseOrFail(ctx, 'expand', { flags: 'i', args: 't' });
  if (!parsed) return 2;
  const tab = Number(parsed.opts.t ?? 8);
  const { inputs, status } = gatherInputs(ctx, 'expand', parsed.rest);
  for (const input of inputs) {
    const lines = input.text.split('\n');
    lines.forEach((line, index) => {
      let out = '';
      for (const ch of line) out += ch === '\t' ? ' '.repeat(tab - (out.length % tab)) : ch;
      const last = index === lines.length - 1;
      if (!(last && line === '')) ctx.stdout(out + (last ? '' : '\n'));
      else if (!last) ctx.stdout('\n');
    });
  }
  return status;
};

export const textCommands = { sort, uniq, cut, tr, grep: grep('grep'), egrep: grep('egrep'), fgrep: grep('fgrep'), nl, rev, tac, paste, comm, column, fold, shuf, expand };
