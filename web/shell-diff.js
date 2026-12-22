import { OUTPUTS, escapedName, expandTabs, fileHeader } from './diff-output.js';
import { lineChanges } from './diff-lines.js';
import { asStdin, stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { beneath, childrenOf, lastPart, look, millis, MISSING } from './shell-paths.js';
import { compileRegex, RegexError } from './shell-regex.js';
import { inputs, linesIn, reporter } from './shell-report.js';
import { isoTime } from './shell-stat.js';
import { clockOf } from './zoned-date.js';
import { patternTest } from './tar-names.js';

const HINT = "diff: Try 'diff --help' for more information.";
const CONTEXT = 3;
const WIDTH = 130;
const TAB = 8;
const PROBE = 4096;
const EPOCH = '1970-01-01 00:00:00.000000000 +0000';
const NO_COLOR = new Set(['never', 'auto']);
const COLORS = new Set(['always', ...NO_COLOR]);
const STYLES = { c: 'context', C: 'context', u: 'unified', U: 'unified', e: 'ed', f: 'forward', n: 'rcs', y: 'side', normal: 'normal', D: 'group', 'old-line': 'group', 'new-line': 'group', 'unchanged-line': 'group', 'line-format': 'group', 'old-group': 'group', 'new-group': 'group', 'unchanged-group': 'group', 'changed-group': 'group' };
const FRAGILE = new Set(['ed', 'forward']);

const DIFF = {
  short: '0123456789abBcC:dD:eEfF:hHiI:lL:nNpPqrsS:tTuU:vwW:x:X:yZ',
  long: { text: 'a', binary: 'binary', 'ignore-space-change': 'b', 'ignore-blank-lines': 'B', context: 'c::', minimal: 'd', ifdef: 'D:', ed: 'e', 'ignore-tab-expansion': 'E', 'forward-ed': 'f', 'show-function-line': 'F:', 'speed-large-files': 'H', 'ignore-case': 'i', 'ignore-matching-lines': 'I:', paginate: 'l', label: 'L:', rcs: 'n', 'new-file': 'N', 'show-c-function': 'p', 'unidirectional-new-file': 'P', brief: 'q', recursive: 'r', 'report-identical-files': 's', 'starting-file': 'S:', 'expand-tabs': 't', 'initial-tab': 'T', unified: 'u::', 'ignore-all-space': 'w', width: 'W:', exclude: 'x:', 'exclude-from': 'X:', 'side-by-side': 'y', 'ignore-trailing-space': 'Z', 'left-column': 'left-column', 'suppress-common-lines': 'suppress-common-lines', 'strip-trailing-cr': 'strip-trailing-cr', 'suppress-blank-empty': 'suppress-blank-empty', tabsize: 'tabsize:', 'horizon-lines': 'horizon-lines:', normal: 'normal', color: 'color::', palette: 'palette:', 'from-file': 'from-file:', 'to-file': 'to-file:', 'no-dereference': 'no-dereference', 'ignore-file-name-case': 'ignore-file-name-case', 'no-ignore-file-name-case': 'no-ignore-file-name-case', 'old-line-format': 'old-line:', 'new-line-format': 'new-line:', 'unchanged-line-format': 'unchanged-line:', 'line-format': 'line-format:', 'old-group-format': 'old-group:', 'new-group-format': 'new-group:', 'unchanged-group-format': 'unchanged-group:', 'changed-group-format': 'changed-group:' },
  status: 2,
  hint: HINT,
  usage: 'diff [OPTION]... FILES',
};

class Refusal extends Error {}
const refuse = (message, hinted = true) => {
  throw new Refusal(`diff: ${message}\n${hinted ? `${HINT}\n` : ''}`);
};

const whole = (text, kind, least = 0) => {
  if (!/^\d+$/.test(text) || Number(text) < least) refuse(`invalid ${kind} ${gnuQuote(text)}`);
  return Number(text);
};

const regexOf = (patterns) => {
  if (!patterns.length) return null;
  try {
    return compileRegex({ patterns, syntax: 'basic' });
  } catch (error) {
    if (error instanceof RegexError) refuse(`${patterns[0]}: ${error.message}`, false);
    throw error;
  }
};

const groupSettings = ({ flags, has, get }) => {
  const name = get('D');
  const pick = (key, usual) => (has(key) ? textBytes(get(key)) : usual);
  const every = flags.filter(([flag]) => flag === 'line-format').at(-1)?.[1];
  const line = (key) => pick(key, every === undefined ? '%l\n' : textBytes(every));
  const defined = name === undefined ? {} : { old: `#ifndef ${name}\n%<#endif /* ! ${name} */\n`, new: `#ifdef ${name}\n%>#endif /* ${name} */\n`, unchanged: '%=', changed: `#ifndef ${name}\n%<#else /* ${name} */\n%>#endif /* ${name} */\n` };
  const changed = pick('changed-group', defined.changed);
  const old = pick('old-group', defined.old ?? changed ?? '%<');
  const fresh = pick('new-group', defined.new ?? changed ?? '%>');
  return {
    lineFormats: { old: line('old-line'), new: line('new-line'), unchanged: line('unchanged-line') },
    groupFormats: { old, new: fresh, unchanged: pick('unchanged-group', '%='), changed: changed ?? old + fresh },
  };
};

const settingsOf = (parsed) => {
  const { flags, has, get } = parsed;
  let style = null;
  let context = null;
  let digits = '';
  for (const [flag, value] of flags) {
    if (/^\d$/.test(flag)) digits += flag;
    const chosen = STYLES[flag];
    if (!chosen) continue;
    if (style !== null && style !== chosen) refuse('conflicting output style options');
    style = chosen;
    if ('cCuU'.includes(flag) && value !== null) context = Math.max(context ?? 0, whole(value, 'context length'));
  }
  if (style === null) style = has('p') || has('F') ? (has('p') ? 'context' : 'normal') : 'normal';
  if (has('color') && get('color') !== null && !COLORS.has(get('color'))) refuse(`invalid color ${gnuQuote(get('color'))}`);
  const patterns = flags.filter(([flag]) => flag === 'F').map(([, value]) => value);
  const shown = regexOf(patterns);
  const cLine = has('p') ? /^[A-Za-z$_]/ : null;
  const usesContext = style === 'context' || style === 'unified';
  return {
    style,
    context: usesContext ? context ?? (digits ? Number(digits) : CONTEXT) : 0,
    horizon: has('horizon-lines') ? whole(get('horizon-lines'), 'horizon length') : 0,
    width: has('W') ? whole(get('W'), 'width', 1) : WIDTH,
    tabSize: has('tabsize') ? whole(get('tabsize'), 'tabsize', 1) : TAB,
    expand: has('t'),
    initialTab: has('T'),
    trimBlank: has('suppress-blank-empty'),
    leftColumn: has('left-column'),
    suppressCommon: has('suppress-common-lines'),
    minimal: has('d'),
    color: has('color') && !NO_COLOR.has(get('color') ?? 'auto'),
    functionLine: shown || cLine ? (line) => Boolean(shown?.test(line)) || Boolean(cLine?.test(line)) : null,
    ignoredLines: regexOf(flags.filter(([flag]) => flag === 'I').map(([, value]) => value)),
    ...groupSettings(parsed),
  };
};

const keysOf = (parsed, tabSize) => {
  const { has } = parsed;
  const steps = [];
  if (has('w')) steps.push((line) => line.replace(/[\t-\r ]+/g, ''));
  else if (has('b')) steps.push((line) => line.replace(/[\t-\r ]+$/, '').replace(/[\t-\r ]+/g, ' '));
  else {
    if (has('Z')) steps.push((line) => line.replace(/[\t-\r ]+$/, ''));
    if (has('E')) steps.push((line) => expandTabs(line, tabSize));
  }
  if (has('i')) steps.push((line) => line.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()));
  const loose = has('w') || has('b') || has('Z');
  return { plain: steps.length === 0, loose, key: (line) => steps.reduce((text, step) => step(text), line) };
};

