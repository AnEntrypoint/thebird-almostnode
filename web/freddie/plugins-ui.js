import { DomainFacility } from '@freddie/freddie-storage/src/facility.js';
import { parse as parseUnit, serialize as serializeUnit } from '@freddie/freddie-storage/src/format.js';
import { SessionPersistence, SessionPersistenceRevision, PersistenceCoordinator } from '@freddie/freddie-session-persistence';
import { encodeSegment, eventLines, parseHeaderMeta, scanLog, toHeaderLine } from '@freddie/freddie-session-persistence-jsonl/src/format.js';
import { AttachmentStore, AttachmentId } from '@freddie/freddie-attachment';
import { Service } from '@freddie/cordis';

const openUnit = async (store, descriptor) => {
  const path = `storage/${encodeURIComponent(descriptor.name)}.json`;
  const text = await store.text(path);
  const state = text === undefined ? { version: descriptor.version, global: null, tables: new Map(descriptor.tables.map((table) => [table, new Map()])) } : parseUnit(text, descriptor);
  let writes = Promise.resolve();
  const publish = () => {
    const write = writes.then(() => store.write(path, serializeUnit(descriptor.name, state)));
    writes = write.catch(() => {});
    return write;
  };
  const table = (name) => state.tables.get(name);
  return {
    loadAll: async () => ({ tables: Object.fromEntries([...state.tables].map(([name, records]) => [name, Object.fromEntries(records)])), global: state.global }),
    putRecord: async (name, key, value) => {
      table(name).set(key, structuredClone(value));
      await publish();
    },
    deleteRecord: async (name, key) => {
      table(name).delete(key);
      await publish();
    },
    setGlobal: async (value) => {
      state.global = structuredClone(value);
      await publish();
    },
    close: () => writes,
  };
};

export class PageStorage extends Service {
  static inject = ['thebirdHost'];

  constructor(ctx) {
    super(ctx, 'storageDomain');
    const { store } = ctx.thebirdHost;
    const units = new Map();
    const facility = new DomainFacility(ctx, {
      kv: {
        open: async (descriptor) => {
          if (!units.has(descriptor.name)) units.set(descriptor.name, await openUnit(store, descriptor));
          return units.get(descriptor.name);
        },
      },
      close: async () => {},
    });
    this.open = (spec) => facility.open(spec);
    this.get = (name) => facility.get(name);
    this.closeAll = () => facility.closeAll();
    ctx.effect(() => () => facility.closeAll(), 'pageStorage.closeAll');
  }
}

const SESSIONS = 'sessions';
const HEADER_LIMIT = 64 * 1024;

const logOf = (id) => `${SESSIONS}/${encodeSegment(id)}.jsonl`;

const COORDINATED = ['create', 'append', 'prepare', 'load', 'inspect', 'readFrom', 'delete'];

export class PageSessionPersistence extends SessionPersistence {
  static inject = ['sessions', 'thebirdHost'];

  name = 'page-opfs';
  coordinator;
  headers = new Map();
  revisions = new Map();
  writes = new Map();

  constructor(ctx, config = {}) {
    super(ctx);
    this.store = ctx.thebirdHost.store;
    this.coordinator = new PersistenceCoordinator(ctx, this, {
      preparedSessionCacheSize: config.preparedSessionCacheSize ?? 8,
      writeBatchMaxDelayMs: config.writeBatchMaxDelayMs ?? 25,
    });
    for (const verb of COORDINATED) this[verb] = (...args) => this.coordinator[verb](...args);
  }

  locate() {
    return undefined;
  }

  async materialize(id) {
    const gm = this.ctx.get('gmSessions');
    if (gm === undefined || this.ctx.sessions.get(id) !== undefined) return;
    const found = await this.store.read(logOf(id));
    const selection = this.ctx.get('agentDefaultModel').currentSelection();
    if (found === undefined) {
      const imported = await gm.import(id, selection);
      if (imported !== undefined) this.revisions.set(id, await this.store.write(logOf(id), `${JSON.stringify(toHeaderLine(imported.meta))}\n${eventLines(imported.events, true)}\n`));
      return;
    }
    const { events, committedBytes } = scanLog(found.bytes);
    if (committedBytes < found.bytes.byteLength) return;
    const tail = await gm.tail(id, events, selection);
    if (tail.length > 0) this.revisions.set(id, await this.store.append(logOf(id), `${eventLines(tail, true)}\n`, { create: false }));
  }

  async loadStored(id, signal) {
    signal?.throwIfAborted();
    await this.materialize(id);
    const before = this.writes.get(id);
    const found = await this.store.read(logOf(id));
    if (!found) return undefined;
    if (this.writes.get(id) === before) this.revisions.set(id, found.revision);
    const { meta, events, committedBytes } = scanLog(found.bytes);
    return {
      meta,
      events,
      revision: SessionPersistenceRevision(found.revision),
      ...committedBytes < found.bytes.byteLength ? { tornMarker: { truncateTo: committedBytes, recoveredEvents: [] } } : {},
    };
  }

