import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';

const WASM_URL = new URL('./vendor/sqlite/sql-wasm.wasm', import.meta.url);
const MODES = ['list', 'csv', 'json', 'line', 'column', 'tabs'];
const USAGE = 'Usage: sqlite3 [OPTIONS] FILENAME [SQL...]\nUse -help for a list of options.';
const HELP = `Usage: sqlite3 [OPTIONS] FILENAME [SQL...]
FILENAME is the name of an SQLite database. ":memory:" or no FILENAME uses a transient in-memory database.
SQL comes from the arguments after FILENAME, otherwise from standard input.
OPTIONS include:
   -bail                stop after hitting an error
   -batch               accepted and ignored; this shell is not interactive
   -cmd COMMAND         run COMMAND before the SQL arguments
   -column              set output mode to 'column'
   -csv                 set output mode to 'csv'
   -echo                print each statement before running it
   -header              turn headers on
   -help                show this message
   -json                set output mode to 'json'
   -line                set output mode to 'line'
   -list                set output mode to 'list'
   -noheader            turn headers off
   -nullvalue TEXT      set text string for NULL values
   -readonly            do not write the database file back
   -separator SEP       set output column separator
   -tabs                set output mode to 'tabs'
   -version             show the SQLite version
Dot commands: .dump .headers .help .import .mode .nullvalue .quit .read .schema .separator .tables`;

const failure = (message, exitCode = 1, prefix = '') => Object.assign(new Error(message), { exitCode, stdout: `${prefix}${message}\n` });

let wasmLoader = async () => {
  const response = await fetch(WASM_URL);
  if (!response.ok) throw new Error(`could not load sql-wasm.wasm: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};
let enginePromise = null;

export function setWasmLoader(loader) {
  wasmLoader = loader;
  enginePromise = null;
}

function loadEngine() {
  enginePromise ??= (async () => {
    const [{ initSqlJs }, wasmBinary] = await Promise.all([import('./vendor/sqlite/sqlite.js'), wasmLoader()]);
    return initSqlJs({ wasmBinary });
  })();
  enginePromise.catch(() => {
    enginePromise = null;
  });
  return enginePromise;
}

export const defaultSettings = () => ({ mode: 'list', header: false, colSep: '|', rowSep: '\n', nullValue: '' });

export function unescapeSeparator(text) {
  return text.replace(/\\(n|r|t|\\|x[0-9a-fA-F]{2})/g, (_, code) => {
    if (code === 'n') return '\n';
    if (code === 'r') return '\r';
    if (code === 't') return '\t';
    if (code === '\\') return '\\';
    return String.fromCharCode(parseInt(code.slice(1), 16));
  });
}

export function applyMode(settings, mode, { dotCommand = false } = {}) {
  if (!MODES.includes(mode)) throw new Error(`mode should be one of: ${MODES.join(' ')}`);
  settings.mode = mode;
  settings.rowSep = '\n';
  if (mode === 'csv') {
    settings.colSep = ',';
    if (dotCommand) settings.rowSep = '\r\n';
  } else if (mode === 'tabs') settings.colSep = '\t';
  else if (mode === 'list') settings.colSep = '|';
}

export function parseArgs(argv) {
  const settings = defaultSettings();
  const parsed = { settings, file: null, sql: [], cmds: [], bail: false, echo: false, readonly: false, help: false, version: false };
  let i = 0;
  const value = (flag) => {
    if (i + 1 >= argv.length) throw new Error(`missing argument to ${flag}`);
    return argv[++i];
  };
  for (; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.length > 1 && arg.startsWith('-') && parsed.file === null) {
      const flag = arg.replace(/^--?/, '');
      if (MODES.includes(flag)) applyMode(settings, flag);
      else if (flag === 'header') settings.header = true;
      else if (flag === 'noheader') settings.header = false;
      else if (flag === 'separator') settings.colSep = unescapeSeparator(value(arg));
      else if (flag === 'nullvalue') settings.nullValue = value(arg);
      else if (flag === 'cmd') parsed.cmds.push(value(arg));
      else if (flag === 'bail') parsed.bail = true;
      else if (flag === 'echo') parsed.echo = true;
      else if (flag === 'readonly') parsed.readonly = true;
      else if (flag === 'batch' || flag === 'interactive' || flag === 'nofollow') continue;
      else if (flag === 'help' || flag === 'h' || flag === '?') parsed.help = true;
      else if (flag === 'version') parsed.version = true;
      else throw new Error(`unknown option: ${arg}\nUse -help for a list of options.`);
    } else if (parsed.file === null) parsed.file = arg;
    else parsed.sql.push(arg);
  }
  return parsed;
}

export function formatReal(value) {
  if (Number.isNaN(value)) return '';
  if (value === Infinity) return 'Inf';
  if (value === -Infinity) return '-Inf';
  if (value === 0) return Object.is(value, -0) ? '-0.0' : '0.0';
  const sign = value < 0 ? '-' : '';
  const [mantissa, rawExp] = Math.abs(value).toExponential(14).split('e');
  const exponent = Number(rawExp);
  const digits = mantissa.replace('.', '').replace(/0+$/, '') || '0';
  if (exponent < -4 || exponent >= 15) {
    const head = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : `${digits}.0`;
    return `${sign}${head}e${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`;
  }
  if (exponent < 0) return `${sign}0.${'0'.repeat(-exponent - 1)}${digits}`;
  const whole = digits.slice(0, exponent + 1).padEnd(exponent + 1, '0');
  const fraction = digits.slice(exponent + 1);
  return `${sign}${whole}.${fraction || '0'}`;
}

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export function formatValue(value, nullValue = '') {
  if (value === null || value === undefined) return nullValue;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') return formatReal(value);
  if (value instanceof Uint8Array) return new TextDecoder().decode(value);
  return String(value);
}

const csvField = (text, sep) => (/["\x00-\x1f]/.test(text) || text.includes(sep) ? `"${text.replace(/"/g, '""')}"` : text);

const jsonValue = (value) => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') return Number.isFinite(value) ? formatReal(value) : value > 0 ? '9.0e+999' : '-9.0e+999';
  if (value instanceof Uint8Array) return JSON.stringify(hex(value));
  return JSON.stringify(String(value));
};

