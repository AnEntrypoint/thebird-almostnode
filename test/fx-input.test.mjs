import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROMPT,
  INPUT_PREFIX_WIDTH,
  NO_HISTORY_MATCH_NOTICE,
  advanceSelection,
  ansiSequenceEnd,
  clipToWidth,
  createEditor,
  createKeyParser,
  cursorPointAt,
  displayUnitAt,
  ellipsize,
  inputRowLimit,
  isWordCharacter,
  layoutText,
  logicalLineEnd,
  logicalLineStart,
  nextCharacterEnd,
  nextParagraphStart,
  nextTabStopColumn,
  nextWordDeleteEnd,
  nextWordEnd,
  pastePlaceholder,
  prefixByWidth,
  prefixByWidthIgnoringAnsi,
  previousCharacterStart,
  previousParagraphStart,
  previousWhitespaceDelimitedTokenStart,
  previousWordStart,
  shouldWrapAt,
  stripAnsi,
  suffixByWidth,
  suffixByWidthIgnoringAnsi,
  terminalColumn,
  updateEdgeStart,
  verticalTarget,
  visibleWidth,
  visibleWidthIgnoringAnsi,
  visibleWindow,
} from '../web/fx-input.js';

const UP = '\x1b[A';
const DOWN = '\x1b[B';
const RIGHT = '\x1b[C';
const LEFT = '\x1b[D';
const ENTER = '\r';
const ESC = '\x1b';
const CTRL_C = '\x03';
const CTRL_D = '\x04';

const types = (result) => result.actions.map((action) => action.type);

function typed(keys, options = {}) {
  const editor = createEditor(options);
  const results = keys.map((key) => editor.feed(key, 0));
  return { editor, results, state: editor.state() };
}

const parse = (data) => createKeyParser().parse(data);
const names = (data) => parse(data).map((intent) => intent.name);

test('display unit widths cover presentation and sequences', () => {
  const cases = [
    ['A', 1], ['界', 2], ['á', 1], ['✅', 2], ['❌', 2], ['☀︎', 1], ['⌚︎', 2],
    ['⚡︎', 2], ['☀️', 2], ['\u{1F44D}\u{1F3FD}', 2], ['\u{1F1FA}\u{1F1F8}', 2], ['#️⃣', 2],
    ['\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}', 2], ['\u{1F469}‍\u{1F4BB}', 2],
  ];
  for (const [text, width] of cases) {
    assert.equal(displayUnitAt(text, 0).width, width, JSON.stringify(text));
    assert.equal(visibleWidth(text), width, JSON.stringify(text));
  }
  for (const [text] of cases.slice(3)) assert.equal(displayUnitAt(text, 0).len, text.length, JSON.stringify(text));
});

test('display unit scanner rejects sequence lookalikes', () => {
  assert.deepEqual(displayUnitAt('A️', 0), { len: 1, width: 1 });
  assert.equal(visibleWidth('A️'), 1);
  assert.equal(displayUnitAt('#⃣', 0).len, 1);
  assert.equal(visibleWidth('#⃣'), 1);
  const incompleteTag = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}';
  assert.equal(displayUnitAt(incompleteTag, 0).len, 2);
  assert.equal(displayUnitAt('\u{1F469}‍A', 0).len, 2);
  assert.equal(visibleWidth('\u{1F469}‍A'), 3);
});

test('ordinary ascii keycap candidates stay on the single-unit path', () => {
  const text = '0123456789#*';
  for (let index = 0; index < text.length; index += 1) assert.deepEqual(displayUnitAt(text, index), { len: 1, width: 1 });
});

test('prefix and suffix clipping keep whole display units', () => {
  const emoji = 'a\u{1F600}b';
  assert.equal(prefixByWidth(emoji, 2), 'a');
  assert.equal(prefixByWidth(emoji, 3), 'a\u{1F600}');
  assert.equal(suffixByWidth('ab\u{1F600}cd', 4), '\u{1F600}cd');
  assert.equal(visibleWidth(emoji), 4);
  assert.equal(prefixByWidth('ab', 0), '');
  assert.equal(prefixByWidth('ab', 100), 'ab');
  assert.equal(suffixByWidth('ab', 0), '');
  assert.equal(suffixByWidth('ab', 1), 'b');
  const sequence = '\u{1F44D}\u{1F3FD}';
  const text = `a${sequence}b`;
  assert.equal(prefixByWidth(text, 2), 'a');
  assert.equal(prefixByWidth(text, 3), `a${sequence}`);
  assert.equal(suffixByWidth(text, 1), 'b');
  assert.equal(suffixByWidth(text, 3), `${sequence}b`);
  const styled = `\x1b[31m${sequence}\x1b[0m`;
  assert.equal(prefixByWidthIgnoringAnsi(styled, 2), styled);
  assert.equal(suffixByWidthIgnoringAnsi(styled, 2), styled);
});

