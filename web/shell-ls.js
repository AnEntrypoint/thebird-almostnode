import { patternTest } from './tar-names.js';
import { chosenFrom } from './shell-backup.js';
import { textBytes } from './shell-bytes.js';
import { blockUnit, humanSize } from './shell-du.js';
import { gnuQuote } from './shell-errors.js';
import { listColors } from './shell-ls-colors.js';
import { failed, parseOptions } from './shell-options.js';
import { MISSING, beneath, look, pathOf, reasonOf } from './shell-paths.js';
import { QUOTING_STYLES, masked, quoteWith } from './shell-quote.js';
import { reporter } from './shell-report.js';
import { compareVersions } from './shell-sort.js';
import { USER, describe, modeText } from './shell-stat.js';
import { lsStamp, lsTimeStyle, timeStyleError } from './shell-times.js';
import { textWidth } from './shell-wc.js';
import { clockOf } from './zoned-date.js';

const LONG_OPTIONS = {
  all: 'a', escape: 'b', directory: 'd', dired: 'D', 'full-time': 'full-time', 'group-directories-first': 'folders', 'human-readable': 'h', inode: 'i', kibibytes: 'k', 'numeric-uid-gid': 'n', 'no-group': 'G',
  'hide-control-chars': 'q', reverse: 'r', size: 's', width: 'w:', 'almost-all': 'A', 'ignore-backups': 'B', classify: 'F::', 'file-type': 'file-type', si: 'si', 'dereference-command-line': 'H', 'dereference-command-line-symlink-to-dir': 'operand-folders',
  hide: 'hide:', ignore: 'I:', 'indicator-style': 'indicator:', dereference: 'L', literal: 'N', 'quote-name': 'Q', 'quoting-style': 'quoting:', recursive: 'R', format: 'format:', 'show-control-chars': 'show', sort: 'sort:', tabsize: 'T:', time: 'time:', 'time-style': 'time-style:',
  zero: 'zero', color: 'color::', hyperlink: 'hyperlink::', 'block-size': 'block:', context: 'Z', author: 'author',
};
const SPEC = { short: 'abcdfghiklmnopqrstuvw:xABCDFGHI:LNQRST:UXZ1', long: LONG_OPTIONS, status: 2 };
const WHEN = [['always', 'yes', 'force'], ['never', 'no', 'none'], ['auto', 'tty', 'if-tty']];
const WORDS = {
  sort: ['--sort', [['none'], ['time'], ['size'], ['extension'], ['version'], ['width']]],
  time: ['--time', [['atime', 'access', 'use'], ['ctime', 'status'], ['mtime', 'modification'], ['birth', 'creation']]],
  format: ['--format', [['verbose', 'long'], ['commas'], ['horizontal', 'across'], ['vertical'], ['single-column']]],
  indicator: ['--indicator-style', [['none'], ['slash'], ['file-type'], ['classify']]],
  quoting: ['--quoting-style', QUOTING_STYLES.map((style) => [style])],
  color: ['--color', WHEN],
  F: ['--classify', WHEN],
  hyperlink: ['--hyperlink', WHEN],
};
const FORMATS = { verbose: 'long', commas: 'commas', horizontal: 'across', vertical: 'columns', 'single-column': 'single' };
const FIELDS = { atime: 'x', ctime: 'z', mtime: 'y', birth: 'y' };
const SORTS = { S: 'size', t: 'time', v: 'version', X: 'extension', U: 'none' };
const SHAPES = { x: 'across', C: 'columns', m: 'commas' };
const STYLES = { b: 'escape', N: 'literal', Q: 'c' };
const NARROWEST = 3;

