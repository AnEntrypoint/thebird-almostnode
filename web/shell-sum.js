import { blake2b, md5, sha1, sha224, sha256, sha384, sha512 } from './vendor/engine-deps/deps.js';
import { fileBytes, stdinBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { failed, parseOptions } from './shell-options.js';

const ALGORITHMS = {
  md5sum: { tag: 'MD5', hash: md5, size: 128 },
  sha1sum: { tag: 'SHA1', hash: sha1, size: 160 },
  sha224sum: { tag: 'SHA224', hash: sha224, size: 224 },
  sha256sum: { tag: 'SHA256', hash: sha256, size: 256 },
  sha384sum: { tag: 'SHA384', hash: sha384, size: 384 },
  sha512sum: { tag: 'SHA512', hash: sha512, size: 512 },
  b2sum: { tag: 'BLAKE2b', hash: blake2b, size: 512 },
};

export const CHECKSUM_COMMANDS = Object.keys(ALGORITHMS);

const LONG = ['binary', 'check', 'tag', 'text', 'zero', 'ignore-missing', 'quiet', 'status', 'strict', 'warn', 'help', 'version', 'length'];

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const escapedName = (name) => name.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '\\r');

const unescapedName = (name) => name.replace(/\\(.)/g, (whole, char) => (char === 'n' ? '\n' : char === 'r' ? '\r' : char === '\\' ? '\\' : whole));

const parse = (name, args) => {
  const options = { check: false, tag: false, binary: false, zero: false, ignoreMissing: false, quiet: false, status: false, strict: false, warn: false, length: null, files: [] };
  const usage = `Try '${name} --help' for more information.\n`;
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      options.files.push(...args.slice(at + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const [flag, inline] = arg.slice(2).split(/=(.*)/s);
      const matches = LONG.filter((one) => one.startsWith(flag) && (one !== 'length' || name === 'b2sum'));
      const exact = matches.includes(flag) ? flag : matches.length === 1 ? matches[0] : null;
      if (exact === null) return { error: matches.length > 1 ? `${name}: option '${arg}' is ambiguous\n${usage}` : `${name}: unrecognized option '${arg}'\n${usage}` };
      if (exact === 'length') {
        const value = inline ?? args[++at];
        if (value === undefined) return { error: `${name}: option '--length' requires an argument\n${usage}` };
        options.length = value;
      } else if (exact === 'help') return { help: true };
      else if (exact === 'version') return { version: true };
      else if (exact === 'ignore-missing') options.ignoreMissing = true;
      else if (exact === 'binary') options.binary = true;
      else if (exact === 'text') options.binary = false;
      else options[exact] = true;
      continue;
    }
    if (arg.length > 1 && arg.startsWith('-')) {
      for (let letter = 1; letter < arg.length; letter++) {
        const flag = arg[letter];
        if (flag === 'c') options.check = true;
        else if (flag === 'b') options.binary = true;
        else if (flag === 't') options.binary = false;
        else if (flag === 'z') options.zero = true;
        else if (flag === 'w') options.warn = true;
        else if (flag === 'l' && name === 'b2sum') {
          const value = arg.slice(letter + 1) || args[++at];
          if (value === undefined) return { error: `${name}: option requires an argument -- 'l'\n${usage}` };
          options.length = value;
          break;
        } else return { error: `${name}: invalid option -- '${flag}'\n${usage}` };
      }
      continue;
    }
    options.files.push(arg);
  }
  if (options.files.length === 0) options.files.push('-');
  return options;
};

const digester = (name, options) => {
  const algorithm = ALGORITHMS[name];
  if (options.length === null || name !== 'b2sum') return { ...algorithm, label: algorithm.tag, digest: (bytes) => hex(algorithm.hash(bytes)) };
  const bits = Number(options.length);
  if (!/^\d+$/.test(options.length) || bits > 512) return { error: `${name}: invalid length: '${options.length}'\n${name}: maximum digest length for 'BLAKE2b' is 512 bits\n` };
  if (bits % 8 !== 0) return { error: `${name}: invalid length: '${options.length}'\n${name}: length is not a multiple of 8\n` };
  const size = bits === 0 ? 512 : bits;
  return { ...algorithm, size, label: size === 512 ? 'BLAKE2b' : `BLAKE2b-${size}`, digest: (bytes) => hex(algorithm.hash(bytes, { dkLen: size / 8 })) };
};

const readInput = async (ctx, file) => (file === '-' ? { bytes: stdinBytes(ctx.stdin) } : fileBytes(file, ctx));