test('ANSI-aware widths skip CSI and OSC sequences', () => {
  assert.equal(visibleWidthIgnoringAnsi('\x1b[1mhello\x1b[22m'), 5);
  assert.equal(visibleWidthIgnoringAnsi('\x1b[48;5;236mfoo\x1b[49m'), 3);
  assert.equal(visibleWidthIgnoringAnsi('\x1b[1mEnfoque\x1b[22m'), 7);
  assert.equal(visibleWidthIgnoringAnsi('\x1b]8;;file:///x\x1b\\body'), 4);
  assert.equal(ansiSequenceEnd('\x1b]8;;file:///x\x1b\\body', 0), 16);
  assert.equal(ansiSequenceEnd('\x1b[m', 0), 3);
  assert.equal(ansiSequenceEnd('\x1b[1;31m', 0), 7);
  assert.equal(ansiSequenceEnd('\x1b[K', 0), 3);
  assert.equal(ansiSequenceEnd('\x1b[', 0), 2);
  assert.equal(ansiSequenceEnd('\x1b]8;;url\x07', 0), 9);
  assert.equal(ansiSequenceEnd('\x1b]8;;url\x1b\\', 0), 10);
  assert.equal(ansiSequenceEnd('\x1b]8;;url', 0), 8);
  assert.equal(ansiSequenceEnd('\x1bA', 0), 2);
  assert.equal(ansiSequenceEnd('\x1b', 0), 1);
  assert.equal(stripAnsi('\x1b[31mred\x1b[0m'), 'red');
});

test('prefixByWidthIgnoringAnsi keeps the opening OSC-8 attached and honours a zero budget', () => {
  const text = '\x1b]8;;file:///x\x1b\\ab\x1b]8;;\x1b\\';
  const out = prefixByWidthIgnoringAnsi(text, 2);
  assert.equal(visibleWidthIgnoringAnsi(out), 2);
  assert.ok(out.includes('\x1b]8;;file:///x\x1b\\'));
  assert.equal(prefixByWidthIgnoringAnsi('\x1b[31mhello\x1b[0m', 0), '');
  assert.equal(suffixByWidthIgnoringAnsi('\x1b[31mhi\x1b[0m', 5), '\x1b[31mhi\x1b[0m');
  const link = 'a\x1b]8;;file:/// .png\x1b\\[Image 1]\x1b]8;;\x1b\\';
  assert.equal(visibleWidthIgnoringAnsi(suffixByWidthIgnoringAnsi(link, 9)), 9);
});

test('wrapping and tab stops follow the terminal margin rules', () => {
  assert.equal(shouldWrapAt(10, 1, 10), false);
  assert.equal(shouldWrapAt(10, 2, 10), true);
  assert.equal(shouldWrapAt(1, 1, 1), false);
  assert.equal(shouldWrapAt(1, 2, 1), true);
  assert.equal(shouldWrapAt(80, 2, 80), true);
  for (let cols = 2; cols <= 256; cols += 1) {
    assert.equal(shouldWrapAt(cols, 1, cols), false);
    assert.equal(shouldWrapAt(cols, 1, cols - 1), true);
  }
  assert.equal(nextTabStopColumn(1, 80), 9);
  assert.equal(nextTabStopColumn(8, 80), 9);
  assert.equal(nextTabStopColumn(9, 80), 17);
  assert.equal(nextTabStopColumn(1, 8), 8);
  assert.equal(nextTabStopColumn(10, 10), 10);
  assert.equal(nextTabStopColumn(11, 10), 10);
});

test('ellipsis projections keep whole characters', () => {
  assert.equal(ellipsize('abcdef', 4), 'abc…');
  assert.equal(ellipsize('abcdef', 5, 'middle'), 'ab…ef');
  assert.equal(ellipsize('abcdefghijkl', 7, 'prefix'), 'abcde…l');
  assert.equal(ellipsize('a\nb', 3), 'a b');
  assert.equal(ellipsize('界a', 1), '…');
  assert.equal(ellipsize('界abcdef', 5, 'middle'), '界…ef');
  assert.equal(visibleWidth(ellipsize('界abcdef', 5, 'middle')), 5);
  assert.equal(ellipsize('abc', 0), '');
  assert.equal(ellipsize('abc', 3), 'abc');
});

test('clipToWidth keeps combining marks and display sequences intact', () => {
  assert.equal(clipToWidth('界́\n[Image #5]', 2), '界́');
  const family = '\u{1F469}‍❤️‍\u{1F48B}‍\u{1F469}';
  assert.equal(clipToWidth(family, 1), '');
  assert.equal(clipToWidth(family, 2), family);
  assert.equal(clipToWidth('\x1b[31mab\x1b[0m', 1), '\x1b[31ma');
  assert.equal(clipToWidth('\x1b[31mab\x1b[0m', 2), '\x1b[31mab\x1b[0m');
  assert.equal(clipToWidth('ab', 0), '');
  assert.equal(clipToWidth('a\nb', 3), 'a b');
});

test('character boundaries group terminal character continuations', () => {
  const groups = ['é', '\u{1F1FA}\u{1F1F8}', '\u{1F44D}\u{1F3FD}', '\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}'];
  for (const group of groups) {
    const text = `A${group}B`;
    assert.equal(nextCharacterEnd(text, 1), 1 + group.length, JSON.stringify(group));
    assert.equal(previousCharacterStart(text, 1 + group.length), 1, JSON.stringify(group));
  }
});

test('character boundaries preserve ascii and precomposed text', () => {
  const text = 'AéB';
  assert.equal(nextCharacterEnd(text, 0), 1);
  assert.equal(nextCharacterEnd(text, 1), 2);
  assert.equal(previousCharacterStart(text, 2), 1);
  assert.equal(previousCharacterStart(text, text.length), 2);
  assert.equal(previousCharacterStart(text, 0), 0);
  assert.equal(nextCharacterEnd(text, text.length + 10), text.length);
});

test('control characters remain independent character boundaries', () => {
  const text = 'A\ń\tB';
  assert.equal(nextCharacterEnd(text, 0), 1);
  assert.equal(nextCharacterEnd(text, 1), 2);
  assert.equal(nextCharacterEnd(text, 2), 3);
  assert.equal(nextCharacterEnd(text, 3), 4);
  assert.equal(previousCharacterStart(text, 4), 3);
  assert.equal(previousCharacterStart(text, 3), 2);
  assert.equal(previousCharacterStart(text, 2), 1);
});

