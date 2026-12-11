import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { register: async () => ({}), ready: Promise.resolve({}), controller: {} } } });

const { fsOp } = await import('../web/fx-fs-ops.js');
const { createFxHostTools } = await import('../web/fx-host-tools.js');
const { compileGlob, extractStaticBase } = await import('../web/fx-glob.js');

const host = { fsOp: async (payload) => fsOp(payload) };
const tools = () => Object.fromEntries(createFxHostTools(host).map((tool) => [tool.name, tool]));
let counter = 0;
const workdir = () => `ft${(counter += 1)}`;
const put = (path, content) => fsOp({ op: 'write', path, content });
const stripFacts = (text) => text.replace(/\[file: [^\]]*\]\n/, '');
const failure = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.message;
  }
  return assert.fail('expected a failure');
};

test('glob patterns follow gmfx: no braces, basename-only without a slash, ** is zero or more segments', () => {
  const matches = (pattern, path) => compileGlob(pattern).matches(path);
  assert.equal(matches('**/*.zig', 'main.zig'), true);
  assert.equal(matches('**/*.zig', 'src/core/main.zig'), true);
  assert.equal(matches('*.zig', 'src/main.zig'), true);
  assert.equal(matches('file?.zig', 'dir/file1.zig'), true);
  assert.equal(matches('file?.zig', 'dir/file12.zig'), false);
  assert.equal(matches('foo\\bar.txt', 'src/foo\\bar.txt'), true);
  assert.equal(matches('src/*.zig', 'src/main.zig'), true);
  assert.equal(matches('src/*.zig', 'src/core/main.zig'), false);
  assert.equal(matches('src/*.zig', 'lib/src/main.zig'), false);
  assert.equal(matches('**', ''), true);
  assert.equal(matches('src/', 'src'), true);
  assert.equal(matches('src/**', 'src'), true);
  assert.equal(matches('src/**/main.zig', 'src/main.zig'), true);
  assert.equal(matches('src/**/main.zig', 'src/core/nested/main.zig'), true);
  assert.equal(matches('src/**/main.zig', 'lib/src/core/main.zig'), false);
  assert.equal(matches('*.{js,ts}', 'a.js'), false);
  assert.throws(() => compileGlob('a'.repeat(4097)), /glob_files field "pattern" must be at most 4096 bytes/);
  assert.deepEqual(extractStaticBase('src/core/*.zig'), { base: 'src/core', pattern: '*.zig' });
  assert.deepEqual(extractStaticBase('*.zig'), { base: '', pattern: '*.zig' });
  assert.deepEqual(extractStaticBase('docs/readme.md'), { base: 'docs', pattern: 'readme.md' });
});

test('read_file prints gmfx numbered lines with a file facts header', async () => {
  const dir = workdir();
  put(`${dir}/notes/today.txt`, 'hello\n');
  const body = await tools().read_file.execute({ path: `${dir}/notes/today.txt` }, {});
  assert.equal(stripFacts(body), `<path>${dir}/notes/today.txt</path>\n<content>\n1\thello\n</content>`);
  assert.match(body, /\n\[file: 6 bytes, 1 line, modified \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\]\n/);
  put(`${dir}/empty.txt`, '');
  assert.equal(stripFacts(await tools().read_file.execute({ path: `${dir}/empty.txt` }, {})), `<path>${dir}/empty.txt</path>\n<content>\n</content>`);
});

test('read_file pages with start_line, line_offset and line_count and ends with the gmfx sentinels', async () => {
  const dir = workdir();
  put(`${dir}/a.txt`, 'one\ntwo\nthree\n');
  const read = (input) => tools().read_file.execute({ path: `${dir}/a.txt`, ...input }, {}).then(stripFacts);
  assert.equal(await read({ start_line: 2 }), `<path>${dir}/a.txt</path>\n<content>\n2\ttwo\n3\tthree\n... [showing 2 of 3 lines; the read ends at the last line, 3.]\n</content>`);
  assert.equal(await read({ start_line: 1, line_count: 1 }), `<path>${dir}/a.txt</path>\n<content>\n1\tone\n... [showing 1 of 3 lines; 2 more after line 1; pass start_line=2 to continue.]\n</content>`);
  assert.equal(await read({ line_offset: -2 }), `<path>${dir}/a.txt</path>\n<content>\n2\ttwo\n3\tthree\n... [showing 2 of 3 lines; the read ends at the last line, 3.]\n</content>`);
  assert.equal(await read({ start_line: 5 }), `<path>${dir}/a.txt</path>\n<content>\n... [start_line 5 is beyond end of file; total lines 3]\n</content>`);
});

