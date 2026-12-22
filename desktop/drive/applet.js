import { createElement as h, useEffect, useSyncExternalStore } from 'react';
import { AppletButton, AppletFacts, AppletPanel, AppletSection, ICON } from 'unkernel-page/components/applets/Applet.tsx';
import { useStats } from 'unkernel-page/stats.ts';
import { driveApp } from './app.js';
import { PORT } from './host.js';
import { serviceFetch } from './machine.js';

const AGAIN_MS = 5000;
const OFF = 'Open Drive & status to save your files to Google Drive.';
const ID = 'drive';
const TONES = { ok: 'ok', busy: 'pending', attention: 'warn', error: 'err' };
const WORDS = { ok: 'Saved', busy: 'Working', attention: 'Look', error: 'Not saved' };
const CLOUD = 'M7 18.5a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.5 1.02A4 4 0 0 1 17.5 18.5Z';
const MARKS = { ok: 'm9 13.4 2.2 2.2 3.8-4', busy: 'M12 16v-5m-2.2 2.2L12 11l2.2 2.2', attention: 'M12 10.6v3M12 16h.01', error: 'M12 10.6v3M12 16h.01' };

let status = null;
const listeners = new Set();
const say = (next) => {
  status = next;
  listeners.forEach((tell) => tell());
};

const follow = async (signal) => {
  while (!signal.aborted) {
    try {
      const { body } = await serviceFetch('/events', { signal });
      let rest = '';
      for await (const text of body.pipeThrough(new TextDecoderStream())) {
        const events = (rest + text).split('\n\n');
        rest = events.pop();
        if (events.length > 0) say(JSON.parse(events.at(-1).slice('data: '.length)));
      }
    } catch (error) {
      if (!signal.aborted) console.debug(`Drive & status does not answer: ${error.message}`);
    }
    say(null);
    await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
  }
};

const useStatus = () => useSyncExternalStore((tell) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
}, () => status);

const Cloud = ({ level }) => h('svg', { width: ICON + 2, height: ICON + 2, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
  h('path', { d: CLOUD }),
  MARKS[level] && h('path', { d: MARKS[level] }));

const Item = (props) => {
  const running = useStats('lite').ports?.some(({ port }) => port === PORT) ?? false;
  useEffect(() => {
    if (!running) return undefined;
    const stop = new AbortController();
    follow(stop.signal);
    return () => stop.abort();
  }, [running]);
  const now = useStatus();
  return h(AppletButton, { id: ID, title: now?.line ?? OFF, tone: TONES[now?.level], off: now === null, ...props }, h(Cloud, { level: now?.level }));
};

const Panel = (props) => {
  const now = useStatus();
  const open = (pick) => h('button', { type: 'button', className: 'btn h-7 px-2.5 text-[12px]', onClick: () => pick({ id: 'open-drive', label: 'Open', run: () => driveApp.open() }) }, 'Open Drive & status');
  return h(AppletPanel, { id: ID, title: 'Drive & status', icon: h(Cloud, { level: now?.level }), state: WORDS[now?.level], tone: TONES[now?.level], actions: open, ...props },
    h(AppletSection, null, h('p', { className: 'font-sans text-[13px] text-fg' }, now?.line ?? OFF)),
    now && h(AppletSection, null, h(AppletFacts, { cols: 1, items: now.items.map(({ label, value }) => [label, value]) })));
};

export const driveApplet = { id: ID, name: 'Drive & status', Item, Panel };
