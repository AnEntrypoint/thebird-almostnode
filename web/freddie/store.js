import { DEFAULT_SANDBOX, freddieMount, sandboxId } from '../shims/sandbox.js';
import { memoryDirectory } from './memory-directory.js';

const absent = (error) => {
  if (error?.name === 'NotFoundError') return undefined;
  throw error;
};

export class StoreMissingError extends Error {
  name = 'StoreMissingError';

  constructor(path) {
    super(`${path} no longer exists: it was deleted in another window`);
  }
}

export class StoreConflictError extends Error {
  name = 'StoreConflictError';

  constructor(path) {
    super(`${path} was changed by another window since this one last read it; reload the page to continue from the saved state`);
  }
}

export class StoreClosedError extends Error {
  name = 'StoreClosedError';

  constructor(path) {
    super(`${path} was not written: Freddie moved to another tab, which now keeps this sandbox's sessions`);
  }
}

const decoder = new TextDecoder();

const parts = (path) => path.split('/').filter(Boolean);

export const createStore = (root) => {
  const known = new Map();
  const dirOf = async (names, create) => {
    let dir = root;
    for (let at = 0; at < names.length; at++) {
      const key = names.slice(0, at + 1).join('/');
      if (!known.has(key)) {
        const found = await dir.getDirectoryHandle(names[at], { create }).catch(absent);
        if (found === undefined) return undefined;
        known.set(key, found);
      }
      dir = known.get(key);
    }
    return dir;
  };
  const handleOf = async (path, create) => {
    const names = parts(path);
    const leaf = names.pop();
    return (await dirOf(names, create))?.getFileHandle(leaf, { create }).catch(absent);
  };
  const revisionOf = (file) => `${file.size}:${file.lastModified}`;
  const snapshot = async (path) => {
    const file = await (await handleOf(path, false))?.getFile().catch(absent);
    return file && { file, revision: revisionOf(file) };
  };
  const queues = new Map();
  let closed = false;
  const exclusive = (path, work) => {
    if (closed) return Promise.reject(new StoreClosedError(path));
    const guarded = () => (globalThis.navigator?.locks ? globalThis.navigator.locks.request(`freddie-store:${path}`, work) : work());
    const run = (queues.get(path) ?? Promise.resolve()).then(guarded);
    const tail = run.catch(() => {});
    queues.set(path, tail);
    tail.then(() => { if (queues.get(path) === tail) queues.delete(path); });
    return run;
  };
  const edit = (path, work, { create = true, expect } = {}) => exclusive(path, async () => {
    const handle = await handleOf(path, create);
    if (handle === undefined) throw new StoreMissingError(path);
    const keep = await handle.getFile().catch(absent);
    if (keep === undefined) throw new StoreMissingError(path);
    if (expect !== undefined && revisionOf(keep) !== expect) throw new StoreConflictError(path);
    const writable = await handle.createWritable({ keepExistingData: true });
    await work(writable, keep.size);
    await writable.close();
    return revisionOf(await handle.getFile());
  });
  const store = {
    async close() {
      closed = true;
      await Promise.all(queues.values());
    },
    async read(path, limit) {
      const found = await snapshot(path);
      return found && { bytes: new Uint8Array(await (limit === undefined ? found.file : found.file.slice(0, limit)).arrayBuffer()), revision: found.revision };
    },
    async text(path) {
      const found = await store.read(path);
      return found && decoder.decode(found.bytes);
    },
    async revision(path) {
      return (await snapshot(path))?.revision;
    },
    write: (path, data, options) => edit(path, async (writable) => {
      await writable.truncate(0);
      await writable.write(data);
    }, options),
    append: (path, data, options) => edit(path, async (writable, size) => {
      await writable.seek(size);
      await writable.write(data);
    }, options),
    truncate: (path, size, options) => edit(path, (writable) => writable.truncate(size), options),
    remove: (path) => exclusive(path, async () => {
      const names = parts(path);
      const leaf = names.pop();
      const dir = await dirOf(names, false);
      if (dir === undefined) return false;
      return dir.removeEntry(leaf).then(() => true, (error) => absent(error) ?? false);
    }),
    async files(path) {
      const dir = await dirOf(parts(path), false);
      const pending = [];
      if (dir) for await (const [name, handle] of dir.entries()) if (handle.kind === 'file') pending.push(handle.getFile().then((file) => ({ name, revision: revisionOf(file), head: async (limit) => new Uint8Array(await file.slice(0, limit).arrayBuffer()) }), absent));
      return (await Promise.all(pending)).filter(Boolean);
    },
    async list(path) {
      const dir = await dirOf(parts(path), false);
      const names = [];
      if (dir) for await (const name of dir.keys()) names.push(name);
      return names;
    },
  };
  return store;
};

