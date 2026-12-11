import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  THEMES, blockGapRows, commandDisplay, describeCall, describeResult, diffStats, encodeTerminalSafe, encodeTerminalSafeInline,
  footerGapRows, formatCancellation, formatGroupHeader, formatGroupRow, formatNotice, formatToolCall, formatToolGroup,
  formatToolResult, formatToolStatusPreview, formatUserBlock, formatWelcome, graphemeWidth, groupSummaryText, highlightShell,
  noticeKind, clipSummary, stripAnsi, terminalSafe, textWidth, themeFor,
} from '../web/fx-transcript-format.js';

const RESET = '\x1b[0m';
const dark = THEMES.dark;
const light = THEMES.light;
const bare = { ...dark, noticeLabel: '[L]', success: '[S]', warning: '[W]', danger: '[E]', dim: '[D]', noticeText: '\x1b[37m' };

test('user message card matches the gmfx single and multi line rows', () => {
  assert.equal(formatUserBlock('hello', { cols: 80 }), '\x1b[38;5;255m┃\x1b[0m \x1b[1mhello\x1b[0m');
  assert.equal(
    formatUserBlock('line one\nline two\n', { cols: 80 }),
    '\x1b[38;5;255m┃\x1b[0m \x1b[1mline one\x1b[0m\n\x1b[38;5;255m┃\x1b[0m \x1b[1mline two\x1b[0m',
  );
  assert.equal(formatUserBlock('hello', { cols: 80, light: true }), '\x1b[38;5;235m┃\x1b[0m \x1b[1mhello\x1b[0m');
});

test('user message card is empty without text or room', () => {
  assert.equal(formatUserBlock('', { cols: 80 }), '');
  assert.equal(formatUserBlock('\n\n', { cols: 80 }), '');
  assert.equal(formatUserBlock('hello', { cols: 2 }), '');
  assert.equal(formatUserBlock('hello', { cols: 0 }), '');
});

test('user message card wraps at the last space, then hard, then by one unit', () => {
  const rows = formatUserBlock('alpha beta gamma', { cols: 12 }).split('\n').map(stripAnsi);
  assert.deepEqual(rows, ['┃ alpha', '┃ beta gamma']);
  const hard = formatUserBlock('abcdefghijkl', { cols: 7 }).split('\n').map(stripAnsi);
  assert.deepEqual(hard, ['┃ abcde', '┃ fghij', '┃ kl']);
  const wide = formatUserBlock('日本語', { cols: 3 }).split('\n').map(stripAnsi);
  assert.deepEqual(wide, ['┃ 日', '┃ 本', '┃ 語']);
});

test('user message card keeps blank lines as rail-only rows and escapes controls', () => {
  assert.deepEqual(formatUserBlock('a\n\nb', { cols: 40 }).split('\n').map(stripAnsi), ['┃ a', '┃', '┃ b']);
  assert.equal(stripAnsi(formatUserBlock('x\x1b[2Jy', { cols: 40 })), '┃ x\\x1b[2Jy');
  assert.equal(formatUserBlock('a\r\nb', { cols: 40 }), formatUserBlock('a\nb', { cols: 40 }));
});

test('notices render glyph, topic label and body with the label and text styles', () => {
  assert.equal(
    formatNotice('error', 'bad thing', { cols: 80, topic: 'topic', theme: bare }),
    '[E]✗ topic:\x1b[0m\x1b[37m bad thing\x1b[0m',
  );
  assert.equal(formatNotice('information', 'hi', { cols: 80, theme: bare }), '[L]i \x1b[0m\x1b[37mhi\x1b[0m');
  assert.equal(formatNotice('success', 'ok', { cols: 80, theme: bare }), '[S]✓ \x1b[0m\x1b[37mok\x1b[0m');
  assert.equal(formatNotice('warning', 'w', { cols: 80, theme: bare }), '[W]! \x1b[0m\x1b[37mw\x1b[0m');
  assert.equal(formatNotice('cancelled', 'c', { cols: 80, theme: bare }), '[D]⊘ \x1b[0m\x1b[37mc\x1b[0m');
  assert.equal(formatNotice('neutral', 'n', { cols: 80, theme: bare }), '\x1b[37m* \x1b[0m\x1b[37mn\x1b[0m');
});

