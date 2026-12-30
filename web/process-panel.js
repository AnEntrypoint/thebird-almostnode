const STYLE = '#process-panel { position: fixed; z-index: 32; top: 40px; right: 8px; width: min(30rem, calc(100vw - 16px)); max-height: 60vh; overflow-y: auto; display: grid; gap: 4px; padding: 8px; box-sizing: border-box; background: #101820; color: #edf5f7; border: 1px solid #31515a; border-radius: 10px; font: 12px Menlo, Consolas, monospace }\n#process-panel[hidden] { display: none }\n#process-panel > div { display: flex; gap: 8px; align-items: center }\n#process-panel span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }\n#process-panel button { border: 1px solid #31515a; border-radius: 6px; background: #183c40; color: #edf5f7; font: inherit; cursor: pointer }';

export const mountProcessPanel = (doc, { tabBar }) => {
  const owners = new Map();
  const style = doc.createElement('style');
  style.textContent = STYLE;
  doc.head.append(style);
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.id = 'tab-jobs';
  toggle.title = 'running servers and background jobs';
  toggle.hidden = true;
  const panel = doc.createElement('div');
  panel.id = 'process-panel';
  panel.hidden = true;
  tabBar.append(toggle);
  doc.body.append(panel);
  for (const element of [toggle, panel]) element.addEventListener('pointerdown', (event) => event.preventDefault());

  const render = () => {
    const rows = [...owners.values()].flatMap(({ title, list, stop }) => list.map((entry) => ({ title, entry, stop })));
    toggle.hidden = rows.length === 0;
    toggle.textContent = `jobs ${rows.length}`;
    if (!rows.length) panel.hidden = true;
    panel.replaceChildren(...rows.map(({ title, entry, stop }) => {
      const row = doc.createElement('div');
      const text = doc.createElement('span');
      text.textContent = `${title} · ${entry.kind} · ${entry.command}`;
      text.title = entry.command;
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = 'Stop';
      button.addEventListener('click', () => stop(entry.key));
      row.append(text, button);
      return row;
    }));
  };

  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
  });
  doc.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !panel.contains(event.target) && event.target !== toggle) panel.hidden = true;
  });
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') panel.hidden = true;
  }, true);

  return {
    update(owner, title, list, stop) {
      owners.set(owner, { title, list, stop });
      render();
    },
    forget(owner) {
      owners.delete(owner);
      render();
    },
  };
};
