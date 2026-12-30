import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programKeys } from '../web/keys.js';

globalThis.self ??= globalThis;
globalThis.postMessage ??= () => {};

const { createEditor } = await import('../web/editor.js');
const { createPager } = await import('../web/pager.js');

const plain = (text) => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const press = (program, data) => {
  let last;
  for (const key of programKeys(data)) last = program.key(key) ?? last;
  return last;
};

const editorOf = (text, extra = {}) => {
  const saved = [];
  const editor = createEditor({ text, name: 'f.txt', save: (path, content) => {
    saved.push([path, content]);
    return null;
  }, ...extra });
  return { editor, saved };
};

test('the editor inserts, breaks lines and writes the file with one final newline', () => {
  const { editor, saved } = editorOf('one\ntwo\n');
  press(editor, '\x1b[B\x1b[Fand a half\rthree');
  assert.equal(editor.working(), true);
  press(editor, '\x0f\r');
  assert.deepEqual(saved, [['f.txt', 'one\ntwoand a half\nthree\n']]);
  assert.equal(editor.working(), false);
});

test('the editor keeps CRLF line endings', () => {
  const { editor, saved } = editorOf('a\r\nb\r\n');
  press(editor, 'x\x13');
  assert.equal(saved[0][1], 'xa\r\nb\r\n');
});

test('cut lines are pasted back, and undo and redo step through changes', () => {
  const { editor } = editorOf('one\ntwo\nthree\n');
  press(editor, '\x0b\x0b');
  assert.equal(editor.text(), 'three');
  press(editor, '\x1b[B\x15');
  assert.equal(editor.text(), 'one\ntwo\nthree');
  press(editor, '\x1bu');
  assert.equal(editor.text(), 'three');
  press(editor, '\x1be');
  assert.equal(editor.text(), 'one\ntwo\nthree');
});

test('search moves to the next match and wraps, and go to line moves the cursor', () => {
  const { editor } = editorOf('alpha\nbeta\nalpha\n');
  press(editor, '\x06alpha\r');
  press(editor, '!');
  assert.equal(editor.text(), 'alpha\nbeta\n!alpha');
  press(editor, '\x1f2,3\r?');
  assert.equal(editor.text(), 'alpha\nbe?ta\n!alpha');
});

test('leaving a changed file asks, and N drops the change while Y saves it', () => {
  const clean = editorOf('a\n');
  assert.deepEqual(press(clean.editor, '\x18'), { done: 0 });
  const dropped = editorOf('a\n');
  press(dropped.editor, 'b\x18');
  assert.deepEqual(press(dropped.editor, 'n'), { done: 0 });
  assert.deepEqual(dropped.saved, []);
  const kept = editorOf('a\n');
  press(kept.editor, 'b\x18');
  assert.deepEqual(press(kept.editor, 'y'), { done: 0 });
  assert.deepEqual(kept.saved, [['f.txt', 'ba\n']]);
});

test('a pasted block is inserted as it is, and view mode changes nothing', () => {
  const pasted = editorOf('');
  press(pasted.editor, '\x1b[200~x\r\ty\x1b[201~');
  assert.equal(pasted.editor.text(), 'x\n\ty');
  const view = editorOf('a\n', { readOnly: true });
  press(view.editor, 'z\x0b');
  assert.equal(view.editor.text(), 'a');
  assert.match(plain(view.editor.frame()), /invalid in view mode/);
});

test('the editor screen shows the name, the text and the keys, and long lines are marked', () => {
  const { editor } = editorOf(`${'w'.repeat(100)}\n`, { cols: 40, rows: 10 });
  const screen = plain(editor.frame());
  assert.match(screen, /nano {3}f\.txt/);
  assert.match(screen, /w{39}>/);
  assert.match(screen, /\^X Exit/);
});

const numbered = Array.from({ length: 50 }, (_, at) => `line ${at + 1}`).join('\n');

test('the pager scrolls, jumps to the end and searches', () => {
  const pager = createPager({ text: numbered, cols: 40, rows: 11 });
  assert.match(plain(pager.frame()), /line 10/);
  assert.doesNotMatch(plain(pager.frame()), /line 11/);
  press(pager, ' ');
  assert.match(plain(pager.frame()), /line 11\r\n/);
  press(pager, 'G');
  assert.match(plain(pager.frame()), /line 50[\s\S]*\(END\)/);
  press(pager, 'g/line 3\r');
  assert.match(plain(pager.frame()), /^line 3\r\n/);
  press(pager, 'n');
  assert.match(plain(pager.frame()), /^line 30/);
  press(pager, '/nothing here\r');
  assert.match(plain(pager.frame()), /Pattern not found/);
  assert.deepEqual(press(pager, 'q'), { done: 0 });
});

test('the pager wraps long lines, or chops them with -S, and keeps colors', () => {
  const text = `\x1b[31m${'r'.repeat(25)}\x1b[0m`;
  const wrapped = createPager({ text, cols: 10, rows: 6 });
  assert.equal(plain(wrapped.frame()).split('\r\n').filter((line) => line.startsWith('r')).length, 3);
  assert.equal(wrapped.frame().split('\x1b[31m').length - 1, 3);
  const chopped = createPager({ text, cols: 10, rows: 6, chop: true });
  assert.equal(plain(chopped.frame()).split('\r\n').filter((line) => line.startsWith('r')).length, 1);
});

test('more prints a screen at a time below the prompt and ends by itself', () => {
  const more = createPager({ text: numbered.split('\n').slice(0, 15).join('\n'), cols: 40, rows: 11, inline: true });
  assert.match(plain(more.open()), /line 10\r\n--More--\(67%\)/);
  const step = press(more, ' ');
  assert.equal(step.done, 0);
  assert.match(plain(step.write), /line 15/);
});
