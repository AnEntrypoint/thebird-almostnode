import * as bridge from './freefall-bridge.js';
import { link } from './rpc.js';

const DATABASE = 'thebird-freefall';
const STORE = 'state';
const STATE = '/home/user/.freefall';

const page = link(self, {});

const database = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const stored = async (mode, use) => {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = use(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
};
const kept = (entries) => entries.filter(([path]) => path === '/' || STATE.startsWith(`${path}/`) || path === STATE || path.startsWith(`${STATE}/`));

let saving = null;
const save = () => {
  saving ??= new Promise((resolve) => setTimeout(resolve, 500))
    .then(() => {
      saving = null;
      return stored('readwrite', (store) => store.put(kept(bridge.snapshot()), STATE));
    })
    .catch((error) => {
      saving = null;
      console.warn(`freefall: state not saved: ${error?.message ?? error}`);
    });
};

const boot = async () => {
  page.post.status('Loading Freefall');
  const state = await stored('readonly', (store) => store.get(STATE)).catch((error) => {
    console.warn(`freefall: earlier state not read: ${error?.message ?? error}`);
    return undefined;
  });
  await bridge.boot({ state });
  bridge.onStateChange(save);
};

let booting = null;

Object.assign(page.table, {
  start: async (model) => {
    booting ??= boot().catch((error) => {
      booting = null;
      throw error;
    });
    await booting;
    bridge.configure(model);
  },
  configure: (model) => bridge.configure(model),
  connect: () => bridge.connect((text) => page.post.message(text), (reason) => page.post.closed(reason)),
  receive: (item) => bridge.receive(item),
  disconnect: () => bridge.disconnect(),
  control: (request) => bridge.control(request),
});
page.post.ready();