const choices = (parsed, ctx) => {
  const plan = { hidden: 'default', format: null, sort: null, field: 'y', timed: false, owner: true, group: true, numeric: false, indicator: 'none', follow: null, quoting: null, color: false, mask: false, size: { size: 1, suffix: '' }, blocks: { size: 1024, suffix: '' }, style: null, ignored: [], hides: [], columns: null, tab: null, end: '\n' };
  for (const [flag, value] of parsed.flags) {
    let word = value;
    if (flag in WORDS && value !== null) {
      const { chosen, failure } = chosenFrom('ls', value, ...WORDS[flag]);
      if (failure) return { failure };
      word = chosen;
    }
    if (flag === 'a') plan.hidden = 'shown';
    else if (flag === 'A') plan.hidden = 'almost';
    else if (flag === 'B') plan.ignored.push('*~', '.*~');
    else if (flag === 'I') plan.ignored.push(value);
    else if (flag === 'hide') plan.hides.push(value);
    else if (flag === 'l') plan.format = 'long';
    else if (flag === 'g') [plan.format, plan.owner] = ['long', false];
    else if (flag === 'o') [plan.format, plan.group] = ['long', false];
    else if (flag === 'n') [plan.format, plan.numeric] = ['long', true];
    else if (flag === 'G') plan.group = false;
    else if (flag === '1') plan.format = plan.format === 'long' ? 'long' : 'single';
    else if (flag in SHAPES) plan.format = SHAPES[flag];
    else if (flag === 'format') plan.format = FORMATS[word];
    else if (flag === 'full-time') [plan.format, plan.style] = ['long', 'full-iso'];
    else if (flag === 'time-style') plan.style = value;
    else if (flag === 'f') [plan.hidden, plan.sort, plan.format, plan.withBlocks, plan.color] = ['shown', 'none', plan.format === 'long' ? null : plan.format, false, false];
    else if (flag === 's') plan.withBlocks = true;
    else if (flag === 'sort') plan.sort = word;
    else if (flag in SORTS) plan.sort = SORTS[flag];
    else if (flag === 'c' || flag === 'u') [plan.field, plan.timed] = [flag === 'c' ? 'z' : 'x', true];
    else if (flag === 'time') [plan.field, plan.timed] = [FIELDS[word], true];
    else if (flag === 'p') plan.indicator = 'slash';
    else if (flag === 'file-type') plan.indicator = 'file-type';
    else if (flag === 'indicator') plan.indicator = word;
    else if (flag === 'F') plan.indicator = word === null || word === 'always' ? 'classify' : plan.indicator;
    else if (flag === 'L') plan.follow = 'always';
    else if (flag === 'H') plan.follow = 'operands';
    else if (flag === 'operand-folders') plan.follow = 'folders';
    else if (flag in STYLES) plan.quoting = STYLES[flag];
    else if (flag === 'quoting') plan.quoting = word;
    else if (flag === 'q') plan.mask = true;
    else if (flag === 'show') plan.mask = false;
    else if (flag === 'color') plan.color = word === null || word === 'always';
    else if (flag === 'h') [plan.size, plan.blocks] = [{ base: 1024 }, { base: 1024 }];
    else if (flag === 'si') [plan.size, plan.blocks] = [{ base: 1000 }, { base: 1000 }];
    else if (flag === 'block') {
      const unit = blockUnit(value);
      if (!unit) return { failure: failed(`ls: invalid --block-size argument ${gnuQuote(value)}\n`, 2) };
      [plan.size, plan.blocks] = [unit, unit];
    } else if (flag === 'w' || flag === 'T') {
      if (!/^\d+$/.test(value)) return { failure: failed(`ls: invalid ${flag === 'w' ? 'line width' : 'tab size'}: ${gnuQuote(value)}\n`, 2) };
      plan[flag === 'w' ? 'columns' : 'tab'] = Number(value);
    } else if (flag === 'zero') [plan.end, plan.color, plan.mask, plan.quoting, plan.format] = ['\0', false, false, 'literal', plan.format === 'long' ? 'long' : 'single'];
  }
  const { has } = parsed;
  const env = (name) => ctx.env.get(name) || null;
  plan.format ??= 'single';
  plan.long = plan.format === 'long';
  plan.sort ??= plan.timed && !plan.long ? 'time' : 'name';
  plan.quoting ??= QUOTING_STYLES.includes(env('QUOTING_STYLE')) ? env('QUOTING_STYLE') : 'literal';
  plan.columns ??= /^\d+$/.test(env('COLUMNS') ?? '') ? Number(env('COLUMNS')) : 80;
  plan.tab ??= /^\d+$/.test(env('TABSIZE') ?? '') ? Number(env('TABSIZE')) : 8;
  plan.follow ??= has('d') || plan.indicator === 'classify' || plan.long ? 'never' : 'folders';
  if (plan.long) {
    const style = lsTimeStyle(plan.style ?? env('TIME_STYLE') ?? 'locale');
    if (style === null && plan.style !== null) return { failure: timeStyleError(plan.style) };
    plan.style = style ?? 'locale';
  }
  return { plan };
};

