import { parsePatch, reversePatch } from './vendor/file-tools/file-tools.js';
import { stdinBytes } from './shell-bytes.js';
import { binaryStringToUint8, uint8ToBinaryString } from './engine/utils/binary-encoding.js';
import { posix } from 'gm-lib';

const USAGE = 'usage: patch [-pN] [-R] [-i PATCHFILE] [-o OUTFILE] [-d DIR] [--dry-run] [-b] [-N] [-F N] [-s] [ORIGFILE [PATCHFILE]]\nonly unified diffs (diff -u, git diff) are read\n';
const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const GIT_HEADERS = [['new file mode ', 'newFile'], ['deleted file mode ', 'deletedFile'], ['new mode ', 'newMode'], ['old mode ', 'oldMode'], ['rename from ', 'renameFrom'], ['rename to ', 'renameTo'], ['copy from ', 'copyFrom'], ['copy to ', 'copyTo']];

const refusal = (message) => Object.assign(new Error(message), { patch: true });

const textOf = (binary) => new TextDecoder().decode(binaryStringToUint8(binary));

const ESCAPES = { n: '\n', t: '\t', '"': '"', '\\': '\\', r: '\r' };

const fileName = (raw) => {
  const trimmed = raw.replace(/\r$/, '').split('\t')[0].replace(/ +$/, '');
  if (!(trimmed.startsWith('"') && trimmed.endsWith('"'))) return textOf(trimmed);
  return textOf(trimmed.slice(1, -1).replace(/\\([0-7]{3}|.)/g, (whole, code) => (code.length === 3 ? String.fromCharCode(parseInt(code, 8)) : ESCAPES[code] ?? code)));
};

const readHunks = (lines, from) => {
  let at = from;
  const taken = [];
  while (HUNK.test(lines[at] ?? '')) {
    const [, , oldCount = '1', , newCount = '1'] = HUNK.exec(lines[at]);
    let oldLeft = Number(oldCount);
    let newLeft = Number(newCount);
    taken.push(lines[at++].replace(/\r$/, ''));
    while ((oldLeft > 0 || newLeft > 0) && at < lines.length) {
      const line = lines[at] === '' || lines[at] === '\r' ? ` ${lines[at]}` : lines[at];
      if (line[0] === ' ') oldLeft--, newLeft--;
      else if (line[0] === '-') oldLeft--;
      else if (line[0] === '+') newLeft--;
      else if (line[0] !== '\\') break;
      taken.push(line);
      at++;
    }
    if (oldLeft || newLeft) throw refusal(`malformed patch at line ${at + 1}`);
    while (lines[at]?.startsWith('\\')) taken.push(lines[at++]);
  }
  return { at, hunks: taken.length ? parsePatch(`--- a\n+++ b\n${taken.join('\n')}\n`)[0].hunks : [] };
};

export const readPatch = (text) => {
  const lines = text.split('\n');
  const sections = [];
  let meta = null;
  const flush = () => {
    if (meta && (meta.newFile || meta.deletedFile || meta.newMode || meta.renameTo || meta.copyTo || meta.binary)) sections.push({ ...meta, hunks: [] });
    meta = null;
  };
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at].replace(/\r$/, '');
    const header = meta && GIT_HEADERS.find(([prefix]) => line.startsWith(prefix));
    if (line.startsWith('diff --git ')) {
      flush();
      const names = /^diff --git ("(?:\\.|[^"])*"|\S+) ("(?:\\.|[^"])*"|.+)$/.exec(line);
      meta = { line: at + 1, ...(names && { oldName: fileName(names[1]), newName: fileName(names[2]) }) };
    } else if (header) meta[header[1]] = header[1].endsWith('Mode') || header[1].endsWith('File') ? parseInt(line.slice(header[0].length), 8) & 0o7777 : fileName(line.slice(header[0].length));
    else if (meta && (line === 'GIT binary patch' || /^Binary files .* differ$/.test(line))) meta.binary = true;
    else if (line.startsWith('--- ') && lines[at + 1]?.startsWith('+++ ')) {
      const read = readHunks(lines, at + 2);
      sections.push({ ...meta, line: at + 1, oldName: fileName(line.slice(4)), newName: fileName(lines[at + 1].slice(4)), hunks: read.hunks });
      meta = null;
      at = read.at - 1;
    } else if (line.startsWith('*** ') && lines[at + 1]?.startsWith('--- ')) throw refusal('context diffs are not supported; make the patch with diff -u');
  }
  flush();
  return sections;
};

