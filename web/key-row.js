const CURSOR = { '←': 'D', '↓': 'B', '↑': 'A', '→': 'C' };
const KEYS = [['Esc', '\x1b'], ['Tab', '\t'], ['Ctrl', null], ['←'], ['↓'], ['↑'], ['→'], ['|', '|'], ['/', '/'], ['-', '-']];

export const withControl = (data) => {
  const cursor = /^\x1b(?:\[|O)([A-DFH])$/.exec(data);
  if (cursor) return `\x1b[1;5${cursor[1]}`;
  if (data.length !== 1) return data;
  const code = data.toUpperCase().charCodeAt(0);
  if (code >= 64 && code <= 95) return String.fromCharCode(code - 64);
  return data === ' ' ? '\x00' : data === '/' ? '\x1f' : data;
};

const STYLE = `
#key-row { display: none }
@media (pointer: coarse) {
  :root { --key-row: 40px }
  html:not([data-embed]) #key-row { position: fixed; z-index: 31; left: 0; right: 0; bottom: var(--keyboard, 0px); height: var(--key-row); display: flex; gap: 2px; padding: 2px; box-sizing: border-box; background: #0b1118; border-top: 1px solid #31515a }
  #key-row button { flex: 1 1 0; min-width: 0; padding: 0; border: 1px solid #31515a; border-radius: 6px; background: #101820; color: #edf5f7; font: 14px Menlo, Consolas, monospace; touch-action: manipulation; user-select: none; -webkit-user-select: none }
  #key-row button[aria-pressed="true"] { background: #6fe1c6; color: #000 }
  html:not([data-embed]) #panels { bottom: calc(var(--key-row) + 36px) }
}
@media (pointer: coarse) and (min-width: 701px) {
  html:not([data-embed]) #tile-area { bottom: calc(var(--key-row) + var(--keyboard, 0px) + 44px) }
  html #settings-toggle { bottom: calc(var(--key-row) + var(--keyboard, 0px) + 6px) }
}
`;

export const mountKeyRow = (doc, { send, modes }) => {
  const style = doc.createElement('style');
  style.textContent = STYLE;
  doc.head.append(style);
  const row = doc.createElement('div');
  row.id = 'key-row';
  let control = null;
  const arm = (on) => control.setAttribute('aria-pressed', String(on));
  for (const [label, sequence] of KEYS) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('pointerdown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      if (sequence === null) arm(control.getAttribute('aria-pressed') !== 'true');
      else send(sequence ?? `\x1b${modes().applicationCursorKeysMode ? 'O' : '['}${CURSOR[label]}`);
    });
    if (label === 'Ctrl') control = button;
    row.append(button);
  }
  arm(false);
  doc.body.append(row);
  const viewport = doc.defaultView.visualViewport;
  const follow = () => {
    const hidden = doc.defaultView.innerHeight - viewport.height - viewport.offsetTop;
    doc.documentElement.style.setProperty('--keyboard', `${Math.max(0, Math.round(hidden))}px`);
  };
  viewport?.addEventListener('resize', follow);
  viewport?.addEventListener('scroll', follow);
  return {
    apply(data) {
      if (control.getAttribute('aria-pressed') !== 'true') return data;
      arm(false);
      return withControl(data);
    },
  };
};