const extensionOf = (name) => (name.includes('.') ? name.slice(name.lastIndexOf('.')) : '');
const order = (one, two) => (one < two ? -1 : one > two ? 1 : 0);

const comparison = (plan) => {
  const byName = (one, two) => order(one.key, two.key);
  const stamp = (entry) => entry.details?.times[plan.field] ?? 0;
  const compare = {
    name: byName,
    time: (one, two) => stamp(two) - stamp(one) || byName(one, two),
    size: (one, two) => (two.details?.size ?? 0) - (one.details?.size ?? 0) || byName(one, two),
    extension: (one, two) => order(extensionOf(one.key), extensionOf(two.key)) || byName(one, two),
    version: (one, two) => compareVersions(one.key, two.key) || byName(one, two),
    width: (one, two) => one.width - two.width || byName(one, two),
  }[plan.sort];
  return plan.reversed ? (one, two) => compare(two, one) : compare;
};

const layout = (widths, line, across) => {
  const most = Math.min(widths.length, Math.max(1, Math.ceil(line / NARROWEST)));
  for (let count = most; count > 1; count--) {
    const rows = Math.ceil(widths.length / count);
    const columns = Array(count).fill(NARROWEST);
    widths.forEach((width, at) => {
      const column = across ? at % count : Math.floor(at / rows);
      columns[column] = Math.max(columns[column], width + (column === count - 1 ? 0 : 2));
    });
    if (columns.reduce((sum, width) => sum + width, 0) < line) return columns;
  }
  return [Math.max(NARROWEST, ...widths)];
};

const indented = (from, to, tab) => {
  let out = '';
  for (let at = from; at < to;) {
    if (tab && Math.floor(to / tab) > Math.floor((at + 1) / tab)) {
      out += '\t';
      at += tab - (at % tab);
    } else {
      out += ' ';
      at++;
    }
  }
  return out;
};

const arranged = (cells, { columns, tab, end }, across) => {
  const widths = layout(cells.map((cell) => cell.width), columns, across);
  const rows = Math.ceil(cells.length / widths.length);
  let out = '';
  for (let row = 0; row < rows; row++) {
    let [at, edge] = [0, 0];
    for (let column = 0; column < widths.length; column++) {
      const cell = cells[across ? row * widths.length + column : column * rows + row];
      if (!cell) break;
      out += indented(at, edge, tab) + cell.text;
      at = edge + cell.width;
      edge += widths[column];
    }
    out += end;
  }
  return out;
};

const separated = (cells, mark, { columns, end }) => {
  let [out, at] = ['', 0];
  cells.forEach((cell, index) => {
    if (index) {
      const fits = !columns || at + cell.width + 2 < columns;
      out += mark + (fits ? ' ' : end);
      at = fits ? at + 2 : 0;
    }
    out += cell.text;
    at += cell.width;
  });
  return `${out}${end}`;
};