const reversed = (section) => {
  const [{ hunks }] = reversePatch([{ oldFileName: 'a', newFileName: 'b', hunks: section.hunks }]);
  return { ...section, hunks, oldName: section.newName, newName: section.oldName, newFile: section.deletedFile, deletedFile: section.newFile, newMode: section.oldMode, oldMode: section.newMode, renameFrom: section.renameTo, renameTo: section.renameFrom };
};

const sidesOf = (hunk) => {
  const before = [];
  const after = [];
  let beforeOpen = false;
  let afterOpen = false;
  let last = ' ';
  for (const line of hunk.lines) {
    if (line[0] === '\\') {
      beforeOpen ||= last !== '+';
      afterOpen ||= last !== '-';
      continue;
    }
    last = line[0];
    if (last !== '+') before.push(line.slice(1));
    if (last !== '-') after.push(line.slice(1));
  }
  const changes = hunk.lines.filter((line) => line[0] !== '\\');
  const lead = changes.findIndex((line) => line[0] !== ' ');
  const trail = [...changes].reverse().findIndex((line) => line[0] !== ' ');
  return { before, after, beforeOpen, afterOpen, lead: Math.max(lead, 0), trail: Math.max(trail, 0) };
};

const matches = (lines, at, pattern) => pattern.every((line, offset) => lines[at + offset] === line);

const locate = (lines, floor, guess, pattern) => {
  const last = lines.length - pattern.length;
  if (last < floor) return -1;
  if (!pattern.length) return Math.min(Math.max(guess, floor), lines.length);
  const start = Math.min(Math.max(guess, floor), last);
  for (let distance = 0; start - distance >= floor || start + distance <= last; distance++) {
    if (start + distance <= last && matches(lines, start + distance, pattern)) return start + distance;
    if (distance && start - distance >= floor && matches(lines, start - distance, pattern)) return start - distance;
  }
  return -1;
};

const lineEndings = (sides, lines) => {
  const crlf = (list) => list.length > 0 && list.every((line) => line.endsWith('\r'));
  const held = crlf(lines);
  const given = crlf([...sides.before, ...sides.after]);
  if (held === given) return sides;
  const change = held ? (line) => (line.endsWith('\r') ? line : `${line}\r`) : (line) => line.replace(/\r$/, '');
  return { ...sides, before: sides.before.map(change), after: sides.after.map(change) };
};

export const applyHunks = (source, hunks, maxFuzz = 2) => {
  const lines = source.split('\n');
  let closed = source.endsWith('\n') || source === '';
  if (source.endsWith('\n') || source === '') lines.pop();
  const results = [];
  let floor = 0;
  let shift = 0;
  let drift = 0;
  for (const hunk of hunks) {
    const sides = lineEndings(sidesOf(hunk), lines);
    const guess = hunk.oldStart - 1 + shift + drift;
    let placed = null;
    for (let fuzz = 0; fuzz <= maxFuzz && !placed; fuzz++) {
      const cutStart = Math.min(fuzz, sides.lead);
      const cutEnd = Math.min(fuzz, sides.trail);
      if (fuzz && cutStart < fuzz && cutEnd < fuzz) break;
      const pattern = sides.before.slice(cutStart, sides.before.length - cutEnd);
      const at = locate(lines, floor, guess + cutStart, pattern);
      if (at !== -1) placed = { at, fuzz, cutStart, cutEnd, pattern };
    }
    if (!placed) {
      results.push({ hunk, failed: true, at: hunk.oldStart + shift });
      continue;
    }
    const { at, fuzz, cutStart, cutEnd, pattern } = placed;
    const added = sides.after.slice(cutStart, sides.after.length - cutEnd);
    const reachesEnd = at + pattern.length === lines.length;
    lines.splice(at, pattern.length, ...added);
    if (reachesEnd && !cutEnd) closed = !sides.afterOpen;
    const offset = at - cutStart - (hunk.oldStart - 1 + shift);
    results.push({ hunk, failed: false, at: at - cutStart + 1, fuzz, offset });
    drift = offset;
    shift += added.length - pattern.length;
    floor = at + added.length;
  }
  return { text: lines.length ? lines.join('\n') + (closed ? '\n' : '') : '', results };
};

const rejectText = (name, failed) => {
  const range = (start, count) => (count === 1 ? `${start}` : `${count ? start : start - 1},${count}`);
  return `--- ${name}\n+++ ${name}\n${failed.map(({ hunk }) => `@@ -${range(hunk.oldStart, hunk.oldLines)} +${range(hunk.newStart, hunk.newLines)} @@\n${hunk.lines.join('\n')}\n`).join('')}`;
};

