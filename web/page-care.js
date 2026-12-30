import { desktop } from './desktop-bridge.js';
import { SHORTCUTS } from './shortcuts.js';

const PERSIST_ASKED = 'thebird.persist-asked';
const NOTICE_ASKED = 'thebird.notice-asked';
const changes = new EventTarget();
const changed = () => changes.dispatchEvent(new Event('change'));

const once = (key, act) => {
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {
    return;
  }
  act().catch((error) => console.warn(`thebird: ${key}:`, error));
};

let refused = false;
export const keepStorage = async () => {
  refused = (await navigator.storage?.persist?.()) === false;
  changed();
};

export const keepStorageOnce = () => once(PERSIST_ASKED, keepStorage);

const noticeState = () => (typeof Notification === 'function' ? Notification.permission : 'unsupported');

export const askNotices = async () => {
  if (noticeState() === 'unsupported') return;
  if ((await Notification.requestPermission()) === 'granted') await keepStorage();
  changed();
};

export const askNoticesOnce = () => {
  if (noticeState() === 'default') once(NOTICE_ASKED, askNotices);
};

export const duration = (ms) => {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};

export const announceRun = async ({ agent, ms }) => {
  if (!document.hidden) return;
  const title = `${agent} finished`;
  const options = { body: `The run took ${duration(ms)}.`, tag: 'thebird-run' };
  desktop.notify({ title, body: options.body });
  if (noticeState() !== 'granted') return;
  try {
    const notice = new Notification(title, options);
    notice.onclick = () => {
      globalThis.focus();
      notice.close();
    };
  } catch {
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.showNotification(title, options);
  }
};

const sizeOf = (bytes) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const at = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log(bytes || 1) / Math.log(1024))));
  return `${Math.round(bytes / 1024 ** at)} ${units[at]}`;
};

const storageText = async () => {
  if (!navigator.storage?.persisted) return { text: 'Files: this browser cannot say whether it keeps them.', ask: false };
  const persisted = await navigator.storage.persisted();
  const { usage, quota } = (await navigator.storage.estimate?.()) ?? {};
  const used = quota ? ` ${sizeOf(usage)} used of ${sizeOf(quota)}.` : '';
  const text = persisted ? 'Files: the browser keeps them until you delete them.' : 'Files: the browser may delete them when disk space runs low.';
  const answer = !persisted && refused ? ' It did not agree to keep them yet; allowing notifications or installing the site can change that.' : '';
  return { text: text + used + answer, ask: !persisted };
};

const NOTICE_TEXT = {
  granted: 'Notifications: on, for agent runs that finish while this tab is hidden.',
  denied: 'Notifications: blocked in the browser settings for this site.',
  default: 'Notifications: off.',
  unsupported: 'Notifications: this browser has none.',
};

export const mountCare = (doc, { panel, status }) => {
  const section = doc.createElement('div');
  section.id = 'settings-care';
  const row = () => section.appendChild(doc.createElement('div'));
  const action = (label, act) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.hidden = true;
    button.addEventListener('click', () => act().catch((error) => console.warn('thebird:', error)));
    section.append(button);
    return button;
  };
  const storage = row();
  storage.dataset.role = 'storage';
  const keep = action('Keep files', keepStorage);
  const notices = row();
  notices.dataset.role = 'notices';
  const allow = action('Allow notifications', askNotices);
  const keys = row();
  keys.dataset.role = 'shortcuts';
  keys.textContent = SHORTCUTS.map(({ keys: combo, does }) => `${combo}: ${does}`).join('\n');
  const refresh = async () => {
    const state = await storageText();
    storage.textContent = state.text;
    keep.hidden = !state.ask;
    notices.textContent = NOTICE_TEXT[noticeState()];
    allow.hidden = noticeState() !== 'default';
  };
  const style = doc.createElement('style');
  style.textContent = '#settings-panel { max-height: calc(100vh - 90px); overflow-y: auto; box-sizing: border-box; max-width: calc(100vw - 16px) }\n#settings-care { display: grid; gap: 4px; color: #bbb; border-top: 1px solid #333; padding-top: 6px }\n#settings-care [data-role="shortcuts"] { white-space: pre-line }\n#settings-care button { justify-self: start }\n#settings-care button[hidden] { display: none }';
  doc.head.append(style);
  panel.insertBefore(section, status);
  changes.addEventListener('change', refresh);
  new MutationObserver(() => panel.hidden || refresh()).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  refresh();
};