test('character boundary offsets stay ordered and in bounds', () => {
  const cases = ['', 'ascii', 'é', '\u{1F1FA}\u{1F1F8}', '\u{1F44D}\u{1F3FD}', '\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}', '́̂x'];
  for (const text of cases) {
    let cursor = 0;
    while (cursor < text.length) {
      const next = nextCharacterEnd(text, cursor);
      assert.ok(next > cursor);
      assert.ok(next <= text.length);
      assert.equal(previousCharacterStart(text, next), cursor, JSON.stringify(text));
      cursor = next;
    }
    assert.equal(cursor, text.length);
  }
});

test('word boundaries use whole terminal characters', () => {
  const text = 'alpha beta gamma';
  assert.equal(previousWordStart(text, text.length), 11);
  assert.equal(previousWordStart(text, 11), 6);
  assert.equal(nextWordEnd(text, 0), 5);
  assert.equal(nextWordEnd(text, 5), 10);
  assert.equal(nextWordEnd(text, 11), text.length);
  const unicode = 'one élan \u{1F1FA}\u{1F1F8} flag';
  const flagStart = unicode.indexOf('\u{1F1FA}');
  assert.equal(nextWordEnd(unicode, 'one élan'.length), flagStart + 4);
  assert.equal(previousWordStart(unicode, flagStart), 4);
  assert.ok(isWordCharacter('a'.codePointAt(0)));
  assert.ok(!isWordCharacter(' '.codePointAt(0)));
});

test('word deletion consumes the current word and following separators', () => {
  const text = 'alpha  beta gamma';
  assert.equal(nextWordDeleteEnd(text, 0), 7);
  assert.equal(nextWordDeleteEnd(text, 5), 7);
  assert.equal(nextWordDeleteEnd(text, 7), 12);
  assert.equal(nextWordDeleteEnd(text, 12), text.length);
  assert.equal(nextWordDeleteEnd('alpha, beta', 0), 7);
  assert.equal(nextWordDeleteEnd('élan \u{1F642} next', 0), 'élan '.length);
});

test('logical line boundaries clamp to the current line', () => {
  const text = 'alpha\nbeta\ngamma';
  assert.equal(logicalLineStart(text, 5), 0);
  assert.equal(logicalLineStart(text, 8), 6);
  assert.equal(logicalLineEnd(text, 6), 10);
  assert.equal(logicalLineEnd(text, text.length + 10), text.length);
});

test('paragraph boundaries move across blank-line-delimited blocks', () => {
  const text = 'alpha\nbeta\n \t\ngamma\ndelta\n\nlast';
  const gamma = text.indexOf('gamma');
  const last = text.indexOf('last');
  assert.equal(previousParagraphStart(text, 'alpha\nbeta'.length), 0);
  assert.equal(previousParagraphStart(text, gamma), 0);
  assert.equal(nextParagraphStart(text, 0), gamma);
  assert.equal(nextParagraphStart(text, gamma), last);
  assert.equal(nextParagraphStart(text, last), text.length);
});

test('whitespace delimited token boundary stays within its logical line', () => {
  const text = 'alpha\n  beta gamma';
  const lineStart = logicalLineStart(text, text.length);
  assert.equal(previousWhitespaceDelimitedTokenStart(text, text.length, lineStart), 13);
  assert.equal(previousWhitespaceDelimitedTokenStart(text, 13, lineStart), 8);
  assert.equal(previousWhitespaceDelimitedTokenStart(text, 8, lineStart), lineStart);
  const unicode = 'one\télan';
  assert.equal(previousWhitespaceDelimitedTokenStart(unicode, unicode.length, 0), 4);
});

test('layout wraps at the margin and maps the cursor to a row and column', () => {
  const layout = layoutText('abcdefghij', 6);
  assert.equal(layout.rows.length, 3);
  assert.equal(cursorPointAt(layout, 0, 10).row, 0);
  const end = cursorPointAt(layout, 10, 10);
  assert.equal(end.row, 2);
  assert.equal(terminalColumn(end, 6), Math.min(6, INPUT_PREFIX_WIDTH + end.column + 1));
});

test('layout keeps wide characters atomic at the right margin', () => {
  const layout = layoutText('abc界d', 6);
  assert.equal(layout.rows.length, 2);
  const widths = layout.units.filter((unit) => unit.row === 0).reduce((sum, unit) => sum + unit.width, 0);
  assert.ok(widths <= 6);
  assert.equal(layout.units.filter((unit) => unit.row === 1).length, 2);
});

test('layout handles hard newlines and empty trailing rows', () => {
  assert.equal(layoutText('', 10).rows.length, 1);
  assert.equal(layoutText('a\n', 10).rows.length, 2);
  assert.equal(layoutText('a\n\nb', 10).rows.length, 3);
  assert.equal(cursorPointAt(layoutText('a\n', 10), 2, 2).row, 1);
});

test('layout tabs advance to absolute tab stops', () => {
  const layout = layoutText('\tx', 40);
  const tab = layout.units.find((unit) => unit.kind === 'tab');
  assert.equal(tab.width, 6);
  assert.equal(cursorPointAt(layout, 2, 2).column, 7);
});

