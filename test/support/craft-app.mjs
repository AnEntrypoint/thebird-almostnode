import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ICON = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const EMPTY_MODULE = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);

const program = (version) => `
await WebAssembly.compileStreaming(fetch('engine.wasm'));
const text = document.querySelector('textarea');
const [save, open] = document.querySelectorAll('button');
const send = (type, fields) => parent.postMessage({ type: \`gridcraft:\${type}\`, ...fields }, location.origin);
let name;
globalThis.gridcraft = { execute: async (_id, { format }) => ({ base64: btoa(\`\${format}: \${text.value}\`) }) };
addEventListener('message', ({ data }) => {
  if (data.type !== 'gridcraft:open') return;
  name = data.name;
  text.value = new TextDecoder().decode(data.bytes);
});
text.addEventListener('input', () => send('dirty', { dirty: true }));
save.addEventListener('click', () => {
  send('save', { name: name.replace(/tsv$/, 'xlsx'), bytes: new TextEncoder().encode(text.value) });
  send('dirty', { dirty: false });
});
open.addEventListener('click', () => {
  if (globalThis.showOpenFilePicker) return;
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,.xlsx' });
  input.addEventListener('change', async () => {
    name = input.files[0].name;
    text.value = await input.files[0].text();
  });
  input.click();
});
send('ready', { version: '${version}' });
`;

const write = (folder, files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
};

export const webBuild = (folder, version) => write(folder, {
  'index.html': `<!doctype html><meta name="version" content="${version}"><link rel="icon" href="app.ico"><link rel="preload" as="fetch" crossorigin href="engine.wasm"><textarea></textarea><button>Save</button><button>Open</button><script type="module" src="app-${version}.js"></script>`,
  [`app-${version}.js`]: program(version),
  [`app-${version}.js.br`]: 'the program again',
  'app.ico': ICON,
  'engine.wasm': EMPTY_MODULE,
  'help/one.txt': 'the same text',
  'help/two.txt': 'the same text',
  'help/last.txt': `help of ${version}`,
  _headers: 'cache-control: no-store',
});

const u16 = (...numbers) => Buffer.from(numbers.flatMap((number) => [number >> 8, number & 255]));

export const layeredPicture = (exif) => {
  const rows = [[1, 255, 137], [255, 255], [1, 0, 237], [255, 255], [1, 0, 147], [255, 255], [1, 255, 128], [255, 0]];
  return Buffer.concat([
    Buffer.from('8BPS'), u16(1, 0, 0, 0, 4, 0, 2, 0, 2, 8, 3, 0, 0, 0, 12 + exif.length), Buffer.from('8BIM'), u16(1058, 0, 0, exif.length), Buffer.from(exif),
    u16(0, 6, 0, 2, 0xffff), u16(1, ...rows.map((row) => row.length)), Buffer.from(rows.flat()),
  ]);
};

const font = (version, size) => {
  const table = Buffer.alloc(16);
  table.write('glyf');
  table.writeUInt32BE(28, 8);
  table.writeUInt32BE(size, 12);
  return Buffer.concat([Buffer.from(version, 'latin1'), u16(1, 0, 0, 0), table, Buffer.alloc(size, 'letters')]);
};

export const nativeBuild = (folder) => write(folder, {
  'bin/gridcraft-cli': Buffer.concat([Buffer.from('#!/bin/sh\necho "$# files: $*"\nexit\n'), font('\0\x01\0\0', 9), font('\0\x01\0\0', 70_000), font('OTTO', 70_000), Buffer.from('the end')]),
  'share/applications/ai.storyteller.gridcraft.desktop': '[Desktop Entry]\nType=Application\nName=GridCraft\nExec=gridcraft %F\nMimeType=text/csv;\n',
  'share/icons/hicolor/48x48/apps/ai.storyteller.gridcraft.png': ICON,
  'share/icons/hicolor/128x128/apps/ai.storyteller.gridcraft.png': ICON,
});
