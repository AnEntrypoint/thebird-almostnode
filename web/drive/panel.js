import { onGmChange } from '../settings-panel.js';
import { sandboxId } from '../shims/sandbox.js';
import { baseHref } from '../thebird-base.js';
import { driveChannel } from './channel.js';
import { PANEL_STYLE } from './panel-style.js';
import { count, sizeOf } from './words.js';

const CLIENT_KEY = 'thebird.drive.client';
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CONSOLE = 'https://console.cloud.google.com/auth/overview/personal';
const HAPPENED = { saved: 'Saved', updated: 'Saved again', fetched: 'Fetched', 'changed on Drive': 'Changed on Google Drive', moved: 'Moved', 'moved on Drive': 'Moved on Google Drive', deleted: 'Deleted', 'deleted on Drive': 'Deleted on Google Drive', archived: 'Now on Google Drive only', 'kept both versions of': 'Both versions kept', 'lost the other version of': 'Google Drive no longer has the other version', 'bringing everything back': 'Bringing everything back' };
const dated = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

const ago = (at) => {
  const minutes = Math.round((at - Date.now()) / 60_000);
  if (minutes > -60) return relative.format(minutes, 'minute');
  return minutes > -60 * 24 ? relative.format(Math.round(minutes / 60), 'hour') : dated.format(at);
};

const storedClient = () => {
  try {
    return JSON.parse(localStorage.getItem(CLIENT_KEY)) ?? undefined;
  } catch {
    return undefined;
  }
};

const aiFact = () => {
  const { baseUrl, model } = globalThis.THEBIRD_GM ?? {};
  if (!baseUrl) return { label: 'AI', value: 'No model is set up', level: 'attention', action: { label: 'Settings', open: 'settings' } };
  return { label: 'AI', value: model ? `Set up: ${model}` : 'Set up', level: 'ok' };
};