test('read_file cuts a long line at 2000 bytes and names the column_offset that continues it', async () => {
  const dir = workdir();
  put(`${dir}/long.txt`, `${'x'.repeat(2500)}\n`);
  const body = stripFacts(await tools().read_file.execute({ path: `${dir}/long.txt` }, {}));
  assert.ok(body.includes(`1\t${'x'.repeat(2000)}... (line truncated; pass start_line=1, column_offset=2000 to continue it)\n`));
  assert.ok(body.includes('... [showing 1 of 1 lines; the read ends at the last line, 1; each cut line names the column_offset that continues it.]\n'));
  const rest = stripFacts(await tools().read_file.execute({ path: `${dir}/long.txt`, start_line: 1, column_offset: 2000 }, {}));
  assert.ok(rest.includes(`1\t${'x'.repeat(500)}\n`));
});

test('read_file answers an unchanged repeat read, honours force and a different range, and redacts env values', async () => {
  const dir = workdir();
  put(`${dir}/a.txt`, 'one\ntwo\n');
  const all = tools();
  await all.read_file.execute({ path: `${dir}/a.txt` }, { step: 1 });
  assert.equal(await all.read_file.execute({ path: `${dir}/a.txt` }, { step: 3 }), `<path>${dir}/a.txt</path>\n<content>unchanged since your last read at step 1 (now step 3); pass \`force: true\` to read again</content>`);
  assert.match(await all.read_file.execute({ path: `${dir}/a.txt`, force: true }, { step: 4 }), /1\tone\n2\ttwo\n/);
  assert.match(await all.read_file.execute({ path: `${dir}/a.txt`, start_line: 2 }, { step: 5 }), /2\ttwo\n/);
  put(`${dir}/.env`, '# top\nAPI_KEY=sk-live-123\nexport TOKEN="abc def"\n');
  const env = await all.read_file.execute({ path: `${dir}/.env` }, { step: 6 });
  assert.match(env, /2\tAPI_KEY=<redacted>\n3\texport TOKEN=<redacted>\n/);
  assert.doesNotMatch(env, /sk-live/);
});

test('read_file fails with the gmfx JSON and omits binary files', async () => {
  const dir = workdir();
  const message = await failure(tools().read_file.execute({ path: `${dir}/missing.txt` }, {}));
  assert.deepEqual(JSON.parse(message), { error: { type: 'tool_execution_failed', tool_name: 'read_file', message: 'read_file failed', details: { field: 'path', path: `/workspace/${dir}/missing.txt`, error: 'FileNotFound' }, suggestion: 'Run glob_files to discover matching paths, or check the path relative to the workspace.' } });
  fsOp({ op: 'write', path: `${dir}/bin.dat`, base64: btoa('\u0000\u0001\u0002') });
  assert.equal(await tools().read_file.execute({ path: `${dir}/bin.dat` }, {}), `<path>${dir}/bin.dat</path>\n<content>binary or non-utf8 file omitted (3 bytes)</content>`);
  assert.deepEqual(JSON.parse(await failure(tools().read_file.execute({ path: dir }, {}))).error.details.error, 'NotRegularFile');
});

test('read_file decode errors use the gmfx wording', async () => {
  const t = tools();
  assert.equal(await failure(t.read_file.execute({}, {})), 'read_file requires string field "path"');
  assert.equal(await failure(t.read_file.execute({ path: 3 }, {})), 'read_file field "path" must be a string');
  assert.equal(await failure(t.read_file.execute({ path: 'a', start_line: 0 }, {})), 'read_file field "start_line" must be a positive integer');
  assert.equal(await failure(t.read_file.execute({ path: 'a', column_offset: -1 }, {})), 'read_file field "column_offset" must be a non-negative integer');
  assert.equal(await failure(t.read_file.execute({ path: 'a', line_offset: 0 }, {})), 'read_file field "line_offset" must be a non-zero integer; negative values read from the end of the file');
  assert.equal(await failure(t.read_file.execute({ path: 'a', start_line: 1, line_offset: 2 }, {})), 'read_file accepts start_line or line_offset, not both');
  assert.equal(await failure(t.read_file.execute({ path: '  ' }, {})), 'read_file field "path" must not be empty');
  assert.equal(await failure(t.read_file.execute({ path: 'a', force: 'yes' }, {})), 'read_file field "force" must be a boolean');
  assert.equal(await failure(t.read_file.execute({ path: 'a', extra: 1 }, {})), 'read_file does not take argument "extra"; accepted fields: path, start_line, line_count, line_offset, column_offset, n_lines, max_chars, force');
  assert.equal(await failure(t.read_file.execute([], {})), 'read_file arguments must be an object');
});

