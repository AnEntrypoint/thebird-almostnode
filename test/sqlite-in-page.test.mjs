import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fs from '../web/shims/fs.js';
import {
  applyMode,
  defaultSettings,
  formatReal,
  formatRows,
  parseArgs,
  setWasmLoader,
  splitStatements,
  sqliteBuiltin,
  tokenizeDot,
} from '../web/sqlite-in-page.js';

const wasm = new URL('../web/vendor/sqlite/sql-wasm.wasm', import.meta.url);
setWasmLoader(async () => readFileSync(wasm));

const run = (argv, options = {}) => sqliteBuiltin(argv, { cwd: '/', ...options });
const settings = (patch) => ({ ...defaultSettings(), ...patch });
const failureOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a failure');
};

test('parseArgs reads options, file and SQL arguments', () => {
  const parsed = parseArgs(['-header', '-csv', '-separator', '\\t', '-cmd', '.tables', 'my.db', 'select 1', 'select 2']);
  assert.equal(parsed.file, 'my.db');
  assert.deepEqual(parsed.sql, ['select 1', 'select 2']);
  assert.deepEqual(parsed.cmds, ['.tables']);
  assert.equal(parsed.settings.header, true);
  assert.equal(parsed.settings.mode, 'csv');
  assert.equal(parsed.settings.colSep, '\t');
  assert.equal(parseArgs([]).file, null);
  assert.equal(parseArgs(['--version']).version, true);
  assert.throws(() => parseArgs(['-bogus']), /unknown option: -bogus/);
  assert.throws(() => parseArgs(['-separator']), /missing argument/);
});

test('applyMode sets the separators the real CLI uses', () => {
  const state = defaultSettings();
  applyMode(state, 'csv', { dotCommand: true });
  assert.equal(state.colSep, ',');
  assert.equal(state.rowSep, '\r\n');
  applyMode(state, 'tabs');
  assert.equal(state.colSep, '\t');
  applyMode(state, 'list');
  assert.equal(state.colSep, '|');
  assert.throws(() => applyMode(state, 'nope'), /mode should be one of/);
});

test('splitStatements separates SQL and dot commands', () => {
  const items = splitStatements("select 'a;b'; select 2;\n.tables\ncreate table t(a);\n-- note;\nselect 3");
  assert.deepEqual(items.map((item) => item.kind), ['sql', 'sql', 'dot', 'sql', 'sql']);
  assert.equal(items[0].text, "select 'a;b';");
  assert.equal(items[2].text, '.tables');
  assert.equal(items[4].text, '-- note;\nselect 3');
});

test('splitStatements keeps a trigger body in one statement', () => {
  const trigger = 'create trigger g after insert on t begin update t set a = 1; insert into u values (1); end;';
  const items = splitStatements(`${trigger}\nselect 1;`);
  assert.equal(items.length, 2);
  assert.equal(items[0].text, trigger);
});

test('splitStatements does not treat a leading dot inside a statement as a command', () => {
  const items = splitStatements('select 1\n.5;');
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'sql');
});

test('tokenizeDot honours quotes', () => {
  assert.deepEqual(tokenizeDot('.separator "a b" \'c\''), ['.separator', 'a b', 'c']);
});

test('formatReal matches sqlite %!.15g', () => {
  assert.equal(formatReal(1), '1.0');
  assert.equal(formatReal(2.5), '2.5');
  assert.equal(formatReal(0.1), '0.1');
  assert.equal(formatReal(1 / 3), '0.333333333333333');
  assert.equal(formatReal(1e20), '1.0e+20');
  assert.equal(formatReal(1.5e-7), '1.5e-07');
  assert.equal(formatReal(-123456789012345), '-123456789012345.0');
  assert.equal(formatReal(100), '100.0');
  assert.equal(formatReal(Infinity), 'Inf');
});

test('formatRows list mode prints NULL as empty and honours the header', () => {
  const data = { columns: ['a', 'b'], rows: [[1n, null], ['x', 2.5]] };
  assert.equal(formatRows(data, settings()), '1|\nx|2.5\n');
  assert.equal(formatRows(data, settings({ header: true })), 'a|b\n1|\nx|2.5\n');
  assert.equal(formatRows(data, settings({ colSep: ', ' })), '1, \nx, 2.5\n');
  assert.equal(formatRows({ columns: ['a'], rows: [] }, settings({ header: true })), '');
});

test('formatRows csv quotes per RFC 4180', () => {
  const data = { columns: ['x,y', 'z'], rows: [['a,b', 'say "hi"'], ['line\nbreak', null]] };
  assert.equal(formatRows(data, settings({ mode: 'csv', colSep: ',', header: true })), '"x,y",z\n"a,b","say ""hi"""\n"line\nbreak",\n');
});

test('formatRows json prints one object per line', () => {
  const data = { columns: ['a', 'b'], rows: [[1n, 'x"y'], [2.5, null]] };
  assert.equal(formatRows(data, settings({ mode: 'json' })), '[{"a":1,"b":"x\\"y"},\n{"a":2.5,"b":null}]\n');
});

test('formatRows line and column modes', () => {
  const data = { columns: ['id', 'name'], rows: [[1n, 'ann'], [2n, 'bo']] };
  assert.equal(formatRows(data, settings({ mode: 'line' })), '  id = 1\nname = ann\n\n  id = 2\nname = bo\n');
  assert.equal(formatRows(data, settings({ mode: 'column', header: true })), 'id  name\n--  ----\n1   ann \n2   bo  \n');
  assert.equal(formatRows(data, settings({ mode: 'column' })), '1   ann \n2   bo  \n');
});

