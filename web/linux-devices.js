import { linuxMachine } from './linux-machine.js';

const CLOSED = ['AbortError', 'NotFoundError'];
const KINDS = [
  { kind: 'folder', label: 'Folder', there: () => 'showDirectoryPicker' in globalThis, choose: () => showDirectoryPicker({ mode: 'readwrite' }) },
  { kind: 'serial', label: 'Serial port', there: () => 'serial' in navigator, choose: async () => void await navigator.serial.requestPort() },
  { kind: 'usb', label: 'USB device', there: () => 'usb' in navigator, choose: async () => void await navigator.usb.requestDevice({ filters: [] }) },
  { kind: 'bluetooth', label: 'Bluetooth', there: () => 'bluetooth' in navigator, choose: () => undefined },
];

export const deviceButtons = (doc, say) => {
  const row = doc.createElement('fieldset');
  const title = doc.createElement('legend');
  title.textContent = 'Give Linux access to';
  row.append(title, ...KINDS.filter(({ there }) => there()).map(({ kind, label, choose }) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.device = kind;
    button.addEventListener('click', async () => {
      try {
        say(`Linux has ${await linuxMachine().addDevice(kind, await choose())}`);
      } catch (error) {
        if (!CLOSED.includes(error.name)) say(error.message);
      }
    });
    return button;
  }));
  return row;
};