test('write_file reports wrote, appends, flags a no-op and warns when the new content is under half the old', async () => {
  const dir = workdir();
  const t = tools();
  assert.equal(await t.write_file.execute({ path: `${dir}/notes.txt`, content: 'content' }, {}), `wrote ${dir}/notes.txt (7 bytes)`);
  assert.equal(await t.write_file.execute({ path: `${dir}/notes.txt`, content: 'content' }, {}), `No changes to ${dir}/notes.txt; it already contains the requested content`);
  assert.equal(await t.write_file.execute({ path: `${dir}/notes.txt`, content: '!', mode: 'append' }, {}), `wrote ${dir}/notes.txt (8 bytes)`);
  assert.equal(fsOp({ op: 'read', path: `${dir}/notes.txt` }).text, 'content!');
  assert.equal(await t.write_file.execute({ path: `${dir}/notes.txt`, content: 'abc' }, {}), `wrote ${dir}/notes.txt (3 bytes)\nshrink_warning: the new content is 3 bytes, less than half of the 8 bytes it replaced; read the file to confirm nothing was dropped`);
  assert.equal(await failure(t.write_file.execute({ path: 'a', content: 'b', mode: 'replace' }, {})), 'write_file field "mode" must be one of overwrite, append');
  assert.equal(await failure(t.write_file.execute({ path: 'a' }, {})), 'write_file requires string field "content"');
  assert.equal(await failure(t.write_file.execute({ path: 'a', content: 'x'.repeat(4 * 1024 * 1024 + 1) }, {})), 'write_file failed: content exceeds the 4 MiB preparation limit');
});

test('edit_file reports edited with the new size and the gmfx failures', async () => {
  const dir = workdir();
  put(`${dir}/a.txt`, 'one two one\n');
  const t = tools();
  assert.equal(await failure(t.edit_file.execute({ path: `${dir}/a.txt`, old_string: 'one', new_string: 'uno' }, {})), 'edit_file failed: old_string is not unique (found 2 occurrences), provide more context');
  assert.equal(await t.edit_file.execute({ path: `${dir}/a.txt`, old_string: 'one', new_string: 'uno', replace_all: true }, {}), `edited ${dir}/a.txt (12 bytes)`);
  assert.equal(fsOp({ op: 'read', path: `${dir}/a.txt` }).text, 'uno two uno\n');
  assert.equal(await failure(t.edit_file.execute({ path: `${dir}/a.txt`, old_string: 'q', new_string: 'z' }, {})), 'edit_file failed: old_string not found in file. Re-read the file to see its current contents; if the change is already applied, do not retry this edit.');
  assert.equal(await failure(t.edit_file.execute({ path: `${dir}/a.txt`, old_string: 'q', new_string: 'q' }, {})), 'edit_file failed: old_string and new_string are identical');
  assert.equal(await failure(t.edit_file.execute({ path: `${dir}/none.txt`, old_string: 'q', new_string: 'z' }, {})), 'file mutation preparation failed: approved filesystem identity changed');
  assert.equal(await failure(t.edit_file.execute({ path: 'a', old_string: 'q', new_string: 'z', replace_all: 'x' }, {})), 'edit_file field "replace_all" must be a boolean');
});