test('in-memory queries run in order', async () => {
  assert.equal(await run([':memory:', 'select 1; select 2.0, null, \'t\'']), '1\n2.0||t\n');
  assert.equal(await run([':memory:'], { stdin: 'select 4;' }), '4\n');
  assert.equal(await run([':memory:', 'select 1'], { stdin: 'select 4;' }), '1\n');
  assert.equal(await run([], { stdin: 'select 4; select 5;\n' }), '4\n5\n');
  assert.equal(await run(['-header', '-csv'], { stdin: "select 1 as a, 'x,y' as b" }), 'a,b\n1,"x,y"\n');
});

test('-version prints the SQLite version', async () => {
  assert.match(await run(['-version']), /^3\.\d+\.\d+ /);
});

test('-help prints usage and no input prints a usage error', async () => {
  assert.match(await run(['-help']), /^Usage: sqlite3/);
  const error = await failureOf(run([':memory:']));
  assert.equal(error.exitCode, 1);
  assert.match(error.stdout, /^Usage: sqlite3/);
});

test('SQL errors become exit code 1 with the message on stdout', async () => {
  const error = await failureOf(run([':memory:', 'select 1', 'selec 2']));
  assert.equal(error.exitCode, 1);
  assert.equal(error.stdout, '1\nError: near "selec": syntax error\n');
  const missing = await failureOf(run([':memory:', 'select * from nope']));
  assert.equal(missing.stdout, 'Error: no such table: nope\n');
  const option = await failureOf(run(['-bogus']));
  assert.equal(option.exitCode, 1);
  assert.match(option.stdout, /unknown option: -bogus/);
});

test('a database file is written back only when it changed', async () => {
  fs.mkdirSync('/work', { recursive: true });
  assert.equal(await run(['/work/a.db', 'create table t(a, b); insert into t values (1, \'x\'), (2, null)']), '');
  assert.ok(fs.existsSync('/work/a.db'));
  const before = fs.readFileSync('/work/a.db');
  assert.equal(await run(['a.db', 'select * from t'], { cwd: '/work' }), '1|x\n2|\n');
  assert.deepEqual(fs.readFileSync('/work/a.db'), before);
  fs.writeFileSync('/work/a.db', before);
  const revision = fs.currentRevision();
  await run(['/work/a.db', 'select count(*) from t']);
  assert.deepEqual(fs.changedSince(revision), []);
  await run(['/work/a.db', 'insert into t values (3, \'z\')']);
  assert.equal(await run(['/work/a.db', 'select count(*) from t']), '3\n');
});

test('a query that never writes does not create the file', async () => {
  await run(['/work/none.db', 'select 1']);
  assert.equal(fs.existsSync('/work/none.db'), false);
});

test('a missing directory and a non-database file are reported', async () => {
  const missing = await failureOf(run(['/nowhere/x.db', 'select 1']));
  assert.match(missing.stdout, /unable to open database file/);
  fs.writeFileSync('/work/text.db', 'this is not a database file at all, just text padding.');
  const bad = await failureOf(run(['/work/text.db', 'select * from sqlite_schema']));
  assert.match(bad.stdout, /Error: file is not a database/);
});

test('dot commands', async () => {
  const script = [
    'create table people(id integer primary key, name text);',
    "insert into people values (1, 'ann'), (2, 'bo');",
    'create view v as select name from people;',
    '.tables',
    '.schema people',
    '.headers on',
    '.mode csv',
    'select * from people;',
    '.mode json',
    'select id from people;',
    '.separator ;',
    '.mode list',
    '.separator ::',
    'select id, name from people;',
    '.quit',
    'select 99;',
  ].join('\n');
  assert.equal(
    await run([], { stdin: script }),
    'people  v     \nCREATE TABLE people(id integer primary key, name text);\nid,name\r\n1,ann\r\n2,bo\r\n[{"id":1},\n{"id":2}]\nid::name\n1::ann\n2::bo\n',
  );
});

test('.dump reproduces schema and rows', async () => {
  const out = await run([], { stdin: "create table t(a, b text);\ninsert into t values (1, 'it''s'), (2.5, null);\ncreate index ti on t(a);\n.dump" });
  assert.equal(
    out,
    "PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\nCREATE TABLE t(a, b text);\nINSERT INTO t VALUES(1,'it''s');\nINSERT INTO t VALUES(2.5,NULL);\nCREATE INDEX ti on t(a);\nCOMMIT;\n",
  );
});

test('.read runs a script file and .dump output round trips', async () => {
  const dump = await run([], { stdin: "create table t(a); insert into t values (7);\n.dump" });
  fs.writeFileSync('/work/dump.sql', dump);
  assert.equal(await run([], { stdin: '.read /work/dump.sql\nselect a from t;' }), '7\n');
  const error = await failureOf(run([], { stdin: '.read /work/missing.sql' }));
  assert.match(error.stdout, /cannot open/);
});

test('-cmd runs before the SQL arguments and unknown dot commands fail', async () => {
  assert.equal(await run(['-cmd', '.headers on', ':memory:', 'select 1 as n']), 'n\n1\n');
  const error = await failureOf(run([':memory:', '.bogus']));
  assert.match(error.stdout, /unknown command or invalid arguments/);
});

test('an aborted signal cancels the command with exit code 130', async () => {
  const controller = new AbortController();
  controller.abort();
  const error = await failureOf(run([':memory:', 'select 1'], { signal: controller.signal }));
  assert.equal(error.exitCode, 130);
  assert.match(error.stdout, /cancelled/);
});
