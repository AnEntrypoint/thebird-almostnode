import { posix } from 'gm-lib';
import { FindError, parseExpression } from './find-expression.js';
import { stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote } from './shell-errors.js';
import { baseName, renderFormat, typeOf } from './shell-find.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { launch } from './shell-run.js';
import { PATH_COMMAND } from './shell-scripts.js';
import { describe, modeText, USER } from './shell-stat.js';
import { derived } from './shell-stdin.js';
import { lsStamp } from './shell-times.js';
import { clockOf, zoneOf } from './zoned-date.js';
import { MISSING, look } from './shell-paths.js';

const LIMIT = 131072;
const VERSION = `find (GNU findutils) 4.9.0
Copyright (C) 2022 Free Software Foundation, Inc.
License GPLv3+: GNU GPL version 3 or later <https://gnu.org/licenses/gpl.html>.
This is free software: you are free to change and redistribute it.
There is NO WARRANTY, to the extent permitted by law.
`;
const HELP = `Usage: find [-H] [-L] [-P] [-Olevel] [-D debugopts] [path...] [expression]
`;
const REASONS = { EACCES: 'Permission denied', ELOOP: 'Too many levels of symbolic links', ENOTDIR: 'Not a directory' };

const leading = (args) => {
  const options = { follow: 'P', depth: false, explicitDepth: false, max: Infinity, min: 0, now: Date.now() };
  let at = 0;
  for (; at < args.length; at++) {
    const arg = args[at];
    if (/^-[HLP]$/.test(arg)) options.follow = arg[1];
    else if (arg === '-D') at++;
    else if (arg === '--') {
      at++;
      break;
    } else if (!/^-O\d*$/.test(arg)) break;
  }
  const starts = [];
  while (at < args.length && !(args[at].startsWith('-') && args[at].length > 1) && args[at] !== '(' && args[at] !== '!') starts.push(args[at++]);
  return { options, starts: starts.length ? starts : ['.'], at };
};