export const mountDrive = (doc = document, { focusTerminal = () => {} } = {}) => {
  const make = (tag, properties, ...children) => {
    const element = Object.assign(doc.createElement(tag), properties);
    element.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
    return element;
  };
  const style = make('style', { textContent: PANEL_STYLE });
  const dot = make('span', { className: 'dot' });
  const toggle = make('button', { id: 'drive-toggle', type: 'button' }, dot, 'Drive');
  const panel = make('section', { id: 'drive-panel', hidden: true, ariaLabel: 'Google Drive' });
  const channel = new BroadcastChannel(driveChannel());
  const asked = new Map();
  let now = null;
  let trouble = null;

  const tell = () => channel.postMessage({ facts: { ai: aiFact(), sandbox: sandboxId(), hidden: doc.hidden, client: storedClient() } });
  const ask = (name, options) => new Promise((resolve) => {
    const id = crypto.randomUUID();
    asked.set(id, resolve);
    channel.postMessage({ id, do: name, options });
  });
  const act = async (name, options) => {
    trouble = null;
    const reply = await ask(name, options);
    if (reply.error) trouble = reply.error;
    if (reply.result?.freed === 0) trouble = 'There is nothing to move: only files of 1 MB and more that are saved and were not used in the last hour can go.';
    show();
    return reply;
  };

  const button = (text, run, properties) => {
    const element = make('button', { type: 'button', textContent: text, ...properties });
    element.onclick = async () => {
      element.disabled = true;
      await run();
      element.disabled = false;
    };
    return element;
  };
  const link = (text, href, properties) => make('a', { className: 'button', href, target: '_blank', rel: 'noopener', textContent: text, ...properties });

  const form = (name, fields, submit, sent = async (values) => act(name, values)) => {
    const element = make('form', { autocomplete: 'off' }, ...fields.map(([key, label, type = 'text', required = true]) => make('label', {}, label, make('input', { name: key, type, required, autocomplete: 'off', spellcheck: false }))), make('button', { textContent: submit, className: 'main' }));
    element.dataset.do = name;
    element.onsubmit = async (event) => {
      event.preventDefault();
      const reply = await sent(Object.fromEntries([...new FormData(element)].map(([key, value]) => [key, value.trim()])));
      if (!reply.error) element.reset();
    };
    return element;
  };

  const useClient = async (values) => {
    const before = localStorage.getItem(CLIENT_KEY);
    localStorage.setItem(CLIENT_KEY, JSON.stringify(values));
    const reply = await act('client', values);
    if (reply.error && before === null) localStorage.removeItem(CLIENT_KEY);
    else if (reply.error) localStorage.setItem(CLIENT_KEY, before);
    return reply;
  };
  const forgetClient = () => {
    localStorage.removeItem(CLIENT_KEY);
    return act('forget-client');
  };

  const top = make('header', {});
  const line = make('h2', { role: 'status', textContent: 'One moment' });
  const under = make('p', { className: 'quiet' });
  const close = make('button', { type: 'button', textContent: 'Close', className: 'close' });
  top.append(make('div', {}, line, under), close);
  const alert = make('p', { className: 'trouble', role: 'alert', hidden: true });

  const start = make('div', { hidden: true },
    make('p', { textContent: 'Your files in /workspace are copied to a folder in your Google Drive a moment after you save them. What you change there comes back here, and another browser can bring everything back.' }),
    button('Connect Google Drive', () => act('connect'), { className: 'main' }),
    make('p', { className: 'quiet', textContent: 'thebird sees only the files it made itself or that you pick. No server of ours is in between.' }));

  const userCode = make('output', { className: 'code' });
  const google = link('Open Google\u2019s page', '', { className: 'button main' });
  const copy = button('Copy', async () => {
    const done = await navigator.clipboard.writeText(userCode.textContent).then(() => 'Copied', () => 'Select the code and copy it');
    copy.textContent = done;
  });
  const code = make('div', { hidden: true },
    make('ol', {},
      make('li', {}, 'Copy this code: ', userCode, copy),
      make('li', {}, google, ' Paste the code there and allow the access.'),
      make('li', { textContent: 'Come back. This panel goes on by itself.' })),
    button('Cancel', () => act('cancel')));

  const sandboxes = make('ul', {});
  const choose = make('div', { hidden: true },
    make('h3', { textContent: 'Go on with a sandbox you have' }),
    make('p', { className: 'quiet', textContent: 'Its files join the ones that are here.' }),
    sandboxes,
    make('h3', { textContent: 'Or start a new one with the files that are here' }),
    form('create', [['name', 'Its name']], 'Start'));

  const missing = make('div', { hidden: true },
    make('p', { textContent: 'Google wants every site that uses Drive to have an ID of its own. The owner of this site has not entered one. You can make one for yourself, free of charge:' }),
    make('ol', {},
      make('li', {}, 'Open ', make('a', { href: CONSOLE, target: '_blank', rel: 'noopener', textContent: 'Google\u2019s page for personal use' }), ', follow its steps and turn on the Google Drive API.'),
      make('li', { textContent: 'Create a client of the type \u201cTVs and Limited Input devices\u201d.' }),
      make('li', { textContent: 'Enter its ID and its secret here. They stay in this browser.' })),
    form('client', [['id', 'Client ID'], ['secret', 'Client secret', 'password']], 'Use it', useClient));

  const items = make('dl', {});
  const rows = (title, note) => {
    const list = make('ul', {});
    const box = make('div', { hidden: true }, make('h3', { textContent: title }), note ? make('p', { className: 'quiet', textContent: note }) : null, list);
    return { box, list };
  };
  const problems = rows('Could not be saved');
  const conflicts = rows('Changed in two places', 'Nothing was lost. The file from Google Drive kept its name, and yours is next to it. Keep what you need and delete the other.');
  const transfers = rows('On the way');

  const history = make('ul', {});
  const archived = make('ul', {});
  const folder = link('Open the folder in Google Drive', '');
  const pick = link('Add files from Google Drive', '', { rel: 'opener' });
  const days = make('input', { name: 'days', type: 'number', min: 0, max: 3650, required: true });
  const daysForm = make('form', {}, make('label', {}, 'Files of 1 MB and more that nobody changed go to Google Drive only after this many days (0: only when the storage is nearly full)', days), make('button', { textContent: 'Set' }));
  daysForm.dataset.do = 'days';
  daysForm.onsubmit = (event) => {
    event.preventDefault();
    act('days', { days: days.value });
  };
  const pause = make('button', { type: 'button' });
  const sure = make('p', { hidden: true });
  const disconnect = make('button', { type: 'button', textContent: 'Disconnect Google Drive' });
  disconnect.onclick = () => {
    const { count: away, bytes } = now.archived;
    sure.hidden = false;
    sure.replaceChildren(`Your files stay here and on Google Drive, but new changes are no longer saved there.${away ? ` ${count(away, 'older file')} (${sizeOf(bytes)}) ${away === 1 ? 'is' : 'are'} on Google Drive only and cannot be opened here until you connect again.` : ''} `,
      button('Yes, disconnect', async () => {
        await act('disconnect');
        sure.hidden = true;
      }), ' ', button('Keep it', () => (sure.hidden = true)));
  };
  const left = make('p', {});
  const documents = make('p', {});
  const more = make('div', { hidden: true },
    make('details', {}, make('summary', { textContent: 'What happened' }), history),
    make('details', {}, make('summary', { textContent: 'Files on Google Drive only' }), make('p', { className: 'quiet', textContent: 'They need no space here. Bring one back to open it.' }), archived),
    make('details', {}, make('summary', { textContent: 'Drive settings' }), make('p', {}, folder, ' ', pick), daysForm, make('p', {}, pause, ' ', disconnect), sure),
    make('details', {}, make('summary', { textContent: 'What is saved' }),
      make('p', { textContent: 'Every file in /workspace, a moment after it changes. Git repositories are saved whole, with their history.' }),
      make('p', { textContent: 'Not saved: what a program can make again, such as node_modules and caches, what your .gitignore names, and what is outside /workspace.' }),
      left, documents));

  const forget = button('Use the ID of this site again', forgetClient, { hidden: true });
  const own = make('details', { hidden: true }, make('summary', { textContent: 'Your own Google client' }), form('client', [['id', 'Client ID'], ['secret', 'Client secret', 'password'], ['picker', 'Web client ID for picking files (optional)', 'text', false]], 'Use it', useClient), forget);

  panel.append(top, alert, start, code, choose, missing, items, problems.box, conflicts.box, transfers.box, more, own);

  const drawn = new Map();
  const fill = (element, value, draw) => {
    const key = JSON.stringify(value);
    if (drawn.get(element) === key) return;
    drawn.set(element, key);
    element.replaceChildren(...draw(value));
  };
  const listed = ({ box, list }, value, row) => {
    box.hidden = value.length === 0;
    fill(list, value, () => value.map(row));
  };

  const openSettings = () => {
    hide();
    doc.getElementById('settings-toggle')?.click();
  };
  const actionOf = ({ action }) => {
    if (!action || (action.do === 'connect' && now.phase === 'signed-out')) return null;
    if (action.href) return link(action.label, action.href);
    if (action.open === 'settings') return button(action.label, openSettings);
    return button(action.label, () => act(action.do));
  };

  const picker = (client) => `${AUTH}?${new URLSearchParams({ client_id: client, scope: SCOPE, redirect_uri: new URL('web/drive/picked.html', baseHref).href, response_type: 'code', access_type: 'online', prompt: 'consent', trigger_onepick: 'true', allow_multiple: 'true', state: driveChannel() })}`;

  function show() {
    alert.hidden = !(trouble ?? now?.failed);
    alert.textContent = trouble ?? now?.failed ?? '';
    if (!now) return;
    const { phase } = now;
    toggle.dataset.level = ['no-client', 'signed-out'].includes(phase) ? '' : now.level;
    toggle.title = now.line;
    panel.dataset.phase = phase;
    if (line.textContent !== now.line) line.textContent = now.line;
    under.textContent = [phase === 'on' && now.savedAt ? `Last saved ${ago(now.savedAt)}` : null, now.about ? `${now.about.mail}${now.about.limit ? `, ${sizeOf(Math.max(0, now.about.limit - now.about.used))} free there` : ''}` : null].filter(Boolean).join(' \u00b7 ');
    start.hidden = phase !== 'signed-out';
    code.hidden = phase !== 'code';
    missing.hidden = phase !== 'no-client';
    choose.hidden = phase !== 'choose' || !now.sandboxes;
    own.hidden = phase === 'no-client' || phase === 'code';
    forget.hidden = !now.ownClient;
    more.hidden = phase !== 'on';
    if (now.code) {
      userCode.textContent = now.code.code;
      google.href = now.code.url;
    } else copy.textContent = 'Copy';
    fill(sandboxes, now.sandboxes ?? [], (list) => list.map(({ id, name, at }) => make('li', {}, make('span', {}, make('strong', { textContent: name }), ' ', make('small', { textContent: `made or renamed ${ago(at)}` })), button('Go on with it', () => act('open', { id })))));
    fill(items, now.items, (list) => list.map((item) => {
      const row = make('div', {}, make('dt', { textContent: item.label }), make('dd', { textContent: item.value }), make('dd', { className: 'action' }, actionOf(item)));
      row.dataset.level = item.level ?? '';
      return row;
    }));
    listed(problems, now.problems, ({ path, message }) => make('li', {}, make('strong', { textContent: path }), make('small', { textContent: message })));
    listed(conflicts, now.conflicts, ({ path, copy: mine }) => make('li', {}, make('span', {}, make('strong', { textContent: path }), make('br'), make('small', { textContent: `yours: ${mine}` })), button('Done', () => act('dismiss', { copy: mine }))));
    listed(transfers, now.transfers, ({ what, path, size, done, speed }) => make('li', {}, make('span', { textContent: path }), make('small', { textContent: `${what === 'upload' ? 'to Google Drive' : 'to this browser'}, ${sizeOf(done)} of ${sizeOf(size)}${speed ? `, ${sizeOf(speed)}/s` : ''}` }), make('progress', { max: Math.max(size, 1), value: done, ariaLabel: path })));
    fill(history, now.history, (list) => list.map(({ what, path, at, size, from, copy: mine }) => make('li', {}, make('span', {}, `${HAPPENED[what]}: `, make('strong', { textContent: path }), from ? ` (was ${from})` : '', mine ? ` (yours: ${mine})` : ''), make('small', { textContent: [size === undefined ? null : sizeOf(size), ago(at)].filter(Boolean).join(', ') }))));
    fill(archived, now.archived.list, (list) => list.map(({ id, path, size }) => make('li', {}, make('span', { textContent: path }), make('small', { textContent: sizeOf(size) }), button('Bring back', () => act('fetch', { id })))));
    folder.href = now.link ?? '';
    pick.hidden = !now.picker;
    if (now.picker) pick.href = picker(now.picker);
    if (doc.activeElement !== days) days.value = now.days;
    pause.textContent = now.paused ? 'Go on saving' : 'Pause saving';
    pause.onclick = () => act(now.paused ? 'go-on' : 'pause');
    left.textContent = now.left.length ? `Left out by .gitignore: ${now.left.slice(0, 12).join(', ')}${now.left.length > 12 ? ' and more' : ''}.` : '';
    documents.textContent = now.documents ? `${count(now.documents, 'Google document')} (Docs, Sheets, Slides) in the folder can only be opened on Google Drive.` : '';
  }

  channel.onmessage = ({ data }) => {
    if (data.hello) {
      for (const [id, resolve] of asked) {
        asked.delete(id);
        resolve({ error: 'The tab that saved to Google Drive was closed. Try again.' });
      }
      tell();
    }
    if (data.status) {
      now = data.status;
      show();
    }
    if (data.failed) {
      trouble = data.failed;
      show();
    }
    if (data.reply !== undefined && asked.has(data.reply)) {
      asked.get(data.reply)(data);
      asked.delete(data.reply);
    }
    if (data.picked && data.state === driveChannel()) {
      channel.postMessage({ taken: data.state });
      act('pick', { ids: data.picked });
    }
  };

  function hide() {
    if (panel.hidden) return;
    panel.hidden = true;
    focusTerminal();
  }
  toggle.addEventListener('click', () => {
    if (!panel.hidden) return hide();
    panel.hidden = false;
    tell();
    channel.postMessage({ ask: true });
    return undefined;
  });
  close.addEventListener('click', hide);
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) hide();
  }, true);
  doc.addEventListener('visibilitychange', tell);
  onGmChange(tell);
  setInterval(show, 30_000);

  doc.head.append(style);
  doc.body.append(toggle, panel);
  tell();
  channel.postMessage({ ask: true });
  return { panel, toggle };
};
