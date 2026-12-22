import { endpoint } from './thebird-base.js';

const GUEST = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])$/;
const BLANK = 'about:blank';

const targetOf = (text) => {
  if (text === BLANK) return BLANK;
  const url = URL.canParse(text) ? new URL(text) : null;
  if (!['http:', 'https:'].includes(url?.protocol)) throw new Error(`${text}: only http and https addresses open in the browser`);
  return GUEST.test(url.hostname) ? endpoint(`port/${url.port || 80}${url.pathname}${url.search}${url.hash}`) : url.href;
};

export const askToOpen = (text = BLANK, signal) => {
  const target = targetOf(text);
  const dialog = document.createElement('dialog');
  dialog.className = 'thebird-open';
  const form = document.createElement('form');
  form.method = 'dialog';
  const question = document.createElement('p');
  question.textContent = text === BLANK ? 'A program in Linux asks to open a new browser tab.' : 'A program in Linux asks to open this address in a new browser tab:';
  const address = document.createElement('code');
  address.textContent = text === BLANK ? '' : text;
  const [open, cancel] = ['Open', 'Cancel'].map((label) => {
    const button = document.createElement('button');
    button.textContent = label;
    return button;
  });
  cancel.autofocus = true;
  form.append(question, address, open, cancel);
  dialog.append(form);
  document.body.append(dialog);
  return new Promise((resolve) => {
    let opened = false;
    open.addEventListener('click', () => {
      window.open(target, '_blank', 'noopener');
      opened = true;
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(opened);
    });
    signal?.addEventListener('abort', () => dialog.close(), { once: true });
    dialog.showModal();
  });
};
