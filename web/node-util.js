const COLORS = {
  reset: [0, 0], bold: [1, 22], dim: [2, 22], italic: [3, 23], underline: [4, 24], blink: [5, 25], inverse: [7, 27], hidden: [8, 28], strikethrough: [9, 29], doubleunderline: [21, 24], overlined: [53, 55],
  black: [30, 39], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39], magenta: [35, 39], cyan: [36, 39], white: [37, 39],
  bgBlack: [40, 49], bgRed: [41, 49], bgGreen: [42, 49], bgYellow: [43, 49], bgBlue: [44, 49], bgMagenta: [45, 49], bgCyan: [46, 49], bgWhite: [47, 49],
  framed: [51, 54], gray: [90, 39], redBright: [91, 39], greenBright: [92, 39], yellowBright: [93, 39], blueBright: [94, 39], magentaBright: [95, 39], cyanBright: [96, 39], whiteBright: [97, 39],
  bgGray: [100, 49], bgRedBright: [101, 49], bgGreenBright: [102, 49], bgYellowBright: [103, 49], bgBlueBright: [104, 49], bgMagentaBright: [105, 49], bgCyanBright: [106, 49], bgWhiteBright: [107, 49],
};
const ALIASES = { grey: 'gray', blackBright: 'gray', bgGrey: 'bgGray', bgBlackBright: 'bgGray', faint: 'dim', crossedout: 'strikethrough', strikeThrough: 'strikethrough', crossedOut: 'strikethrough', conceal: 'hidden', swapColors: 'inverse', swapcolors: 'inverse', doubleUnderline: 'doubleunderline' };
for (const [alias, name] of Object.entries(ALIASES)) COLORS[alias] = COLORS[name];

const STYLES = { special: 'cyan', number: 'yellow', bigint: 'yellow', boolean: 'yellow', undefined: 'grey', null: 'bold', string: 'green', symbol: 'green', date: 'magenta', regexp: 'red', module: 'underline' };

const ERRNO = { 1: 'EPERM', 2: 'ENOENT', 4: 'EINTR', 5: 'EIO', 9: 'EBADF', 11: 'EAGAIN', 12: 'ENOMEM', 13: 'EACCES', 17: 'EEXIST', 20: 'ENOTDIR', 21: 'EISDIR', 22: 'EINVAL', 24: 'EMFILE', 28: 'ENOSPC', 32: 'EPIPE', 39: 'ENOTEMPTY', 98: 'EADDRINUSE', 104: 'ECONNRESET', 110: 'ETIMEDOUT', 111: 'ECONNREFUSED' };

const invalid = (code, message) => Object.assign(new TypeError(message), { code });

