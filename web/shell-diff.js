const SHORT_VALUES = new Set(['U', 'C', 'x', 'X', 'S', 'I', 'F', 'L', 'W']);

const parseDiffArgs = (args) => {
  const parsed = { recursive: false, newFile: false, brief: false, same: false, passed: [], shown: [], operands: [] };
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      parsed.operands.push(...args.slice(at + 1));
      break;
    }
    if (arg === '-' || !arg.startsWith('-')) {
      parsed.operands.push(arg);
      continue;
    }
    parsed.shown.push(arg);
    if (arg.startsWith('--')) {
      if (arg === '--recursive') parsed.recursive = true;
      else if (arg === '--new-file') parsed.newFile = true;
      else {
        if (arg === '--brief') parsed.brief = true;
        if (arg === '--report-identical-files') parsed.same = true;
        parsed.passed.push(arg);
      }
      continue;
    }
    let kept = '';
    for (let index = 1; index < arg.length; index++) {
      const letter = arg[index];
      if (letter === 'r') parsed.recursive = true;
      else if (letter === 'N') parsed.newFile = true;
      else {
        if (letter === 'q') parsed.brief = true;
        if (letter === 's') parsed.same = true;
        kept += letter;
        if (SHORT_VALUES.has(letter)) {
          kept += arg.slice(index + 1);
          break;
        }
      }
    }
    if (kept) parsed.passed.push(`-${kept}`);
  }
  return parsed;
};

const kindOf = async (ctx, name) => {
  const info = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, name)).catch(() => null);
  if (!info) return null;
  return info.isDirectory ? 'directory' : 'file';
};

const joined = (dir, name) => (dir.endsWith('/') ? `${dir}${name}` : `${dir}/${name}`);

const relabel = (text, from, to) => text.split('\n').map((line, index) => {
  if (index < 2 && (line === `--- ${from}` || line.startsWith(`--- ${from}\t`))) return `--- ${to}${line.slice(4 + from.length)}`;
  if (index < 2 && (line === `+++ ${from}` || line.startsWith(`+++ ${from}\t`))) return `+++ ${to}${line.slice(4 + from.length)}`;
  if (index < 2 && (line === `*** ${from}` || line.startsWith(`*** ${from}\t`))) return `*** ${to}${line.slice(4 + from.length)}`;
  return line;
}).join('\n');

const normalized = (args) => {
  const labels = [];
  const kept = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      kept.push(...args.slice(at));
      break;
    }
    if (arg === '--color' || arg.startsWith('--color=')) continue;
    if (arg === '--label') labels.push(args[++at]);
    else if (arg.startsWith('--label=')) labels.push(arg.slice(8));
    else if (/^--unified=\d+$/.test(arg)) kept.push('-U', arg.slice(10));
    else if (/^--context=\d+$/.test(arg)) kept.push('-C', arg.slice(10));
    else kept.push(arg);
  }
  return { args: kept, labels };
};

const labelled = (outcome, labels) => {
  if (labels.length === 0 || !outcome.stdout) return outcome;
  const lines = outcome.stdout.split('\n');
  for (let index = 0; index < Math.min(2, lines.length); index++) {
    const marker = lines[index].slice(0, 4);
    const label = labels[index] ?? labels[0];
    if ((marker === '--- ' || marker === '+++ ' || marker === '*** ') && label !== undefined) lines[index] = `${marker}${label}`;
  }
  return { ...outcome, stdout: lines.join('\n') };
};