test('vertical targets keep the preferred column across rows', () => {
  const text = 'abcdef\nab\nabcdef';
  const layout = layoutText(text, 40);
  const down = verticalTarget(layout, 5, text.length, 'down', null);
  assert.equal(down.target.offset, 9);
  assert.equal(down.preferred, 5);
  const again = verticalTarget(layout, down.target.offset, text.length, 'down', down.preferred);
  assert.equal(again.target.offset, 10 + 5);
  assert.equal(verticalTarget(layout, 0, text.length, 'up', null).target, null);
});

test('visible window keeps the cursor row inside the row limit', () => {
  assert.deepEqual(visibleWindow(0, 3, 4), { firstRow: 0, rowCount: 3 });
  assert.deepEqual(visibleWindow(9, 10, 4), { firstRow: 6, rowCount: 4 });
  assert.deepEqual(visibleWindow(2, 10, 4), { firstRow: 0, rowCount: 4 });
  assert.equal(inputRowLimit(24), 13);
  assert.equal(inputRowLimit(4), 1);
});

test('edge-scroll windows follow the selection', () => {
  assert.equal(updateEdgeStart(0, 3, 2, 6), 0);
  assert.equal(updateEdgeStart(0, 70, 5, 6), 0);
  assert.equal(updateEdgeStart(0, 70, 6, 6), 1);
  assert.equal(updateEdgeStart(10, 70, 3, 6), 3);
  assert.deepEqual(advanceSelection(0, 0, 70, -1), { index: 69, windowStart: 64 });
  assert.deepEqual(advanceSelection(69, 64, 70, 1), { index: 0, windowStart: 0 });
  assert.deepEqual(advanceSelection(0, 0, 0, 1), { index: 0, windowStart: 0 });
});

test('key parser reads printable text, controls and arrows', () => {
  assert.deepEqual(parse('hi'), [{ name: 'text', text: 'hi' }]);
  assert.deepEqual(names('\r'), ['submit']);
  assert.deepEqual(names(UP + DOWN), ['cursor-up', 'cursor-down']);
  assert.deepEqual(parse(RIGHT)[0], { name: 'move', kind: 'character_right', extend: false });
  assert.deepEqual(parse(LEFT)[0], { name: 'move', kind: 'character_left', extend: false });
  assert.deepEqual(names('\x7f\x03\x04\x09'), ['backspace', 'ctrl-c', 'ctrl-d', 'tab']);
  assert.deepEqual(names('\x1b'), ['escape']);
});

test('key parser reads modified arrows and editing keys', () => {
  assert.deepEqual(parse('\x1b[1;2D')[0], { name: 'move', kind: 'character_left', extend: true });
  assert.deepEqual(parse('\x1b[1;5C')[0], { name: 'move', kind: 'word_right', extend: false });
  assert.deepEqual(parse('\x1b[1;3D')[0], { name: 'move', kind: 'word_left', extend: false });
  assert.deepEqual(parse('\x1b[1;6D')[0], { name: 'move', kind: 'word_left', extend: true });
  assert.deepEqual(parse('\x1b[1;9A')[0], { name: 'move', kind: 'draft_start', extend: false });
  assert.deepEqual(parse('\x1b[1;3A')[0], { name: 'move', kind: 'paragraph_up', extend: false });
  assert.deepEqual(parse('\x1b[H')[0], { name: 'move', kind: 'line_start', extend: false });
  assert.deepEqual(parse('\x1b[F')[0], { name: 'move', kind: 'line_end', extend: false });
  assert.deepEqual(names('\x1b[3~'), ['delete']);
  assert.deepEqual(names('\x1b[3;5~'), ['delete-word-right']);
  assert.deepEqual(names('\x1b[5~\x1b[6~'), ['move', 'move']);
  assert.deepEqual(names('\x1b[Z'), ['toggle-plan']);
  assert.deepEqual(names('\x1bb\x1bf\x1bd'), ['move', 'move', 'delete-word-right']);
  assert.deepEqual(names('\x1b\x7f'), ['delete-word-left']);
});

test('key parser reads SS3 keys and the keypad', () => {
  assert.deepEqual(names('\x1bOA\x1bOB'), ['cursor-up', 'cursor-down']);
  assert.deepEqual(parse('\x1bOp')[0], { name: 'text', text: '0' });
  assert.deepEqual(parse('\x1bOy')[0], { name: 'text', text: '9' });
  assert.deepEqual(names('\x1bOM'), ['submit']);
  assert.deepEqual(parse('\x1bOk')[0], { name: 'text', text: '+' });
});

test('key parser reads Kitty CSI-u and modifyOtherKeys sequences', () => {
  assert.deepEqual(names('\x1b[13u'), ['submit']);
  assert.deepEqual(names('\x1b[13;2u'), ['newline']);
  assert.deepEqual(names('\x1b[13;3u'), ['newline']);
  assert.deepEqual(names('\x1b[9;2u'), ['toggle-plan']);
  assert.deepEqual(names('\x1b[27u'), ['escape']);
  assert.deepEqual(names('\x1b[127;3u'), ['delete-word-left']);
  assert.deepEqual(names('\x1b[127;9u'), ['kill-line-start']);
  assert.deepEqual(parse('\x1b[97u')[0], { name: 'text', text: 'a' });
  assert.deepEqual(parse('\x1b[97;2u')[0], { name: 'text', text: 'A' });
  assert.deepEqual(names('\x1b[99;5u'), ['ctrl-c']);
  assert.deepEqual(names('\x1b[122;9u'), ['undo']);
  assert.deepEqual(names('\x1b[122;10u'), ['redo']);
  assert.deepEqual(names('\x1b[97;9u'), ['select-all']);
  assert.deepEqual(names('\x1b[97;5:3u'), []);
  assert.deepEqual(names('\x1b[27;5;13~'), ['submit']);
  assert.deepEqual(names('\x1b[57352u\x1b[57353u'), ['cursor-up', 'cursor-down']);
  assert.deepEqual(parse('\x1b[57400u')[0], { name: 'text', text: '1' });
});