const parseArgs = ({ args = [], options = {}, strict = true, allowPositionals = !strict, allowNegative = false, tokens: wantTokens = false } = {}) => {
  const values = Object.create(null);
  const positionals = [];
  const tokens = [];
  const shorts = new Map(Object.entries(options).filter(([, spec]) => spec.short).map(([name, spec]) => [spec.short, name]));
  const store = (name, value, raw) => {
    const spec = options[name];
    if (!spec) {
      if (strict) throw invalid('ERR_PARSE_ARGS_UNKNOWN_OPTION', `Unknown option '${raw}'`);
      values[name] = value ?? true;
      return;
    }
    if (spec.type === 'string' && typeof value !== 'string') throw invalid('ERR_PARSE_ARGS_INVALID_OPTION_VALUE', `Option '${spec.short ? `-${spec.short}, ` : ''}--${name} <value>' argument missing`);
    if (spec.type === 'boolean' && typeof value === 'string') throw invalid('ERR_PARSE_ARGS_INVALID_OPTION_VALUE', `Option '${spec.short ? `-${spec.short}, ` : ''}--${name}' does not take an argument`);
    if (spec.multiple) (values[name] ??= []).push(value ?? true);
    else values[name] = value ?? true;
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--') {
      for (const rest of args.slice(i + 1)) {
        if (!allowPositionals) throw invalid('ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL', `Unexpected argument '${rest}'. This command does not take positional arguments`);
        positionals.push(rest);
      }
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      const inline = eq === -1 ? undefined : arg.slice(eq + 1);
      const spec = options[name];
      let value = inline;
      if (spec?.type === 'string' && value === undefined && i + 1 < args.length) {
        i += 1;
        value = args[i];
      }
      if (allowNegative && name.startsWith('no-') && options[name.slice(3)]?.type === 'boolean') values[name.slice(3)] = false;
      else store(name, value, `--${name}`);
      tokens.push({ kind: 'option', name, rawName: `--${name}`, value, inlineValue: inline !== undefined });
    } else if (arg.length > 1 && arg.startsWith('-')) {
      const letters = arg.slice(1);
      for (let j = 0; j < letters.length; j += 1) {
        const name = shorts.get(letters[j]) ?? letters[j];
        const spec = options[name];
        if (spec?.type === 'string') {
          let value = letters.slice(j + 1);
          if (value === '' && i + 1 < args.length) {
            i += 1;
            value = args[i];
          }
          store(name, value === '' ? undefined : value, `-${letters[j]}`);
          break;
        }
        store(name, undefined, `-${letters[j]}`);
      }
    } else if (allowPositionals) {
      positionals.push(arg);
      tokens.push({ kind: 'positional', value: arg });
    } else if (strict) throw invalid('ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL', `Unexpected argument '${arg}'. This command does not take positional arguments`);
  }
  for (const [name, spec] of Object.entries(options)) if (spec.default !== undefined && values[name] === undefined) values[name] = spec.default;
  return wantTokens ? { values, positionals, tokens } : { values, positionals };
};

export const extendUtil = (util, assert) => {
  const inspect = util.inspect;
  if (inspect) {
    inspect.colors ??= Object.fromEntries(Object.entries(COLORS).map(([name, pair]) => [name, [...pair]]));
    inspect.styles ??= { ...STYLES };
    inspect.custom ??= Symbol.for('nodejs.util.inspect.custom');
    inspect.defaultOptions ??= { showHidden: false, depth: 2, colors: false, customInspect: true, showProxy: false, maxArrayLength: 100, maxStringLength: 10000, breakLength: 80, compact: 3, sorted: false, getters: false, numericSeparator: false };
  }
  const styleText = (format, text) => {
    const names = Array.isArray(format) ? format : [format];
    let open = '';
    let close = '';
    for (const name of names) {
      if (name === 'none') continue;
      const pair = COLORS[name];
      if (!pair) throw invalid('ERR_INVALID_ARG_VALUE', `The argument 'format' must be one of: ${Object.keys(COLORS).join(', ')}. Received '${name}'`);
      open += `\u001b[${pair[0]}m`;
      close = `\u001b[${pair[1]}m${close}`;
    }
    return `${open}${text}${close}`;
  };
  const extra = {
    styleText,
    parseArgs,
    toUSVString: (value) => String(value).toWellFormed(),
    getSystemErrorName: (code) => ERRNO[-code] ?? ERRNO[code] ?? `Unknown system error ${code}`,
    getSystemErrorMap: () => new Map(Object.entries(ERRNO).map(([code, name]) => [-Number(code), [name, name]])),
    isDeepStrictEqual: (a, b) => {
      try {
        assert.deepStrictEqual(a, b);
        return true;
      } catch {
        return false;
      }
    },
    aborted: (signal) => new Promise((resolve) => {
      if (signal.aborted) resolve();
      else signal.addEventListener('abort', () => resolve(), { once: true });
    }),
    formatWithOptions: (options, ...args) => util.format(...args),
    transferableAbortController: () => new AbortController(),
    transferableAbortSignal: (signal) => signal,
  };
  const merged = { ...util };
  for (const [name, value] of Object.entries(extra)) if (merged[name] === undefined) merged[name] = value;
  merged.default = merged;
  return merged;
};