export const LOCK_WAIT_MS = 4000;
export const TAKEOVER_WAIT_MS = 15000;
export const USE_HERE = 'Use Freddie here';

const MESSAGES = {
  busy: (sandbox) => {
    const other = sandbox === DEFAULT_SANDBOX ? 'second' : `${sandbox}-2`;
    return `Freddie is already open in another tab on the sandbox "${sandbox}", and two tabs would overwrite each other's sessions. Choose "${USE_HERE}" on this tab's Thebird terminal to move it here (the other tab finishes its writes and lets go first). Close that tab and this one connects on its next retry, or give this tab its own sandbox by adding ?sandbox=${other} to the address.`;
  },
  moved: (sandbox) => `Freddie moved to another tab on the sandbox "${sandbox}", which keeps its sessions now. Choose "${USE_HERE}" on this tab's Thebird terminal to take it back (the other tab finishes its writes and lets go first).`,
  stuck: (sandbox) => `The tab that has Freddie open on the sandbox "${sandbox}" did not let go within ${TAKEOVER_WAIT_MS / 1000} s, so Freddie stays there. Close that tab and this one connects on its next retry.`,
};

export class FreddieBusyError extends Error {
  name = 'FreddieBusyError';

  constructor(sandbox, reason = 'busy') {
    super(MESSAGES[reason](sandbox));
    this.sandbox = sandbox;
    this.reason = reason;
    this.stuck = reason === 'stuck';
  }
}

const lockName = (mount) => `freddie-ui:${mount}`;

const ASKS = ['takeover', 'yield'];

export const askFreddieStore = (mount, kind, Channel = globalThis.BroadcastChannel) => {
  if (!Channel) return;
  const ask = new Channel(lockName(mount));
  ask.postMessage({ kind });
  ask.close();
};

export const claimFreddieStore = (mount, { locks = globalThis.navigator?.locks, sandbox = sandboxId(), takeover = false, moved = false, use = false, Channel = globalThis.BroadcastChannel } = {}) => {
  const lease = { answer: () => {}, release: () => {} };
  if (!locks) return Promise.resolve(lease);
  const name = lockName(mount);
  return new Promise((resolve, reject) => {
    locks.request(name, { signal: AbortSignal.timeout(takeover ? TAKEOVER_WAIT_MS : LOCK_WAIT_MS) }, () => new Promise((release) => {
      const asked = [];
      let answers;
      const channel = Channel && new Channel(name);
      channel?.unref?.();
      if (channel) channel.onmessage = ({ data }) => ASKS.includes(data?.kind) && (answers ? answers[data.kind]?.() : asked.push(data.kind));
      lease.answer = (given) => {
        answers = given;
        for (const kind of asked.splice(0)) answers[kind]?.();
      };
      lease.release = () => {
        channel?.close();
        release();
      };
      resolve(lease);
    })).catch(() => reject(new FreddieBusyError(sandbox, takeover ? 'stuck' : moved ? 'moved' : 'busy')));
    if (takeover || use) askFreddieStore(mount, takeover ? 'takeover' : 'yield', Channel);
  });
};

export const openFreddieStore = async (mount = freddieMount(), claim = {}) => {
  const lease = await claimFreddieStore(mount, claim);
  const directory = await (async () => (await globalThis.navigator.storage.getDirectory()).getDirectoryHandle(mount, { create: true }))().catch((error) => {
    console.warn(`Freddie: the browser refused its file storage (${error?.message ?? error}); sessions and settings will not be kept after this page closes`);
    return memoryDirectory();
  });
  return Object.assign(createStore(directory), { lease });
};