test('notices use the theme styles by default', () => {
  assert.equal(formatNotice('error', 'boom', { cols: 80 }), `${dark.danger}✗ ${RESET}${dark.noticeText}boom${RESET}`);
  assert.equal(formatNotice('information', 'boom', { cols: 80, light: true }), `${light.noticeLabel}i ${RESET}${light.noticeText}boom${RESET}`);
  assert.equal(dark.noticeLabel, '\x1b[1;38;5;252m');
  assert.equal(light.noticeText, '\x1b[38;5;241m');
});

test('notices trim trailing newlines and keep inner blank lines as bare resets', () => {
  assert.equal(formatNotice('neutral', 'a\n\nb\n', { cols: 80, theme: bare }), '\x1b[37m* \x1b[0m\x1b[37ma\x1b[0m\n  \x1b[37m\x1b[0m\x1b[0m\n  \x1b[37mb\x1b[0m');
});

test('notices wrap at spaces with a two column continuation indent', () => {
  const rows = formatNotice('information', 'alpha beta gamma delta', { cols: 14 }).split('\n').map(stripAnsi);
  assert.deepEqual(rows, ['i alpha beta', '  gamma delta']);
  for (const row of rows) assert.ok(textWidth(row) <= 14);
});

test('notices break long paths after a slash', () => {
  const rows = formatNotice('error', 'open /very/long/path/name.txt', { cols: 16 }).split('\n').map(stripAnsi);
  assert.ok(rows.length >= 2);
  for (const row of rows) assert.ok(textWidth(row) <= 16);
  assert.equal(rows.join('').replace(/\s/g, ''), '✗open/very/long/path/name.txt');
});

test('notice kinds follow the tone', () => {
  assert.equal(noticeKind('error'), 'error_notice');
  assert.equal(noticeKind('cancelled'), 'cancel_notice');
  for (const tone of ['information', 'success', 'warning', 'neutral']) assert.equal(noticeKind(tone), 'system_notice');
});

test('cancellation and welcome lines carry the gmfx bytes', () => {
  assert.equal(formatCancellation({}), `${dark.warning}▪${RESET} ${dark.hint}Cancelled${RESET} · What can fx do differently?`);
  assert.equal(formatWelcome({ name: 'gm', version: '1.2.3' }), `\x1b[1;38;5;255mgm${RESET}\x1b[38;5;245m v1.2.3 · Run /help for commands${RESET}\n\n`);
  assert.equal(formatWelcome({ light: true }), `\x1b[1;38;5;235mfx${RESET}\x1b[38;5;247m Run /help for commands${RESET}\n\n`);
});

test('block gaps default to one row and are zero for the grouped kinds', () => {
  assert.equal(blockGapRows('user_turn', 'assistant_turn'), 1);
  assert.equal(blockGapRows('assistant_turn', 'tool_status'), 1);
  assert.equal(blockGapRows('tool_status', 'tool_status'), 1);
  assert.equal(blockGapRows('tool_status', 'command_output'), 0);
  assert.equal(blockGapRows('command_output', 'command_output'), 0);
  assert.equal(blockGapRows('subagent_status', 'subagent_status'), 0);
  assert.equal(blockGapRows('command_output', 'tool_status'), 1);
});

test('footer gaps are one row below prose, tools and notices and none below user and welcome', () => {
  for (const kind of ['assistant_turn', 'turn_summary', 'tool_status', 'system_notice', 'error_notice', 'cancel_notice', 'subagent_status']) assert.equal(footerGapRows(kind), 1);
  for (const kind of ['user_turn', 'welcome']) assert.equal(footerGapRows(kind), 0);
});

test('shell highlighting matches the gmfx command rows', () => {
  const syntax = dark.syntax;
  assert.equal(highlightShell('zig build', syntax), '\x1b[38;5;252mzig\x1b[39m build');
  assert.equal(
    highlightShell('cat log.txt | head -80', syntax),
    '\x1b[38;5;252mcat\x1b[39m log.txt \x1b[38;5;252m|\x1b[39m \x1b[38;5;252mhead\x1b[39m \x1b[38;5;250m-80\x1b[39m',
  );
  assert.ok(highlightShell("printf 'hello world'", syntax).includes("\x1b[38;5;250m'hello world'\x1b[39m"));
  assert.equal(highlightShell('ls', syntax, '[B]'), '[B]\x1b[38;5;252mls\x1b[39m[B]');
});