export function formatRows({ columns, rows }, settings = defaultSettings()) {
  if (!rows.length || !columns.length) return '';
  const { mode, header, colSep, rowSep, nullValue } = settings;
  const text = (value) => formatValue(value, nullValue);
  if (mode === 'json') {
    const objects = rows.map((row) => `{${columns.map((name, index) => `${JSON.stringify(name)}:${jsonValue(row[index])}`).join(',')}}`);
    return `[${objects.join(',\n')}]\n`;
  }
  if (mode === 'line') {
    const width = Math.max(...columns.map((name) => name.length));
    return `${rows.map((row) => columns.map((name, index) => `${name.padStart(width)} = ${text(row[index])}`).join('\n')).join('\n\n')}\n`;
  }
  if (mode === 'column') {
    const cells = rows.map((row) => row.map(text));
    const widths = columns.map((name, index) => Math.max(name.length, ...cells.map((row) => row[index].length)));
    const line = (values) => `${values.map((value, index) => value.padEnd(widths[index])).join('  ')}\n`;
    const head = header ? line(columns) + line(widths.map((width) => '-'.repeat(width))) : '';
    return head + cells.map(line).join('');
  }
  const encode = mode === 'csv' ? (value) => csvField(text(value), colSep) : text;
  const lines = rows.map((row) => row.map(encode).join(colSep));
  if (header) lines.unshift(columns.map(mode === 'csv' ? (name) => csvField(name, colSep) : (name) => name).join(colSep));
  return lines.map((line) => line + rowSep).join('');
}

