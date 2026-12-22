import { createElement as h, useEffect, useRef, useState } from 'react';
import { hideDisplay } from 'unkernel-page/display.ts';
import { KW } from 'unkernel-page/kw.ts';
import { waitPort } from 'unkernel-page/launcher.ts';
import { previewReady, previewUrl } from 'unkernel-page/preview.ts';
import { useWm, wm } from 'unkernel-page/wm.ts';

const START_MS = 600_000;
const LOG_LINES = '12';

const run = async (program, args, signal) => {
  const { exitCode, stdout, stderr } = await KW.vm.exec(program, args, { user: 'root', signal });
  if (exitCode !== 0) throw new Error(stderr.trim());
  return stdout.trim();
};

const ended = (program, signal) => {
  const state = `/run/thebird/${program.split('/').at(-2)}`;
  return run('flock', [`${state}.lock`, 'tail', '-n', LOG_LINES, `${state}.log`], signal);
};

const Service = ({ id, title, port, path, start }) => {
  const [state, setState] = useState({ note: `Starting ${title}` });
  const [attempt, setAttempt] = useState(0);
  const frame = useRef(null);
  const focused = useWm((desktop) => desktop.focused === id);

  useEffect(() => {
    const stop = new AbortController();
    const show = (next) => stop.signal.aborted || setState(next);
    const failed = (note) => show({ note, retry: true });
    const serve = async () => {
      if (!KW.vm) throw new Error('the Linux machine is not running');
      await previewReady().catch(({ message }) => {
        throw new Error(`allow this site to save data in the browser.\n\n${message}`);
      });
      show({ note: `Starting ${title}` });
      const answers = waitPort(KW.vm, port, START_MS, stop.signal);
      const started = start === undefined ? answers : run('bash', ['/opt/thebird/boot/start.sh', start]);
      if (start !== undefined) started.then(() => ended(start, stop.signal)).then((log) => failed(`${title} stopped.\n\n${log}`), () => {});
      await Promise.race([answers, started.then(() => answers)]);
      show({ src: previewUrl(port, path) });
    };
    serve().catch((error) => failed(`${title} did not start: ${error.message}`));
    return () => stop.abort();
  }, [attempt]);

  useEffect(() => {
    const pressed = () => setTimeout(() => frame.current !== null && document.activeElement === frame.current && wm.focus(id));
    addEventListener('blur', pressed);
    return () => removeEventListener('blur', pressed);
  }, []);

  useEffect(() => {
    if (focused) frame.current?.focus();
    else frame.current?.blur();
  }, [focused, state.src]);

  if (state.src !== undefined) return h('iframe', { ref: frame, src: state.src, title, 'data-kw-preview': `${previewUrl(port, '')}/`, allow: 'fullscreen; clipboard-write', className: 'absolute inset-0 h-full w-full border-0' });
  return h('div', { className: 'absolute inset-0 overflow-auto bg-bg p-4 text-[13px] text-muted' },
    h('p', { className: 'm-0 whitespace-pre-wrap', role: 'status' }, state.note),
    state.retry && h('button', { type: 'button', className: 'mt-4 rounded border border-line px-3 py-1 text-fg', onClick: () => setAttempt(attempt + 1) }, 'Start again'));
};

export const serviceApp = ({ port, path = '/', start, size = { w: 960, h: 680 }, ...app }) => {
  const meta = { id: app.id, title: app.title, glyph: app.icon, colors: app.colors };
  return {
    kind: 'page',
    ...meta,
    ...app,
    win: app.id,
    unavailable: () => (KW.vm ? null : 'the Linux machine is not running'),
    open() {
      hideDisplay();
      if (wm.get(app.id)) return wm.focus(app.id);
      return wm.open({ id: app.id, meta, dockId: `dock-${app.id}`, minW: 320, minH: 220, ...size, content: h(Service, { id: app.id, title: app.title, port, path, start }) });
    },
  };
};
