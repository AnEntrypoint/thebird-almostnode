import { createElement as h, useEffect, useState } from 'react';
import { acquireDiskLock } from 'unkernel-page/data.ts';
import { fmtSize } from 'unkernel-page/format.ts';
import { KW } from 'unkernel-page/kw.ts';
import { dataDiskInfo, resetDataDisk } from 'unkernel-page/sdk.ts';
import { sessionOf } from 'unkernel-page/session.ts';
import { tailscaleOf } from 'unkernel-page/tailscale.ts';
import { NAME } from './sandbox.js';

const REFRESH_MS = 2000;
const AGAIN_MS = 200;
const DISK = /^(?:kwdisk:)?thebird-(.+)-v\d+$/;
const BUTTON = 'rounded-md border border-line px-3 py-1 text-fg hover:bg-ink/8';
const disk = (name) => ({ name: `thebird-${name}`, backend: 'opfs' });

const sandboxes = async () => {
  const { held } = await navigator.locks.query();
  const disks = await (await navigator.storage.getDirectory()).getDirectoryHandle('kwdisk', { create: true });
  const databases = await indexedDB.databases();
  const names = [...await Array.fromAsync(disks.keys()), ...databases.map((each) => each.name)].map((each) => DISK.exec(each)?.[1]).filter(Boolean);
  return Promise.all([...new Set([THEBIRD_SANDBOX, ...names])].sort().map(async (name) => ({
    name,
    open: held.some((lock) => lock.name === `kwdisk:thebird-${name}`),
    bytes: (await dataDiskInfo({ ...disk(name), bytes: true }).catch(() => ({}))).bytes,
  })));
};

const onceFree = async (work) => {
  for (;;) {
    try {
      return await work();
    } catch (error) {
      if (error.name !== 'DiskInUseError') throw error;
      await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
    }
  }
};

const remove = async (name) => {
  if (!await KW.ui.ask({ title: `Delete ${name}?`, msg: 'Its files and its programs are gone for good.', ok: 'Delete', danger: true })) return;
  const lock = await acquireDiskLock(disk(name).name);
  if (!lock.held) return KW.ui.toast(`${name} is open in another tab`);
  try {
    await onceFree(() => resetDataDisk(disk(name)));
    const databases = (await indexedDB.databases()).map((each) => each.name).filter((each) => DISK.exec(each)?.[1] === name);
    for (const each of [...databases, sessionOf(name)]) indexedDB.deleteDatabase(each);
    localStorage.removeItem(tailscaleOf(name));
  } finally {
    lock.release();
  }
};

const Row = ({ name, open, bytes, changed }) => h('li', { className: 'flex items-center gap-2 border-b border-line py-2' },
  h('span', { className: 'min-w-0 flex-1 truncate text-fg' }, name),
  name === THEBIRD_SANDBOX && h('span', { className: 'text-muted' }, 'this tab'),
  name !== THEBIRD_SANDBOX && open && h('span', { className: 'text-muted' }, 'open in another tab'),
  !open && h('span', { className: 'text-muted' }, fmtSize(bytes ?? 0)),
  !open && name !== THEBIRD_SANDBOX && h('a', { className: BUTTON, href: `?sandbox=${name}`, target: '_blank' }, 'Open'),
  !open && name !== THEBIRD_SANDBOX && h('button', { type: 'button', className: BUTTON, onClick: () => remove(name).catch((error) => KW.ui.toast(error.message)).then(changed) }, 'Delete'));

const Sandboxes = () => {
  const [rows, setRows] = useState([]);
  const refresh = () => sandboxes().then(setRows, (error) => KW.ui.toast(error.message));

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  return h('div', { id: 'sandboxes', className: 'absolute inset-0 flex flex-col gap-3 overflow-auto bg-bg p-4 text-[13px]' },
    h('p', { className: 'text-muted' }, 'Each sandbox is a machine of its own, with its own files. It lives in this browser until you delete it.'),
    h('ul', null, rows.map((row) => h(Row, { key: row.name, ...row, changed: refresh }))),
    h('form', { target: '_blank', className: 'flex gap-2' },
      h('input', { name: 'sandbox', required: true, pattern: NAME, title: '1 to 40 letters, digits or dashes', placeholder: 'Name of a new sandbox', 'aria-label': 'Name of a new sandbox', className: 'min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 text-fg outline-none' }),
      h('button', { type: 'submit', className: 'rounded-md bg-accent px-3 py-1 text-bg' }, 'Create')));
};

export const content = h(Sandboxes);