test('key parser buffers split sequences and ignores mouse reports', () => {
  const parser = createKeyParser();
  assert.deepEqual(parser.parse('\x1b[1;'), []);
  assert.deepEqual(parser.parse('5C').map((intent) => intent.kind), ['word_right']);
  assert.deepEqual(parse('\x1b[<0;10;5M'), []);
  assert.deepEqual(parse('\x1b[M abcd'), [{ name: 'text', text: 'cd' }]);
});

test('key parser frames bracketed paste across chunks', () => {
  const parser = createKeyParser();
  assert.deepEqual(parser.parse('\x1b[200~one\ntw'), []);
  assert.deepEqual(parser.parse('o\x1b[201~x'), [{ name: 'paste', text: 'one\ntwo' }, { name: 'text', text: 'x' }]);
  assert.deepEqual(parse('\x1b[200~\x1b[201~'), [{ name: 'paste', text: '' }]);
});

test('control keys map to the gmfx bindings', () => {
  const expected = {
    '\x01': 'move', '\x02': 'move', '\x05': 'move', '\x06': 'move', '\x0b': 'kill-line-end', '\x0c': 'redraw', '\x0e': 'history-next',
    '\x0f': 'toggle-transcript', '\x10': 'open-model-picker', '\x12': 'history-search', '\x13': 'stash', '\x15': 'kill-line-start',
    '\x17': 'kill-word-left', '\x18': 'open-agents', '\x19': 'yank', '\x1f': 'undo',
  };
  for (const [key, name] of Object.entries(expected)) assert.equal(parse(key)[0]?.name, name, JSON.stringify(key));
});

test('typing, cursor movement and deletion edit the draft', () => {
  const { editor, state } = typed(['hello', LEFT, LEFT, 'X']);
  assert.equal(state.text, 'helXlo');
  assert.equal(state.cursor, 4);
  editor.feed('\x7f');
  assert.equal(editor.state().text, 'hello');
  editor.feed('\x1b[3~');
  assert.equal(editor.state().text, 'helo');
  editor.feed('\x01');
  assert.equal(editor.state().cursor, 0);
  editor.feed('\x05');
  assert.equal(editor.state().cursor, 4);
});

test('word movement and deletion follow the bindings', () => {
  const { editor } = typed(['alpha beta gamma']);
  editor.feed('\x1b[1;5D');
  assert.equal(editor.state().cursor, 11);
  editor.feed('\x1bb');
  assert.equal(editor.state().cursor, 6);
  editor.feed('\x1bd');
  assert.equal(editor.state().text, 'alpha gamma');
  editor.feed('\x17');
  assert.equal(editor.state().text, 'gamma');
});

test('kill ring holds one slot and yank restores it', () => {
  const { editor } = typed(['one two three']);
  editor.feed('\x17');
  assert.equal(editor.state().text, 'one two ');
  editor.feed('\x15');
  assert.equal(editor.state().text, '');
  editor.feed('\x19');
  assert.equal(editor.state().text, 'one two ');
  editor.feed('\x01');
  editor.feed('\x0b');
  assert.equal(editor.state().text, '');
  editor.feed('\x19');
  assert.equal(editor.state().text, 'one two ');
});

test('undo and redo walk the edit history', () => {
  const { editor } = typed(['one']);
  editor.feed(' two');
  editor.feed('\x1f');
  assert.equal(editor.state().text, 'one');
  editor.feed('\x1b[122;10u');
  assert.equal(editor.state().text, 'one two');
  editor.feed('\x1b[122;9u');
  editor.feed('\x1b[122;9u');
  assert.equal(editor.state().text, '');
});

test('shift movement selects and typing replaces the selection', () => {
  const { editor } = typed(['abc', '\x1b[1;2D']);
  assert.deepEqual(editor.state().selection, { start: 2, end: 3 });
  editor.feed('\x1b[1;2D');
  assert.deepEqual(editor.state().selection, { start: 1, end: 3 });
  editor.feed('Z');
  assert.equal(editor.state().text, 'aZ');
  assert.equal(editor.state().selection, null);
  editor.feed('\x1b[97;9u');
  assert.deepEqual(editor.state().selection, { start: 0, end: 2 });
  const copied = editor.feed('\x1b[99;9u');
  assert.deepEqual(copied.actions, [{ type: 'copy', text: 'aZ' }]);
  const cut = editor.feed('\x1b[120;9u');
  assert.deepEqual(cut.actions, [{ type: 'cut', text: 'aZ' }]);
  assert.equal(editor.state().text, '');
});

test('a trailing backslash turns enter into a newline', () => {
  const { state, results } = typed(['abc\\', ENTER]);
  assert.equal(state.text, 'abc\n');
  assert.deepEqual(results[1].actions, []);
  assert.equal(typed(['abc', '\x1b[13;2u']).state.text, 'abc\n');
});

test('submit returns the resolved submission and clears the draft', () => {
  const { results, state } = typed(['write a poem', ENTER]);
  assert.deepEqual(results[1].actions, [{ type: 'submit', text: 'write a poem', submission: { kind: 'prompt', text: 'write a poem' } }]);
  assert.equal(state.text, '');
  assert.deepEqual(state.history, ['write a poem']);
});

