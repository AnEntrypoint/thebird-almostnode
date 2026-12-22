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
addEventListener('message', ({ data }) => {
  if (data.type !== 'gridcraft:open') return;
  name = data.name;
  text.value = new TextDecoder().decode(data.bytes);
});
text.addEventListener('input', () => send('dirty', { dirty: true }));
save.addEventListener('click', () => {
  send('save', { name, bytes: new TextEncoder().encode(text.value) });
  send('dirty', { dirty: false });
});
open.addEventListener('click', () => {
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
  'index.html': `<!doctype html><meta name="version" content="${version}"><link rel="preload" as="fetch" crossorigin href="engine.wasm"><textarea></textarea><button>Save</button><button>Open</button><script type="module" src="app-${version}.js"></script>`,
  [`app-${version}.js`]: program(version),
  [`app-${version}.js.br`]: 'the program again',
  'engine.wasm': EMPTY_MODULE,
  'help/one.txt': 'the same text',
  'help/two.txt': 'the same text',
  'help/last.txt': `help of ${version}`,
  _headers: 'cache-control: no-store',
});

export const nativeBuild = (folder) => write(folder, {
  'bin/gridcraft-cli': '#!/bin/sh\necho "$# files: $*"\n',
  'share/applications/ai.storyteller.gridcraft.desktop': '[Desktop Entry]\nType=Application\nName=GridCraft\nExec=gridcraft %F\nMimeType=text/csv;\n',
  'share/icons/hicolor/48x48/apps/ai.storyteller.gridcraft.png': ICON,
  'share/icons/hicolor/128x128/apps/ai.storyteller.gridcraft.png': ICON,
});