export function splitStatements(text) {
  const items = [];
  let buffer = '';
  let word = '';
  let words = [];
  let lastWord = '';
  let trigger = false;
  const endWord = () => {
    if (!word) return;
    lastWord = word.toLowerCase();
    if (words.length < 3) words.push(lastWord);
    trigger = words[0] === 'create' && (words[1] === 'trigger' || (/^temp(orary)?$/.test(words[1] ?? '') && words[2] === 'trigger'));
    word = '';
  };
  const reset = () => {
    buffer = '';
    words = [];
    lastWord = '';
    trigger = false;
  };
  const flush = () => {
    if (buffer.trim()) items.push({ kind: 'sql', text: buffer.trim() });
    reset();
  };
  const length = text.length;
  let i = 0;
  while (i < length) {
    const ch = text[i];
    if (!buffer.trim() && (i === 0 || text[i - 1] === '\n') && /^[ \t]*\./.test(text.slice(i, i + 80).split('\n')[0])) {
      let end = text.indexOf('\n', i);
      if (end === -1) end = length;
      items.push({ kind: 'dot', text: text.slice(i, end).trim() });
      reset();
      i = end + 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      endWord();
      const close = ch === '[' ? ']' : ch;
      let j = i + 1;
      while (j < length) {
        if (text[j] === close) {
          if (close !== ']' && text[j + 1] === close) j += 2;
          else break;
        } else j += 1;
      }
      buffer += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === '-' && text[i + 1] === '-') {
      endWord();
      let end = text.indexOf('\n', i);
      if (end === -1) end = length;
      buffer += text.slice(i, end);
      i = end;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      endWord();
      let end = text.indexOf('*/', i + 2);
      end = end === -1 ? length : end + 2;
      buffer += text.slice(i, end);
      i = end;
      continue;
    }
    if (/[A-Za-z0-9_$]/.test(ch)) word += ch;
    else endWord();
    buffer += ch;
    i += 1;
    if (ch === ';' && (!trigger || lastWord === 'end')) flush();
  }
  endWord();
  flush();
  return items;
}

export function tokenizeDot(line) {
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    if (/\s/.test(line[i])) {
      i += 1;
      continue;
    }
    let token = '';
    if (line[i] === "'" || line[i] === '"') {
      const quote = line[i++];
      while (i < line.length && line[i] !== quote) {
        if (quote === '"' && line[i] === '\\' && i + 1 < line.length) i += 1;
        token += line[i++];
      }
      i += 1;
    } else {
      while (i < line.length && !/\s/.test(line[i])) token += line[i++];
    }
    tokens.push(token);
  }
  return tokens;
}

const quoteIdent = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);

function selectRows(db, sql, params) {
  const rows = [];
  const stmt = db.prepare(sql);
  try {
    if (params) stmt.bind(params);
    while (stmt.step()) rows.push(stmt.get(null, { useBigInt: true }));
  } finally {
    stmt.free();
  }
  return rows;
}

function listTables(db, pattern) {
  const names = selectRows(db, "SELECT name FROM sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name LIKE ?1 ORDER BY 1", [pattern ?? '%']).map((row) => row[0]);
  if (!names.length) return '';
  const width = Math.max(...names.map((name) => name.length));
  const perRow = Math.max(1, Math.floor(80 / (width + 2)));
  const height = Math.ceil(names.length / perRow);
  const lines = [];
  for (let r = 0; r < height; r++) {
    const cells = [];
    for (let c = 0; c < perRow; c++) {
      const name = names[r + c * height];
      if (name !== undefined) cells.push(name.padEnd(width));
    }
    lines.push(cells.join('  '));
  }
  return `${lines.join('\n')}\n`;
}

function schemaText(db, pattern) {
  const rows = selectRows(db, "SELECT sql FROM sqlite_schema WHERE sql NOT NULL AND tbl_name LIKE ?1 ORDER BY tbl_name, type DESC, name", [pattern ?? '%']);
  return rows.map((row) => `${row[0]};\n`).join('');
}

function dumpText(db, pattern) {
  const out = ['PRAGMA foreign_keys=OFF;\n', 'BEGIN TRANSACTION;\n'];
  const tables = selectRows(db, "SELECT name, sql FROM sqlite_schema WHERE type = 'table' AND sql NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name LIKE ?1 ORDER BY rowid", [pattern ?? '%']);
  for (const [name, sql] of tables) {
    out.push(`${sql};\n`);
    const columns = selectRows(db, `PRAGMA table_info(${JSON.stringify(name)})`).map((row) => row[1]);
    if (!columns.length) continue;
    const expression = columns.map((column) => `quote("${column.replace(/"/g, '""')}")`).join("||','||");
    const inserts = selectRows(db, `SELECT 'INSERT INTO ${quoteIdent(name).replace(/'/g, "''")} VALUES('||${expression}||');' FROM "${name.replace(/"/g, '""')}"`);
    for (const [line] of inserts) out.push(`${line}\n`);
  }
  const rest = selectRows(db, "SELECT sql FROM sqlite_schema WHERE type IN ('index','trigger','view') AND sql NOT NULL AND tbl_name LIKE ?1 ORDER BY rowid", [pattern ?? '%']);
  for (const [sql] of rest) out.push(`${sql};\n`);
  out.push('COMMIT;\n');
  return out.join('');
}