test('shell highlighting covers variables, comments, redirects and keywords', () => {
  const syntax = dark.syntax;
  assert.equal(highlightShell('echo $HOME', syntax), '\x1b[38;5;252mecho\x1b[39m \x1b[38;5;252m$HOME\x1b[39m');
  assert.equal(highlightShell('ls # note', syntax), '\x1b[38;5;252mls\x1b[39m \x1b[38;5;245m# note\x1b[39m');
  assert.equal(highlightShell('a 2>&1', syntax), '\x1b[38;5;252ma\x1b[39m \x1b[38;5;250m2\x1b[39m\x1b[38;5;252m>&\x1b[39m\x1b[38;5;250m1\x1b[39m');
  assert.equal(highlightShell('if x', syntax), '\x1b[38;5;252mif\x1b[39m \x1b[38;5;252mx\x1b[39m');
  assert.equal(highlightShell('x "a $b c"', syntax), '\x1b[38;5;252mx\x1b[39m \x1b[38;5;250m"a \x1b[39m\x1b[38;5;252m$b\x1b[39m\x1b[38;5;250m c\x1b[39m\x1b[38;5;250m"\x1b[39m');
  assert.equal(highlightShell('plain', { ...syntax }).includes('plain'), true);
});

test('terminal safe encoding escapes controls and non printing code points', () => {
  assert.equal(terminalSafe('a\x1b[2Jb'), 'a\\x1b[2Jb');
  assert.equal(terminalSafe('a\nb\tc', '\n\t'), 'a\nb\tc');
  assert.equal(terminalSafe('\x7f\u009b'), '\\x7f\\u{009b}');
  assert.equal(encodeTerminalSafe('abcdefghij', 8), 'abcde...');
  assert.equal(encodeTerminalSafe('abc', 8), 'abc');
  assert.equal(encodeTerminalSafeInline('  a \n\n b\t', 20), 'a b');
});

test('display width counts wide, zero width and emoji clusters', () => {
  assert.equal(textWidth('abc'), 3);
  assert.equal(textWidth('日本'), 4);
  assert.equal(textWidth('é'), 1);
  assert.equal(textWidth('\x1b[31mred\x1b[0m'), 3);
  assert.equal(graphemeWidth('😀'), 2);
  assert.equal(graphemeWidth('​'), 0);
  assert.equal(graphemeWidth('👩‍💻'), 2);
});

test('clipSummary mirrors the gmfx clip rules', () => {
  assert.equal(clipSummary('abcdef', 6), 'abcdef');
  assert.equal(clipSummary('abcdef', 0), '');
  assert.equal(clipSummary('abcdef', 1), '…');
  assert.equal(clipSummary('abcdef', 4), 'abc…');
  assert.equal(clipSummary('\x1b[31mabcdef\x1b[0m', 4), '\x1b[31mabc…\x1b[0m');
  assert.equal(clipSummary('\x1b[31mabcdef', 4), '\x1b[31mabc…\x1b[0m');
});

test('tool status preview uses deterministic narrow markers', () => {
  assert.equal(formatToolStatusPreview('abcdefg', 1), 'a\n.');
  assert.equal(formatToolStatusPreview('abcdefg', 2), 'ab\n..');
  assert.equal(formatToolStatusPreview('abcdefg', 3), 'abc\n...');
  assert.equal(formatToolStatusPreview('abc', 0), '');
});

test('tool status preview keeps plain status that already fits', () => {
  assert.equal(formatToolStatusPreview('● Reading progress', 80), '● Reading progress');
  assert.equal(formatToolStatusPreview('first line\nsecond line', 80), 'first line\n  second line');
});

test('tool status preview wraps words and indents ordinary continuations', () => {
  assert.equal(formatToolStatusPreview('● Ran command with readable words that extend past line two', 24), '● Ran command with\n  readable words that...');
  assert.equal(
    formatToolStatusPreview('● Searched INTENTIONALLY_LONG_SEARCH_QUERY_TO_VERIFY_SECOND_LINE_CONTINUATION_INDENTATION_AND_ELLIPSIS', 24),
    '● Searched INTENTIONALLY\n  _LONG_SEARCH_QUERY_...',
  );
  assert.equal(formatToolStatusPreview('first command\nsecond command with a very long tail', 24), 'first command\n  second command with...');
});