test('submitting a blank draft only clears it', () => {
  const { results, state } = typed(['   ', ENTER]);
  assert.deepEqual(results[1].actions, []);
  assert.equal(state.text, '');
  assert.deepEqual(state.history, []);
});

test('slash commands submit with their resolved command', () => {
  const { results } = typed(['/help', ENTER]);
  const [action] = results[1].actions;
  assert.equal(action.type, 'submit');
  assert.equal(action.submission.kind, 'command');
  assert.equal(action.submission.name, '/help');
  const unknown = typed(['/zzz', ENTER]).results[1].actions[0];
  assert.equal(unknown.submission.kind, 'unknown-command');
});

test('a busy editor turns a plain prompt into a steer', () => {
  const editor = createEditor();
  editor.setBusy(true);
  editor.feed('also check the tests');
  assert.deepEqual(editor.feed(ENTER).actions, [{ type: 'steer', text: 'also check the tests' }]);
  const commands = createEditor();
  commands.setBusy(true);
  commands.feed('/help');
  assert.equal(commands.feed(ENTER).actions[0].type, 'submit');
});

test('history navigation recalls entries and restores the unsent draft', () => {
  const editor = createEditor({ history: ['older', 'newer'] });
  editor.feed('unsent draft');
  editor.feed(UP);
  assert.equal(editor.state().cursor, 0);
  editor.feed(UP);
  assert.equal(editor.state().text, 'newer');
  assert.equal(editor.state().historyIndex, 1);
  editor.feed(UP);
  editor.feed(UP);
  assert.equal(editor.state().text, 'older');
  editor.feed(DOWN);
  assert.equal(editor.state().text, 'newer');
  editor.feed(DOWN);
  assert.equal(editor.state().text, 'unsent draft');
  assert.equal(editor.state().historyIndex, null);
});

test('history navigation is bounded at both ends', () => {
  const editor = createEditor({ history: ['only'] });
  editor.feed(UP);
  assert.equal(editor.state().text, 'only');
  editor.feed(UP);
  editor.feed(UP);
  assert.equal(editor.state().text, 'only');
  const empty = createEditor();
  empty.feed(UP);
  empty.feed(DOWN);
  assert.equal(empty.state().text, '');
});

test('history records deduplicate adjacent entries and prune the oldest', () => {
  const editor = createEditor({ maxHistory: 2 });
  for (const line of ['one', 'one', 'two', 'three']) {
    editor.feed(line);
    editor.feed(ENTER);
  }
  assert.deepEqual(editor.state().history, ['two', 'three']);
});

test('history search walks older entries that contain the unsent draft, ignoring case', () => {
  const editor = createEditor({ history: ['Fix the parser', 'run tests', 'fix the footer', 'ship it'] });
  editor.feed('FIX');
  editor.feed('\x12');
  assert.equal(editor.state().text, 'fix the footer');
  editor.feed('\x12');
  assert.equal(editor.state().text, 'Fix the parser');
  const last = editor.feed('\x12');
  assert.deepEqual(last.actions, [{ type: 'notice', text: NO_HISTORY_MATCH_NOTICE }]);
  assert.equal(editor.state().text, 'Fix the parser');
});

test('history search with an empty draft steps to the previous entry', () => {
  const editor = createEditor({ history: ['older', 'newer'] });
  editor.feed('\x12');
  assert.equal(editor.state().text, 'newer');
  assert.deepEqual(typed(['absent', '\x12'], { history: ['older'] }).results[1].actions, [{ type: 'notice', text: NO_HISTORY_MATCH_NOTICE }]);
});

test('ctrl+n moves to a newer history entry', () => {
  const walker = createEditor({ history: ['a', 'b'] });
  walker.feed(UP);
  walker.feed(UP);
  walker.feed(UP);
  assert.equal(walker.state().text, 'a');
  walker.feed('\x0e');
  assert.equal(walker.state().text, 'b');
});

test('stash parks the draft and restores it on an empty prompt', () => {
  const editor = createEditor();
  editor.feed('half written');
  const stashed = editor.feed('\x13');
  assert.equal(editor.state().text, '');
  assert.equal(editor.state().stashed, true);
  assert.equal(stashed.actions[0].type, 'notice');
  assert.ok(stashed.actions[0].text.startsWith('Draft stashed.'));
  editor.feed('\x13');
  assert.equal(editor.state().text, 'half written');
  assert.equal(editor.state().stashed, false);
});

test('Ctrl-C exit activates only strictly inside its window', () => {
  const editor = createEditor();
  assert.deepEqual(types(editor.feed(CTRL_C, 100)), []);
  assert.equal(editor.state(100).ctrlCPending, true);
  assert.deepEqual(types(editor.feed(CTRL_C, 100 + 3000 - 1)), ['exit']);
  const late = createEditor();
  late.feed(CTRL_C, 100);
  assert.deepEqual(types(late.feed(CTRL_C, 100 + 3000)), []);
  assert.deepEqual(types(late.feed(CTRL_C, 100 + 3001)), ['exit']);
});

test('Ctrl-C pending state expires with the window', () => {
  const editor = createEditor();
  editor.feed(CTRL_C, 100);
  assert.equal(editor.state(100 + 2999).ctrlCPending, true);
  assert.equal(editor.state(100 + 3000).ctrlCPending, false);
  assert.equal(editor.state(100 + 3000).expiresInMs, null);
  assert.equal(editor.state(150).expiresInMs, 2950);
});

test('Ctrl-C clears a draft before it arms an exit', () => {
  const editor = createEditor();
  editor.feed('abc');
  editor.feed(CTRL_C, 0);
  assert.equal(editor.state(0).text, '');
  assert.equal(editor.state(0).ctrlCPending, true);
});