const options = (args) => {
  const found = { fuzz: 2, strip: null, operands: [], directory: '.' };
  const valued = { p: 'strip', i: 'input', o: 'output', d: 'directory', F: 'fuzz', r: 'reject', strip: 'strip', input: 'input', output: 'output', directory: 'directory', fuzz: 'fuzz', 'reject-file': 'reject' };
  const flags = { R: 'reverse', N: 'forward', b: 'backup', s: 'quiet', f: 'force', t: 'force', reverse: 'reverse', forward: 'forward', backup: 'backup', silent: 'quiet', quiet: 'quiet', force: 'force', batch: 'force', 'dry-run': 'dry', help: 'help' };
  const ignored = new Set(['u', 'unified', 'E', 'remove-empty-files', 'no-backup-if-mismatch', 'verbose', 'posix', 'binary']);
  const queue = [...args];
  const set = (key, value) => {
    if (value === undefined) throw refusal(`option requires an argument -- '${key}'`);
    found[key] = key === 'strip' || key === 'fuzz' ? Number(value) : value;
  };
  while (queue.length) {
    const arg = queue.shift();
    if (arg === '--') found.operands.push(...queue.splice(0));
    else if (arg.startsWith('--')) {
      const [long, ...rest] = arg.slice(2).split('=');
      if (valued[long]) set(valued[long], rest.length ? rest.join('=') : queue.shift());
      else if (flags[long]) found[flags[long]] = true;
      else if (!ignored.has(long)) throw refusal(`unrecognized option '${arg}'`);
    } else if (arg.startsWith('-') && arg.length > 1) {
      for (let at = 1; at < arg.length; at++) {
        const letter = arg[at];
        if (valued[letter]) {
          set(valued[letter], arg.slice(at + 1) || queue.shift());
          break;
        }
        if (flags[letter]) found[flags[letter]] = true;
        else if (!ignored.has(letter)) throw refusal(`invalid option -- '${letter}'`);
      }
    } else found.operands.push(arg);
  }
  return found;
};

const DEV_NULL = '/dev/null';

const candidates = (name, strip) => {
  if (!name || name === DEV_NULL) return [];
  if (strip === null) return [...new Set([posix.basename(name), name])];
  const parts = name.split('/');
  return parts.length > strip ? [parts.slice(strip).join('/').replace(/^\/+/, '')] : [];
};

const unsafe = (name) => name.startsWith('/') || name.split('/').includes('..');

const plural = (count) => (count === 1 ? 'hunk' : 'hunks');

