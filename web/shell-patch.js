const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const MAX_FUZZ = 2;
const USAGE = "patch: **** Only garbage was found in the patch input.\n";

const done = (stdout, stderr, exitCode) => ({ stdout, stderr, exitCode });

const headerName = (line) => {
  const text = line.slice(4).split('\t')[0].replace(/\s+$/, '');
  if (!text.startsWith('"')) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(1, -1);
  }
};

const readHunk = (lines, at) => {
  const match = HUNK.exec(lines[at]);
  const hunk = { oldStart: Number(match[1]), oldCount: match[2] === undefined ? 1 : Number(match[2]), newStart: Number(match[3]), newCount: match[4] === undefined ? 1 : Number(match[4]), lines: [], raw: [lines[at]] };
  let olds = hunk.oldCount;
  let news = hunk.newCount;
  let index = at + 1;
  while (index < lines.length && (olds > 0 || news > 0 || lines[index]?.startsWith('\\'))) {
    const line = lines[index];
    if (line.startsWith('\\')) {
      if (hunk.lines.length > 0) hunk.lines.at(-1).eol = false;
    } else {
      const kind = line === '' ? ' ' : line[0];
      if (kind !== ' ' && kind !== '-' && kind !== '+') break;
      hunk.lines.push({ kind, text: line.slice(1), eol: true });
      if (kind !== '+') olds--;
      if (kind !== '-') news--;
    }
    hunk.raw.push(line);
    index++;
  }
  return { hunk, next: index, complete: olds <= 0 && news <= 0 };
};

export const parsePatch = (text) => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const files = [];
  let preamble = 0;
  for (let at = 0; at < lines.length; at++) {
    if (!(lines[at].startsWith('--- ') && lines[at + 1]?.startsWith('+++ ') && HUNK.test(lines[at + 2] ?? ''))) continue;
    const file = { oldName: headerName(lines[at]), newName: headerName(lines[at + 1]), leading: lines.slice(preamble, at + 2), header: [lines[at], lines[at + 1]], inputLine: at + 3, hunks: [] };
    let index = at + 2;
    while (HUNK.test(lines[index] ?? '')) {
      const { hunk, next } = readHunk(lines, index);
      file.hunks.push(hunk);
      index = next;
    }
    files.push(file);
    preamble = index;
    at = index - 1;
  }
  return files;
};

const stripped = (name, strip) => {
  if (strip === null) return name.slice(name.lastIndexOf('/') + 1) || null;
  let rest = name;
  for (let count = 0; count < strip; count++) {
    const slash = rest.indexOf('/');
    if (slash < 0) return null;
    rest = rest.slice(slash + 1).replace(/^\/+/, '');
  }
  return rest || null;
};

const rank = (name) => [name.split('/').length, name.slice(name.lastIndexOf('/') + 1).length, name.length];

const better = (left, right) => {
  const [a, b] = [rank(left), rank(right)];
  for (let at = 0; at < a.length; at++) if (a[at] !== b[at]) return a[at] < b[at];
  return false;
};

const splitText = (content) => {
  if (content === '') return { lines: [], eol: true };
  const eol = content.endsWith('\n');
  const lines = (eol ? content.slice(0, -1) : content).split('\n');
  return { lines, eol };
};

const sides = (hunk, reverse) => {
  const from = reverse ? '+' : '-';
  const to = reverse ? '-' : '+';
  const old = hunk.lines.filter((line) => line.kind !== to);
  const fresh = hunk.lines.filter((line) => line.kind !== from);
  const [oldStart, oldCount, newStart] = reverse ? [hunk.newStart, hunk.newCount, hunk.oldStart] : [hunk.oldStart, hunk.oldCount, hunk.newStart];
  let lead = 0;
  while (lead < hunk.lines.length && hunk.lines[lead].kind === ' ') lead++;
  let trail = 0;
  while (trail < hunk.lines.length - lead && hunk.lines[hunk.lines.length - 1 - trail].kind === ' ') trail++;
  return { old, fresh, oldStart, oldCount, newStart, lead, trail };
};

const locate = (file, side, base, fuzz) => {
  const context = Math.max(side.lead, side.trail);
  const prefixFuzz = fuzz + side.lead - context;
  const suffixFuzz = fuzz + side.trail - context;
  const lead = Math.min(Math.max(prefixFuzz, 0), side.lead);
  const trail = Math.min(Math.max(suffixFuzz, 0), side.trail);
  const pattern = side.old.slice(lead, side.old.length - trail);
  const fits = (at) => at >= 0 && at + pattern.length <= file.lines.length && (prefixFuzz >= 0 || at === 0) && (suffixFuzz >= 0 || at + pattern.length === file.lines.length) && pattern.every((line, index) => file.lines[at + index] === line.text);
  const expect = base + lead;
  if (fits(expect)) return { at: expect, lead, trail };
  for (let offset = 1; offset <= file.lines.length; offset++) {
    if (fits(expect + offset)) return { at: expect + offset, lead, trail };
    if (fits(expect - offset)) return { at: expect - offset, lead, trail };
  }
  return null;
};

