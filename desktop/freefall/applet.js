import { createElement as h } from 'react';
import { AppletButton, AppletPanel, AppletSection, ICON } from 'unkernel-page/components/applets/Applet.tsx';
import { useStatus } from './status.js';

const ID = 'freefall';
const NAME = 'Desktop agent';
const WORDS = { Listening: 'Ready', Paused: 'Stopped', Idle: 'Ready' };
const ARROW = 'M6 3.5v15l4.2-3.9 2.7 5.9 2.6-1.2-2.7-5.8h5.7Z';

const Arrow = () => h('svg', { width: ICON, height: ICON, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: ARROW }));
const line = ({ label }) => WORDS[label] ?? label;

const Item = (props) => {
  const now = useStatus();
  return now && h(AppletButton, { id: ID, title: `${NAME}: ${line(now)}`, off: now.label in WORDS, ...props }, h(Arrow));
};

const Panel = (props) => {
  const now = useStatus();
  const actions = now && !(now.label in WORDS) ? (pick) => h('button', { type: 'button', className: 'btn h-7 px-2.5 text-[12px]', onClick: () => pick({ id: 'freefall-stop', label: 'Stop', run: now.stop }) }, 'Stop') : undefined;
  return h(AppletPanel, { id: ID, title: NAME, icon: h(Arrow), state: now ? line(now) : 'Off', tone: now ? 'ok' : 'off', actions, ...props },
    h(AppletSection, null,
      h('p', { className: 'font-sans text-[13px] text-fg' }, now?.task ?? 'Nothing asked yet.'),
      now?.words && h('p', { className: 'font-sans text-[12.5px] text-muted' }, now.words),
      h('p', { className: 'font-sans text-[12px] text-faint' }, 'An agent sees and uses the Linux windows only. Press Esc twice to stop it.')));
};

export const freefallApplet = { id: ID, name: NAME, Item, Panel };