  async deleteStored(id) {
    const removedLog = await this.store.remove(logOf(id));
    this.headers.delete(`${encodeSegment(id)}.jsonl`);
    this.revisions.delete(id);
    const gm = this.ctx.get('gmSessions');
    const removedGm = gm === undefined ? false : await gm.remove(id);
    return removedLog || removedGm;
  }

  async readStoredRevision(id, signal) {
    signal?.throwIfAborted();
    const revision = await this.store.revision(logOf(id));
    return revision && SessionPersistenceRevision(revision);
  }

  async appendBatch(meta, events, isMaterialized) {
    const body = `${eventLines(events, true)}\n`;
    const id = meta.id;
    this.writes.set(id, (this.writes.get(id) ?? 0) + 1);
    try {
      this.revisions.set(id, isMaterialized
        ? await this.store.append(logOf(id), body, { create: false, expect: this.revisions.get(id) })
        : await this.store.write(logOf(id), `${JSON.stringify(toHeaderLine(meta))}\n${body}`));
    } finally {
      this.writes.set(id, this.writes.get(id) + 1);
    }
  }

  async commitRepair(meta, tornMarker, closers) {
    if (tornMarker !== undefined) this.revisions.set(meta.id, await this.store.truncate(logOf(meta.id), tornMarker.truncateTo, { create: false, expect: this.revisions.get(meta.id) }));
    const repaired = [...(tornMarker?.recoveredEvents ?? []), ...closers];
    if (repaired.length > 0) await this.appendBatch(meta, repaired, true);
  }

  async snapshots(signal) {
    const files = (await this.store.files(SESSIONS)).filter((file) => file.name.endsWith('.jsonl'));
    const heads = await Promise.all(files.map(async (file) => {
      signal?.throwIfAborted();
      const header = this.headers.get(file.name) ?? parseHeaderMeta(new TextDecoder().decode(await file.head(HEADER_LIMIT)).split('\n')[0]);
      if (header) this.headers.set(file.name, header);
      return header && { header, revision: SessionPersistenceRevision(file.revision) };
    }));
    const found = heads.filter(Boolean);
    const gm = this.ctx.get('gmSessions');
    if (gm === undefined) return found;
    const own = new Set(found.map((snapshot) => snapshot.header.id));
    const { ids, records } = await gm.scan((id) => !own.has(id));
    const mirrored = new Set(ids);
    if (!this.backfilled) {
      this.backfilled = true;
      this.backfill(found.filter((snapshot) => !mirrored.has(snapshot.header.id)), gm).catch((error) => this.ctx.logger.warn(`page-opfs: mirroring existing sessions into the gm store failed: ${String(error?.message ?? error)}`));
    }
    for (const record of records) found.push({ header: gm.headerOf(record), revision: SessionPersistenceRevision(`gm:${record.updatedAt}`) });
    return found;
  }

  async backfill(snapshots, gm) {
    for (const { header } of snapshots) {
      const { meta, events } = await this.inspect(header.id);
      await gm.mirror({ id: meta.id, header: meta, events });
    }
  }

  async list(signal) {
    return (await this.snapshots(signal)).map((snapshot) => snapshot.header);
  }

  listForeign(_root, signal) {
    return this.list(signal);
  }

  listSnapshots(signal) {
    return this.snapshots(signal);
  }
}

const IMAGE_LIMITS = { maxImagesPerMessage: 4, maxMessageImageBytes: 8 * 1024 * 1024, mediaTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] };

const sizeOf = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (word(0) === '\x89PNG') return { width: view.getUint32(16), height: view.getUint32(20) };
  if (word(0) === 'GIF8') return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  if (word(12) === 'VP8X') return { width: (view.getUint32(24, true) & 0xffffff) + 1, height: (view.getUint32(26, true) >>> 8) + 1 };
  if (word(12) === 'VP8L') return { width: (view.getUint32(21, true) & 0x3fff) + 1, height: ((view.getUint32(21, true) >>> 14) & 0x3fff) + 1 };
  if (word(12) === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
  }
  throw new Error('the image bytes are not a PNG, JPEG, GIF or WebP picture');
};

export class PageAttachments extends AttachmentStore {
  static inject = ['thebirdHost'];

  imageLimits = IMAGE_LIMITS;

  unstored = new Map();

  validateImage() {}

  async saveImage(input) {
    const attachmentId = AttachmentId(`att-${crypto.randomUUID()}`);
    const ref = { attachmentId, mediaType: input.mediaType, bytes: input.data.byteLength, ...sizeOf(input.data), ...(input.name && { name: input.name }) };
    const { store } = this.ctx.thebirdHost;
    if (store) await store.write(`attachments/${attachmentId}`, input.data);
    else this.unstored.set(attachmentId, input.data);
    return ref;
  }

  async readImage(ref, signal) {
    signal?.throwIfAborted();
    const { store } = this.ctx.thebirdHost;
    const data = store ? (await store.read(`attachments/${ref.attachmentId}`))?.bytes : this.unstored.get(ref.attachmentId);
    if (data === undefined) throw new Error(`attachment ${ref.attachmentId} is not stored in this page`);
    return { ref, data };
  }
}