export const diffFront = (name, execute) => {
  if (name !== 'diff') return execute;
  const run = async (args, ctx) => {
    const parsed = parseDiffArgs(args);
    if (parsed.operands.length !== 2) return execute(args, ctx);
    const [left, right] = parsed.operands;
    const kinds = [left === '-' ? 'file' : await kindOf(ctx, left), right === '-' ? 'file' : await kindOf(ctx, right)];
    const needed = parsed.recursive || parsed.newFile || kinds.includes('directory');
    if (!needed) return execute(args, ctx);
    let stdout = '';
    let stderr = '';
    let exitCode = 0;
    const absorb = (outcome) => {
      stdout += outcome.stdout ?? '';
      stderr += outcome.stderr ?? '';
      exitCode = Math.max(exitCode, outcome.exitCode ?? 0);
    };
    const header = (a, b) => (parsed.brief ? '' : `diff ${parsed.shown.join(' ')}${parsed.shown.length ? ' ' : ''}${a} ${b}\n`);
    const compareFiles = async (a, b, aKind, bKind, nested) => {
      if ((aKind === null || bKind === null) && !parsed.newFile) {
        absorb(await execute([...parsed.passed, a, b], ctx));
        return;
      }
      if (aKind === null || bKind === null) {
        const missing = aKind === null ? a : b;
        const empty = '-';
        const outcome = await execute([...parsed.passed, aKind === null ? empty : a, bKind === null ? empty : b], { ...ctx, stdin: '' });
        const text = relabel(outcome.stdout ?? '', empty, missing).replace(/^Files - and /, `Files ${a} and `).replace(/ and - (differ|are identical)\n$/, ` and ${b} $1\n`);
        if (outcome.exitCode === 1 && nested) stdout += header(a, b);
        absorb({ ...outcome, stdout: text });
        return;
      }
      const outcome = await execute([...parsed.passed, a, b], ctx);
      if (outcome.exitCode === 1 && nested && !parsed.brief) stdout += header(a, b);
      absorb(outcome);
    };
    const compareDirs = async (a, b, aExists, bExists) => {
      const list = async (dir, exists) => (exists ? await ctx.fs.readdir(ctx.fs.resolvePath(ctx.cwd, dir)) : []);
      const names = [...new Set([...(await list(a, aExists)), ...(await list(b, bExists))])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
      for (const entry of names) {
        const pathA = joined(a, entry);
        const pathB = joined(b, entry);
        const kindA = aExists ? await kindOf(ctx, pathA) : null;
        const kindB = bExists ? await kindOf(ctx, pathB) : null;
        if (kindA === null || kindB === null) {
          const present = kindA ?? kindB;
          if (!parsed.newFile) {
            stdout += `Only in ${kindA === null ? b : a}: ${entry}\n`;
            exitCode = Math.max(exitCode, 1);
          } else if (present === 'directory') {
            if (parsed.recursive) await compareDirs(pathA, pathB, kindA !== null, kindB !== null);
            else stdout += `Only in ${kindA === null ? b : a}: ${entry}\n`;
          } else await compareFiles(pathA, pathB, kindA, kindB, true);
          continue;
        }
        if (kindA === 'directory' && kindB === 'directory') {
          if (parsed.recursive) await compareDirs(pathA, pathB, true, true);
          else stdout += `Common subdirectories: ${pathA} and ${pathB}\n`;
          continue;
        }
        if (kindA !== kindB) {
          stdout += `File ${pathA} is a ${kindA === 'directory' ? 'directory' : 'regular file'} while file ${pathB} is a ${kindB === 'directory' ? 'directory' : 'regular file'}\n`;
          exitCode = Math.max(exitCode, 1);
          continue;
        }
        await compareFiles(pathA, pathB, kindA, kindB, true);
      }
    };
    const [kindA, kindB] = kinds;
    if (kindA === 'directory' && kindB === 'directory') await compareDirs(left, right, true, true);
    else if (kindA === 'directory' && kindB === 'file') await compareFiles(joined(left, right.slice(right.lastIndexOf('/') + 1)), right, await kindOf(ctx, joined(left, right.slice(right.lastIndexOf('/') + 1))), 'file', false);
    else if (kindA === 'file' && kindB === 'directory') await compareFiles(left, joined(right, left.slice(left.lastIndexOf('/') + 1)), 'file', await kindOf(ctx, joined(right, left.slice(left.lastIndexOf('/') + 1))), false);
    else if (kindA === null && kindB === null) return execute([...parsed.passed, left, right], ctx);
    else if (parsed.newFile) await compareFiles(left, right, kindA, kindB, false);
    else return execute([...parsed.passed, left, right], ctx);
    return { stdout, stderr, exitCode };
  };
  return async (args, ctx) => {
    const { args: kept, labels } = normalized(args);
    return labelled(await run(kept, ctx), labels);
  };
};
