import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCraftControl } from '../web/craft-control.js';

const fakePage = (app) => {
  class Anchor { click() { this.clicked = true; } }
  const win = { URL: { createObjectURL: (blob) => 'blob:' + Math.random() }, HTMLAnchorElement: Anchor, document: { querySelector: () => null } };
  win[app] = { width: 300 };
  const frame = { attrs: {}, style: {}, contentWindow: win, navigations: 0, setAttribute(k, v) { this.attrs[k] = v; if (k === 'src') this.navigations++; }, getAttribute(k) { return this.attrs[k] ?? null; } };
  const doc = { getElementById: (id) => (id === 'craft-view' ? frame : null) };
  const files = new Map();
  const fsOp = async ({ op, path, base64 }) => {
    if (op === 'write') return files.set(path, Buffer.from(base64, 'base64')) && { path };
    if (op === 'readBase64') return { path, base64: files.get(path).toString('base64') };
    if (op === 'stat') return { path, exists: files.has(path), size: files.get(path)?.length ?? 0 };
    throw new Error('op ' + op);
  };
  return { win, frame, doc, files, fsOp, Anchor };
};

test('an app is running only once its control API is callable, and a save lands in /workspace', async () => {
  const page = fakePage('wordcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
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
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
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
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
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

test('a save the app refuses because it has no file system for the path is run again without the path', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  const seen = [];
  Object.assign(page.win.gridcraft, {
    execute: async (id, params) => {
      seen.push([id, params]);
      if ('path' in params) throw new Error('no file system in the browser');
      const handle = await page.win.showSaveFilePicker({ suggestedName: 'Book1.csv' });
      const writable = await handle.createWritable();
      await writable.write('x,y\n');
      await writable.close();
      return { exported: 'csv' };
    },
  });
  page.win.Blob = Blob;
  const saved = await control.execute({ app: 'gridcraft', id: 'file.exportCsv', params: { path: '/workspace/out/cells.csv', delimiter: ',' } });
  assert.deepEqual(seen.map(([, params]) => Object.keys(params)), [['path', 'delimiter'], ['delimiter']]);
  assert.deepEqual(saved.savedTo, [{ path: '/workspace/out/cells.csv', bytes: 4 }]);
  assert.equal(page.files.get('/workspace/out/cells.csv').toString(), 'x,y\n');
  await assert.rejects(control.execute({ app: 'gridcraft', id: 'cell.set', params: { path: 'A1' } }), /no file system/);
});

test('a save command that answers with base64 is written to the path asked for', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  Object.assign(page.win.gridcraft, { execute: async () => ({ format: 'xlsx', base64: Buffer.from('PK-sheet').toString('base64') }) });
  const saved = await control.execute({ app: 'gridcraft', id: 'file.saveBytes', params: { path: '/workspace/out/book.xlsx' } });
  assert.deepEqual(saved.savedTo, [{ path: '/workspace/out/book.xlsx', bytes: 8 }]);
  assert.equal(saved.result.base64, undefined);
  assert.equal(saved.result.format, 'xlsx');
  assert.equal(page.files.get('/workspace/out/book.xlsx').toString(), 'PK-sheet');
});

test('the save shim is in place as soon as the app answers, before any command runs', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  assert.equal(typeof page.win.showSaveFilePicker, 'undefined');
  Object.assign(page.win.gridcraft, { execute: async () => null });
  assert.equal((await control.ready('gridcraft', 10)).ready, true);
  assert.equal(typeof page.win.showSaveFilePicker, 'function');
});

