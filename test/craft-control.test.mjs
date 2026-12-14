import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCraftControl } from '../web/craft-control.js';

const fakePage = (app) => {
  class Anchor { click() { this.clicked = true; } }
  const win = { URL: { createObjectURL: (blob) => 'blob:' + Math.random() }, HTMLAnchorElement: Anchor, document: { querySelector: () => null } };
  win[app] = { width: 300 };
  const frame = { attrs: {}, style: {}, contentWindow: win, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; } };
  const doc = { getElementById: (id) => (id === 'craft-view' ? frame : null) };
  const files = new Map();
  const fsOp = async ({ op, path, base64 }) => {
    if (op === 'write') return files.set(path, Buffer.from(base64, 'base64')) && { path };
    if (op === 'readBase64') return { path, base64: files.get(path).toString('base64') };
    throw new Error('op ' + op);
  };
  return { win, frame, doc, files, fsOp, Anchor };
};

test('an app is running only once its control API is callable, and a save lands in /workspace', async () => {
  const page = fakePage('wordcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp });
  const mounted = await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html');
  assert.equal(mounted.url, 'http://site/craft-live/wordcraft/1/index.html?control');
  assert.equal(mounted.ready, false);
  assert.equal((await control.ready('wordcraft', 10)).ready, false);
  const opened = [];
  Object.assign(page.win.wordcraft, {
    execute: async (id, params) => {
      if (id === 'file.open') return opened.push(params) && { paragraphs: 1 };
      const a = new page.win.HTMLAnchorElement();
      a.download = 'note.docx';
      a.href = page.win.URL.createObjectURL(new Blob(['PK-doc']));
      a.click();
      return { downloaded: 'note.docx' };
    },
    screenshot: async () => { throw new Error('unknown field data'); },
    request: async (channel) => (channel === 'ui.screenshot' ? { base64: Buffer.from('png').toString('base64'), width: 2, height: 1 } : null),
  });
  assert.equal((await control.ready('wordcraft', 10)).ready, true);
  const saved = await control.execute({ app: 'wordcraft', id: 'file.saveAs', params: { path: '/workspace/docs/note.docx' } });
  assert.deepEqual(saved.savedTo, [{ path: '/workspace/docs/note.docx', bytes: 6 }]);
  assert.equal(page.files.get('/workspace/docs/note.docx').toString(), 'PK-doc');
  await control.execute({ app: 'wordcraft', id: 'file.open', params: { path: '/workspace/docs/note.docx' } });
  assert.deepEqual(opened, [{ path: 'note.docx', data: Buffer.from('PK-doc').toString('base64') }]);
  const shot = await control.render({ app: 'wordcraft' });
  assert.equal(shot.path, '/workspace/wordcraft-render.png');
  assert.equal(page.files.get(shot.path).toString(), 'png');
});

test('a call to an app that is not running says how to start it', async () => {
  const page = fakePage('pdfcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp });
  await assert.rejects(control.commands({ app: 'pdfcraft' }), /not running in the craft panel yet/);
});

test('mount asks for the craft panel before it looks for the frame inside it', async () => {
  const page = fakePage('wordcraft');
  const order = [];
  const doc = { getElementById: (id) => (order.push('frame'), id === 'craft-view' ? page.frame : null) };
  const control = createCraftControl({ doc, fsOp: page.fsOp, show: (app) => order.push('show ' + app) });
  await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html');
  assert.deepEqual(order.slice(0, 2), ['show wordcraft', 'frame']);
});

test('an app that saves through the browser file picker lands in the /workspace path asked for', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  Object.assign(page.win.gridcraft, {
    execute: async () => {
      if (typeof page.win.showSaveFilePicker !== 'function') throw new Error('no file system in the browser');
      const handle = await page.win.showSaveFilePicker({ suggestedName: 'Book1.csv' });
      const writable = await handle.createWritable();
      await writable.write('a,b\n1,2\n');
      await writable.write({ type: 'write', data: new Uint8Array([51, 44, 52]) });
      await writable.close();
      return { saved: handle.name };
    },
  });
  page.win.Blob = Blob;
  const saved = await control.execute({ app: 'gridcraft', id: 'file.saveAs', params: { path: '/workspace/out/sheet.csv' } });
  assert.deepEqual(saved.savedTo, [{ path: '/workspace/out/sheet.csv', bytes: 11 }]);
  assert.equal(page.files.get('/workspace/out/sheet.csv').toString(), 'a,b\n1,2\n3,4');
  const plain = await control.execute({ app: 'gridcraft', id: 'file.save', params: {} });
  assert.deepEqual(plain.savedTo.map((s) => s.path), ['/workspace/Book1.csv']);
});

test('render shows and focuses the craft panel first, and a refused screenshot says how to get a frame', async () => {
  const page = fakePage('gridcraft');
  const shown = [];
  let focused = 0;
  page.frame.focus = () => focused++;
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, show: (app) => shown.push(app) });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  shown.length = 0;
  Object.assign(page.win.gridcraft, { execute: async () => null, screenshot: async () => { throw new Error('no frame presented'); } });
  await assert.rejects(control.render({ app: 'gridcraft' }), /no frame presented: gridcraft paints only while its craft panel is on screen and focused/);
  assert.deepEqual(shown, ['gridcraft']);
  assert.equal(focused, 1);
});
