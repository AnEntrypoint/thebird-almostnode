import { createElement as h, useEffect, useRef, useState } from 'react';
import { hideDisplay } from 'unkernel-page/display.ts';
import { KW } from 'unkernel-page/kw.ts';
import { waitPort } from 'unkernel-page/launcher.ts';
import { previewUrl } from 'unkernel-page/preview.ts';
import { wm } from 'unkernel-page/wm.ts';

const START_MS = 600_000;

const Service = ({ id, title, port, path }) => {
  const [state, setState] = useState({ note: `Starting ${title}` });
  const frame = useRef(null);

  useEffect(() => {
    const stop = new AbortController();
    const machine = KW.vm ? Promise.resolve(KW.vm) : Promise.reject(new Error('the Linux machine is not running'));
    machine.then((vm) => waitPort(vm, port, START_MS, stop.signal)).then(() => setState({ src: previewUrl(port, path) }), (error) => stop.signal.aborted || setState({ note: `${title} did not start: ${error.message}` }));
    return () => stop.abort();
  }, []);

  useEffect(() => {
    const pressed = () => setTimeout(() => frame.current !== null && document.activeElement === frame.current && wm.focus(id));
    addEventListener('blur', pressed);
    return () => removeEventListener('blur', pressed);
  }, []);

  return state.src === undefined
    ? h('p', { className: 'absolute inset-0 bg-bg p-4 text-[13px] text-muted' }, state.note)
    : h('iframe', { ref: frame, src: state.src, title, 'data-kw-preview': `${previewUrl(port, '')}/`, allow: 'fullscreen; clipboard-write', className: 'absolute inset-0 h-full w-full border-0' });
};

export const serviceApp = ({ port, path = '/', size = { w: 960, h: 680 }, ...app }) => {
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
      return wm.open({ id: app.id, meta, dockId: `dock-${app.id}`, minW: 320, minH: 220, ...size, content: h(Service, { id: app.id, title: app.title, port, path }) });
    },
  };
};