test('glob_files prints the gmfx listing, counts, pages and skips ignored and hidden files', async () => {
  const dir = workdir();
  put(`${dir}/src/a.js`, 'a');
  put(`${dir}/src/b.js`, 'bb');
  put(`${dir}/src/c.txt`, 'c');
  put(`${dir}/node_modules/x.js`, 'x');
  put(`${dir}/.hidden/y.js`, 'y');
  put(`${dir}/.gitignore`, 'c.txt\n');
  const t = tools();
  assert.equal(await t.glob_files.execute({ pattern: '**/*.js', path: dir }, {}), `[glob] 2 matches for **/*.js\n - ${dir}/src/a.js\n - ${dir}/src/b.js\n`);
  assert.equal(await t.glob_files.execute({ pattern: '**/*.js', path: dir, mode: 'count' }, {}), '[glob] count 2 matches for **/*.js\n');
  assert.equal(await t.glob_files.execute({ pattern: '**/*.js', path: dir, include_ignored: true, mode: 'count' }, {}), '[glob] count 4 matches for **/*.js\n');
  assert.equal(await t.glob_files.execute({ pattern: '**/*.ts', path: dir }, {}), '[glob] no matches for **/*.ts\n');
  assert.equal(await t.glob_files.execute({ pattern: '**/*.js', path: dir, head_limit: 1 }, {}), `[glob] 1 matches for **/*.js\n - ${dir}/src/a.js\n... more matches after this page; pass offset=1 to continue\n`);
  assert.equal(await t.glob_files.execute({ pattern: '**/*.js', path: dir, head_limit: 1, offset: 1 }, {}), `[glob] 1 matches for **/*.js\n - ${dir}/src/b.js\n`);
  assert.equal(await t.glob_files.execute({ pattern: 'src/*.js', path: dir }, {}), `[glob] 2 matches for src/*.js\n - ${dir}/src/a.js\n - ${dir}/src/b.js\n`);
  assert.match(await t.glob_files.execute({ pattern: 'src/b.js', path: dir }, {}), new RegExp(`^\\[glob\\] 1 matches for src/b.js\\n - ${dir}/src/b.js\\n   2 bytes, 1 line, modified \\d{4}-`));
  assert.equal(await t.glob_files.execute({ pattern: 'src/*', kind: 'dir', path: dir }, {}), '[glob] no matches for src/*\n');
  assert.equal(await t.glob_files.execute({ pattern: '*', kind: 'dir', path: dir }, {}), `[glob] 1 matches for *\n - ${dir}/src/\n`);
  const unlisted = await t.glob_files.execute({ pattern: 'src/c.txt', path: dir }, {});
  assert.match(unlisted, /^\[glob\] 1 matches for src\/c\.txt\n - .*src\/c\.txt\n {3}1 byte, 1 line, modified \S+\n\.\.\. this file exists but the default listing leaves it out as ignored or hidden; pass include_ignored=true to list such files\n$/);
});

test('glob_files decode errors use the gmfx wording', async () => {
  const t = tools();
  assert.equal(await failure(t.glob_files.execute({ path: '.' }, {})), 'glob_files requires string field "pattern"');
  assert.equal(await failure(t.glob_files.execute({ pattern: '*', mode: 'files' }, {})), 'glob_files field "mode" must be one of matches, count');
  assert.equal(await failure(t.glob_files.execute({ pattern: '*', kind: 'folder' }, {})), 'glob_files field "kind" must be one of file, dir, any');
  assert.equal(await failure(t.glob_files.execute({ pattern: '*', head_limit: -1 }, {})), 'glob_files field "head_limit" must be a non-negative integer');
  assert.equal(await failure(t.glob_files.execute({ pattern: '*', include_ignored: 'yes' }, {})), 'glob_files field "include_ignored" must be a boolean');
  assert.equal(await failure(t.glob_files.execute({ pattern: '*', path: 'nowhere-at-all' }, {})), 'Unable to resolve glob search root: nowhere-at-all (FileNotFound)');
});