const kindOf = (info) => (info.isSymbolicLink ? 'symbolic link' : info.isDirectory ? 'directory' : info.isFile ? (info.size === 0 ? 'regular empty file' : 'regular file') : info.isCharacterDevice ? 'character special file' : 'fifo');

export const diffCommand = async (args, ctx) => {
  const parsed = parseOptions('diff', args, DIFF);
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, operands, has, get } = parsed;
  const report = reporter('diff', ctx);
  const read = inputs(ctx);
  try {
    const how = settingsOf(parsed);
    const comparing = keysOf(parsed, how.tabSize);
    const patterns = flags.filter(([flag]) => flag === 'x').map(([, value]) => value);
    for (const [, file] of flags.filter(([flag]) => flag === 'X')) {
      const { text, error } = await read(file);
      if (error) refuse(`${file}: ${error}`, false);
      patterns.push(...linesIn(text));
    }
    const tests = patterns.map((pattern) => patternTest({ pattern, anchored: true, wildcards: true, matchSlash: true, exact: true }));
    const labels = flags.filter(([flag]) => flag === 'L').map(([, value]) => textBytes(value));
    if (labels.length > 2) refuse('too many file label options');
    const fragile = FRAGILE.has(how.style);
    const exempt = has('B') || how.ignoredLines;
    const blank = (line) => has('B') && (comparing.loose ? /^[\t-\r ]*$/.test(line) : line === '');
    const trivial = (line) => blank(line) || Boolean(how.ignoredLines?.test(line));
    const command = parsed.given.map(quotef).join(' ');

    const linesOf = (text) => {
      const body = has('strip-trailing-cr') ? text.replaceAll('\r\n', '\n') : text;
      const complete = body === '' || body.endsWith('\n');
      const lines = body.split('\n');
      if (complete) lines.pop();
      return { lines, complete };
    };

    const compareText = (one, two, nested) => {
      const text = !has('a') && [one, two].some((side) => side.text.slice(0, PROBE).includes('\0'));
      if (one.text === two.text && (text || !['side', 'group'].includes(how.style))) {
        if (has('s')) report.out(textBytes(`Files ${one.name} and ${two.name} are identical\n`));
        return 0;
      }
      if (text) {
        report.out(textBytes(`${has('q') ? 'Files' : 'Binary files'} ${one.name} and ${two.name} differ\n`));
        return 1;
      }
      const [left, right] = [one, two].map((side, at) => ({ ...linesOf(side.text), name: side.name, label: labels[at] }));
      const numbers = new Map();
      const keyed = [left, right].map(({ lines, complete }) => lines.map((line, at) => {
        const text = `${comparing.key(line)}${at === lines.length - 1 && !complete && !comparing.loose ? '\n' : ''}`;
        if (!numbers.has(text)) numbers.set(text, numbers.size);
        return numbers.get(text);
      }));
      let changes = lineChanges(keyed[0], keyed[1], { minimal: how.minimal, horizon: Math.max(how.context, how.horizon) });
      if (exempt) {
        for (const change of changes) {
          const touched = [...left.lines.slice(change.left, change.left + change.deleted), ...right.lines.slice(change.right, change.right + change.inserted)];
          change.ignored = touched.every(trivial);
        }
        if (changes.every((change) => change.ignored)) changes = [];
        else if (how.context === 0) changes = changes.filter((change) => !change.ignored);
      }
      if (!changes.length && has('s')) report.out(textBytes(`Files ${one.name} and ${two.name} are identical\n`));
      if (has('q')) {
        if (changes.length) report.out(textBytes(`Files ${one.name} and ${two.name} differ\n`));
        return changes.length ? 1 : 0;
      }
      const silent = how.style === 'side' ? how.suppressCommon : how.style === 'group' ? how.groupFormats.unchanged === '' : true;
      if (!changes.length && silent) return 0;
      if (nested) report.out(`diff${command ? ` ${textBytes(command)}` : ''} ${escapedName(one.name)} ${escapedName(two.name)}\n`);
      if (how.style === 'unified' || how.style === 'context') {
        const [first, second] = how.style === 'unified' ? ['---', '+++'] : ['***', '---'];
        report.out(fileHeader(first, left, one.stamp, how.color) + fileHeader(second, right, two.stamp, how.color));
      }
      report.out(OUTPUTS[how.style](changes, left, right, how));
      if (fragile) for (const side of [left, right]) if (!side.complete) {
        report.error(`${side.name}: No newline at end of file\n`, 2);
      }
      return changes.length ? 1 : 0;
    };

    const statOf = (name) => (name === '-' ? { path: '-', info: { isFile: true, size: 0, mtime: new Date() } } : look(ctx, name, { follow: !has('no-dereference') }));
    const emptied = (missing, first) => has('N') || (has('P') && first && missing);

    const compareEntries = async (names, nested) => {
      const sides = await Promise.all(names.map(async (name) => (name === null ? { info: null } : statOf(name))));
      const infos = sides.map((side) => side.info ?? null);
      return comparePair(names, sides, infos, nested);
    };

    const compareFolders = async (names, infos) => {
      const listed = await Promise.all(names.map((name, at) => (infos[at] ? childrenOf(ctx, sidePath(name)) : [])));
      const wanted = [...new Set(listed.flat())].filter((name) => !tests.some((test) => test.test(name)) && (!has('S') || name >= get('S'))).sort((one, two) => (one < two ? -1 : one > two ? 1 : 0));
      let status = 0;
      for (const entry of wanted) {
        if (ctx.signal?.aborted) return 2;
        const held = listed.map((list) => list.includes(entry));
        if (!held.every(Boolean) && !emptied(!held[0], !held[0])) {
          report.out(textBytes(`Only in ${names[held[0] ? 0 : 1]}: ${entry}\n`));
          status = Math.max(status, 1);
          continue;
        }
        const inner = names.map((name) => beneath(name, entry));
        const infosOf = await Promise.all(inner.map((name, at) => (held[at] ? statOf(name) : { info: null })));
        status = Math.max(status, await comparePair(inner, infosOf, infosOf.map((one) => one.info), { parents: names, entry }));
      }
      return status;
    };
    const sidePath = (name) => ctx.fs.resolvePath(ctx.cwd, name);

    const comparePair = async (names, sides, infos, nested) => {
      const missing = infos.map((info) => info === null);
      if (missing[0] || missing[1]) {
        const allowed = !(missing[0] && missing[1]) && emptied(missing[0], missing[0]) && (nested || sides.every((side) => side.info || side.reason === MISSING));
        if (!allowed) {
          sides.forEach((side, at) => {
            if (!side.info) report.error(`${names[at]}: ${side.reason ?? MISSING}`, 2);
          });
          return 2;
        }
      }
      const folders = infos.map((info) => Boolean(info?.isDirectory));
      if (folders[0] || folders[1]) {
        if (folders[0] === folders[1] || missing[0] || missing[1]) {
          if (!nested || (has('r') && folders.some(Boolean))) return compareFolders(names, infos);
          if (missing[0] || missing[1]) {
            report.out(textBytes(`Only in ${nested.parents[missing[0] ? 1 : 0]}: ${nested.entry}\n`));
            return 1;
          }
          report.out(textBytes(`Common subdirectories: ${names[0]} and ${names[1]}\n`));
          return 0;
        }
        report.out(textBytes(`File ${names[0]} is a ${kindOf(infos[0])} while file ${names[1]} is a ${kindOf(infos[1])}\n`));
        return 1;
      }
      if (infos.some((info) => info?.isSymbolicLink)) {
        const targets = await Promise.all(names.map((name, at) => (infos[at]?.isSymbolicLink ? ctx.fs.readlink(sidePath(name)) : null)));
        if (targets[0] === targets[1]) return 0;
        report.out(textBytes(targets.includes(null) ? `File ${names[0]} is a ${kindOf(infos[0])} while file ${names[1]} is a ${kindOf(infos[1])}\n` : `Symbolic links ${names[0]} and ${names[1]} differ\n`));
        return 1;
      }
      const files = [];
      for (const [at, name] of names.entries()) {
        const { text, error } = missing[at] ? { text: '' } : await read(name);
        if (error) {
          report.error(`${name}: ${error}`, 2);
          return 2;
        }
        files.push({ name, text, stamp: missing[at] ? EPOCH : isoTime(millis(infos[at]), clockOf(ctx.env)) });
      }
      return compareText(files[0], files[1], nested);
    };

    const compareNamed = async (one, two) => {
      if (one === '-' && two === '-') return comparing.plain && !['side', 'group'].includes(how.style) ? 0 : compareText(...[one, two].map((name) => ({ name, text: asStdin(stdinBytes(ctx.stdin ?? '')), stamp: isoTime(Date.now()) })), false);
      const infos = await Promise.all([one, two].map(statOf));
      const folders = infos.map((side) => Boolean(side.info?.isDirectory));
      if (infos[0].info && infos[1].info && folders[0] !== folders[1]) {
        if (one === '-' || two === '-') refuse("cannot compare '-' to a directory", false);
        return compareEntries(folders[0] ? [beneath(one, lastPart(two)), two] : [one, beneath(two, lastPart(one))], null);
      }
      return compareEntries([one, two], null);
    };

    let pairs;
    if (has('from-file')) {
      if (has('to-file')) refuse('--from-file and --to-file both specified', false);
      pairs = operands.map((name) => [get('from-file'), name]);
    } else if (has('to-file')) pairs = operands.map((name) => [name, get('to-file')]);
    else {
      if (operands.length < 2) refuse(`missing operand after ${gnuQuote(args.at(-1) ?? 'diff')}`);
      if (operands.length > 2) refuse(`extra operand ${gnuQuote(operands[2])}`);
      pairs = [operands];
    }
    let status = 0;
    for (const [one, two] of pairs) status = Math.max(status, await compareNamed(one, two));
    if (status) report.fail(status);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return failed(error.message, 2);
  }
  return report.done(operands.includes('-') ? {} : { internalStdinConsumed: 0 });
};