export function splitDelimited(text, column, row, quoted) {
  const records = [];
  let fields = [];
  let field = '';
  let at = 0;
  const endField = () => {
    fields.push(field);
    field = '';
  };
  const endRecord = () => {
    endField();
    records.push(fields);
    fields = [];
  };
  while (at < text.length) {
    if (quoted && field === '' && text[at] === '"') {
      at += 1;
      while (at < text.length) {
        if (text[at] === '"' && text[at + 1] === '"') {
          field += '"';
          at += 2;
        } else if (text[at] === '"') {
          at += 1;
          break;
        } else field += text[at++];
      }
      continue;
    }
    if (text.startsWith(column, at)) {
      endField();
      at += column.length;
    } else if (text.startsWith(row, at) || (row === '\n' && text.startsWith('\r\n', at))) {
      at += text.startsWith('\r\n', at) && row === '\n' ? 2 : row.length;
      endRecord();
    } else field += text[at++];
  }
  if (field !== '' || fields.length) endRecord();
  return records;
}

const IMPORT_USAGE = 'Usage: .import [--csv] [--skip N] FILE TABLE';

function importFile(db, settings, cwd, args) {
  let csv = settings.mode === 'csv';
  let skip = 0;
  const operands = [];
  for (let at = 0; at < args.length; at++) {
    if (args[at] === '--csv' || args[at] === '-csv') csv = true;
    else if (args[at] === '--ascii' || args[at] === '-ascii') csv = false;
    else if (args[at] === '--skip' || args[at] === '-skip') skip = Number(args[++at]);
    else if (args[at].startsWith('-') && args[at] !== '-') throw new Error(`${IMPORT_USAGE}\n${args[at]}: not supported in the in-page sqlite3`);
    else operands.push(args[at]);
  }
  if (operands.length !== 2 || !(skip >= 0)) throw new Error(IMPORT_USAGE);
  const [file, table] = operands;
  if (file.startsWith('|')) throw new Error('.import from a command is not supported in the in-page sqlite3; write the data to a file first');
  const path = posix.resolve(cwd, file);
  if (!fs.existsSync(path)) throw new Error(`cannot open "${file}"`);
  const records = splitDelimited(fs.readFileSync(path, 'utf8'), csv ? ',' : settings.colSep, csv ? '\n' : settings.rowSep, csv).slice(skip);
  const exists = selectRows(db, "SELECT 1 FROM sqlite_schema WHERE type IN ('table','view') AND name = ?1", [table]).length > 0;
  if (!exists) {
    const header = records.shift();
    if (!header) throw new Error(`${file}: empty file`);
    db.run(`CREATE TABLE ${quoteIdent(table)}(${header.map((name) => `"${name.replace(/"/g, '""')}" TEXT`).join(', ')})`);
  }
  const width = selectRows(db, `PRAGMA table_info(${JSON.stringify(table)})`).length;
  const insert = db.prepare(`INSERT INTO ${quoteIdent(table)} VALUES(${Array(width).fill('?').join(', ')})`);
  db.run('BEGIN');
  try {
    for (const record of records) {
      if (record.length === 1 && record[0] === '') continue;
      insert.run(Array.from({ length: width }, (_, at) => record[at] ?? null));
    }
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  } finally {
    insert.free();
  }
}

