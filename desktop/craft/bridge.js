import { accepts } from './files.js';

export const bridge = (page, saves, receive) => {
  const { document, HTMLAnchorElement, HTMLInputElement, DataTransfer, DragEvent, Event, File, KeyboardEvent } = page;
  const { click: follow } = HTMLAnchorElement.prototype;
  const { click: pick } = HTMLInputElement.prototype;
  const canvas = document.querySelector('canvas');
  let opening;
  let last;

  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return follow.call(this);
    const name = this.download;
    const own = saves.test(name);
    const ask = last?.type === 'pointerdown' || last?.shiftKey;
    page.fetch(this.href).then((answer) => answer.arrayBuffer()).then((bytes) => {
      receive('save', { name, bytes, ask, export: !own });
      if (own) receive('dirty', { dirty: false });
    }, (error) => receive('failed', { error: error.message }));
  };
  page.prompt = (_question, name) => name;
  HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file' || !opening) return pick.call(this);
    const { files } = opening;
    const wanted = accepts(this, files[0].name);
    if (wanted) this.files = files;
    else canvas.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: opening }));
    opening = undefined;
    this.dispatchEvent(new Event(wanted ? 'change' : 'cancel', { bubbles: true }));
  };

  for (const type of ['keydown', 'pointerdown']) page.addEventListener(type, (event) => {
    if (!event.isTrusted) return;
    last = event;
    receive('dirty', { dirty: true });
  }, true);

  const observer = new MutationObserver(() => started());
  const started = () => {
    if (document.querySelector('[id$="loading"]')) return;
    observer.disconnect();
    page.requestAnimationFrame(() => page.requestAnimationFrame(() => receive('ready', {})));
  };
  observer.observe(document.body, { childList: true });
  queueMicrotask(started);

  return {
    open: ({ name, bytes }) => {
      opening = new DataTransfer();
      opening.items.add(new File([bytes], name));
      for (const [type, ctrlKey] of [['keydown', true], ['keyup', false]]) canvas.dispatchEvent(new KeyboardEvent(type, { key: 'o', code: 'KeyO', ctrlKey, bubbles: true, cancelable: true }));
    },
  };
};