const applyAt = (file, side, found) => {
  const replacement = side.fresh.slice(found.lead, side.fresh.length - found.trail);
  const tail = found.at + side.old.length - found.lead - found.trail;
  const atEnd = tail >= file.lines.length;
  file.lines.splice(found.at, side.old.length - found.lead - found.trail, ...replacement.map((line) => line.text));
  if (atEnd && found.trail === 0 && side.fresh.length > 0) file.eol = side.fresh.at(-1).eol;
  return replacement.length - (side.old.length - found.lead - found.trail);
};

const lineCount = (count) => `${count} line${Math.abs(count) === 1 ? '' : 's'}`;

const parseArgs = (args) => {
  const options = { strip: null, reverse: false, forward: false, dryRun: false, silent: false, backup: false, input: null, output: null, directory: null, operands: [] };
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    const value = () => args[++at];
    if (arg === '--') {
      options.operands.push(...args.slice(at + 1));
      break;
    }
    if (/^-p\d+$/.test(arg)) options.strip = Number(arg.slice(2));
    else if (arg === '-p' || arg === '--strip') options.strip = Number(value());
    else if (arg.startsWith('--strip=')) options.strip = Number(arg.slice(8));
    else if (arg === '-R' || arg === '--reverse') options.reverse = true;
    else if (arg === '-N' || arg === '--forward') options.forward = true;
    else if (arg === '--dry-run' || arg === '-C' || arg === '--check') options.dryRun = true;
    else if (arg === '-s' || arg === '--silent' || arg === '--quiet') options.silent = true;
    else if (arg === '-b' || arg === '--backup') options.backup = true;
    else if (arg === '-i') options.input = value();
    else if (arg.startsWith('--input=')) options.input = arg.slice(8);
    else if (arg.startsWith('-i') && arg.length > 2) options.input = arg.slice(2);
    else if (arg === '-o') options.output = value();
    else if (arg.startsWith('--output=')) options.output = arg.slice(9);
    else if (arg === '-d' || arg === '--directory') options.directory = value();
    else if (arg.startsWith('--directory=')) options.directory = arg.slice(12);
    else if (['-u', '--unified', '-t', '--batch', '-f', '--force', '-E', '--remove-empty-files', '-l', '--ignore-whitespace', '--posix', '--verbose', '-V', '-z'].includes(arg) || /^-F\d*$/.test(arg) || arg.startsWith('--fuzz=') || arg.startsWith('--suffix=') || arg.startsWith('--backup-if-mismatch') || arg === '--no-backup-if-mismatch') continue;
    else if (arg.startsWith('-') && arg !== '-') return { error: `patch: unrecognized option '${arg}'\npatch: Try 'patch --help' for more information.\n` };
    else options.operands.push(arg);
  }
  return options;
};