test('tool status preview reasserts ANSI before the continuation row', () => {
  const source = '\x1b[38;5;252m●\x1b[0m\x1b[1m Ran\x1b[0m \x1b[38;5;245msleep waiting command words extend past line two\x1b[0m';
  const out = formatToolStatusPreview(source, 24);
  const [first, continuation] = out.split('\n');
  assert.ok(continuation.startsWith('\x1b[0m\x1b[38;5;252m\x1b[0m\x1b[1m\x1b[0m\x1b[38;5;245m  '));
  assert.ok(continuation.includes('\x1b[38;5;245m'));
  assert.ok(out.endsWith('...\x1b[0m'));
  assert.ok(textWidth(first) <= 24);
  assert.ok(textWidth(continuation) <= 24);
});

test('tool calls describe the gmfx action labels', () => {
  const cases = [
    ['read_file', { path: '/workspace/src/a.js' }, 'Reading', 'Read', 'src/a.js', 'read'],
    ['write_file', { path: 'a.txt', content: 'x' }, 'Writing', 'Wrote', 'a.txt', 'write'],
    ['edit_file', { path: 'a.txt' }, 'Editing', 'Edited', 'a.txt', 'edit'],
    ['glob_files', { pattern: '**/*.js' }, 'Matching', 'Matched', '**/*.js', 'list'],
    ['grep_files', { pattern: 'needle' }, 'Searching', 'Searched', 'needle', 'read'],
    ['Bash', { command: 'ls -la' }, 'Running', 'Ran', 'ls -la', 'command'],
  ];
  for (const [name, input, active, done, value, kind] of cases) {
    const call = describeCall({ name, input });
    assert.deepEqual([call.label, call.doneLabel, call.value, call.kind], [active, done, value, kind], name);
  }
});

test('tool calls fall back to the default value and to the MCP or unknown labels', () => {
  assert.equal(describeCall({ name: 'read_file', input: {} }).value, 'file');
  assert.equal(describeCall({ name: 'Bash', input: { command: '  ' } }).value, 'command');
  assert.equal(describeCall({ name: 'glob_files', input: {} }).value, 'pattern');
  const mcp = describeCall({ name: 'thebird_pane', input: {} });
  assert.deepEqual([mcp.label, mcp.doneLabel, mcp.value, mcp.kind], ['Running MCP', 'Ran MCP', 'thebird_pane', 'mcp']);
  const unknown = describeCall({ name: 'mystery', input: {} });
  assert.deepEqual([unknown.label, unknown.doneLabel, unknown.value, unknown.kind], ['Working', 'Completed', 'mystery', 'command']);
  assert.equal(describeCall({ name: 'run_code', input: { body: '\n  return await fx.read_file({})\n' } }).value, 'return await fx.read_file({})');
});

test('invalid arguments show the gmfx placeholder rows', () => {
  assert.equal(formatToolCall({ name: 'Bash', input: undefined }, { cols: 80 }), `● Working…${RESET}`);
  assert.equal(stripAnsi(formatToolResult({ name: 'Bash', input: undefined, content: 'x', isError: false }, { cols: 80 })), '● Completed tool call');
  assert.equal(stripAnsi(formatToolResult({ name: 'Bash', input: undefined, content: 'bad json', isError: true }, { cols: 80 })), '● Failed tool call: bad json');
});

test('active and completed status lines use the tool stdout style', () => {
  assert.equal(formatToolCall({ name: 'read_file', input: { path: 'a.js' } }, { cols: 80 }), `● Reading${RESET} \x1b[38;5;245ma.js${RESET}`);
  assert.equal(formatToolResult({ name: 'read_file', input: { path: 'a.js' }, content: 'x', isError: false }, { cols: 80 }), `● Read${RESET} \x1b[38;5;245ma.js${RESET}`);
});

test('completed command status lines shell highlight the command', () => {
  const line = formatToolResult({ name: 'Bash', input: { command: 'zig build' }, content: 'ok', isError: false }, { cols: 80 });
  assert.equal(line, `● Ran${RESET} \x1b[38;5;245m\x1b[38;5;252mzig\x1b[39m\x1b[38;5;245m build${RESET}`);
});

test('long status lines are previewed in two rows', () => {
  const line = formatToolCall({ name: 'Bash', input: { command: 'echo '.repeat(40) } }, { cols: 30 });
  assert.equal(line.split('\n').length, 2);
  for (const row of line.split('\n')) assert.ok(textWidth(row) <= 30);
});