test('Ctrl-C interrupts a busy turn and keeps the draft first', () => {
  const editor = createEditor();
  editor.setBusy(true);
  editor.feed('abc');
  assert.deepEqual(types(editor.feed(CTRL_C, 0)), []);
  assert.equal(editor.state(0).text, '');
  assert.deepEqual(types(editor.feed(CTRL_C, 10)), ['interrupt']);
  assert.deepEqual(types(editor.feed(CTRL_C, 20)), ['exit']);
});

test('Ctrl-D exit needs a second press within 800 ms', () => {
  const editor = createEditor();
  assert.deepEqual(types(editor.feed(CTRL_D, 100)), []);
  assert.equal(editor.state(100).ctrlDPending, true);
  assert.deepEqual(types(editor.feed(CTRL_D, 100 + 800)), ['exit']);
  const late = createEditor();
  late.feed(CTRL_D, 100);
  assert.deepEqual(types(late.feed(CTRL_D, 101 + 800)), []);
  assert.deepEqual(types(late.feed(CTRL_D, 102 + 800)), ['exit']);
  const expiring = createEditor();
  expiring.feed(CTRL_D, 100);
  assert.equal(expiring.state(100 + 800).ctrlDPending, true);
  assert.equal(expiring.state(101 + 800).ctrlDPending, false);
});

test('Ctrl-D deletes forward when the draft is not empty', () => {
  const { editor, results } = typed(['abc', '\x01', CTRL_D]);
  assert.deepEqual(results[2].actions, []);
  assert.equal(editor.state().text, 'bc');
});

test('Escape interrupt activates through its inclusive window', () => {
  const editor = createEditor();
  editor.setBusy(true);
  assert.deepEqual(types(editor.feed(ESC, 200)), []);
  assert.equal(editor.state(200).escInterruptArmed, true);
  assert.deepEqual(types(editor.feed(ESC, 200 + 1000)), ['interrupt']);
  const late = createEditor();
  late.setBusy(true);
  late.feed(ESC, 200);
  assert.deepEqual(types(late.feed(ESC, 201 + 1000)), []);
  assert.equal(late.state(201 + 1000 + 1000).escInterruptArmed, true);
  assert.equal(late.state(201 + 1000 + 1001).escInterruptArmed, false);
});

test('Escape twice on an idle prompt opens the undo selector inside 600 ms', () => {
  const editor = createEditor();
  editor.feed(ESC, 200);
  assert.deepEqual(types(editor.feed(ESC, 799)), ['open-undo-selector']);
  const late = createEditor();
  late.feed(ESC, 200);
  assert.deepEqual(types(late.feed(ESC, 800)), []);
});

test('Escape closes the slash menu first', () => {
  const editor = createEditor();
  editor.feed('/mo');
  assert.notEqual(editor.state().slashMenu, null);
  editor.feed(ESC, 0);
  assert.equal(editor.state().slashMenu, null);
  assert.equal(editor.state().text, '/mo');
});

test('typing after a dismissed menu does not bring it back until the edit changes the prefix', () => {
  const editor = createEditor();
  editor.feed('/mo');
  editor.feed(ESC, 0);
  editor.feed('d');
  assert.equal(editor.state().text, '/mod');
  assert.notEqual(editor.state().slashMenu, null);
});

test('slash menu selection moves with the arrows and wraps', () => {
  const editor = createEditor();
  editor.feed('/');
  for (let count = 0; count < 6; count += 1) editor.feed(DOWN);
  assert.equal(editor.state().slashMenu.index, 6);
  assert.equal(editor.state().slashMenu.windowStart, 1);
  editor.feed(UP);
  assert.equal(editor.state().slashMenu.index, 5);
  assert.equal(editor.state().slashMenu.windowStart, 1);
  for (let count = 0; count < 64; count += 1) editor.feed(DOWN);
  assert.equal(editor.state().slashMenu.index, 69);
  editor.feed(DOWN);
  assert.equal(editor.state().slashMenu.index, 0);
  assert.equal(editor.state().slashMenu.windowStart, 0);
  editor.feed(UP);
  assert.equal(editor.state().slashMenu.index, 69);
});

test('tab completes the selected slash command', () => {
  const editor = createEditor();
  editor.feed('/mod');
  editor.feed('\t');
  assert.equal(editor.state().text, '/model ');
  const bare = createEditor();
  bare.feed('/hel');
  bare.feed('\t');
  assert.equal(bare.state().text, '/help');
  const second = createEditor();
  second.feed('/mo');
  second.feed(DOWN);
  second.feed('\t');
  assert.equal(second.state().text, '/memory');
});

test('enter on the slash menu submits the selected completion', () => {
  const editor = createEditor();
  editor.feed('/mo');
  editor.feed(DOWN);
  const [action] = editor.feed(ENTER).actions;
  assert.equal(action.submission.kind, 'command');
  assert.equal(action.submission.name, '/memory');
});

test('tab on bare picker commands opens the matching picker', () => {
  const model = createEditor();
  model.feed('/model');
  assert.deepEqual(model.feed('\t').actions, [{ type: 'open-model-picker' }]);
  const effort = createEditor();
  effort.feed('/effort');
  assert.deepEqual(effort.feed('\t').actions, [{ type: 'open-effort-picker' }]);
  assert.deepEqual(createEditor().feed('\t').actions, []);
});

test('argument completions list staged choices', () => {
  const editor = createEditor();
  editor.feed('/permissions a');
  assert.equal(editor.state().slashMenu.items.length, 2);
  editor.feed('\t');
  assert.equal(editor.state().text, '/permissions ask');
});

