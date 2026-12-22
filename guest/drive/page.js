import { count, sizeOf } from './words.js';

const MARKS = {
  ok: 'M5 12.5 10 17.5 19.5 7',
  busy: 'M12 19V6m-6 6 6-6 6 6',
  attention: 'M12 6v7.5M12 18h.01',
  error: 'M12 6v7.5M12 18h.01',
};
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

const $ = (id) => document.getElementById(id);
const make = (tag, properties, ...children) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children.filter((child) => child !== null && child !== undefined));
  return element;
};
const dated = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const ago = (at) => {
  const minutes = Math.round((at - Date.now()) / 60_000);
  if (minutes > -60) return relative.format(minutes, 'minute');
  return minutes > -60 * 24 ? relative.format(Math.round(minutes / 60), 'hour') : dated.format(at);
};

let now = null;
let trouble = null;
const shown = new Map();

const ask = (name, options) => fetch('do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, ...options }) });
const act = async (name, options) => {
  trouble = null;
  const reply = await ask(name, options).then((answer) => answer.json(), () => ({ error: 'This machine does not answer.' }));
  if (reply.error) trouble = reply.error;
  if (reply.freed !== undefined) trouble = reply.freed ? null : 'There is nothing to move: only files of 1 MB and more that are saved and were not used in the last hour can go.';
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

const fill = (element, value, draw) => {
  const key = JSON.stringify(value);
  if (shown.get(element) === key) return;
  shown.set(element, key);
  element.replaceChildren(...draw(value));
};

const list = (id, value, row) => {
  $(id).hidden = value.length === 0;
  fill($(id).querySelector('ul'), value, () => value.map(row));
};

const actionOf = ({ action }) => {
  if (!action || (action.do === 'connect' && now.phase === 'signed-out')) return null;
  if (action.href) return make('a', { className: 'button', href: action.href, target: '_blank', rel: 'noopener', textContent: action.label });
  if (action.open) return button(action.label, () => ($(action.open).hidden = !$(action.open).hidden));
  return button(action.label, () => act(action.do));
};

const HAPPENED = { saved: 'Saved', updated: 'Saved again', fetched: 'Fetched', 'changed on Drive': 'Changed on Google Drive', moved: 'Moved', 'moved on Drive': 'Moved on Google Drive', deleted: 'Deleted', 'deleted on Drive': 'Deleted on Google Drive', archived: 'Now on Google Drive only', 'kept both versions of': 'Both versions kept', 'lost the other version of': 'Google Drive no longer has the other version', 'bringing everything back': 'Bringing everything back' };

const underLine = ({ phase, savedAt, about }) => [phase === 'on' && savedAt ? `Last saved ${ago(savedAt)}` : null, about ? `${about.mail}${about.limit ? `, ${sizeOf(Math.max(0, about.limit - about.used))} free there` : ''}` : null].filter(Boolean).join(' \u00b7 ');

const site = () => new URL(location.pathname.replace(/vm\/[^/]+\/\d+\/.*$/, 'opt/drive/picked.html'), location.origin).href;

const picker = (client) => `${AUTH}?${new URLSearchParams({ client_id: client, scope: SCOPE, redirect_uri: site(), response_type: 'code', access_type: 'online', prompt: 'consent', trigger_onepick: 'true', allow_multiple: 'true', state: location.pathname })}`;

const show = () => {
  if (!now) return;
  const { phase } = now;
  $('top').dataset.level = now.level;
  document.title = now.line;
  if ($('line').textContent !== now.line) $('line').textContent = now.line;
  fill($('mark'), now.level, (level) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
    svg.firstChild.setAttribute('d', MARKS[level]);
    return [svg];
  });
  $('under').textContent = underLine(now);
  $('trouble').hidden = !(trouble ?? now.failed);
  $('trouble').textContent = trouble ?? now.failed ?? '';

  $('start').hidden = phase !== 'signed-out';
  $('code').hidden = phase !== 'code';
  $('missing').hidden = phase !== 'no-client';
  $('choose').hidden = phase !== 'choose' || !now.sandboxes;
  $('client').hidden = phase === 'no-client' || phase === 'code';
  $('forget-client').hidden = !now.ownClient;
  $('more').hidden = phase !== 'on';

  if (now.code) {
    $('user-code').value = now.code.code;
    $('google').href = now.code.url;
  }
  fill($('sandboxes'), now.sandboxes ?? [], (sandboxes) => sandboxes.map(({ id, name, at }) => make('li', {}, make('span', {}, make('strong', { textContent: name }), ' ', make('small', { textContent: `made or renamed ${ago(at)}` })), button('Go on with it', () => act('open', { id })))));

  fill($('items'), now.items, (items) => items.map((item) => {
    const row = make('div', {}, make('dt', { textContent: item.label }), make('dd', { textContent: item.value }), make('dd', { className: 'action' }, actionOf(item)));
    row.dataset.level = item.level ?? '';
    return row;
  }));

  list('problems', now.problems, ({ path, message }) => make('li', {}, make('strong', { textContent: path }), make('small', { textContent: message })));
  list('conflicts', now.conflicts, ({ path, copy }) => make('li', {}, make('span', {}, make('strong', { textContent: path }), make('br'), make('small', { textContent: `yours: ${copy}` })), button('Done', () => act('dismiss', { copy }))));
  list('transfers', now.transfers, ({ what, path, size, done, speed }) => make('li', {}, make('span', { textContent: path }), make('small', { textContent: `${what === 'upload' ? 'to Google Drive' : 'to this machine'}, ${sizeOf(done)} of ${sizeOf(size)}${speed ? `, ${sizeOf(speed)}/s` : ''}` }), make('progress', { max: Math.max(size, 1), value: done, ariaLabel: path })));
  list('history', now.history, ({ what, path, at, size, from, copy }) => make('li', {}, make('span', {}, `${HAPPENED[what]}: `, make('strong', { textContent: path }), from ? ` (was ${from})` : '', copy ? ` (yours: ${copy})` : ''), make('small', { textContent: [size === undefined ? null : sizeOf(size), ago(at)].filter(Boolean).join(', ') })));
  list('archived', now.archived.list, ({ id, path, size }) => make('li', {}, make('span', { textContent: path }), make('small', { textContent: sizeOf(size) }), button('Bring back', () => act('fetch', { id }))));

  $('folder').href = now.link ?? '';
  $('pick').hidden = !now.picker;
  if (now.picker) $('pick').href = picker(now.picker);
  if (document.activeElement !== $('days')) $('days').value = now.days;
  $('pause').textContent = now.paused ? 'Go on saving' : 'Pause saving';
  $('pause').onclick = () => act(now.paused ? 'go-on' : 'pause');
  $('home').textContent = now.home ? `Last time ${ago(now.home)}.` : '';
  $('left').textContent = now.left.length ? `Now left out by .gitignore: ${now.left.slice(0, 12).join(', ')}${now.left.length > 12 ? ' and more' : ''}.` : '';
  $('documents').textContent = now.documents ? `${count(now.documents, 'Google document')} (Docs, Sheets, Slides) in the folder: they can only be opened on Google Drive.` : '';
};

for (const place of document.querySelectorAll('.own')) place.append($('own').content.cloneNode(true));
for (const element of document.querySelectorAll('button[data-do]')) {
  element.onclick = async () => {
    element.disabled = true;
    await act(element.dataset.do);
    element.disabled = false;
  };
}
for (const form of document.querySelectorAll('form[data-do]')) {
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!(await act(form.dataset.do, Object.fromEntries(new FormData(form)))).error) form.querySelectorAll('input:not(#days)').forEach((input) => (input.value = ''));
  };
}
$('copy').onclick = async () => {
  const done = await navigator.clipboard.writeText(now.code.code).then(() => 'Copied', () => 'Select the code and copy it');
  $('copy').textContent = done;
  setTimeout(() => ($('copy').textContent = 'Copy'), 2500);
};
$('disconnect').onclick = () => {
  const { count: away, bytes } = now.archived;
  $('sure').hidden = false;
  $('sure').replaceChildren(`Your files stay here and on Google Drive, but new changes are no longer saved there.${away ? ` ${count(away, 'older file')} (${sizeOf(bytes)}) ${away === 1 ? 'is' : 'are'} on Google Drive only and cannot be opened here until you connect again.` : ''} `, button('Disconnect', async () => {
    await act('disconnect');
    $('sure').hidden = true;
  }), ' ', button('Keep it', () => ($('sure').hidden = true)));
};

const channel = new BroadcastChannel('thebird-drive');
channel.onmessage = ({ data }) => {
  if (!data.picked || data.state !== location.pathname) return;
  channel.postMessage({ taken: data.state });
  act('pick', { ids: data.picked });
};

const follow = () => {
  const events = new EventSource('events');
  events.onmessage = ({ data }) => {
    now = JSON.parse(data);
    show();
  };
  events.onerror = () => {
    $('under').textContent = 'This machine does not answer. Trying again.';
    if (events.readyState !== EventSource.CLOSED) return;
    setTimeout(follow, 3000);
  };
};

const theme = () => {
  try {
    return parent === window ? null : parent.document.documentElement;
  } catch {
    return null;
  }
};
const desktop = theme();
if (desktop) {
  const copy = () => (document.documentElement.dataset.theme = desktop.dataset.theme ?? '');
  copy();
  new MutationObserver(copy).observe(desktop, { attributeFilter: ['data-theme'] });
}

const look = () => ask('look').catch(() => {});

follow();
addEventListener('focus', look);
setInterval(() => {
  show();
  if (!document.hidden) look();
}, 20_000);