export const patchCommand = async (args, ctx) => {
  const options = parseArgs(args);
  if (options.error) return done('', options.error, 2);
  const fs = ctx.fs;
  const cwd = options.directory === null ? ctx.cwd : fs.resolvePath(ctx.cwd, options.directory);
  const [named, patchFile] = options.operands;
  const source = options.input ?? patchFile ?? null;
  let text;
  if (source !== null && source !== '-') {
    const path = fs.resolvePath(ctx.cwd, source);
    if (!(await fs.exists(path))) return done('', `patch: **** Can't open patch file ${source} : No such file or directory\n`, 2);
    text = await fs.readFile(path);
  } else text = ctx.stdin ?? '';
  const files = parsePatch(text);
  if (files.length === 0) return done('', text.trim() === '' ? '' : USAGE, text.trim() === '' ? 0 : 2);
  let stdout = '';
  let exitCode = 0;
  const say = (line) => {
    if (!options.silent) stdout += line;
  };
  for (const entry of files) {
    const emptyOld = entry.oldName === '/dev/null' || entry.hunks.every((hunk) => hunk.oldStart === 0 && hunk.oldCount === 0);
    const emptyNew = entry.newName === '/dev/null' || entry.hunks.every((hunk) => hunk.newStart === 0 && hunk.newCount === 0);
    const creates = options.reverse ? emptyNew : emptyOld;
    const removes = options.reverse ? emptyOld : emptyNew;
    let name = named ?? null;
    if (name === null) {
      const candidates = [entry.oldName, entry.newName].filter((candidate) => candidate !== '/dev/null').map((candidate) => stripped(candidate, options.strip)).filter(Boolean);
      for (const candidate of candidates) if ((await fs.exists(fs.resolvePath(cwd, candidate))) && (name === null || better(candidate, name))) name = candidate;
      const preferred = options.reverse ? entry.oldName : entry.newName;
      if (name === null && creates) name = (preferred !== '/dev/null' && stripped(preferred, options.strip)) || (candidates[0] ?? null);
    }
    const hunks = entry.hunks.length;
    const plural = `${hunks} hunk${hunks === 1 ? '' : 's'}`;
    if (name === null) {
      stdout += `can't find file to patch at input line ${entry.inputLine}\n${options.strip === null ? 'Perhaps you should have used the -p or --strip option?' : 'Perhaps you used the wrong -p or --strip option?'}\nThe text leading up to this was:\n--------------------------\n${entry.leading.map((line) => `|${line}\n`).join('')}--------------------------\nFile to patch: \nSkip this patch? [y] \nSkipping patch.\n${hunks} out of ${plural} ignored\n`;
      exitCode = Math.max(exitCode, 1);
      continue;
    }
    const path = fs.resolvePath(cwd, name);
    const exists = await fs.exists(path);
    const original = exists ? await fs.readFile(path) : '';
    if (creates && exists && original !== '') {
      say(`The next patch${options.reverse ? ', when reversed,' : ''} would create the file ${name},\nwhich already exists!  ${options.forward ? '' : `Assume -R? [n] \nApply anyway? [n] \n`}Skipping patch.\n${hunks} out of ${plural} ignored\n`);
      exitCode = Math.max(exitCode, 1);
      continue;
    }
    say(`${options.dryRun ? 'checking' : 'patching'} file ${name}\n`);
    const rejectTo = options.dryRun ? '' : ` -- saving rejects to file ${name}.rej`;
    const rejects = (failed) => `${entry.header.map((line) => { const tab = line.indexOf('\t'); const named = headerName(line); return `${line.slice(0, 4)}${stripped(named, options.strip ?? 0) ?? named}${tab < 0 ? '' : line.slice(tab)}`; }).join('\n')}\n${failed.flatMap((hunk) => hunk.raw).join('\n')}\n`;
    const skipAll = async (message) => {
      say(message);
      say(`${hunks} out of ${plural} ignored${rejectTo}\n`);
      if (!options.dryRun) await fs.writeFile(`${path}.rej`, rejects(entry.hunks));
      exitCode = Math.max(exitCode, 1);
    };
    const file = splitText(original);
    const failed = [];
    const reverse = options.reverse;
    let delta = 0;
    let lastOffset = 0;
    let mismatch = false;
    let skipped = false;
    for (let index = 0; index < entry.hunks.length; index++) {
      const hunk = entry.hunks[index];
      const side = sides(hunk, reverse);
      const base = (side.oldCount === 0 ? side.oldStart : side.oldStart - 1) + delta;
      let found = null;
      let fuzz = 0;
      for (; fuzz <= MAX_FUZZ && found === null; fuzz++) {
        found = locate(file, side, base + lastOffset, fuzz);
        if (found === null && fuzz === 0 && index === 0 && side.old.length > 0) {
          const flipped = sides(hunk, !reverse);
          const backwards = locate(file, flipped, (flipped.oldCount === 0 ? flipped.oldStart : flipped.oldStart - 1) + delta, 0);
          if (backwards !== null) {
            const detected = options.reverse ? 'Unreversed patch detected!' : 'Reversed (or previously applied) patch detected!';
            await skipAll(options.forward ? `${detected}  Skipping patch.\n` : `${detected}  ${options.reverse ? 'Ignore' : 'Assume'} -R? [n] \nApply anyway? [n] \nSkipping patch.\n`);
            skipped = true;
            break;
          }
        }
      }
      if (skipped) break;
      if (found === null) {
        stdout += `Hunk #${index + 1} FAILED at ${side.oldStart + lastOffset}.\n`;
        failed.push(hunk);
        mismatch = true;
        continue;
      }
      fuzz--;
      const offset = found.at - found.lead - base;
      lastOffset = offset;
      if (offset !== 0 || fuzz > 0) {
        mismatch = true;
        say(`Hunk #${index + 1} succeeded at ${side.newStart + offset}${fuzz > 0 ? ` with fuzz ${fuzz}` : ''}${offset !== 0 ? ` (offset ${lineCount(offset)})` : ''}.\n`);
      }
      delta += applyAt(file, side, found);
    }
    if (skipped) continue;
    if (failed.length > 0) {
      stdout += `${failed.length} out of ${plural} FAILED${rejectTo}\n`;
      exitCode = Math.max(exitCode, 1);
    }
    if (options.dryRun) continue;
    if ((options.backup || mismatch) && exists) await fs.writeFile(`${path}.orig`, original);
    if (failed.length > 0) await fs.writeFile(`${path}.rej`, rejects(failed));
    const result = file.lines.length === 0 ? '' : `${file.lines.join('\n')}${file.eol ? '\n' : ''}`;
    const target = options.output === null ? path : fs.resolvePath(ctx.cwd, options.output);
    if (removes && result === '' && options.output === null) {
      if (exists) await fs.rm(path, { force: true });
      continue;
    }
    const slash = target.lastIndexOf('/');
    if (slash > 0) await fs.mkdir(target.slice(0, slash), { recursive: true });
    await fs.writeFile(target, result);
  }
  return done(stdout, '', exitCode);
};
