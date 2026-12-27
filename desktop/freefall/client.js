import { KW } from 'unkernel-page/kw.ts';
import { websocketOver } from 'unkernel-page/../../js/core/ws.ts';
import { createDesk, pause } from './desk.js';
import { parse } from './lines.js';
import { say } from './status.js';
import { createReader, identity, place, under } from './tables.js';

const AGAIN_MS = 300;
const BUSY = { look: 250, repeat: 1000 };
const IDLE = { look: 1000, repeat: 3000 };
const AFTER_MS = 5000;
const SETTLED_MS = 1250;
const TWICE_MS = 600;
const AT_REST = new Set(['Listening', 'Paused', 'Idle']);
const KEPT = 32;
const NAME = 'the Linux windows of this page';

const same = (one, other) => one?.length === other.length && one.every((byte, at) => byte === other[at]);

const reached = async (port, signal) => {
  while (!signal.aborted) {
    try {
      return await websocketOver((to, options) => KW.vm.connect(to, options), `ws://localhost:${port}/v1/session`, { signal });
    } catch (error) {
      if (error.status) throw error;
      await pause(AGAIN_MS);
    }
  }
  return undefined;
};

const attached = new Map();

const work = async (port, signal) => {
  const socket = await reached(port, signal);
  if (!socket) return;
  const over = new AbortController();
  signal.addEventListener('abort', () => socket.close(), { once: true });
  const began = performance.now();
  const clock = () => (performance.now() - began) / 1000;
  const send = (type, data) => socket.send(JSON.stringify({ type, ts: clock(), data }));
  const desk = createDesk();
  const reader = createReader();
  const tables = new Map();
  let framed = { seq: 0 };
  let reads = 0;
  let label = 'Listening';
  let turn = 0;
  let touched = 0;
  let last = '';
  let queue = Promise.resolve();

  const letGo = () => {
    turn += 1;
    desk.letGo();
  };
  const stop = () => {
    letGo();
    send('computer.input.nack', { scope: 'escape', cmd_ids: [], released: [] });
  };
  const tell = () => {
    const title = desk.field();
    return send('client.state', { held: desk.held(), pointer: { x: 0, y: 0 }, windows: desk.windows(), ...(title !== undefined && { ax_focus: { role: 'AXTextField', title, after_cmd: last } }) });
  };
  const read = async () => place(desk.surfaces(), await reader.read());
  const table = async () => {
    const { seq, size } = framed;
    const elements = await read();
    const id = (reads += 1);
    tables.set(id, { seq, elements });
    tables.delete(id - KEPT);
    await send('ax.elements', { table: String(id), frame_seq: seq, frame: size, elements });
  };
  const aimed = async (step, { element, frame_seq }) => {
    if (step.n !== undefined) {
      const named = identity(tables.get(Number(element?.table))?.elements.find(({ n }) => n === step.n));
      const found = named && (await read()).find((each) => identity(each) === named);
      if (!found) throw new Error('stale_target');
      return { ...step, at: [found.x + found.w / 2, found.y + found.h / 2] };
    }
    const at = { click: step.at, drag: step.to, release: step.button && desk.pointed() }[step.verb];
    if (!at) return step;
    const now = identity(under(await read(), at));
    for (const { seq, elements } of tables.values()) if (seq >= frame_seq && identity(under(elements, at)) !== now) throw new Error('stale_target');
    return step;
  };
  const perform = async (command) => {
    const step = await aimed(parse(command.line), command);
    if (step.verb === 'type' && step.at) await desk.perform({ verb: 'click', at: step.at, button: 'left', times: 1 });
    return desk.perform(step);
  };
  const run = async (command, mine) => {
    const { cmd_id } = command;
    if (mine !== turn) return send('computer.command.results', { results: [{ cmd_id, ok: false, at: clock(), error: 'stopped' }] });
    const result = { cmd_id, ok: true, at: clock() };
    try {
      result.observed = await perform(command);
    } catch (error) {
      Object.assign(result, { ok: false, error: error.message });
    }
    touched = performance.now();
    last = cmd_id;
    await tell();
    setTimeout(() => over.signal.aborted || tell().catch(() => {}), SETTLED_MS);
    return send('computer.command.results', { results: [result] });
  };

  const show = async () => {
    let shown;
    let sent = -Infinity;
    for (let seq = 1; !over.signal.aborted;) {
      const pace = AT_REST.has(label) && performance.now() - touched > AFTER_MS ? IDLE : BUSY;
      if (document.hidden) KW.wayland.wland()?.engine.tick(performance.now());
      const captured = clock();
      const { bytes, scale, size } = await desk.shot();
      if (!same(shown, bytes) || performance.now() - sent > pace.repeat) {
        const frame = new Uint8Array(13 + bytes.length);
        const head = new DataView(frame.buffer);
        head.setUint8(0, 1);
        head.setFloat64(1, clock());
        head.setUint32(9, seq);
        frame.set(bytes, 13);
        framed = { seq, size };
        await socket.send(frame);
        await send('media.frame.meta', { seq, display: 1, scale, captured });
        await tell();
        shown = bytes;
        sent = performance.now();
        seq += 1;
      }
      await pause(pace.look);
    }
  };

  const told = {
    'session.created': () => show().catch((error) => KW.report('warn', `freefall no longer sees the windows: ${error.message}`)),
    'ax.wanted': () => table().catch((error) => KW.report('warn', `freefall could not say what is in the windows: ${error.message}`)),
    'computer.commands': ({ cmds }) => cmds.forEach((command) => {
      const mine = turn;
      queue = queue.then(() => run(command, mine));
    }),
    'computer.label.updated': (now) => {
      label = now.label;
      if (AT_REST.has(label)) letGo();
      say({ label });
    },
    'task.updated': ({ title }) => say({ task: title }),
    say: ({ text }) => {
      say({ words: text });
      KW.ui.toast(text);
    },
    error: ({ message }) => say({ words: message }),
    'confirm.request': async ({ confirm_id, summary, countdown_s }) => {
      const approved = await KW.ui.ask({ title: 'An agent asks', msg: `It wants to do this in the Linux windows: ${summary}`, ok: 'Allow', cancel: 'Do not allow', required: true }, { signal: AbortSignal.any([over.signal, AbortSignal.timeout(countdown_s * 1000)]) });
      send('confirm.reply', { confirm_id, approved });
    },
  };

  let escaped = -Infinity;
  addEventListener('keydown', ({ key, repeat, timeStamp }) => {
    if (key !== 'Escape' || repeat || AT_REST.has(label)) return;
    if (timeStamp - escaped < TWICE_MS) stop();
    escaped = timeStamp;
  }, { capture: true, signal: over.signal });

  const { width, height } = document.documentElement.getBoundingClientRect();
  await send('session.create', { client: 'thebird', platform: 'linux', modes: ['background', 'guide'], mode: 'background', target_app: NAME, capture: 'app', displays: [{ id: 1, width_pt: width, height_pt: height, scale: 1, origin: [0, 0] }] });
  await send('client.state', await desk.openable());
  say({ label, stop });
  try {
    for await (const message of socket.messages) {
      if (typeof message !== 'string') continue;
      const { type, data } = JSON.parse(message);
      told[type]?.(data);
    }
  } finally {
    over.abort();
    turn += 1;
    reader.stop();
    desk.leave();
    say(null);
  }
};

export const attach = async ({ args: [port], signal }) => {
  while (attached.has(port)) await attached.get(port);
  const ended = work(Number(port), signal).finally(() => attached.delete(port));
  attached.set(port, ended.catch(() => {}));
  return ended;
};
