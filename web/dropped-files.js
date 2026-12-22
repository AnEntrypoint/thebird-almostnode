import { linuxMachine } from './linux-machine.js';

const DROPS = '/workspace/Downloads';
const PLAIN = /^[\w./-]+$/;

const base64 = async (file) => {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(',') + 1);
};

export const saveDropped = (files) => Promise.all(files.map(async (file) => {
  const path = `${DROPS}/${file.name}`;
  await linuxMachine().fsOp({ op: 'write', path, base64: await base64(file) });
  return path;
}));

export const shellWords = (paths) => paths.map((path) => (PLAIN.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`)).join(' ');

export const takeDroppedFiles = (saved) => {
  let free = false;
  window.addEventListener('dragover', (event) => {
    const { dataTransfer } = event;
    free = dataTransfer.types.includes('Files') && (!event.defaultPrevented || dataTransfer.dropEffect === 'none');
    if (!free) return;
    event.preventDefault();
    dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('drop', async (event) => {
    if (!free) return;
    event.preventDefault();
    const { target } = event;
    saved(await saveDropped([...event.dataTransfer.files]), target);
  });
};
