import { readFileSync, statSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { cellWidth } from './keys.js';
import { bar, fit } from './editor.js';
import { stdinBytes } from './shell-bytes.js';
import { hasTty, runScreen, ttySize } from './tty.js';

const TOKEN = /\x1b\[[0-9;]*m|\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b.|[\s\S]/gu;
const COLOR = /^\x1b\[[0-9;]*m$/;
const RESET = /^\x1b\[0?m$/;

const tokensOf = (line) => {
  let column = 0;
  const tokens = [];
  for (const token of line.replace(/[^\n]\x08/g, '').match(TOKEN) ?? []) {
    if (token.startsWith('\x1b')) {
      if (COLOR.test(token)) tokens.push({ color: token });
      continue;
    }
    const code = token.codePointAt(0);
    const shown = token === '\t' ? ' '.repeat(8 - (column % 8)) : code < 32 || code === 127 ? `^${code === 127 ? '?' : String.fromCharCode(code + 64)}` : token;
    for (const char of shown) {
      const width = cellWidth(char);
      tokens.push({ char, width });
      column += width;
    }
  }
  return tokens;
};

const rowsOf = (tokens, cols, chop) => {
  if (chop) return [{ tokens }];
  const rows = [{ tokens: [] }];
  let used = 0;
  let color = '';
  for (const token of tokens) {
    if (token.color) color = RESET.test(token.color) ? '' : color + token.color;
    else if (used + token.width > cols) {
      rows.push({ tokens: color ? [{ color }] : [] });
      used = 0;
    }
    used += token.width ?? 0;
    rows.at(-1).tokens.push(token);
  }
  return rows;
};

const textOf = (tokens, from, cols, marks) => {
  let column = 0;
  let out = '';
  let colored = false;
  let marked = false;
  let at = 0;
  for (const token of tokens) {
    if (token.color) {
      out += token.color;
      colored = true;
      continue;
    }
    if (column >= from && column + token.width <= from + cols) {
      const hit = marks?.some(([start, end]) => at >= start && at < end) ?? false;
      if (hit !== marked) out += hit ? '\x1b[7m' : '\x1b[27m';
      marked = hit;
      out += token.char;
    }
    column += token.width;
    at += token.char.length;
  }
  return `${out}${marked ? '\x1b[27m' : ''}${colored ? '\x1b[0m' : ''}`;
};

const plainOf = (tokens) => tokens.reduce((text, token) => text + (token.char ?? ''), '');

const matchesOf = (text, pattern) => {
  if (!pattern) return null;
  return [...text.matchAll(pattern)].filter((found) => found[0] !== '').map((found) => [found.index, found.index + found[0].length]);
};

const patternOf = (query, ignoreCase) => {
  const flags = ignoreCase || query === query.toLowerCase() ? 'gi' : 'g';
  try {
    return new RegExp(query, flags);
  } catch {
    return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  }
};

const MANUAL = [
  'less: the in-page pager',
  '',
  'q              quit',
  'SPACE f PgDn   one screen forward     b PgUp   one screen back',
  'Enter j Down   one line forward       k Up     one line back',
  'd u            half a screen forward and back',
  'g G            top and bottom         Left Right   scroll sideways (-S)',
  '/text ?text    search forward or back   n N     next and previous match',
  '',
  'Press any key to go back.',
];

export const createPager = ({ text, name = '', cols = 80, rows = 24, chop = false, numbers = false, ignoreCase = false, inline = false, quitAtEnd = false, alternate = true, start = 0, find = '' }) => {
  const source = text.split('\n');
  if (source.length > 1 && source.at(-1) === '') source.pop();
  let size = { cols, rows };
  let screen = [];
  let top = 0;
  let side = 0;
  let message = '';
  let prompt = null;
  let help = false;
  let pattern = find ? patternOf(find, ignoreCase) : null;
  let direction = 1;
  let printed = 0;

  const margin = () => (numbers ? String(source.length).length + 2 : 0);
  const body = () => Math.max(1, size.rows - 1);
  const bottom = () => Math.max(0, screen.length - body());
  const layout = () => {
    const line = screen[top]?.line ?? start;
    screen = source.flatMap((content, index) => rowsOf(tokensOf(content.replace(/\r$/, '')), Math.max(1, size.cols - margin()), chop).map((row, part) => ({ ...row, line: index, part })));
    top = Math.max(0, screen.findIndex((row) => row.line >= line));
  };
  layout();

  const scroll = (delta) => {
    top = Math.min(Math.max(0, top + delta), bottom());
  };

  const rendered = (row) => {
    const number = numbers ? `${row.part === 0 ? String(row.line + 1).padStart(margin() - 1) : ' '.repeat(margin() - 1)} ` : '';
    return number + textOf(row.tokens, chop ? side : 0, Math.max(1, size.cols - margin()), matchesOf(plainOf(row.tokens), pattern));
  };

  const search = (step, fromCurrent) => {
    if (!pattern) {
      message = 'No previous search';
      return;
    }
    const first = top + (fromCurrent ? 0 : step);
    for (let at = first; at >= 0 && at < screen.length; at += step) {
      if (!matchesOf(plainOf(screen[at].tokens), pattern).length) continue;
      top = Math.min(at, bottom());
      message = '';
      return;
    }
    message = 'Pattern not found';
  };

  const percent = () => `--More--(${Math.round((printed / screen.length) * 100)}%)`;
  const more = (count) => {
    const next = screen.slice(printed, printed + count);
    printed += next.length;
    const written = `\r\x1b[K${next.map((row) => `${rendered(row)}\r\n`).join('')}`;
    return printed >= screen.length ? { done: 0, write: written } : { write: `${written}\x1b[7m${percent()}\x1b[0m` };
  };

  const inlineKey = ({ key, char }) => {
    if (char === 'q' || char === 'Q' || key === 'ctrl-c') return { done: 0, write: '\r\x1b[K' };
    if (key === 'enter' || char === 'j' || key === 'down') return more(1);
    return more(body());
  };

  const MOVES = {
    ' ': () => scroll(body()), f: () => scroll(body()), 'ctrl-f': () => scroll(body()), 'ctrl-v': () => scroll(body()), pagedown: () => scroll(body()),
    b: () => scroll(-body()), 'ctrl-b': () => scroll(-body()), pageup: () => scroll(-body()),
    enter: () => scroll(1), j: () => scroll(1), e: () => scroll(1), down: () => scroll(1), 'ctrl-n': () => scroll(1),
    k: () => scroll(-1), y: () => scroll(-1), up: () => scroll(-1), 'ctrl-p': () => scroll(-1),
    d: () => scroll(Math.ceil(body() / 2)), 'ctrl-d': () => scroll(Math.ceil(body() / 2)),
    u: () => scroll(-Math.ceil(body() / 2)), 'ctrl-u': () => scroll(-Math.ceil(body() / 2)),
    g: () => (top = 0), '<': () => (top = 0), home: () => (top = 0),
    G: () => (top = bottom()), '>': () => (top = bottom()), end: () => (top = bottom()),
    left: () => (side = Math.max(0, side - Math.ceil(size.cols / 2))),
    right: () => (side += chop ? Math.ceil(size.cols / 2) : 0),
    h: () => (help = true),
    n: () => search(direction, false),
    N: () => search(-direction, false),
  };

  const promptKey = ({ key, char }) => {
    if (key === 'enter') {
      const query = prompt.value;
      direction = prompt.direction;
      prompt = null;
      if (query) pattern = patternOf(query, ignoreCase);
      search(direction, direction > 0);
    } else if (key === 'backspace') {
      if (prompt.value === '') prompt = null;
      else prompt.value = prompt.value.slice(0, -1);
    } else if (key === 'escape' || key === 'ctrl-c' || key === 'ctrl-g') prompt = null;
    else if (key === 'char') prompt.value += char;
  };

  const key = (input) => {
    if (inline) return inlineKey(input);
    if (help) {
      help = false;
      return undefined;
    }
    if (prompt) return promptKey(input);
    const named = input.key === 'char' ? input.char : input.key;
    message = '';
    if (named === 'q' || named === 'Q' || named === 'ctrl-c') return { done: 0 };
    if (named === '/' || named === '?') prompt = { value: '', direction: named === '/' ? 1 : -1 };
    else {
      const ended = top >= bottom();
      MOVES[named]?.();
      if (quitAtEnd && ended && top >= bottom() && (named === ' ' || named === 'enter')) return { done: 0 };
    }
    return undefined;
  };

  const frame = () => {
    if (inline) return '';
    const { cols: width, rows: height } = size;
    if (help) return `\x1b[?25l\x1b[H\x1b[2J${MANUAL.slice(0, height).map((line) => fit(line, width)).join('\r\n')}`;
    const out = [];
    for (let at = 0; at < body(); at++) out.push(top + at < screen.length ? rendered(screen[top + at]) : '~');
    const label = message || (top >= bottom() ? `${name ? `${name} ` : ''}(END)` : top === 0 ? name : '');
    const status = prompt ? `${prompt.direction > 0 ? '/' : '?'}${prompt.value}` : label ? bar(label, Math.min(label.length, width - 1)) : ':';
    return `\x1b[?25l\x1b[H${[...out, status].map((line) => `\x1b[K${line}`).join('\r\n')}${prompt ? '\x1b[?25h' : ''}`;
  };

  const open = () => {
    if (inline) return `${screen.slice(0, (printed = Math.min(body(), screen.length))).map((row) => `${rendered(row)}\r\n`).join('')}\x1b[7m${percent()}\x1b[0m`;
    if (find) search(1, true);
    return alternate ? '\x1b[?1049h' : '\x1b[2J';
  };

  return {
    open,
    close: () => (inline ? '' : alternate ? '\x1b[?25h\x1b[?1049l' : '\x1b[?25h\r\n'),
    frame,
    key,
    resize: (next) => {
      size = next;
      layout();
      return inline ? '' : '\x1b[2J';
    },
    fits: () => screen.length <= body(),
  };
};

const done = (stdout = '') => ({ stdout, stderr: '', exitCode: 0 });
const fail = (message) => ({ stdout: '', stderr: `${message}\n`, exitCode: 1 });
const decoded = (bytes) => new TextDecoder().decode(bytes);

const FLAGS = { F: 'quitIfFits', S: 'chop', N: 'numbers', i: 'ignoreCase', I: 'ignoreCase', X: 'plain', R: 'colors', r: 'colors', e: 'colors', E: 'quitAtEnd' };

export const pagerCommand = async (argv, { cwd, env, stdin, piped, signal, name = 'less' }) => {
  const options = name === 'more' ? { quitIfFits: true, quitAtEnd: true, inline: true } : {};
  const files = [];
  for (const arg of argv) {
    if (arg === '--help') return done(`usage: ${name} [-FSNiXR] [+LINE | +G | +/PATTERN] [file...]\n`);
    if (/^-[A-Za-z]+$/.test(arg)) {
      for (const letter of arg.slice(1)) {
        if (!(letter in FLAGS)) return fail(`${name}: unrecognized option '-${letter}'`);
        options[FLAGS[letter]] = true;
      }
    } else if (/^\+\d+$/.test(arg)) options.start = Number(arg.slice(1)) - 1;
    else if (arg === '+G') options.atEnd = true;
    else if (arg.startsWith('+/')) options.find = arg.slice(2);
    else if (arg.startsWith('-') && arg !== '-' && arg !== '--') return fail(`${name}: unrecognized option '${arg}'`);
    else if (arg !== '--') files.push(arg);
  }
  const parts = [];
  for (const given of files) {
    if (given === '-') {
      parts.push({ name: '', text: decoded(stdinBytes(stdin ?? '')) });
      continue;
    }
    const path = posix.resolve(cwd, given);
    const info = statSync(path, { throwIfNoEntry: false });
    if (!info) return fail(`${name}: ${given}: No such file or directory`);
    if (info.isDirectory()) return fail(`${name}: ${given} is a directory`);
    parts.push({ name: given, text: decoded(readFileSync(path)) });
  }
  if (!files.length) {
    if (!piped) return fail(`${name}: missing filename ("${name} --help" for help)`);
    parts.push({ name: '', text: decoded(stdinBytes(stdin ?? '')) });
  }
  const text = parts.length > 1 ? parts.map((part) => `::::::::::::::\n${part.name}\n::::::::::::::\n${part.text}`).join('') : parts[0].text;
  if (!hasTty(env)) return done(text);
  const pager = createPager({ text, name: parts.length === 1 ? parts[0].name : '', ...options, alternate: !options.plain, start: options.start ?? 0 });
  pager.resize(ttySize(env));
  if ((options.quitIfFits && pager.fits()) || text === '') return done(text);
  if (options.atEnd) pager.key({ key: 'end', char: '' });
  const exitCode = await runScreen(pager, { env, signal });
  if (exitCode === null) return done(text);
  return { stdout: '', stderr: '', exitCode };
};
