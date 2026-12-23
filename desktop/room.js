import { KW } from 'unkernel-page/kw.ts';
import { roomChannel } from './disk-room.js';

const MARGIN = 128 * 2 ** 20;
const FULL = "This browser has no room left for the machine's disk. Delete files in the machine, or make room on this device.";

export const keepRoom = (vm, script, log) => {
  const channel = roomChannel();
  let known;
  channel.onmessage = async ({ data }) => {
    const room = data === null ? '' : Math.max(0, data - MARGIN);
    if (room === '' && known === room) return;
    if (room === 0 && known !== room) KW.ui.toast(FULL);
    known = room;
    const { exitCode, stderr } = await vm.exec('sh', [script], { user: 'root', env: { ROOM: String(room) } });
    if (exitCode !== 0) log(`[thebird] the machine does not know the room for its disk: ${stderr}`);
  };
  channel.postMessage('look');
};
