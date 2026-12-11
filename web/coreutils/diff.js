import { posix } from '../shims/path.js';
import { abs, decode, parseOpts, splitLines, statOf, complain } from './util.js';

const lcsTable = (a, b) => {
  const n = a.length;
  const m = b.length;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  }
  return table;
};

export const diffOps = (a, b, keyA = a, keyB = b) => {
  let head = 0;
  while (head < a.length && head < b.length && keyA[head] === keyB[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && keyA[a.length - 1 - tail] === keyB[b.length - 1 - tail]) tail++;
  const midA = keyA.slice(head, a.length - tail);
  const midB = keyB.slice(head, b.length - tail);
  const ops = [];
  for (let i = 0; i < head; i++) ops.push({ t: ' ', a: i, b: i });
  const table = lcsTable(midA, midB);
  let i = 0;
  let j = 0;
  while (i < midA.length || j < midB.length) {
    if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
      ops.push({ t: ' ', a: head + i, b: head + j });
      i++;
      j++;
    } else if (i < midA.length && (j >= midB.length || table[i + 1][j] >= table[i][j + 1])) {
      ops.push({ t: '-', a: head + i });
      i++;
    } else {
      ops.push({ t: '+', b: head + j });
      j++;
    }
  }
  for (let k = 0; k < tail; k++) ops.push({ t: ' ', a: a.length - tail + k, b: b.length - tail + k });
  return ops;
};

const hunksOf = (ops, context) => {
  const hunks = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].t === ' ') {
      i++;
      continue;
    }
    let start = Math.max(0, i - context);
    let end = i;
    let lastChange = i;
    while (end < ops.length) {
      if (ops[end].t !== ' ') lastChange = end;
      else if (end - lastChange > context * 2) break;
      end++;
    }
    end = Math.min(ops.length, lastChange + context + 1);
    hunks.push(Object.assign(ops.slice(start, end), { start }));
    i = end;
  }
  return hunks;
};

const unifiedRange = (start, count) => {
  if (count === 1) return `${start}`;
  if (count === 0) return `${start - 1},0`;
  return `${start},${count}`;
};