const listing = (preset) => async (args, ctx) => {
  const parsed = parseOptions('ls', [...preset, ...args], SPEC);
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { plan, failure } = choices(parsed, ctx);
  if (failure) return failure;
  const { has } = parsed;
  const report = reporter('ls', ctx);
  const say = (text) => report.out(textBytes(text));
  const clock = clockOf(ctx.env);
  const now = Date.now();
  const paint = plan.color ? listColors(ctx.env.get('LS_COLORS')) : null;
  plan.reversed = has('r');
  const byOrder = plan.sort === 'none' ? null : comparison(plan);
  const folded = !has('d');
  const recursive = has('R') && folded;
  const detailed = plan.long || plan.withBlocks || has('i') || plan.color || plan.indicator === 'classify' || plan.sort === 'time' || plan.sort === 'size';
  const targeted = has('folders') || plan.color || plan.indicator === 'classify' || plan.indicator === 'file-type';
  const compiled = (patterns) => patterns.map((pattern) => ({ dotted: pattern.startsWith('.'), test: patternTest({ pattern, anchored: true, wildcards: true, matchSlash: true, exact: true }) }));
  const [ignored, hides] = [compiled(plan.ignored), compiled(plan.hides)];
  const matched = (tests, name) => tests.some(({ dotted, test }) => (dotted || !name.startsWith('.')) && test.test(name));
  const skipped = (name) => (name.startsWith('.') && (plan.hidden === 'default' || (plan.hidden === 'almost' && (name === '.' || name === '..')))) || (plan.hidden === 'default' && matched(hides, name)) || matched(ignored, name);
  const quoted = (name, also) => {
    const text = quoteWith(plan.quoting, name, also);
    return plan.mask ? masked(text) : text;
  };

  const found = async (name, path, operand) => {
    const seen = (follow) => (operand ? look(ctx, name, { follow }) : look(ctx, path, { follow }));
    if (plan.follow === 'always' || (operand && plan.follow === 'operands')) return { ...(await seen(true)), follow: true };
    if (operand && plan.follow === 'folders') {
      const reached = await seen(true);
      if (reached.info?.isDirectory || (reached.reason && reached.reason !== MISSING)) return { ...reached, follow: true };
    }
    return { ...(await seen(false)), follow: false };
  };

  const examine = async (name, folder, kind) => {
    const operand = folder === null;
    const path = operand ? pathOf(ctx, name) : pathOf(ctx, beneath(folder.path, name));
    const shown = quoted(name);
    const entry = { name, path, kind, shown, key: textBytes(name), width: textWidth(shown), plain: shown === name, details: null, target: null };
    if (!operand && !detailed && !(kind === 'l' && (targeted || (plan.follow === 'always' && (recursive || plan.indicator === 'slash'))))) return entry;
    const { info, reason, follow } = await found(name, path, operand);
    if (!info) {
      report.error(`cannot access ${gnuQuote(operand ? name : beneath(folder.name, name))}: ${reason}`, operand ? 2 : 1);
      return operand ? null : entry;
    }
    entry.kind = modeText(info)[0];
    entry.info = info;
    if (detailed) entry.details = await describe(ctx, path, name, follow);
    if (entry.kind === 'l' && (targeted || plan.long)) {
      entry.link = entry.details?.target ?? (await ctx.fs.readlink(path));
      if (targeted) entry.target = (await look(ctx, path)).info;
    }
    return entry;
  };

  const mark = (kind, info) => {
    if (kind === 'd') return plan.indicator === 'none' ? '' : '/';
    if (plan.indicator === 'none' || plan.indicator === 'slash') return '';
    if (kind === 'l') return '@';
    return plan.indicator === 'classify' && kind === '-' && info && info.mode & 0o111 ? '*' : '';
  };

  const amount = (bytes, unit) => (unit.base ? humanSize(bytes, unit.base) : `${Math.ceil(bytes / unit.size)}${unit.suffix}`);
  const painted = (entry, text, target) => (paint ? paint(entry, text, target) : text);
  const widest = (rows, key) => Math.max(0, ...rows.map((row) => row[key].length));

  const sized = (details) => {
    if (!details) return '?';
    return details.info.isCharacterDevice ? details.rdev.join(', ') : amount(details.size, plan.size);
  };

  const print = (entries) => {
    const fitted = ['columns', 'across'].includes(plan.format) && plan.columns > 0;
    const aligned = (plan.long || fitted) && entries.some((entry) => !entry.plain && /^['"]/.test(entry.shown));
    const cells = entries.map((entry) => {
      const pad = aligned && !(!entry.plain && /^['"]/.test(entry.shown)) && /^(?:shell|c-maybe)/.test(plan.quoting) && !plan.quoting.endsWith('always') ? ' ' : '';
      return { entry, inode: String(entry.details?.ino ?? '?'), blocks: entry.details ? amount(entry.details.blocks * 512, plan.blocks) : '?', name: `${pad}${painted(entry, entry.shown)}`, width: pad.length + entry.width };
    });
    const loose = plan.format === 'commas';
    const [inodes, blocks] = [loose ? 0 : widest(cells, 'inode'), loose ? 0 : widest(cells, 'blocks')];
    const front = (cell) => `${has('i') ? `${cell.inode.padStart(inodes)} ` : ''}${plan.withBlocks ? `${cell.blocks.padStart(blocks)} ` : ''}`;
    if (plan.long) {
      const rows = cells.map((cell) => {
        const { entry } = cell;
        const { details, link } = entry;
        const owner = details ? (plan.numeric ? String(USER.id) : USER.name) : '?';
        const mode = details ? (entry.kind === 'l' ? 'lrwxrwxrwx' : modeText(details.info)) : `${entry.kind}?????????`;
        const name = link === undefined ? `${cell.name}${mark(entry.kind, entry.info)}` : `${cell.name} -> ${painted(entry, quoted(link), true)}${entry.target && plan.indicator !== 'slash' ? mark(modeText(entry.target)[0], entry.target) : ''}`;
        return { front: front(cell), mode, links: details ? String(details.links) : '?', owner, size: sized(details), date: details ? lsStamp(details.times[plan.field], plan.style, now, clock) : '?'.padStart(12), name };
      });
      const [links, owner, size] = ['links', 'owner', 'size'].map((key) => widest(rows, key));
      for (const row of rows) say(`${row.front}${[row.mode, row.links.padStart(links), ...Array(Number(plan.owner) + Number(plan.group) + Number(has('author'))).fill(row.owner.padEnd(owner)), ...(has('Z') ? ['?'] : []), row.size.padStart(size), row.date, row.name].join(' ')}${plan.end}`);
      return;
    }
    const shown = cells.map((cell) => {
      const lead = `${front(cell)}${has('Z') ? '? ' : ''}`;
      const tail = mark(cell.entry.kind, cell.entry.info);
      return { text: `${lead}${cell.name}${tail}`, width: lead.length + cell.width + tail.length };
    });
    if (plan.format === 'single') say(shown.map((cell) => `${cell.text}${plan.end}`).join(''));
    else if (plan.format === 'commas') say(separated(shown, ',', plan));
    else if (!plan.columns) say(separated(shown, ' ', plan));
    else say(arranged(shown, plan, plan.format === 'across'));
  };

  const arrange = (entries) => {
    if (byOrder) entries.sort(byOrder);
    if (!has('folders') || !byOrder) return entries;
    const folder = (entry) => entry.kind === 'd' || entry.target?.isDirectory === true;
    return [...entries.filter(folder), ...entries.filter((entry) => !folder(entry))];
  };

  let first = true;
  const active = new Set();
  const list = async (folder, headed, operand) => {
    const { info } = recursive ? await look(ctx, folder.path) : { info: null };
    const own = info?.ino ?? folder.path;
    if (recursive && active.has(own)) {
      report.error(`${quoteWith('shell-escape', folder.name, ':')}: not listing already-listed directory`, 2);
      return;
    }
    let names;
    try {
      names = await ctx.fs.readdirWithFileTypes(folder.path);
    } catch (error) {
      report.error(`cannot open directory ${gnuQuote(folder.name)}: ${reasonOf(error)}`, operand ? 2 : 1);
      return;
    }
    if (recursive || headed) {
      say(`${first ? '' : '\n'}${quoted(folder.name, ':')}:\n`);
      first = false;
    }
    const given = [...(plan.hidden === 'shown' ? ['.', '..'].map((name) => ({ name, isDirectory: true })) : []), ...names].filter(({ name }) => !skipped(name));
    const entries = [];
    for (const one of given) entries.push(await examine(one.name, folder, one.isSymbolicLink ? 'l' : one.isDirectory ? 'd' : '-'));
    const sorted = arrange(entries);
    if (plan.long || plan.withBlocks) say(`total ${amount(sorted.reduce((sum, entry) => sum + (entry.details?.blocks ?? 0) * 512, 0), plan.blocks)}${plan.end}`);
    if (sorted.length) print(sorted);
    if (!recursive) return;
    active.add(own);
    for (const entry of sorted) {
      if (entry.kind === 'd' && entry.name !== '.' && entry.name !== '..') await list({ name: beneath(folder.name, entry.name), path: entry.path }, true, false);
    }
    active.delete(own);
  };

  const operands = parsed.operands.length ? parsed.operands : ['.'];
  if (!parsed.operands.length && folded) {
    await list({ name: '.', path: pathOf(ctx, '.') }, false, true);
    return report.done();
  }
  const known = [];
  for (const name of operands) known.push(await examine(name, null, '-'));
  const sorted = arrange(known.filter(Boolean));
  const [folders, files] = [sorted.filter((entry) => folded && entry.kind === 'd'), sorted.filter((entry) => !folded || entry.kind !== 'd')];
  if (files.length) {
    print(files);
    first = false;
  }
  for (const folder of folders) await list(folder, files.length > 0 || operands.length > 1, true);
  return report.done();
};

export const lsCommand = listing([]);
export const dirCommand = listing(['-C', '-b']);
export const vdirCommand = listing(['-l', '-b']);