test('file mutations carry diff stats', () => {
  assert.deepEqual(diffStats('write_file', { content: 'a\nb\nc\n' }), { added: 3, removed: 0 });
  assert.equal(diffStats('write_file', { content: '' }), null);
  assert.deepEqual(diffStats('edit_file', { old_string: 'a\nb\nc', new_string: 'a\nX\nY\nc' }), { added: 2, removed: 1 });
  assert.equal(diffStats('edit_file', { old_string: 'same', new_string: 'same' }), null);
  assert.equal(diffStats('Bash', { command: 'ls' }), null);
  const line = formatToolResult({ name: 'edit_file', input: { path: 'm.zig', old_string: 'a', new_string: 'b\nc' }, content: 'Edited m.zig', isError: false }, { cols: 80 });
  assert.equal(stripAnsi(line), '● Edited m.zig +2 / -1');
  const single = formatToolResult({ name: 'write_file', input: { path: 'n.txt', content: 'a\nb' }, content: 'Wrote', isError: false }, { cols: 80 });
  assert.equal(stripAnsi(single), '● Wrote n.txt +2');
});

test('failed tools show their label and detail', () => {
  const edit = describeResult({ name: 'edit_file', input: { path: 'a.txt', old_string: 'x', new_string: 'y' }, content: 'edit_file failed: old_string not found', isError: true });
  assert.deepEqual([edit.label, edit.value, edit.detail, edit.outcome, edit.stats], ['Failed', 'a.txt', 'old_string not found', 'failed', null]);
  const exit = describeResult({ name: 'Bash', input: { command: 'false' }, content: 'oops\nsecond\n\nCommand exited with code 17', isError: true });
  assert.deepEqual([exit.label, exit.value, exit.detail, exit.outcome], ['Exited 17', 'false', 'second', 'failed']);
  const stuck = describeResult({ name: 'Bash', input: { command: 'sleep 9' }, content: 'Bash was abandoned after 5 s: sleep 9', isError: true });
  assert.deepEqual([stuck.label, stuck.outcome], ['Timed out', 'timed_out']);
});

test('failure detail is single line, escaped and capped', () => {
  const failed = describeResult({ name: 'read_file', input: { path: 'a' }, content: `bad\x1b[2J ${'x'.repeat(400)}`, isError: true });
  assert.ok(failed.detail.startsWith('bad\\x1b[2J xxx'));
  assert.ok(failed.detail.endsWith('...'));
  assert.ok(new TextEncoder().encode(failed.detail).length <= 256);
  assert.ok(!failed.detail.includes('\x1b'));
});

test('commands drop the workspace root and collapse newlines', () => {
  assert.equal(commandDisplay('cd /workspace && ls /workspace/src'), 'ls ./src');
  assert.equal(commandDisplay('echo /workspace2'), 'echo /workspace2');
  assert.equal(commandDisplay('a \\\n    b\nc'), 'a \\ b c');
  assert.ok(commandDisplay('x'.repeat(300)).endsWith('...'));
  assert.equal(commandDisplay('printf \x1b[31m'), 'printf \\x1b[31m');
});

const child = (name, input, content = 'ok', isError = false) => describeResult({ name, input, content, isError });

test('group summary lists categories by count then index', () => {
  const children = [child('Bash', { command: 'a' }), child('Bash', { command: 'b' }), child('read_file', { path: 'a' }), child('write_file', { path: 'b', content: 'x' })];
  assert.equal(groupSummaryText(children), '● 4 tool calls · 2 commands · 1 read · 1 write');
  assert.equal(groupSummaryText([child('read_file', { path: 'a' })]), '● 1 tool call · 1 read');
  assert.equal(groupSummaryText([child('thebird_pane', {}), child('thebird_run', {})]), '● 2 tool calls · 2 MCP calls');
  assert.equal(groupSummaryText([child('thebird_pane', {})]), '● 1 tool call · 1 MCP call');
});