const checkLine = (line, algorithm) => {
  const hexSize = algorithm.size / 4;
  const tagged = /^\\?([A-Za-z0-9-]+) ?\((.*)\) = ([0-9a-fA-F]+)$/s.exec(line);
  if (tagged) {
    const escaped = line.startsWith('\\');
    if (tagged[1] !== algorithm.label || tagged[3].length !== hexSize) return null;
    return { digest: tagged[3].toLowerCase(), name: escaped ? unescapedName(tagged[2]) : tagged[2], escaped };
  }
  const plain = /^(\\?)([0-9a-fA-F]+) [ *](.+)$/s.exec(line);
  if (!plain || plain[2].length !== hexSize) return null;
  const escaped = plain[1] === '\\';
  return { digest: plain[2].toLowerCase(), name: escaped ? unescapedName(plain[3]) : plain[3], escaped };
};

const plural = (count, one, many) => (count === 1 ? one : many);

const crcOf = (bytes) => {
  let value = 0;
  const feed = (byte) => {
    value ^= byte << 24;
    for (let bit = 0; bit < 8; bit++) value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  };
  bytes.forEach(feed);
  for (let left = bytes.length; left > 0; left = Math.floor(left / 256)) feed(left & 255);
  return ~value >>> 0;
};

const bsdOf = (bytes) => bytes.reduce((sum, byte) => (((sum >> 1) | ((sum & 1) << 15)) + byte) & 0xffff, 0);

const sysvOf = (bytes) => {
  const total = bytes.reduce((sum, byte) => (sum + byte) >>> 0, 0);
  const folded = (total & 0xffff) + (total >>> 16);
  return (folded & 0xffff) + (folded >>> 16);
};

export const cksumCommand = async (args, ctx) => {
  const parsed = parseOptions('cksum', args, { short: 'a:cl:wz', long: { algorithm: 'a:', check: 'c', length: 'l:', tag: 'tag', untagged: 'untagged', warn: 'w', zero: 'z', 'ignore-missing': 'ignore-missing', quiet: 'quiet', status: 'status', strict: 'strict' } });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const algorithm = parsed.get('a') ?? 'crc';
  const files = parsed.operands.length ? parsed.operands : ['-'];
  if (!['crc', 'bsd', 'sysv'].includes(algorithm)) {
    const name = algorithm === 'blake2b' ? 'b2sum' : `${algorithm}sum`;
    if (!Object.hasOwn(ALGORITHMS, name)) return failed(`cksum: invalid argument ${gnuQuote(algorithm)} for '--algorithm'\nValid arguments are:\n${['bsd', 'sysv', 'crc', 'md5', 'sha1', 'sha224', 'sha256', 'sha384', 'sha512', 'blake2b'].map((one) => `  - '${one}'\n`).join('')}Try 'cksum --help' for more information.\n`);
    const kept = ['z', 'w'].filter((one) => parsed.has(one)).map((one) => `-${one}`);
    const long = ['ignore-missing', 'quiet', 'status', 'strict'].filter((one) => parsed.has(one)).map((one) => `--${one}`);
    const run = await checksumCommand(name)([...kept, ...long, ...(parsed.has('c') ? ['-c'] : parsed.has('untagged') ? [] : ['--tag']), ...(parsed.has('l') ? ['-l', parsed.get('l')] : []), '--', ...files], ctx);
    return { ...run, stdout: run.stdout.replaceAll(`${name}: `, 'cksum: '), stderr: run.stderr.replaceAll(`${name}: `, 'cksum: ') };
  }
  return summed('cksum', files, ctx, (bytes, file) => (algorithm === 'crc' ? `${crcOf(bytes)} ${bytes.length}` : algorithm === 'bsd' ? `${String(bsdOf(bytes)).padStart(5, '0')} ${String(Math.ceil(bytes.length / 1024)).padStart(5)}` : `${sysvOf(bytes)} ${Math.ceil(bytes.length / 512)}`) + (parsed.operands.length ? ` ${file}` : ''));
};

export const sumCommand = async (args, ctx) => {
  const parsed = parseOptions('sum', args, { short: 'rs', long: { sysv: 's' } });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const sysv = parsed.flags.at(-1)?.[0] === 's';
  const files = parsed.operands.length ? parsed.operands : ['-'];
  return summed('sum', files, ctx, (bytes, file) => (sysv ? `${sysvOf(bytes)} ${Math.ceil(bytes.length / 512)}` : `${String(bsdOf(bytes)).padStart(5, '0')} ${String(Math.ceil(bytes.length / 1024)).padStart(5)}`) + (parsed.operands.length ? ` ${file}` : ''));
};

const summed = async (name, files, ctx, show) => {
  const result = { stdout: '', stderr: '', exitCode: 0 };
  for (const file of files) {
    const read = await readInput(ctx, file);
    if (read.error) {
      result.stderr += `${name}: ${quotef(file)}: ${read.error}\n`;
      result.exitCode = 1;
    } else result.stdout += `${show(read.bytes, file)}\n`;
  }
  return result;
};