const mtimeText = (ctx, path) => {
  const info = path === '-' ? null : statOf(ctx, path);
  const d = info ? new Date(info.mtimeMs ?? Date.now()) : new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}.000000000 +0000`;
};

const consumed = (ops, upto, kind) => ops.slice(0, upto).filter((o) => o.t !== kind).length;

const formatUnified = (ops, a, b, context, labelA, labelB) => {
  const hunks = hunksOf(ops, context);
  if (!hunks.length) return '';
  let out = `--- ${labelA}\n+++ ${labelB}\n`;
  for (const hunk of hunks) {
    const aLines = hunk.filter((o) => o.t !== '+');
    const bLines = hunk.filter((o) => o.t !== '-');
    const aStart = aLines.length ? aLines[0].a + 1 : consumed(ops, hunk.start, '+') + 1;
    const bStart = bLines.length ? bLines[0].b + 1 : consumed(ops, hunk.start, '-') + 1;
    out += `@@ -${unifiedRange(aStart, aLines.length)} +${unifiedRange(bStart, bLines.length)} @@\n`;
    for (const op of hunk) {
      if (op.t === ' ') out += ` ${a[op.a]}\n`;
      else if (op.t === '-') out += `-${a[op.a]}\n`;
      else out += `+${b[op.b]}\n`;
    }
  }
  return out;
};

const formatContext = (ops, a, b, context, labelA, labelB) => {
  const hunks = hunksOf(ops, context);
  if (!hunks.length) return '';
  let out = `*** ${labelA}\n--- ${labelB}\n`;
  for (const hunk of hunks) {
    const aLines = hunk.filter((o) => o.t !== '+');
    const bLines = hunk.filter((o) => o.t !== '-');
    const aStart = aLines.length ? aLines[0].a + 1 : 1;
    const bStart = bLines.length ? bLines[0].b + 1 : 1;
    out += '***************\n';
    out += `*** ${aLines.length ? `${aStart},${aStart + aLines.length - 1}` : '0'} ****\n`;
    if (hunk.some((o) => o.t !== ' ')) {
      const changed = hunk.some((o) => o.t === '-');
      if (changed || hunk.some((o) => o.t === '+')) {
        for (const op of hunk) {
          if (op.t === ' ') out += `  ${a[op.a]}\n`;
          else if (op.t === '-') out += `${hunk.some((o) => o.t === '+') ? '!' : '-'} ${a[op.a]}\n`;
        }
      }
    }
    out += `--- ${bLines.length ? `${bStart},${bStart + bLines.length - 1}` : '0'} ----\n`;
    for (const op of hunk) {
      if (op.t === ' ') out += `  ${b[op.b]}\n`;
      else if (op.t === '+') out += `${hunk.some((o) => o.t === '-') ? '!' : '+'} ${b[op.b]}\n`;
    }
  }
  return out;
};

const formatNormal = (ops, a, b) => {
  let out = '';
  let i = 0;
  while (i < ops.length) {
    if (ops[i].t === ' ') {
      i++;
      continue;
    }
    const dels = [];
    const adds = [];
    let aPos = null;
    let bPos = null;
    while (i < ops.length && ops[i].t !== ' ') {
      if (ops[i].t === '-') dels.push(ops[i].a);
      else adds.push(ops[i].b);
      i++;
    }
    const prevA = dels.length ? dels[0] : null;
    const prevB = adds.length ? adds[0] : null;
    let before = i - dels.length - adds.length - 1;
    const anchorA = before >= 0 ? ops[before].a + 1 : 0;
    const anchorB = before >= 0 ? ops[before].b + 1 : 0;
    aPos = prevA === null ? anchorA : prevA + 1;
    bPos = prevB === null ? anchorB : prevB + 1;
    const aRange = dels.length ? (dels.length > 1 ? `${aPos},${aPos + dels.length - 1}` : `${aPos}`) : `${anchorA}`;
    const bRange = adds.length ? (adds.length > 1 ? `${bPos},${bPos + adds.length - 1}` : `${bPos}`) : `${anchorB}`;
    const kind = dels.length && adds.length ? 'c' : dels.length ? 'd' : 'a';
    out += `${aRange}${kind}${bRange}\n`;
    for (const k of dels) out += `< ${a[k]}\n`;
    if (dels.length && adds.length) out += '---\n';
    for (const k of adds) out += `> ${b[k]}\n`;
  }
  return out;
};

const normalizeLine = (line, opts) => {
  let out = line;
  if (opts.Z) out = out.replace(/[ \t]+$/, '');
  if (opts.b) out = out.replace(/[ \t]+/g, ' ').replace(/[ \t]+$/, '');
  if (opts.w) out = out.replace(/[ \t]+/g, '');
  if (opts.i) out = out.toLowerCase();
  return out;
};

const diffTexts = (ctx, textA, textB, labelA, labelB, opts, context) => {
  const a = splitLines(textA);
  const b = splitLines(textB);
  const keyA = a.map((l) => normalizeLine(l, opts));
  const keyB = b.map((l) => normalizeLine(l, opts));
  const ops = diffOps(a, b, keyA, keyB);
  if (opts.u || opts.U) return formatUnified(ops, a, b, context, labelA, labelB);
  if (opts.c || opts.C) return formatContext(ops, a, b, context, labelA, labelB);
  return formatNormal(ops, a, b);
};

const labelFor = (ctx, path, given) => given ?? `${path}\t${mtimeText(ctx, path)}`;

const walk = (ctx, dir) => {
  const names = [];
  for (const name of ctx.fs.readdirSync(dir)) names.push(name);
  return names.sort();
};

const diffPaths = (ctx, pathA, pathB, opts, context, state, display) => {
  const infoA = statOf(ctx, pathA);
  const infoB = statOf(ctx, pathB);
  const missA = !infoA;
  const missB = !infoB;
  if (missA || missB) {
    if (opts.N && (infoA || infoB)) {
      const textA = missA ? '' : decode(ctx.fs.readFileSync(abs(ctx, pathA)));
      const textB = missB ? '' : decode(ctx.fs.readFileSync(abs(ctx, pathB)));
      return finish(ctx, state, textA, textB, pathA, pathB, opts, context, display);
    }
    ctx.stderr(`diff: ${missA ? pathA : pathB}: No such file or directory\n`);
    state.trouble = true;
    return;
  }
  if (infoA.isDirectory() && infoB.isDirectory()) {
    if (!opts.r && display.top === false) {
      ctx.stdout(`Common subdirectories: ${pathA} and ${pathB}\n`);
      return;
    }
    const namesA = new Set(walk(ctx, abs(ctx, pathA)));
    const namesB = new Set(walk(ctx, abs(ctx, pathB)));
    for (const name of [...new Set([...namesA, ...namesB])].sort()) {
      const pa = posix.join(pathA, name);
      const pb = posix.join(pathB, name);
      if (!namesA.has(name) && !opts.N) {
        ctx.stdout(`Only in ${pathB}: ${name}\n`);
        state.differ = true;
        continue;
      }
      if (!namesB.has(name) && !opts.N) {
        ctx.stdout(`Only in ${pathA}: ${name}\n`);
        state.differ = true;
        continue;
      }
      diffPaths(ctx, pa, pb, opts, context, state, { top: false, labelA: opts.r ? null : null });
    }
    return;
  }
  if (infoA.isDirectory() !== infoB.isDirectory()) {
    if (infoA.isDirectory()) {
      const inner = posix.join(pathA, posix.basename(pathB));
      if (statOf(ctx, inner)) return diffPaths(ctx, inner, pathB, opts, context, state, display);
    } else {
      const inner = posix.join(pathB, posix.basename(pathA));
      if (statOf(ctx, inner)) return diffPaths(ctx, pathA, inner, opts, context, state, display);
    }
    ctx.stdout(`File ${pathA} is a ${infoA.isDirectory() ? 'directory' : 'regular file'} while file ${pathB} is a ${infoB.isDirectory() ? 'directory' : 'regular file'}\n`);
    state.differ = true;
    return;
  }
  const bytesA = ctx.fs.readFileSync(abs(ctx, pathA));
  const bytesB = ctx.fs.readFileSync(abs(ctx, pathB));
  finish(ctx, state, decode(bytesA), decode(bytesB), pathA, pathB, opts, context, display, bytesA, bytesB);
};

const finish = (ctx, state, textA, textB, pathA, pathB, opts, context, display, bytesA, bytesB) => {
  if (textA === textB) {
    if (opts.s) ctx.stdout(`Files ${pathA} and ${pathB} are identical\n`);
    return;
  }
  const binary = (bytes) => bytes && bytes.includes(0);
  if (!opts.a && (binary(bytesA) || binary(bytesB))) {
    ctx.stdout(`Binary files ${pathA} and ${pathB} differ\n`);
    state.differ = true;
    return;
  }
  const text = diffTexts(ctx, textA, textB, labelFor(ctx, pathA, opts.L?.[0] ?? opts.label), labelFor(ctx, pathB, opts.L?.[1] ?? opts.label2), opts, context);
  if (opts.i || opts.w || opts.b || opts.Z) {
    if (!text) return;
  }
  if (opts.q) {
    ctx.stdout(`Files ${pathA} and ${pathB} differ\n`);
    state.differ = true;
    return;
  }
  if (!text) return;
  if (display.top === false && opts.r) ctx.stdout(`diff ${opts.u || opts.U || opts.c || opts.C ? '-u ' : ''}-r ${pathA} ${pathB}\n`.replace('diff -u -r', 'diff -ur'));
  ctx.stdout(text);
  state.differ = true;
};

export const diff = async (ctx) => {
  const parsed = parseOpts(ctx.argv, {
    flags: 'uqrNaiwbBcsEZy',
    args: 'UCL',
    long: { '--unified': 'U:', '--context': 'C:', '--brief': 'q', '--recursive': 'r', '--new-file': 'N', '--text': 'a', '--ignore-case': 'i', '--ignore-all-space': 'w', '--ignore-space-change': 'b', '--ignore-blank-lines': 'B', '--report-identical-files': 's', '--label': 'L:', '--ignore-trailing-space': 'Z', '--side-by-side': 'y' },
  });
  if (parsed.error) {
    ctx.stderr(`diff: ${parsed.error}\n`);
    return 2;
  }
  const opts = parsed.opts;
  if (parsed.lists.L) opts.L = parsed.lists.L;
  const files = parsed.rest;
  if (files.length !== 2) {
    ctx.stderr(`diff: ${files.length < 2 ? 'missing operand after' : 'extra operand'} '${files.at(-1) ?? 'diff'}'\ndiff: Try 'diff --help' for more information.\n`);
    return 2;
  }
  let context = 3;
  if (opts.U !== undefined && opts.U !== true) context = Number(opts.U);
  if (opts.C !== undefined && opts.C !== true) context = Number(opts.C);
  if (opts.U !== undefined) opts.u = true;
  const state = { differ: false, trouble: false };
  const stdinPath = files.map((f) => f === '-');
  if (stdinPath.some(Boolean)) {
    const [a, b] = files;
    const textA = a === '-' ? ctx.stdin : null;
    const textB = b === '-' ? ctx.stdin : null;
    try {
      const ta = textA ?? decode(ctx.fs.readFileSync(abs(ctx, a)));
      const tb = textB ?? decode(ctx.fs.readFileSync(abs(ctx, b)));
      finish(ctx, state, ta, tb, a, b, opts, context, { top: true });
    } catch (error) {
      complain(ctx, 'diff', textA === null ? a : b, error);
      return 2;
    }
    return state.differ ? 1 : 0;
  }
  const dirs = files.map((f) => statOf(ctx, f)?.isDirectory());
  if (dirs.some(Boolean) && !opts.r) {
    const infoA = statOf(ctx, files[0]);
    const infoB = statOf(ctx, files[1]);
    if (infoA?.isDirectory() && infoB?.isDirectory()) {
      const namesA = new Set(walk(ctx, abs(ctx, files[0])));
      const namesB = new Set(walk(ctx, abs(ctx, files[1])));
      for (const name of [...new Set([...namesA, ...namesB])].sort()) {
        if (!namesA.has(name)) {
          ctx.stdout(`Only in ${files[1]}: ${name}\n`);
          state.differ = true;
        } else if (!namesB.has(name)) {
          ctx.stdout(`Only in ${files[0]}: ${name}\n`);
          state.differ = true;
        } else {
          const pa = posix.join(files[0], name);
          const pb = posix.join(files[1], name);
          const sa = statOf(ctx, pa);
          const sb = statOf(ctx, pb);
          if (sa?.isDirectory() && sb?.isDirectory()) ctx.stdout(`Common subdirectories: ${pa} and ${pb}\n`);
          else {
            const text = captureDiff(ctx, pa, pb, opts, context);
            if (text.length) {
              ctx.stdout(`diff ${opts.u ? '-u ' : ''}${pa} ${pb}\n${text}`);
              state.differ = true;
            }
          }
        }
      }
      return state.differ ? 1 : 0;
    }
  }
  try {
    diffPaths(ctx, files[0], files[1], opts, context, state, { top: true });
  } catch (error) {
    complain(ctx, 'diff', files[0], error);
    return 2;
  }
  if (state.trouble) return 2;
  return state.differ ? 1 : 0;
};

const captureDiff = (ctx, pa, pb, opts, context) => {
  const chunks = [];
  const fake = { ...ctx, stdout: (t) => chunks.push(t), stderr: ctx.stderr, cwd: ctx.cwd, fs: ctx.fs };
  const state = { differ: false, trouble: false };
  diffPaths(fake, pa, pb, opts, context, state, { top: true });
  return chunks.join('');
};

export const cmp = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'lsb', args: 'ni', long: { '--silent': 's', '--quiet': 's', '--verbose': 'l', '--print-bytes': 'b', '--bytes': 'n:' } });
  if (parsed.error) {
    ctx.stderr(`cmp: ${parsed.error}\n`);
    return 2;
  }
  const { opts, rest } = parsed;
  if (rest.length < 2) {
    ctx.stderr('cmp: missing operand after \'cmp\'\n');
    return 2;
  }
  const read = (f) => {
    try {
      if (f === '-') return new TextEncoder().encode(ctx.stdin);
      return ctx.fs.readFileSync(abs(ctx, f));
    } catch (error) {
      complain(ctx, 'cmp', f, error);
      return null;
    }
  };
  const a = read(rest[0]);
  const b = read(rest[1]);
  if (!a || !b) return 2;
  const limit = opts.n ? Number(opts.n) : Infinity;
  const common = Math.min(a.length, b.length, limit);
  let line = 1;
  let differ = false;
  for (let i = 0; i < common; i++) {
    if (a[i] !== b[i]) {
      differ = true;
      if (opts.s) return 1;
      if (opts.l) ctx.stdout(`${i + 1} ${a[i].toString(8)} ${b[i].toString(8)}\n`);
      else {
        ctx.stdout(`${rest[0]} ${rest[1]} differ: byte ${i + 1}, line ${line}\n`);
        return 1;
      }
    }
    if (a[i] === 10) line++;
  }
  if (!differ && a.length !== b.length && limit > common) {
    if (!opts.s) ctx.stderr(`cmp: EOF on ${a.length < b.length ? rest[0] : rest[1]} after byte ${common}\n`);
    return 1;
  }
  return differ ? 1 : 0;
};

export const diffCommands = { diff, cmp };