test('group summary appends outcome segments in order', () => {
  const failed = child('Bash', { command: 'x' }, 'boom\nCommand exited with code 1', true);
  const stuck = child('Bash', { command: 'y' }, 'Bash was abandoned after 5 s: y', true);
  assert.equal(groupSummaryText([stuck]), '● 1 tool call · 1 command · 1 timed out');
  assert.equal(groupSummaryText([failed, stuck]), '● 2 tool calls · 2 commands · 1 timed out · 1 failed');
  const running = { ...describeCall({ name: 'Bash', input: { command: 'z' } }), outcome: 'running' };
  assert.equal(groupSummaryText([running]), '● 1 tool call · 1 command');
});

test('group header marker and text use the theme styles and clip at the width', () => {
  const header = formatGroupHeader([child('read_file', { path: 'a' })], { cols: 80 });
  assert.equal(header, `\x1b[38;5;255m●${RESET} \x1b[38;5;245m1 tool call · 1 read${RESET}`);
  assert.equal(formatGroupHeader([child('read_file', { path: 'a' })], { cols: 80, light: true }), `\x1b[38;5;235m●${RESET} \x1b[38;5;241m1 tool call · 1 read${RESET}`);
  const clipped = formatGroupHeader([child('read_file', { path: 'a' })], { cols: 10 });
  assert.equal(stripAnsi(clipped), '● 1 tool …');
  assert.equal(stripAnsi(formatGroupHeader([child('read_file', { path: 'a' })], { cols: 1 })), '…');
});

test('group rows connect with tree glyphs and shell highlight commands', () => {
  const rows = formatToolGroup([
    child('Bash', { command: 'cat log.txt | head -80' }),
    child('write_file', { path: 'note.txt', content: 'a\nb' }),
    child('write_file', { path: 'detached.txt', content: 'a\nb\nc\nd\ne\nf\ng' }),
  ], { cols: 120 }).split('\n');
  assert.equal(rows[0], `\x1b[38;5;255m●${RESET} \x1b[38;5;245m3 tool calls · 2 write · 1 command${RESET}`);
  assert.equal(
    rows[1],
    '\x1b[38;5;245m├ Ran \x1b[38;5;245m\x1b[38;5;252mcat\x1b[39m\x1b[38;5;245m log.txt \x1b[38;5;252m|\x1b[39m\x1b[38;5;245m \x1b[38;5;252mhead\x1b[39m\x1b[38;5;245m \x1b[38;5;250m-80\x1b[39m\x1b[38;5;245m\x1b[0m',
  );
  assert.equal(rows[2], `\x1b[38;5;245m├ Wrote note.txt +2${RESET}`);
  assert.equal(rows[3], `\x1b[38;5;245m└ Wrote detached.txt +7${RESET}`);
});

test('group rows clip to the width and keep the trailing diff stats', () => {
  const long = child('edit_file', { path: 'a/very/long/path/to/some/file.txt', old_string: 'a', new_string: 'b\nc' });
  const row = formatGroupRow(long, '└', { cols: 24 });
  const text = stripAnsi(row);
  assert.ok(textWidth(text) <= 24);
  assert.ok(text.endsWith('… +2 / -1'));
  const plain = child('read_file', { path: 'a/very/long/path/to/some/file.txt' });
  const clipped = stripAnsi(formatGroupRow(plain, '├', { cols: 16 }));
  assert.equal(textWidth(clipped), 16);
  assert.ok(clipped.endsWith('…'));
});

test('group rows show a failure detail after the value', () => {
  const failed = child('edit_file', { path: 'a.txt', old_string: 'x', new_string: 'y' }, 'edit_file failed: old_string not found', true);
  assert.equal(stripAnsi(formatGroupRow(failed, '└', { cols: 80 })), '└ Failed a.txt: old_string not found');
  const exit = child('Bash', { command: 'make' }, 'error: no rule\nCommand exited with code 2', true);
  assert.equal(stripAnsi(formatGroupRow(exit, '└', { cols: 80 })), '└ Exited 2 make: error: no rule');
});

test('ask tools are left out of groups', () => {
  assert.equal(formatToolGroup([child('ask_user_question', { questions: [] })], { cols: 80 }), '');
});

test('theme selection', () => {
  assert.equal(themeFor(true), light);
  assert.equal(themeFor(false), dark);
});

const markdownPresent = existsSync(new URL('../web/fx-markdown.js', import.meta.url));

const harness = async (cols = 60) => {
  const { createTranscript } = await import('../web/fx-transcript.js');
  const chunks = [];
  const transcript = createTranscript({ write: (text) => chunks.push(text), cols });
  const take = () => chunks.splice(0).join('');
  return { transcript, take };
};