test('commands pages its answer: ids, a filtered page with detail, and a brief form', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  const all = Array.from({ length: 250 }, (_, at) => ({ id: at < 100 ? `cell.op${at}` : `sheet.op${at}`, label: `Operation ${at}`, params: { target: { type: 'string', description: 'x'.repeat(400) } }, enabled: true }));
  Object.assign(page.win.gridcraft, { commands: async () => all });
  const ids = await control.commands({ app: 'gridcraft' });
  assert.equal(ids.total, 250);
  assert.equal(ids.count, 100);
  assert.equal(ids.next, 100);
  assert.equal(ids.ids[0], 'cell.op0');
  const first = await control.commands({ app: 'gridcraft', filter: 'cell' });
  assert.equal(first.total, 100);
  assert.equal(first.count, 20);
  assert.equal(first.next, 20);
  assert.deepEqual(Object.keys(first.commands[0]), ['id', 'label', 'params', 'enabled']);
  assert.ok(JSON.stringify(first).length < 24000);
  const last = await control.commands({ app: 'gridcraft', filter: 'cell', offset: 80, limit: 20 });
  assert.deepEqual([last.offset, last.count, last.next], [80, 20, null]);
  assert.equal(last.commands[19].id, 'cell.op99');
  const brief = await control.commands({ app: 'gridcraft', filter: 'cell', brief: true });
  assert.deepEqual([brief.count, brief.next], [100, null]);
  assert.deepEqual(brief.commands[0], { id: 'cell.op0', label: 'Operation 0' });
  const big = await control.commands({ app: 'gridcraft', filter: 'cell', limit: 100 });
  assert.ok(JSON.stringify(big).length <= 24000 + 400);
  assert.equal(big.next, big.count);
  assert.ok(big.count < 100);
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

const browserApp = ({ fail = {} } = {}) => {
  const calls = [];
  const api = {
    execute: async (id, params) => {
      calls.push([id, params]);
      if (fail[id]) throw new Error(fail[id]);
      if (id === 'file.saveBytes') return { base64: Buffer.from('FORMAT-' + params.format).toString('base64'), bytes: 7 + params.format.length, name: 'Book1.' + params.format };
      if (id === 'file.exportPdf' && !('path' in params)) return { pages: 1, base64: Buffer.from('%PDF-1').toString('base64') };
      if ('path' in params) throw new Error(params.path + ': no file system in the browser');
      if (id === 'file.exportCsv') throw new Error('invalid parameters for `file.export`: missing `path`');
      return null;
    },
  };
  return { api, calls };
};

test('a save to a path the browser app cannot write is produced from its bytes command and verified, never a silent null', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  const app = browserApp();
  Object.assign(page.win.gridcraft, app.api);
  const saved = await control.execute({ app: 'gridcraft', id: 'file.saveAs', params: { path: '/workspace/out/book.xlsx' } });
  assert.deepEqual(saved.savedTo, [{ path: '/workspace/out/book.xlsx', bytes: 11 }]);
  assert.equal(saved.via, 'file.saveBytes');
  assert.equal(page.files.get('/workspace/out/book.xlsx').toString(), 'FORMAT-xlsx');
  const csv = await control.execute({ app: 'gridcraft', id: 'file.exportCsv', params: { path: '/workspace/out/cells.csv', values: true } });
  assert.deepEqual(csv.savedTo, [{ path: '/workspace/out/cells.csv', bytes: 10 }]);
  assert.equal(page.files.get('/workspace/out/cells.csv').toString(), 'FORMAT-csv');
  const pdf = await control.execute({ app: 'gridcraft', id: 'file.exportPdf', params: { path: '/workspace/out/sheet.pdf' } });
  assert.deepEqual(pdf.savedTo, [{ path: '/workspace/out/sheet.pdf', bytes: 6 }]);
  assert.equal(pdf.via, undefined);
  assert.equal(pdf.result.base64, undefined);
});

test('a save that no route can write is an error naming what was tried, and a genuine app error is passed through', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  const app = browserApp({ fail: { 'file.saveBytes': 'unknown command `file.saveBytes`' } });
  Object.assign(page.win.gridcraft, app.api);
  await assert.rejects(control.execute({ app: 'gridcraft', id: 'file.saveAs', params: { path: '/workspace/out/doc.docx' } }), /file\.saveAs wrote no file at \/workspace\/out\/doc\.docx.*no file system in the browser.*answered null/);
  await assert.rejects(control.execute({ app: 'gridcraft', id: 'file.exportCsv', params: { path: '/workspace/out/cells.csv' } }), /file\.exportCsv wrote no file.*unknown command `file\.saveBytes`/);
  assert.equal(page.files.size, 0);
  const closed = browserApp({ fail: { 'file.saveAs': 'No document is open. Create a document or open one first.' } });
  Object.assign(page.win.gridcraft, closed.api);
  await assert.rejects(control.execute({ app: 'gridcraft', id: 'file.saveAs', params: { path: '/workspace/a.docx' } }), /^Error: No document is open/);
  assert.deepEqual(closed.calls.map(([id]) => id), ['file.saveAs']);
  const nothing = await control.execute({ app: 'gridcraft', id: 'cell.set', params: { cell: 'A1' } }).catch((error) => error);
  assert.equal(nothing.result, null);
  await assert.rejects(control.execute({ app: 'gridcraft', id: 'file.save', params: {} }), /file\.save wrote no file/);
});