export const checksumCommand = (name) => async (args, ctx) => {
  const options = parse(name, args);
  if (options.help) return { stdout: `Usage: ${name} [OPTION]... [FILE]...\nPrint or check ${ALGORITHMS[name].tag} checksums.\n`, stderr: '', exitCode: 0 };
  if (options.version) return { stdout: `${name} (GNU coreutils) 9.4\n`, stderr: '', exitCode: 0 };
  if (options.error) return { stdout: '', stderr: options.error, exitCode: 1 };
  const algorithm = digester(name, options);
  if (algorithm.error) return { stdout: '', stderr: algorithm.error, exitCode: 1 };
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const result = { stdout: '', stderr: '', exitCode: 0 };
  const out = (text) => {
    result.stdout += text;
  };
  const err = (text) => {
    if (merged) result.stdout += text;
    else result.stderr += text;
  };
  const usage = `Try '${name} --help' for more information.\n`;
  if (options.check && options.tag) return { stdout: '', stderr: `${name}: the --tag option is meaningless when verifying checksums\n${usage}`, exitCode: 1 };
  if (!options.check && (options.ignoreMissing || options.quiet || options.status || options.strict || options.warn)) {
    const which = options.ignoreMissing ? 'ignore-missing' : options.quiet ? 'quiet' : options.status ? 'status' : options.strict ? 'strict' : 'warn';
    return { stdout: '', stderr: `${name}: the --${which} option is meaningful only when verifying checksums\n${usage}`, exitCode: 1 };
  }
  if (!options.check) {
    for (const file of options.files) {
      const read = await readInput(ctx, file);
      if (read.error) {
        err(`${name}: ${quotef(file)}: ${read.error}\n`);
        result.exitCode = 1;
        continue;
      }
      const digest = algorithm.digest(read.bytes);
      const special = !options.zero && /[\\\n\r]/.test(file);
      const shown = special ? escapedName(file) : file;
      const ending = options.zero ? '\0' : '\n';
      if (options.tag) out(`${special ? '\\' : ''}${algorithm.label} (${shown}) = ${digest}${ending}`);
      else out(`${special ? '\\' : ''}${digest} ${options.binary ? '*' : ' '}${shown}${ending}`);
    }
    return result;
  }
  for (const list of options.files) {
    const shownList = list === '-' ? 'standard input' : list;
    const source = await readInput(ctx, list);
    if (source.error) {
      err(`${name}: ${quotef(list)}: ${source.error}\n`);
      result.exitCode = 1;
      continue;
    }
    const text = new TextDecoder().decode(source.bytes);
    const lines = text.split(options.zero ? '\0' : '\n');
    if (lines.at(-1) === '') lines.pop();
    let formatted = 0;
    let improper = 0;
    let mismatched = 0;
    let unreadable = 0;
    let verified = 0;
    for (const [index, raw] of lines.entries()) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      const entry = checkLine(line, algorithm);
      if (!entry) {
        improper++;
        if (options.warn) err(`${name}: ${quotef(shownList)}: ${index + 1}: improperly formatted ${algorithm.label} checksum line\n`);
        continue;
      }
      formatted++;
      const read = await readInput(ctx, entry.name);
      const shown = `${entry.escaped ? '\\' : ''}${entry.escaped ? escapedName(entry.name) : entry.name}`;
      if (read.error) {
        if (options.ignoreMissing && read.error === 'No such file or directory') continue;
        err(`${name}: ${quotef(entry.name)}: ${read.error}\n`);
        if (!options.status) out(`${shown}: FAILED open or read\n`);
        unreadable++;
        continue;
      }
      verified++;
      const matched = algorithm.digest(read.bytes) === entry.digest;
      if (!matched) mismatched++;
      if (!options.status && (!matched || !options.quiet)) out(`${shown}: ${matched ? 'OK' : 'FAILED'}\n`);
    }
    if (formatted === 0) {
      err(`${name}: ${quotef(shownList)}: no properly formatted checksum lines found\n`);
      result.exitCode = 1;
      continue;
    }
    if (!options.status) {
      if (improper) err(`${name}: WARNING: ${improper} ${plural(improper, 'line is', 'lines are')} improperly formatted\n`);
      if (unreadable) err(`${name}: WARNING: ${unreadable} listed ${plural(unreadable, 'file', 'files')} could not be read\n`);
      if (mismatched) err(`${name}: WARNING: ${mismatched} computed ${plural(mismatched, 'checksum', 'checksums')} did NOT match\n`);
    }
    if (options.ignoreMissing && verified === 0) {
      err(`${name}: ${quotef(shownList)}: no file was verified\n`);
      result.exitCode = 1;
    }
    if (mismatched || unreadable || (options.strict && improper)) result.exitCode = 1;
  }
  return result;
};
