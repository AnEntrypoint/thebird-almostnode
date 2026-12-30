const DB = 'thebird-folders';
const STORE = 'folders';

const memory = new Map();
const keyOf = (sandbox, path) => `${sandbox}\n${path}`;

const answered = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const withStore = async (mode, work) => {
  const opening = globalThis.indexedDB.open(DB, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const db = await answered(opening);
  try {
    return await answered(work(db.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    db.close();
  }
};

export const savedFolders = async (sandbox) => {
  const all = globalThis.indexedDB ? await withStore('readonly', (store) => store.getAll()) : [...memory.values()];
  return all.filter((entry) => entry.sandbox === sandbox);
};

export const saveFolder = async (sandbox, path, handle) => {
  const entry = { sandbox, path, handle };
  if (!globalThis.indexedDB) memory.set(keyOf(sandbox, path), entry);
  else await withStore('readwrite', (store) => store.put(entry, keyOf(sandbox, path)));
};

export const forgetFolder = async (sandbox, path) => {
  if (!globalThis.indexedDB) memory.delete(keyOf(sandbox, path));
  else await withStore('readwrite', (store) => store.delete(keyOf(sandbox, path)));
};