function createSession({ db, settings, cwd, parsed, signal }) {
  const out = [];
  let quit = false;

  const checkAbort = () => {
    if (signal?.aborted) throw failure('cancelled', 130);
  };

  const runSql = (sql) => {
    if (parsed.echo) out.push(`${sql}\n`);
    for (const stmt of db.iterateStatements(sql)) {
      try {
        const columns = stmt.getColumnNames();
        const rows = [];
        while (stmt.step()) {
          rows.push(stmt.get(null, { useBigInt: true }));
          if (rows.length % 1000 === 0) checkAbort();
        }
        out.push(formatRows({ columns, rows }, settings));
      } finally {
        stmt.free();
      }
      checkAbort();
    }
  };

  const runDot = (line) => {
    const [name, ...args] = tokenizeDot(line);
    const command = name.slice(1).toLowerCase();
    if (command === 'quit' || command === 'exit') quit = true;
    else if (command === 'tables') out.push(listTables(db, args[0]));
    else if (command === 'schema') out.push(schemaText(db, args[0]));
    else if (command === 'dump') out.push(dumpText(db, args[0]));
    else if (command === 'headers' || command === 'header') {
      const flag = (args[0] ?? '').toLowerCase();
      if (!['on', 'off', '1', '0', 'yes', 'no', 'true', 'false'].includes(flag)) throw new Error('Usage: .headers on|off');
      settings.header = ['on', '1', 'yes', 'true'].includes(flag);
    } else if (command === 'mode') {
      if (!args[0]) throw new Error(`current output mode: ${settings.mode}`);
      applyMode(settings, args[0].toLowerCase(), { dotCommand: true });
    } else if (command === 'separator') {
      if (!args[0]) throw new Error('Usage: .separator COL ?ROW?');
      settings.colSep = unescapeSeparator(args[0]);
      if (args[1] !== undefined) settings.rowSep = unescapeSeparator(args[1]);
    } else if (command === 'nullvalue') settings.nullValue = unescapeSeparator(args[0] ?? '');
    else if (command === 'read') {
      if (!args[0]) throw new Error('Usage: .read FILE');
      const target = posix.resolve(cwd, args[0]);
      if (!fs.existsSync(target)) throw new Error(`cannot open "${args[0]}"`);
      runInput(fs.readFileSync(target, 'utf8'));
    } else if (command === 'import') importFile(db, settings, cwd, args);
    else if (command === 'help') out.push(`${HELP}\n`);
    else throw new Error(`unknown command or invalid arguments:  "${command}". Enter ".help" for help`);
  };

  function runInput(text) {
    for (const item of splitStatements(text)) {
      if (quit) return;
      checkAbort();
      if (item.kind === 'dot') runDot(item.text);
      else runSql(item.text);
    }
  }

  return { out, runInput, get quit() { return quit; } };
}

const toBytes = (buffer) => new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);

function emptyDatabase(SQL) {
  const empty = new SQL.Database();
  try {
    return empty.export();
  } finally {
    empty.close();
  }
}

const sameBytes = (a, b) => a.byteLength === b.byteLength && a.every((byte, index) => byte === b[index]);

export async function sqliteBuiltin(argv, { cwd = '/workspace', stdin, signal } = {}) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    throw failure(`sqlite3: Error: ${error.message}`);
  }
  if (parsed.help) return `${HELP}\n`;
  const SQL = await loadEngine();
  if (parsed.version) {
    const probe = new SQL.Database();
    try {
      const [version, source] = selectRows(probe, 'SELECT sqlite_version(), sqlite_source_id()')[0];
      return `${version} ${source}\n`;
    } finally {
      probe.close();
    }
  }
  const memory = parsed.file === null || parsed.file === '' || parsed.file === ':memory:';
  const path = memory ? null : posix.resolve(cwd, parsed.file);
  const input = parsed.sql.length ? null : typeof stdin === 'string' ? stdin : stdin ? new TextDecoder().decode(stdin) : '';
  if (input !== null && !input.trim() && !parsed.cmds.length) throw failure(USAGE);
  let original = null;
  if (path) {
    if (fs.existsSync(path)) original = new Uint8Array(toBytes(fs.readFileSync(path)));
    else if (!fs.existsSync(posix.dirname(path))) throw failure('Error: unable to open database file');
  }
  const db = original?.byteLength ? new SQL.Database(original) : new SQL.Database();
  const session = createSession({ db, settings: parsed.settings, cwd, parsed, signal });
  let failed = null;
  try {
    for (const command of parsed.cmds) {
      if (!session.quit) session.runInput(command);
    }
    if (input !== null) {
      if (!session.quit) session.runInput(input);
    } else {
      for (const command of parsed.sql) {
        if (session.quit) break;
        session.runInput(command);
      }
    }
  } catch (error) {
    failed = error;
  }
  try {
    if (path && !parsed.readonly) {
      const bytes = db.export();
      const baseline = original?.byteLength ? original : emptyDatabase(SQL);
      if (!sameBytes(bytes, baseline)) fs.writeFileSync(path, bytes);
    }
  } catch (error) {
    failed ??= error;
  } finally {
    db.close();
  }
  const text = session.out.join('');
  if (failed) {
    if (failed.exitCode !== undefined) throw Object.assign(failed, { stdout: `${text}${failed.stdout}` });
    throw failure(`Error: ${failed.message}`, 1, text);
  }
  return text;
}