test('grep_files prints gmfx match lines, context, files and count modes, paging and the regex fallback note', async () => {
  const dir = workdir();
  put(`${dir}/one.txt`, 'before\nneedle here\nafter\n');
  put(`${dir}/two.txt`, 'needle one\nplain\nneedle two\n');
  const t = tools();
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: `${dir}/one.txt` }, {}), `[grep] 1 matches for needle\n - ${dir}/one.txt:2: needle here\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: `${dir}/one.txt`, '-n': false }, {}), `[grep] 1 matches for needle\n - ${dir}/one.txt: needle here\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: `${dir}/one.txt`, context_lines: 1 }, {}), `[grep] 1 matches for needle\n   ${dir}/one.txt:1- before\n - ${dir}/one.txt:2: needle here\n   ${dir}/one.txt:3- after\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'NEEDLE', path: `${dir}/one.txt`, '-i': true }, {}), `[grep] 1 matches for NEEDLE\n - ${dir}/one.txt:2: needle here\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, output_mode: 'files_with_matches' }, {}), `[grep] 2 files with matches for needle\n - ${dir}/one.txt\n - ${dir}/two.txt\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, output_mode: 'count_matches' }, {}), `[grep] Found 3 total occurrences across 2 files for needle\n${dir}/one.txt:1\n${dir}/two.txt:2\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, head_limit: 1, offset: 1 }, {}), `[grep] 1 matches for needle (showing 2-2 of 3)\n - ${dir}/two.txt:1: needle one\n... more matches available; use offset 2 to continue\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'absent', path: dir }, {}), '[grep] no matches for absent\n');
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, type: 'md' }, {}), '[grep] no matches for needle\n');
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, include: 'two.*', output_mode: 'files_with_matches' }, {}), `[grep] 1 files with matches for needle\n - ${dir}/two.txt\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'ne+dle', path: `${dir}/two.txt`, output_mode: 'files_with_matches' }, {}), `[grep] 1 files with matches for ne+dle\n - ${dir}/two.txt\n... no literal match for the pattern; matched as a regular expression\n`);
  assert.equal(await t.grep_files.execute({ pattern: '(unclosed', path: `${dir}/two.txt`, regex: true }, {}), '[grep] no matches for (unclosed\n... the pattern is not a valid regular expression; searched as literal text\n');
});

test('grep_files honours include_ignored, multiline, word and the decode errors', async () => {
  const dir = workdir();
  put(`${dir}/node_modules/lib.js`, 'needle\n');
  put(`${dir}/doc.md`, 'alpha\nomega\nneedles\n');
  const t = tools();
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir }, {}), `[grep] 1 matches for needle\n - ${dir}/doc.md:3: needles\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, word: true }, {}), '[grep] no matches for needle\n');
  assert.equal(await t.grep_files.execute({ pattern: 'needle', path: dir, include_ignored: true, output_mode: 'files_with_matches' }, {}), `[grep] 2 files with matches for needle\n - ${dir}/doc.md\n - ${dir}/node_modules/lib.js\n`);
  assert.equal(await t.grep_files.execute({ pattern: 'alpha\\nomega', path: dir, multiline: true, output_mode: 'count_matches' }, {}), `[grep] Found 1 total occurrences across 1 files for alpha\\nomega\n${dir}/doc.md:1\n`);
  assert.equal(await failure(t.grep_files.execute({ pattern: 'x', literal: true, regex: true }, {})), 'grep_files takes "literal" or "regex", not both: literal finds the exact text, regex treats the pattern as a regular expression');
  assert.equal(await failure(t.grep_files.execute({ pattern: 'x', '-i': 'yes' }, {})), 'grep_files field "-i" must be a boolean');
  assert.equal(await failure(t.grep_files.execute({ pattern: 'x', type: 'rb' }, {})), 'grep_files field "type" must be one of c, cpp, go, java, js, json, md, py, rust, ts, zig');
  assert.equal(await failure(t.grep_files.execute({ pattern: 'x', output_mode: 'lines' }, {})), 'grep_files field "output_mode" must be one of content, files_with_matches, count_matches');
  assert.equal(await failure(t.grep_files.execute({ pattern: 'x', path: 'nowhere-at-all' }, {})), 'Unable to resolve grep search root: nowhere-at-all (FileNotFound)');
  assert.equal(await failure(t.grep_files.execute({ pattern: 'x', head_limit: 'five' }, {})), 'grep_files field "head_limit" must be a non-negative integer');
});

test('fsOp walk skips gmfx default names, hidden folders and .gitignore entries unless asked', () => {
  const dir = workdir();
  for (const path of ['src/a.js', 'dist/b.js', 'coverage/c.js', 'build/d.js', '.cache/e.js', 'logs/f.log', 'logs/keep.js', '.hidden-file']) put(`${dir}/${path}`, 'x');
  put(`${dir}/.gitignore`, '*.log\n');
  assert.deepEqual(fsOp({ op: 'walk', path: dir }).files, ['.gitignore', '.hidden-file', 'logs/keep.js', 'src/a.js']);
  assert.deepEqual(fsOp({ op: 'walk', path: dir, includeIgnored: true }).files, ['.cache/e.js', '.gitignore', '.hidden-file', 'build/d.js', 'coverage/c.js', 'dist/b.js', 'logs/f.log', 'logs/keep.js', 'src/a.js']);
  assert.deepEqual(fsOp({ op: 'walk', path: dir, includeHidden: true }).files.includes('.cache/e.js'), true);
});