export const patchCommand = async (args, ctx) => {
  let opts;
  let out = '';
  let exitCode = 0;
  const done = (stderr = '', code = exitCode) => ({ stdout: out, stderr, exitCode: code });
  const say = (line) => {
    if (!opts.quiet) out += `${line}\n`;
  };
  const warn = (line) => {
    out += `${line}\n`;
    exitCode = 1;
  };
  try {
    opts = options(args);
    if (opts.help) return { stdout: USAGE, stderr: '', exitCode: 0 };
    const [original, patchFile] = opts.operands;
    const base = ctx.fs.resolvePath(ctx.cwd, opts.directory);
    if (!(await ctx.fs.stat(base).catch(() => null))?.isDirectory) throw refusal(`Can't change to directory ${opts.directory} : No such file or directory`);
    const at = (name) => ctx.fs.resolvePath(base, name);
    const read = async (path) => uint8ToBinaryString(new Uint8Array(await ctx.fs.readFileBuffer(path)));
    const write = async (path, text) => {
      await ctx.fs.mkdir(posix.dirname(path), { recursive: true });
      await ctx.fs.writeFile(path, binaryStringToUint8(text));
    };
    const input = opts.input ?? patchFile;
    let text;
    try {
      text = input && input !== '-' ? await read(at(input)) : uint8ToBinaryString(stdinBytes(ctx.stdin));
    } catch {
      throw refusal(`Can't open patch file ${input} : No such file or directory`);
    }
    const sections = readPatch(text);
    if (!sections.length) throw refusal('Only garbage was found in the patch input.');
    for (let section of sections) {
      if (opts.reverse) section = reversed(section);
      const creating = section.oldName === DEV_NULL || section.newFile !== undefined;
      const deleting = section.newName === DEV_NULL || section.deletedFile !== undefined;
      const moving = section.renameTo ?? section.copyTo;
      const names = [section.renameFrom ?? section.copyFrom, ...candidates(section.oldName, opts.strip), ...candidates(section.newName, opts.strip)].filter(Boolean);
      let target = original ?? null;
      if (target === null) {
        for (const name of names) {
          if (!unsafe(name) && (await ctx.fs.exists(at(name)))) {
            target = name;
            break;
          }
        }
        if (target === null && (creating || section.hunks.every((hunk) => !hunk.oldLines))) target = candidates(creating ? section.newName : section.oldName, opts.strip)[0] ?? null;
      }
      const count = section.hunks.length;
      if (target === null || (original === undefined && (unsafe(target) || (moving && unsafe(moving))))) {
        warn(target === null ? `can't find file to patch at input line ${section.line}\nPerhaps you used the wrong -p or --strip option?` : `Ignoring potentially dangerous file name ${target}`);
        warn(`No file to patch.  Skipping patch.${count ? `\n${count} out of ${count} ${plural(count)} ignored` : ''}`);
        continue;
      }
      const path = at(target);
      const present = await ctx.fs.exists(path);
      const source = present ? await read(path) : '';
      say(`${opts.dry ? 'checking' : 'patching'} file ${target}${moving ? ` (${section.renameTo ? 'renamed' : 'copied'} to ${moving})` : ''}`);
      if (section.binary) {
        warn(`File ${target}: git binary diffs are not supported.`);
        continue;
      }
      if (!present && !creating && section.hunks.some((hunk) => hunk.oldLines)) {
        warn(`No file to patch.  Skipping patch.\n${count} out of ${count} ${plural(count)} ignored`);
        continue;
      }
      let applied = applyHunks(source, section.hunks, opts.fuzz);
      const failed = () => applied.results.filter((result) => result.failed);
      const already = () => {
        if (!count || !present) return false;
        const back = applyHunks(source, reversed(section).hunks, 0).results;
        return back.every((result) => !result.failed) && (failed().length > 0 || (creating && source !== ''));
      };
      const rejectAs = opts.reject ?? `${opts.output ?? target}.rej`;
      if (already()) {
        if (opts.forward || !opts.force) {
          warn(`Reversed (or previously applied) patch detected!  Skipping patch.\n${count} out of ${count} ${plural(count)} ignored -- saving rejects to file ${rejectAs}`);
          if (!opts.dry) await write(at(rejectAs), rejectText(target, section.hunks.map((hunk) => ({ hunk }))));
          continue;
        }
      }
      if (creating && present && source !== '') {
        warn(`The next patch would create the file ${target}, which already exists!  Skipping patch.\n${count} out of ${count} ${plural(count)} ignored`);
        continue;
      }
      applied.results.forEach((result, index) => {
        if (result.failed) warn(`Hunk #${index + 1} FAILED at ${result.at}.`);
        else if (result.fuzz || result.offset) say(`Hunk #${index + 1} succeeded at ${result.at}${result.fuzz ? ` with fuzz ${result.fuzz}` : ''}${result.offset ? ` (offset ${result.offset} ${Math.abs(result.offset) === 1 ? 'line' : 'lines'})` : ''}.`);
      });
      if (failed().length) {
        warn(`${failed().length} out of ${count} ${plural(count)} FAILED -- saving rejects to file ${rejectAs}`);
        if (!opts.dry) await write(at(rejectAs), rejectText(target, failed()));
      }
      if (opts.dry || (failed().length === count && count)) continue;
      const destination = opts.output ? at(opts.output) : moving ? at(moving) : path;
      if (opts.backup && present) await write(`${path}.orig`, source);
      if (deleting && !opts.output) {
        if (applied.text !== '') {
          warn(`Not deleting file ${target} as content differs from patch`);
          await write(path, applied.text);
          continue;
        }
        if (present) await ctx.fs.rm(path, {});
        for (let up = posix.dirname(path); up !== base && up.startsWith(`${base}/`); up = posix.dirname(up)) {
          if ((await ctx.fs.readdir(up)).length) break;
          await ctx.fs.rm(up, { recursive: true });
        }
        continue;
      }
      if (count || creating || destination !== path) await write(destination, applied.text);
      if (section.renameTo && !opts.output && destination !== path) await ctx.fs.rm(path, {});
      const mode = section.newFile ?? section.newMode;
      if (mode) await ctx.fs.chmod(destination, mode);
    }
    return done();
  } catch (error) {
    if (!error.patch) throw error;
    return done(`patch: **** ${error.message}\n`, 2);
  }
};
