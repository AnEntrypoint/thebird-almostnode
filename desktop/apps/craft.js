import { defineGroup } from 'unkernel-page/apps/types.ts';
import { KW } from 'unkernel-page/kw.ts';
import { desktop } from 'unkernel-page/wm.ts';
import { APPS, appFor } from '../craft/apps.js';
import { list, locate } from '../craft/files.js';
import { craftUrl, idOf, metaOf, openCraft, prefetch, served } from '../craft/window.js';

const pathOf = (text) => (text.startsWith('file:') ? decodeURIComponent(new URL(text).pathname) : text);

const fail = async ({ name, stderr }, message) => {
  const writer = stderr.getWriter();
  await writer.write(`${name}: ${message}\n`);
  writer.releaseLock();
  return 1;
};

const opener = (choose) => async (context) => {
  const { args, cwd } = context;
  if (args.length === 0) openCraft(choose(''));
  for (const text of args) {
    const path = await locate(pathOf(text), cwd);
    if (!path) return fail(context, `${text}: no such file`);
    openCraft(choose(path), path);
  }
  return 0;
};

const serveCommands = (vm) => {
  for (const app of Object.keys(APPS)) vm.addCommand(app, opener(() => app)).catch((error) => KW.ui.toast(error.message));
  for (const name of ['open', 'xdg-open']) {
    const link = vm.commands.get(name);
    vm.addCommand(name, (context) => (context.args.length === 1 && !/^https?:/.test(context.args[0]) && appFor(context.args[0]) ? opener(appFor)(context) : link(context)));
  }
};

let machine = null;
const WORKSPACE = '/workspace';
const PREFETCH_AFTER_MS = 20_000;

const prefetchFor = async () => {
  if (!['4g', undefined].includes(navigator.connection?.effectiveType)) return;
  for (const app of new Set((await list(WORKSPACE)).map(appFor))) prefetch(app);
};

const attach = () => {
  if (desktop.vm === null || desktop.vm === machine) return;
  machine = desktop.vm;
  serveCommands(machine);
  const late = (error) => console.warn(`the craft apps were not prepared: ${error.message}`);
  (globalThis.requestIdleCallback ?? setTimeout)(() => served().catch(late));
  setTimeout(() => prefetchFor().catch(late), PREFETCH_AFTER_MS);
};
desktop.machine$.subscribe(() => queueMicrotask(attach));

addEventListener('pointerover', ({ target }) => {
  const tile = target.closest?.('[data-app^="craft-"], [id^="dock-app-craft-"]');
  if (tile) prefetch((tile.dataset.app ?? tile.id.slice('dock-app-'.length)).slice('craft-'.length));
}, { capture: true, passive: true });

export default defineGroup({ id: 'craft', title: 'Craft', desc: 'Documents, pictures, video and sound', icon: 'C', colors: ['#22c55e', '#1e3a8a'] }, Object.keys(APPS).map((app) => ({
  kind: 'page',
  ...metaOf(app),
  desc: APPS[app].desc,
  icon: { svg: `<image href="${craftUrl(`icons/${app}.png`)}" width="24" height="24"/>` },
  win: `${idOf(app)}-1`,
  open: () => openCraft(app),
})));