test('picker and toggle shortcuts surface as actions', () => {
  const cases = [['\x10', 'open-model-picker'], ['\x18', 'open-agents'], ['\x0f', 'toggle-transcript'], ['\x0c', 'redraw'], ['\x1b[Z', 'toggle-plan-mode'], ['\x16', 'paste-image']];
  for (const [key, type] of cases) assert.deepEqual(createEditor().feed(key).actions[0]?.type, type, JSON.stringify(key));
});

test('up on an empty prompt with queued steers retracts the last one', () => {
  const editor = createEditor();
  editor.setBusy(true);
  editor.setQueued(1);
  assert.deepEqual(editor.feed(UP).actions, [{ type: 'retract-steer' }]);
});

test('large pastes collapse into a placeholder that expands on submit', () => {
  const editor = createEditor();
  const body = 'x'.repeat(1001);
  editor.feed(`\x1b[200~${body}\x1b[201~`);
  assert.equal(editor.state().text, pastePlaceholder(1, 1));
  assert.equal(pastePlaceholder(2, 3), '[Pasted text #2, 3 lines]');
  const [action] = editor.feed(ENTER).actions;
  assert.equal(action.text, body);
  assert.equal(editor.state().text, '');
});

test('small pastes are inserted as typed', () => {
  const editor = createEditor();
  editor.feed('\x1b[200~line1\nline2\x1b[201~');
  assert.equal(editor.state().text, 'line1\nline2');
  assert.equal(editor.state().cursor, 11);
});

test('a placeholder is deleted as one unit', () => {
  const editor = createEditor();
  editor.feed(`\x1b[200~${'y'.repeat(1200)}\x1b[201~`);
  editor.feed('\x7f');
  assert.equal(editor.state().text, '');
});

test('render lays out wrapped rows with the cursor at the end', () => {
  const editor = createEditor({ cols: 10 });
  editor.feed('abcdefghijklmno');
  const view = editor.render({ cols: 10 });
  assert.deepEqual(view.rows, ['abcdefgh', 'ijklmno\x1b[K']);
  assert.equal(view.text, `${DEFAULT_PROMPT}abcdefgh\r\n${DEFAULT_PROMPT}ijklmno\x1b[K`);
  assert.equal(view.cursorRow, 1);
  assert.equal(view.cursorCol, 10);
  assert.equal(view.totalRows, 2);
  assert.equal(view.hiddenAbove, 0);
});

test('render windows tall drafts around the cursor row', () => {
  const editor = createEditor({ cols: 20 });
  editor.feed(Array.from({ length: 12 }, (_, index) => `line ${index}`).join('\n'));
  const view = editor.render({ cols: 20, rows: 12 });
  assert.equal(view.totalRows, 12);
  assert.equal(view.rows.length, inputRowLimit(12));
  assert.equal(view.hiddenAbove, 12 - view.rows.length);
  assert.equal(view.cursorRow, view.rows.length - 1);
  assert.ok(view.text.startsWith('┃↑'));
});

test('render erases to the end of the line only on short rows', () => {
  const editor = createEditor({ cols: 8 });
  editor.feed('abcdef');
  assert.deepEqual(editor.render({ cols: 8 }).rows, ['abcdef']);
  editor.feed('g');
  assert.deepEqual(editor.render({ cols: 8 }).rows, ['abcdef', 'g\x1b[K']);
});

test('render highlights the selection in reverse video', () => {
  const editor = createEditor({ cols: 20 });
  editor.feed('abc');
  editor.feed('\x1b[1;2D');
  assert.equal(editor.render({ cols: 20 }).rows[0], `ab\x1b[7mc\x1b[0m\x1b[K`);
});

test('render places the cursor after wide characters', () => {
  const editor = createEditor({ cols: 20 });
  editor.feed('界a');
  assert.equal(editor.render({ cols: 20 }).cursorCol, INPUT_PREFIX_WIDTH + 3 + 1);
});

test('up and down move between visual rows and then to the draft edges', () => {
  const editor = createEditor({ cols: 20 });
  editor.feed('ab\ncd');
  editor.feed(UP);
  assert.equal(editor.state().cursor, 2);
  editor.feed(UP);
  assert.equal(editor.state().cursor, 0);
  editor.feed(DOWN);
  assert.equal(editor.state().cursor, 3);
  editor.feed(DOWN);
  assert.equal(editor.state().cursor, 5);
});

test('setText, resize and setHistory reset the visible state', () => {
  const editor = createEditor({ cols: 20, history: ['a'] });
  editor.setText('hello');
  assert.equal(editor.state().text, 'hello');
  assert.equal(editor.state().cursor, 5);
  editor.resize(7);
  assert.equal(editor.state().cols, 7);
  editor.setHistory(['x', 'y']);
  assert.deepEqual(editor.state().history, ['x', 'y']);
});

test('state reports the pending gestures against an injected clock', () => {
  const editor = createEditor();
  const initial = editor.state(0);
  assert.equal(initial.ctrlCPending, false);
  assert.equal(initial.ctrlDPending, false);
  assert.equal(initial.escInterruptArmed, false);
  assert.equal(initial.escClearArmed, false);
  assert.equal(initial.expiresInMs, null);
  assert.equal(initial.slashMenu, null);
});

test('mouse reports and unknown sequences do not edit the draft', () => {
  const editor = createEditor();
  editor.feed('a');
  editor.feed('\x1b[<0;10;5M');
  editor.feed('\x1b[99;99X');
  assert.equal(editor.state().text, 'a');
});
