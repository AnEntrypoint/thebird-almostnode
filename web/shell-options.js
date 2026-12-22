const expected = (spec) => {
  const short = new Map();
  for (const [, letter, colons] of (spec.short ?? '').matchAll(/([^:])(:{0,2})/g)) short.set(letter, colons.length);
  const long = new Map(Object.entries(spec.long ?? {}).map(([name, target]) => {
    const [, key, colons] = /^(.*?)(:{0,2})$/.exec(target);
    return [name, { key: key || name, takes: colons.length }];
  }));
  if (!long.has('help')) long.set('help', { key: 'help', takes: 0 });
  return { short, long };
};

export const parseOptions = (name, args, spec) => {
  const { short, long } = expected(spec);
  const status = spec.status ?? 1;
  const flags = [];
  const operands = [];
  const given = [];
  const hint = spec.hint ?? `Try '${name} --help' for more information.`;
  const refuse = (message) => ({ failure: { stdout: '', stderr: `${name}: ${message}\n${hint}\n`, exitCode: status } });
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      operands.push(...args.slice(at + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const [typed, inline] = arg.slice(2).split(/=(.*)/s);
      const matches = [...long.keys()].filter((one) => one.startsWith(typed));
      const same = new Set(matches.map((one) => long.get(one).key)).size === 1;
      const chosen = matches.includes(typed) ? typed : same ? matches[0] : null;
      if (chosen === null) return refuse(matches.length ? `option '${arg}' is ambiguous; possibilities: ${matches.map((one) => `'--${one}'`).join(' ')}` : `unrecognized option '${arg}'`);
      const { key, takes } = long.get(chosen);
      if (takes === 0 && inline !== undefined) return refuse(`option '--${chosen}' doesn't allow an argument`);
      if (takes === 1 && inline === undefined && at + 1 >= args.length) return refuse(`option '--${chosen}' requires an argument`);
      if (key === 'help') return { help: { stdout: `Usage: ${spec.usage ?? `${name} [OPTION]... [FILE]...`}\n`, stderr: '', exitCode: 0 } };
      const from = at;
      flags.push([key, takes === 1 ? inline ?? args[++at] : inline ?? null]);
      given.push(...args.slice(from, at + 1));
      continue;
    }
    if (arg.startsWith('-') && arg.length > 1 && !(spec.numbers && /^-\d/.test(arg))) {
      const from = at;
      for (let index = 1; index < arg.length; index++) {
        const letter = arg[index];
        if (!short.has(letter)) return refuse(`invalid option -- '${letter}'`);
        const takes = short.get(letter);
        if (takes === 0) {
          flags.push([letter, null]);
          continue;
        }
        const rest = arg.slice(index + 1);
        if (takes === 1 && !rest && at + 1 >= args.length) return refuse(`option requires an argument -- '${letter}'`);
        flags.push([letter, takes === 1 ? rest || args[++at] : rest || null]);
        break;
      }
      given.push(...args.slice(from, at + 1));
      continue;
    }
    operands.push(arg);
    if (spec.stop) {
      operands.push(...args.slice(at + 1));
      break;
    }
  }
  const last = new Map(flags);
  return { flags, operands, given, has: (key) => last.has(key), get: (key) => last.get(key) };
};

export const failed = (stderr, exitCode = 1) => ({ stdout: '', stderr, exitCode });

const MULTIPLES = { b: 512, K: 1024, k: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4, P: 1024 ** 5, E: 1024 ** 6 };

export const sizeOf = (text) => {
  const match = /^(\d+)([bkKMGTPE]?)(iB|B)?$/.exec(text);
  if (!match || (match[3] && !match[2])) return null;
  const [, digits, unit, kind] = match;
  if (!unit) return Number(digits);
  const power = 'KMGTPE'.indexOf(unit.toUpperCase()) + 1;
  return Number(digits) * (kind === 'B' ? 1000 ** power : MULTIPLES[unit]);
};

const UNIT_MS = { '': 1000, s: 1000, m: 60000, h: 3600000, d: 86400000 };
const DURATION = /^\s*\+?(?:(0x[0-9a-f]+)|((?=\.?\d)\d*(?:\.\d*)?(?:e[-+]?\d+)?)|(inf(?:inity)?))([smhd]?)$/i;

export const durationMs = (text) => {
  const match = DURATION.exec(text);
  if (!match || (match[4] && match[4] !== match[4].toLowerCase())) return null;
  const [, hex, decimal, , unit] = match;
  return (hex || decimal ? Number(hex ?? decimal) : Infinity) * UNIT_MS[unit];
};
