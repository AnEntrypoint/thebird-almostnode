import { flushFs, readFileSync, statSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { cellWidth } from './keys.js';
import { stdinBytes } from './shell-bytes.js';
import { hasTty, runScreen } from './tty.js';

const UNDO_LIMIT = 200;
const COALESCED = new Set(['type', 'erase', 'cut']);
const chars = (line) => Array.from(line);

const cellsOf = (line) => {
  const cells = [];
  let column = 0;
  for (const char of line) {
    const code = char.codePointAt(0);
    if (char === '\t') {
      const width = 8 - (column % 8);
      for (let at = 0; at < width; at++) cells.push({ text: ' ', width: 1 });
      column += width;
    } else if (code < 32 || code === 127) {
      cells.push({ text: '^', width: 1 }, { text: code === 127 ? '?' : String.fromCharCode(code + 64), width: 1 });
      column += 2;
    } else {
      const width = cellWidth(char);
      cells.push({ text: char, width });
      column += width;
    }
  }
  return cells;
};

const columnOf = (line, col) => cellsOf(chars(line).slice(0, col).join('')).reduce((sum, cell) => sum + cell.width, 0);

const colAt = (line, column) => {
  const all = chars(line);
  let col = 0;
  while (col < all.length && columnOf(line, col + 1) <= column) col++;
  return col;
};

const windowOf = (line, left, cols) => {
  let column = 0;
  let shown = '';
  let used = 0;
  let clipped = false;
  for (const { text, width } of cellsOf(line)) {
    if (column >= left && column + width <= left + cols) {
      shown += text;
      used += width;
    } else if (column + width > left + cols) clipped = true;
    column += width;
  }
  if (clipped) shown = `${fit(shown, cols - 1)}>`;
  return left > 0 ? `<${chars(shown).slice(1).join('')}` : shown;
};

export const fit = (text, width) => {
  let out = '';
  let used = 0;
  for (const char of text) {
    const next = cellWidth(char);
    if (used + next > width) break;
    out += char;
    used += next;
  }
  return out;
};

export const bar = (text, cols) => {
  const cut = fit(text, cols);
  const used = [...cut].reduce((sum, char) => sum + cellWidth(char), 0);
  return `\x1b[7m${cut}${' '.repeat(Math.max(0, cols - used))}\x1b[0m`;
};

const HELP = [['^X', 'Exit'], ['^O', 'Write Out'], ['^S', 'Save'], ['^F', 'Where Is'], ['^K', 'Cut'], ['^U', 'Paste'], ['M-U', 'Undo'], ['M-W', 'Next'], ['^G', 'Help'], ['^_', 'Go To Line']];

const MANUAL = [
  'nano: the in-page text editor',
  '',
  '^O Write Out (asks for the file name)   ^S Save',
  '^X Exit (asks to save a changed file)   ^G This help',
  '^F or ^W Where Is     M-W Find the next match',
  '^_ Go to line[,column]   ^C Show the cursor position',
  '^K Cut the line       ^U Paste the cut lines',
  'M-U Undo              M-E Redo',
  '^A Home   ^E End   ^Y or PageUp   ^V or PageDown',
  '',
  'A browser keeps ^W, ^N and ^T for itself: use ^F to search.',
  '',
  'Press any key to go back.',
];

export const createEditor = ({ text = '', name = '', isNew = false, readOnly = false, cols = 80, rows = 24, save }) => {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.split(eol);
  if (lines.length > 1 && lines.at(-1) === '') lines.pop();
  let saved = lines;
  let file = name;
  let row = 0;
  let col = 0;
  let goal = null;
  let top = 0;
  let size = { cols, rows };
  let message = isNew ? 'New File' : `Read ${text === '' ? 0 : lines.length} ${text !== '' && lines.length === 1 ? 'line' : 'lines'}`;
  let prompt = null;
  let help = false;
  let pasting = false;
  let last = '';
  let cut = '';
  let query = '';
  let undo = [];
  let redo = [];

  const bodyRows = () => Math.max(1, size.rows - (size.rows >= 6 ? 4 : 2));
  const line = () => lines[row];
  const length = () => chars(line()).length;
  const moveTo = (nextRow, nextCol) => {
    row = Math.min(Math.max(nextRow, 0), lines.length - 1);
    col = Math.min(Math.max(nextCol, 0), length());
  };
  const vertical = (delta) => {
    goal ??= columnOf(line(), col);
    row = Math.min(Math.max(row + delta, 0), lines.length - 1);
    col = colAt(line(), goal);
  };

  const change = (kind) => {
    if (readOnly) {
      message = 'Key is invalid in view mode';
      return false;
    }
    if (!(COALESCED.has(kind) && last === kind)) {
      undo.push({ lines, row, col });
      if (undo.length > UNDO_LIMIT) undo.shift();
    }
    redo = [];
    lines = lines.slice();
    return true;
  };

  const insert = (value) => {
    const all = chars(line());
    const before = all.slice(0, col).join('');
    const parts = `${before}${value}`.split('\n');
    const nextCol = chars(parts.at(-1)).length;
    parts[parts.length - 1] += all.slice(col).join('');
    lines.splice(row, 1, ...parts);
    row += parts.length - 1;
    col = nextCol;
  };

  const typeText = (value) => change(value === ' ' || value === '\n' ? 'space' : 'type') && insert(value);

  const erase = (forward) => {
    if (forward ? col === length() && row === lines.length - 1 : col === 0 && row === 0) return;
    if (!change('erase')) return;
    if (!forward) {
      if (col > 0) col -= 1;
      else {
        row -= 1;
        col = length();
      }
    }
    const all = chars(line());
    if (col < all.length) {
      all.splice(col, 1);
      lines[row] = all.join('');
    } else {
      lines[row] += lines[row + 1];
      lines.splice(row + 1, 1);
    }
  };

  const cutLine = () => {
    if (lines.length === 1 && line() === '') return;
    const follows = last === 'cut';
    if (!change('cut')) return;
    cut = `${follows ? cut : ''}${line()}\n`;
    if (lines.length === 1) lines[0] = '';
    else lines.splice(row, 1);
    moveTo(row, 0);
  };

  const uncut = () => {
    if (cut === '' || !change('paste')) return;
    col = 0;
    insert(cut);
  };

  const step = (from, to) => {
    const next = from.pop();
    if (!next) {
      message = to === redo ? 'Nothing to undo' : 'Nothing to redo';
      return;
    }
    to.push({ lines, row, col });
    lines = next.lines;
    moveTo(next.row, next.col);
  };

  const find = () => {
    if (query === '') return;
    const wanted = query.toLowerCase();
    for (let offset = 0; offset <= lines.length; offset++) {
      const at = (row + offset) % lines.length;
      const all = chars(lines[at]);
      const from = offset === 0 ? all.slice(0, col + 1).join('').length : 0;
      const found = lines[at].toLowerCase().indexOf(wanted, from);
      if (found === -1) continue;
      const nextCol = chars(lines[at].slice(0, found)).length;
      message = at < row || (at === row && nextCol <= col) ? 'Search Wrapped' : '';
      moveTo(at, nextCol);
      return;
    }
    message = `"${query}" not found`;
  };

  const write = (path) => {
    const content = lines.length === 1 && lines[0] === '' ? '' : `${lines.join(eol)}${eol}`;
    const failure = save(path, content);
    if (failure) {
      message = `Error writing ${path}: ${failure}`;
      return false;
    }
    file = path;
    saved = lines;
    message = `Wrote ${content === '' ? 0 : lines.length} ${lines.length === 1 && content !== '' ? 'line' : 'lines'}`;
    return true;
  };

  const ask = (label, value, done) => {
    prompt = { label, value: chars(value), at: chars(value).length, done };
    message = '';
  };

  const writeOut = (then) => ask('File Name to Write', file, (value) => {
    if (value === '') {
      message = 'Cancelled';
      return undefined;
    }
    return write(value) ? then?.() : undefined;
  });

  const leave = () => ({ done: 0 });

  const exit = () => {
    if (lines === saved) return leave();
    prompt = {
      label: 'Save modified buffer? (Y yes, N no, ^C cancel)',
      choose: (key) => {
        const answer = key.char.toLowerCase();
        if (answer === 'n') return leave();
        if (answer !== 'y') return undefined;
        prompt = null;
        if (file !== '') return write(file) ? leave() : undefined;
        writeOut(leave);
        return undefined;
      },
    };
    message = '';
    return undefined;
  };

  const answer = (key) => {
    if (key.key === 'ctrl-c' || key.key === 'ctrl-g' || key.key === 'escape') {
      prompt = null;
      message = 'Cancelled';
      return undefined;
    }
    if (prompt.choose) return prompt.choose(key);
    if (key.key === 'enter') {
      const { done, value } = prompt;
      prompt = null;
      return done(value.join(''));
    }
    if (key.key === 'char') prompt.value.splice(prompt.at++, 0, key.char);
    else if (key.key === 'backspace' && prompt.at > 0) prompt.value.splice(--prompt.at, 1);
    else if (key.key === 'delete') prompt.value.splice(prompt.at, 1);
    else if (key.key === 'left') prompt.at = Math.max(0, prompt.at - 1);
    else if (key.key === 'right') prompt.at = Math.min(prompt.value.length, prompt.at + 1);
    else if (key.key === 'home' || key.key === 'ctrl-a') prompt.at = 0;
    else if (key.key === 'end' || key.key === 'ctrl-e') prompt.at = prompt.value.length;
    return undefined;
  };

  const search = () => ask(query ? `Search [${query}]` : 'Search', '', (value) => {
    query = value || query;
    find();
    return undefined;
  });

  const goTo = () => ask('Enter line number, column number', '', (value) => {
    const [wantedLine, wantedColumn] = value.split(/[,\s]+/).map(Number);
    if (!Number.isInteger(wantedLine)) {
      message = 'Invalid line or column number';
      return undefined;
    }
    moveTo(wantedLine < 0 ? lines.length + wantedLine : wantedLine - 1, Number.isInteger(wantedColumn) ? wantedColumn - 1 : 0);
    return undefined;
  });

  const position = () => {
    message = `line ${row + 1}/${lines.length} (${Math.round(((row + 1) / lines.length) * 100)}%), col ${col + 1}/${length() + 1}`;
  };

  const COMMANDS = {
    left: () => (col > 0 ? (col -= 1) : row > 0 && moveTo(row - 1, Infinity)),
    right: () => (col < length() ? (col += 1) : row < lines.length - 1 && moveTo(row + 1, 0)),
    up: () => vertical(-1),
    down: () => vertical(1),
    pageup: () => vertical(-Math.max(1, bodyRows() - 1)),
    pagedown: () => vertical(Math.max(1, bodyRows() - 1)),
    home: () => (col = 0),
    end: () => (col = length()),
    enter: () => typeText('\n'),
    tab: () => typeText('\t'),
    backspace: () => erase(false),
    delete: () => erase(true),
    'ctrl-d': () => erase(true),
    'ctrl-k': cutLine,
    'ctrl-u': uncut,
    'ctrl-o': () => writeOut(),
    'ctrl-s': () => (file === '' ? writeOut() : write(file)),
    'ctrl-x': exit,
    'ctrl-f': search,
    'ctrl-w': search,
    'alt-w': find,
    'ctrl-_': goTo,
    'alt-g': goTo,
    'ctrl-c': position,
    'ctrl-g': () => (help = true),
    'alt-u': () => step(undo, redo),
    'alt-e': () => step(redo, undo),
  };
  const ALIASES = { 'ctrl-a': 'home', 'ctrl-e': 'end', 'ctrl-b': 'left', 'ctrl-p': 'up', 'ctrl-n': 'down', 'ctrl-y': 'pageup', 'ctrl-v': 'pagedown' };
  const VERTICAL = new Set(['up', 'down', 'pageup', 'pagedown']);
  const KINDS = { 'ctrl-k': 'cut', backspace: 'erase', delete: 'erase', 'ctrl-d': 'erase' };

  const key = (input) => {
    if (help) {
      help = false;
      return undefined;
    }
    if (input.key === 'paste-start' || input.key === 'paste-end') {
      pasting = input.key === 'paste-start';
      last = '';
      return undefined;
    }
    if (pasting && !prompt) {
      const value = input.key === 'enter' ? '\n' : input.key === 'tab' || input.key === 'char' ? input.char : '';
      if (value !== '' && change('type')) insert(value);
      last = 'type';
      return undefined;
    }
    if (prompt) return answer(input);
    message = '';
    const named = ALIASES[input.key] ?? input.key;
    if (!VERTICAL.has(named)) goal = null;
    const result = named === 'char' ? typeText(input.char) : COMMANDS[named]?.();
    last = named === 'char' ? (input.char === ' ' ? 'space' : 'type') : KINDS[named] ?? '';
    return result?.done === undefined ? undefined : result;
  };

  const helpRows = () => {
    const columns = Math.max(1, Math.min(5, Math.floor(size.cols / 14)));
    const width = Math.floor(size.cols / columns);
    return [0, 1].map((at) => HELP.filter((_, index) => index % 2 === at).slice(0, columns).map(([keys, does]) => {
      const label = fit(`${keys} ${does}`, width - 1);
      return `\x1b[7m${keys}\x1b[0m${label.slice(keys.length).padEnd(width - keys.length)}`;
    }).join(''));
  };

  const frame = () => {
    const { cols: width, rows: height } = size;
    if (help) return `\x1b[?25l\x1b[H\x1b[2J${MANUAL.slice(0, height).map((text_) => fit(text_, width)).join('\r\n')}`;
    const body = bodyRows();
    if (row < top) top = row;
    else if (row >= top + body) top = row - body + 1;
    top = Math.max(0, Math.min(top, lines.length - 1));
    const column = columnOf(line(), col);
    const left = column < width - 1 ? 0 : column - Math.floor(width / 2);
    const title = `  nano   ${file || 'New Buffer'}`;
    const flag = lines === saved ? '' : 'Modified';
    const out = [bar(`${fit(title, width - flag.length - 1).padEnd(width - flag.length - 1)} ${flag}`, width)];
    for (let at = 0; at < body; at++) out.push(top + at < lines.length ? windowOf(lines[top + at], top + at === row ? left : 0, width) : '');
    const status = prompt ? (prompt.choose ? prompt.label : `${prompt.label}: ${prompt.value.join('')}`) : message ? `[ ${message} ]` : '';
    out.push(prompt ? bar(status, width) : status ? `${' '.repeat(Math.max(0, Math.floor((width - status.length) / 2)))}\x1b[7m${fit(status, width)}\x1b[0m` : '');
    if (size.rows >= 6) out.push(...helpRows());
    const cursor = prompt
      ? [body + 2, prompt.choose ? Math.min(width, prompt.label.length + 2) : Math.min(width, prompt.label.length + 3 + columnOf(prompt.value.join(''), prompt.at))]
      : [row - top + 2, column - left + 1];
    return `\x1b[?25l\x1b[H${out.map((text_) => `\x1b[K${text_}`).join('\r\n')}\x1b[${cursor[0]};${cursor[1]}H\x1b[?25h`;
  };

  return {
    open: () => '\x1b[?1049h\x1b[?2004h',
    close: () => '\x1b[?2004l\x1b[?25h\x1b[?1049l',
    frame,
    key: (input) => key(input),
    resize: (next) => {
      size = next;
      return '\x1b[2J';
    },
    goTo: (wantedLine, wantedColumn = 1) => moveTo(wantedLine - 1, wantedColumn - 1),
    working: () => lines !== saved,
    text: () => lines.join(eol),
  };
};

const reason = (error) => (error?.code === 'ENOENT' ? 'No such file or directory' : error?.code === 'EISDIR' ? 'Is a directory' : String(error?.message ?? error));

const saveTo = (cwd) => (path, content) => {
  try {
    writeFileSync(posix.resolve(cwd, path), content);
  } catch (error) {
    return reason(error);
  }
  flushFs().catch((error) => console.warn('nano: the file is not yet on disk:', error));
  return null;
};

const fail = (message, exitCode = 1) => ({ stdout: '', stderr: `${message}\n`, exitCode });

export const nanoCommand = async (argv, { cwd, env, stdin, signal, name = 'nano' }) => {
  let readOnly = false;
  let at = null;
  const files = [];
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') return { stdout: `usage: ${name} [-v] [+LINE[,COLUMN]] [file...]\n`, stderr: '', exitCode: 0 };
    if (arg === '-v' || arg === '--view') readOnly = true;
    else if (/^\+\d+(,\d+)?$/.test(arg)) at = arg.slice(1).split(',').map(Number);
    else if (arg.startsWith('-') && arg !== '-') return fail(`${name}: unrecognized option '${arg}'`);
    else files.push(arg);
  }
  if (!hasTty(env)) return fail(`${name}: this needs an interactive terminal`);
  for (const given of files.length ? files : ['']) {
    let text = '';
    let isNew = given === '';
    const path = given === '-' || given === '' ? '' : posix.resolve(cwd, given);
    if (given === '-') text = new TextDecoder().decode(stdinBytes(stdin ?? ''));
    else if (path) {
      const info = statSync(path, { throwIfNoEntry: false });
      if (info?.isDirectory()) return fail(`${name}: ${given}: Is a directory`);
      if (!info) isNew = true;
      else {
        const bytes = readFileSync(path);
        if (bytes.includes(0)) return fail(`${name}: ${given}: looks like a binary file, which ${name} does not edit`);
        text = bytes.toString('utf8');
      }
    }
    const editor = createEditor({ text, name: given === '-' ? '' : given, isNew: isNew && given !== '', readOnly, save: saveTo(cwd) });
    if (at) editor.goTo(at[0], at[1]);
    const exitCode = await runScreen(editor, { env, signal });
    if (exitCode === null) return fail(`${name}: the terminal is in use by another full-screen program`);
    if (exitCode !== 0) return { stdout: '', stderr: '', exitCode };
  }
  return { stdout: '', stderr: '', exitCode: 0 };
};