test('transcript separates blocks with one blank row and uses carriage returns', { skip: !markdownPresent }, async () => {
  const { transcript, take } = await harness();
  transcript.userMessage('hi');
  transcript.toolStart({ id: '1', name: 'read_file', input: { path: 'a.js' } });
  transcript.toolEnd({ id: '1', name: 'read_file', input: { path: 'a.js' }, content: 'x', isError: false });
  transcript.error('boom');
  transcript.finish();
  const out = take();
  assert.ok(!/[^\r]\n/.test(out));
  assert.ok(out.startsWith('\x1b[38;5;255m┃\x1b[0m \x1b[1mhi\x1b[0m\r\n\r\n'));
  assert.ok(out.endsWith(`✗ ${RESET}${dark.noticeText}boom${RESET}\r\n\r\n`));
  assert.equal(transcript.blockCount(), 3);
});

test('transcript redraws a live tool group in place and settles it', { skip: !markdownPresent }, async () => {
  const { transcript, take } = await harness();
  transcript.toolStart({ id: '1', name: 'Bash', input: { command: 'ls' } });
  const started = take();
  assert.ok(stripAnsi(started).endsWith('● 1 tool call · 1 command\r\n└ Running ls'));
  transcript.toolStart({ id: '2', name: 'read_file', input: { path: 'a' } });
  const second = take();
  assert.ok(second.startsWith('\r\x1b[1A\x1b[J'));
  transcript.toolEnd({ id: '1', name: 'Bash', input: { command: 'ls' }, content: 'ok', isError: false });
  transcript.toolEnd({ id: '2', name: 'read_file', input: { path: 'a' }, content: 'x', isError: false });
  const settled = take();
  assert.ok(settled.startsWith('\r\x1b[2A\x1b[J'));
  assert.ok(stripAnsi(settled).endsWith('├ Ran ls\r\n└ Read a'));
  assert.equal(transcript.blockCount(), 1);
});

test('transcript turns running tools into cancelled rows when the turn ends', { skip: !markdownPresent }, async () => {
  const { transcript, take } = await harness();
  transcript.toolStart({ id: '1', name: 'Bash', input: { command: 'sleep 9' } });
  take();
  transcript.finish();
  const out = stripAnsi(take());
  assert.ok(out.includes('● 1 tool call · 1 command · 1 cancelled'));
  assert.ok(out.includes('└ Cancelled sleep 9'));
});

test('transcript shows reasoning as a transient row that is erased', { skip: !markdownPresent }, async () => {
  const { transcript, take } = await harness();
  transcript.userMessage('hi');
  take();
  transcript.reasoningDelta('thinking');
  transcript.reasoningDelta('more');
  const shown = take();
  assert.equal(stripAnsi(shown), '\r\n\r\n• Thinking');
  assert.equal(transcript.blockCount(), 1);
  transcript.notice('information', 'done');
  const next = take();
  assert.ok(next.startsWith('\r\x1b[2K\x1b[2A'));
  assert.ok(stripAnsi(next).endsWith('\r\n\r\ni done'));
  assert.equal(transcript.blockCount(), 2);
});

test('transcript ignores ask tools and empty text', { skip: !markdownPresent }, async () => {
  const { transcript, take } = await harness();
  transcript.toolStart({ id: '1', name: 'ask_user_question', input: { questions: [] } });
  transcript.toolEnd({ id: '1', name: 'ask_user_question', input: { questions: [] }, content: 'x', isError: false });
  transcript.userMessage('');
  transcript.assistantDelta('\n\n  ');
  transcript.assistantEnd();
  assert.equal(take(), '');
  assert.equal(transcript.blockCount(), 0);
});

test('transcript streams assistant text through the markdown stream between blocks', { skip: !markdownPresent }, async () => {
  const { transcript, take } = await harness();
  transcript.userMessage('hi');
  transcript.assistantDelta('\n\nHello ');
  transcript.assistantDelta('world');
  transcript.assistantEnd();
  transcript.toolStart({ id: '1', name: 'read_file', input: { path: 'a' } });
  const out = stripAnsi(take());
  assert.match(out, /┃ hi\r\n\r\n[\s\S]*Hello world[\s\S]*\r\n\r\n● 1 tool call · 1 read/);
  assert.equal(transcript.blockCount(), 3);
});