test('a write the sandbox file system does not keep is an error, checked by stat', async () => {
  const page = fakePage('gridcraft');
  const lossy = async (payload) => (payload.op === 'write' ? { path: payload.path } : page.fsOp(payload));
  const control = createCraftControl({ doc: page.doc, fsOp: lossy, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  Object.assign(page.win.gridcraft, browserApp().api);
  await assert.rejects(control.execute({ app: 'gridcraft', id: 'file.saveAs', params: { path: '/workspace/out/book.xlsx' } }), /sandbox file system reports no such file/);
});

test('a download the app hands over after the command answered is still written to the path asked for', async () => {
  const page = fakePage('wordcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 600 });
  await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html');
  Object.assign(page.win.wordcraft, {
    execute: async () => {
      setTimeout(() => {
        const a = new page.win.HTMLAnchorElement();
        a.download = 'Hello world.docx';
        a.href = page.win.URL.createObjectURL(new Blob(['PK-late']));
        a.click();
      }, 150);
      return null;
    },
  });
  const saved = await control.execute({ app: 'wordcraft', id: 'file.saveAs', params: { path: '/workspace/late.docx' } });
  assert.deepEqual(saved.savedTo, [{ path: '/workspace/late.docx', bytes: 7 }]);
  assert.equal(page.files.get('/workspace/late.docx').toString(), 'PK-late');
});

const droppedChannel = (win, app) => {
  const never = () => new Promise(() => {});
  win[app] = { execute: never, commands: never, request: never };
};
const swapTo = (page, app, make) => {
  const next = { URL: page.win.URL, HTMLAnchorElement: page.Anchor, document: { querySelector: () => null } };
  make(next, app);
  page.frame.contentWindow = next;
  return next;
};
const within = (ms, work) => Promise.race([work, new Promise((_, reject) => setTimeout(() => reject(new Error('hung for ' + ms + ' ms')), ms))]);

test('after an app swap, ready is true only when the new app answers, and execute on a dead channel fails fast', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  Object.assign(page.win.gridcraft, { execute: async () => 'grid', commands: async () => [] });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  assert.equal((await control.ready('gridcraft', 10)).ready, true);
  const swapped = await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html');
  assert.equal(swapped.replaced, 'gridcraft');
  assert.equal(swapped.ready, false);
  swapTo(page, 'wordcraft', droppedChannel);
  const state = await within(1000, control.ready('wordcraft', 50));
  assert.equal(state.ready, false);
  assert.match(state.error, /does not answer/);
  await assert.rejects(within(1000, control.execute({ app: 'wordcraft', id: 'file.new' })), /wordcraft is loaded in the craft panel but its command channel does not answer/);
  await assert.rejects(within(1000, control.commands({ app: 'wordcraft' })), /does not answer/);
  await assert.rejects(within(1000, control.execute({ app: 'gridcraft', id: 'cell.set' })), /gridcraft is not running.*now shows wordcraft, which replaced gridcraft.*open gridcraft/);
});

test('reopening an app whose channel is dead reloads its frame, and the app then answers', async () => {
  const page = fakePage('gridcraft');
  const shown = [];
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40, show: (app) => shown.push(app) });
  await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html');
  swapTo(page, 'wordcraft', droppedChannel);
  const before = page.frame.navigations;
  const kept = await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html');
  assert.equal(page.frame.navigations, before);
  assert.equal(kept.reloaded, undefined);
  const reopened = await within(1000, control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html', { recover: true }));
  assert.equal(reopened.reloaded, true);
  assert.equal(page.frame.navigations, before + 1);
  assert.equal(reopened.ready, false);
  const fresh = swapTo(page, 'wordcraft', (win, app) => { win[app] = { execute: async (id) => ({ ran: id }), commands: async () => [] }; });
  assert.equal((await control.ready('wordcraft', 100)).ready, true);
  assert.equal(fresh.__thebirdAnswered, 'wordcraft');
  assert.deepEqual((await control.execute({ app: 'wordcraft', id: 'file.new' })).result, { ran: 'file.new' });
  const stable = page.frame.navigations;
  await control.mount('wordcraft', 'http://site/craft-live/wordcraft/1/index.html', { recover: true });
  assert.equal(page.frame.navigations, stable);
  const back = await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html', { recover: true });
  assert.equal(back.replaced, 'wordcraft');
  assert.equal(page.frame.navigations, stable + 1);
  assert.ok(shown.includes('gridcraft'));
});

test('an app that is still starting is not reloaded by a second open', async () => {
  const page = fakePage('gridcraft');
  const control = createCraftControl({ doc: page.doc, fsOp: page.fsOp, probeMs: 40, captureMs: 40 });
  await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html');
  const before = page.frame.navigations;
  const again = await control.mount('gridcraft', 'http://site/craft-live/gridcraft/1/index.html', { recover: true });
  assert.equal(again.reloaded, undefined);
  assert.equal(page.frame.navigations, before);
});