const listed = (text) => text.replace(/[\\ "\x00-\x1f\x7f]/g, (char) => ({ '\n': '\\n', '\t': '\\t', '\r': '\\r', ' ': '\\ ', '"': '\\"', '\\': '\\\\' }[char] ?? `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`));

class Entry {
  #ctx;
  #info;
  #details;
  #names;
  #follow;

  constructor(ctx, given) {
    this.#ctx = ctx;
    this.#follow = given.follow;
    this.#info = given.info;
    Object.assign(this, { path: given.path, full: given.full, depth: given.depth, start: given.start, relative: given.relative, type: given.type, base: baseName(given.path), pruned: false });
  }

  async info() {
    this.#info ??= await (this.#follow ? this.#ctx.fs.stat(this.full) : this.#ctx.fs.lstat(this.full)).catch(() => ({ mode: 0, size: 0 }));
    return this.#info;
  }

  async followed() {
    return this.type === 'l' ? this.#ctx.fs.stat(this.full).catch(() => ({ mode: 0 })) : this.info();
  }

  async otherType() {
    if (this.#follow) return typeOf(await this.#ctx.fs.lstat(this.full).catch(() => null));
    return this.type === 'l' ? typeOf(await this.#ctx.fs.stat(this.full).catch(() => this.info())) : this.type;
  }

  async details() {
    this.#details ??= (await describe(this.#ctx, this.full, this.path, this.#follow)) ?? { info: { mode: 0 }, size: 0, links: 0, blocks: 0, ino: 0, device: [0, 0], times: { x: 0, y: 0, z: 0 }, target: null };
    return this.#details;
  }

  async names() {
    this.#names ??= await this.#ctx.fs.readdir(this.full);
    return this.#names;
  }
}

const children = async (ctx, entry) => {
  const names = await entry.names();
  if (typeof ctx.fs.readdirWithFileTypes !== 'function') return Promise.all(names.map(async (name) => [name, typeOf(await ctx.fs.lstat(posix.join(entry.full, name)).catch(() => null))]));
  const types = new Map((await ctx.fs.readdirWithFileTypes(entry.full)).map((one) => [one.name, one.isSymbolicLink ? 'l' : one.isDirectory ? 'd' : one.isFile ? 'f' : null]));
  return Promise.all(names.map(async (name) => [name, types.get(name) ?? typeOf(await ctx.fs.lstat(posix.join(entry.full, name)).catch(() => null))]));
};

export const findCommand = async (args, ctx) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const files = new Map();
  let stdout = '';
  let stderr = '';
  let status = 0;
  let offset = 0;
  let touched = false;
  const tell = (text) => {
    if (merged) stdout += textBytes(text);
    else stderr += text;
  };
  const refuse = (text) => {
    tell(`find: ${text}\n`);
    status = 1;
  };
  const finish = () => ({ stdout, stderr, exitCode: status, internalStdinConsumed: touched ? offset : 0, ...(/[^\x00-\x7f]/.test(stdout) ? { stdoutKind: 'bytes' } : {}) });
  if (args.some((arg) => arg === '-help' || arg === '--help')) return { stdout: HELP, stderr: '', exitCode: 0, internalStdinConsumed: 0 };
  if (args.some((arg) => arg === '-version' || arg === '--version')) return { stdout: VERSION, stderr: '', exitCode: 0, internalStdinConsumed: 0 };
  const { options, starts, at } = leading(args);
  const resolve = (name) => ctx.fs.resolvePath(ctx.cwd, name);
  const openFile = async (name) => {
    if (name === '/dev/stdout') return (text) => {
      stdout += textBytes(text);
      return true;
    };
    if (name === '/dev/stderr') return (text) => {
      tell(text);
      return true;
    };
    const path = resolve(name);
    if (!files.has(path)) {
      try {
        await ctx.fs.writeFile(path, '');
      } catch (error) {
        throw new FindError(`${gnuQuote(name)}: ${/EISDIR/.test(error?.message ?? '') ? 'Is a directory' : 'No such file or directory'}`);
      }
      files.set(path, '');
    }
    return (text) => {
      files.set(path, files.get(path) + textBytes(text));
      return true;
    };
  };
  const statOf = async (name) => (await describe(ctx, resolve(name), name, options.follow !== 'P')) ?? Promise.reject(new FindError(`${gnuQuote(name)}: No such file or directory`));
  const timeOf = (text, seconds) => {
    const found = seconds(text, { zone: zoneOf(ctx.env), nowMs: Date.now() });
    return found === null || Number.isNaN(found) ? null : found * 1000;
  };

  const launched = async (words, entry, cwd, input) => {
    const child = derived(ctx, { cwd, stdin: input });
    const result = await launch('find', words, child, { form: (word, reason) => `find: ${gnuQuote(word)}: ${reason}\n` });
    stdout += result.stdoutKind === 'bytes' ? result.stdout : textBytes(result.stdout ?? '');
    stderr += result.stderr ?? '';
    if (input !== '') offset += Math.min(result.internalStdinConsumed ?? input.length, input.length);
    return result.exitCode;
  };
  const given = () => {
    touched = true;
    return (ctx.stdin ?? '').slice(offset);
  };
  const flush = async (command) => {
    const { pending, words } = command;
    if (!pending.length) return;
    command.pending = [];
    command.size = 0;
    const { cwd } = pending[0];
    if ((await launched(words.flatMap((word) => (word === '{}' ? pending.map(({ name }) => name) : [word])), null, cwd, given())) !== 0) status = 1;
  };
  const run = {
    quit: false,
    print: (text) => {
      stdout += textBytes(text);
      return true;
    },
    render: async (pieces, entry) => {
      const problems = [];
      const text = await renderFormat(ctx, pieces, { ...entry, path: entry.path, relative: entry.relative, depth: entry.depth, start: entry.start, followed: options.follow === 'L' }, problems);
      for (const problem of problems) refuse(problem);
      return text;
    },
    listing: async (entry) => {
      const one = await entry.details();
      return `${String(one.ino).padStart(9)} ${String(one.blocks / 2).padStart(6)} ${modeText(one.info)} ${String(one.links).padStart(3)} ${USER.name.padEnd(8)} ${USER.name.padEnd(8)} ${String(one.size).padStart(8)} ${lsStamp(one.times.y, 'locale', undefined, clockOf(ctx.env))} ${listed(entry.path)}${one.target === null ? '' : ` -> ${listed(one.target)}`}\n`;
    },
    remove: async (entry) => {
      if (entry.path === '.' || entry.path === './') return true;
      const no = (reason) => {
        refuse(`cannot delete ${gnuQuote(entry.path)}: ${reason}`);
        return false;
      };
      if (entry.type === 'd' && (await ctx.fs.readdir(entry.full).catch(() => [])).length) return no('Directory not empty');
      try {
        await ctx.fs.rm(entry.full, { recursive: entry.type === 'd' });
        return true;
      } catch (error) {
        return no(/EACCES|EPERM/.test(error?.message ?? '') ? 'Permission denied' : 'No such file or directory');
      }
    },
    command: async (command, entry) => {
      const { words, batch, here, asks } = command;
      const name = here ? (entry.path === '/' ? '/' : `./${entry.base.replace(/\/+$/, '')}`) : entry.path;
      const cwd = here ? (entry.depth === 0 && /^\.\/?$/.test(entry.path) ? ctx.cwd : posix.dirname(entry.full)) : ctx.cwd;
      if (batch) {
        const size = textBytes(name).length + 1;
        if (command.pending.length && ((command.size ?? 0) + size > LIMIT || command.pending[0].cwd !== cwd)) await flush(command);
        command.pending.push({ name, cwd });
        command.size = (command.size ?? 0) + size;
        return true;
      }
      if (asks) {
        tell(`< ${words.find((word) => word !== PATH_COMMAND)} ... ${entry.path} > ? `);
        const rest = given();
        const end = rest.indexOf('\n');
        const answer = end === -1 ? rest : rest.slice(0, end);
        offset += end === -1 ? rest.length : end + 1;
        if (!/^\s*[yY]/.test(answer)) return false;
      }
      return (await launched(words.map((word) => word.replaceAll('{}', () => name)), entry, cwd, asks ? '' : given())) === 0;
    },
  };

  let parsed;
  try {
    parsed = await parseExpression(args, at, { statOf, timeOf, openFile, options, warn: (warnings) => warnings.forEach(tell) });
  } catch (error) {
    if (!(error instanceof FindError)) throw error;
    refuse(error.message.replace(/^find: /, '').replace(/\n$/, ''));
    return finish();
  }
  const { test, execs } = parsed;

  const visit = async (entry, loops) => {
    ctx.signal?.throwIfAborted?.();
    const reached = entry.depth >= options.min;
    if (reached && !options.depth) {
      await test(entry, run);
      if (run.quit) return;
    }
    if (entry.type === 'd' && entry.depth < options.max && !(entry.pruned && !options.depth)) {
      let found = [];
      try {
        found = await children(ctx, entry);
      } catch (error) {
        const code = Object.keys(REASONS).find((one) => (error?.message ?? '').includes(one));
        refuse(`${gnuQuote(entry.path)}: ${code ? REASONS[code] : 'No such file or directory'}`);
      }
      for (const [name, listedType] of found) {
        const path = `${entry.path}${entry.path.endsWith('/') ? '' : '/'}${name}`;
        const full = posix.join(entry.full, name);
        let type = listedType;
        let follow = false;
        let inner = loops;
        if (type === 'l' && options.follow === 'L') {
          const target = await ctx.fs.stat(full).catch(() => null);
          if (target) {
            follow = true;
            type = typeOf(target);
          }
          if (type === 'd') {
            const real = await ctx.fs.realpath(full);
            const same = loops.find((one) => one.real === real || (one.real === '/' && real === '/')) ?? null;
            if (same) {
              refuse(`File system loop detected; ${gnuQuote(path)} is part of the same file system loop as ${gnuQuote(same.path)}.`);
              continue;
            }
          }
        }
        if (type === 'd' && options.follow === 'L') inner = [...loops, { real: await ctx.fs.realpath(full), path }];
        await visit(new Entry(ctx, { path, full, depth: entry.depth + 1, start: entry.start, relative: entry.relative ? `${entry.relative}/${name}` : name, type, follow }), inner);
        if (run.quit) return;
      }
    }
    if (reached && options.depth) await test(entry, run);
  };

  for (const start of starts) {
    if (run.quit) break;
    const full = resolve(start);
    const link = (await look(ctx, start, { follow: false })).info;
    const wants = options.follow !== 'P' || (/[^/]\/+$/.test(start) && link?.isSymbolicLink);
    const target = link && wants && link.isSymbolicLink ? await ctx.fs.stat(full).catch(() => null) : null;
    const info = target ?? link;
    if (!info) {
      refuse(`${gnuQuote(start)}: ${(await look(ctx, start, { follow: wants })).reason ?? MISSING}`);
      continue;
    }
    const loops = options.follow === 'L' && info.isDirectory ? [{ real: await ctx.fs.realpath(full), path: start }] : [];
    await visit(new Entry(ctx, { path: start, full, depth: 0, start, relative: '', type: typeOf(info), info, follow: Boolean(target) }), loops);
  }
  for (const command of execs) await flush(command);
  for (const [path, text] of files) await ctx.fs.writeFile(path, stdinBytes(text));
  return finish();
};
