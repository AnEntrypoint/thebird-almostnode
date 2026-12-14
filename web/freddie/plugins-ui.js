import { DomainFacility } from '@freddie/freddie-storage/src/facility.js';
import { parse as parseUnit, serialize as serializeUnit } from '@freddie/freddie-storage/src/format.js';
import { SessionPersistence, SessionPersistenceRevision, PersistenceCoordinator } from '@freddie/freddie-session-persistence';
import { encodeSegment, eventLines, parseHeaderMeta, scanLog, toHeaderLine } from '@freddie/freddie-session-persistence-jsonl/src/format.js';
import { SettingsProvider } from '@freddie/freddie-settings';
import { AttachmentStore, AttachmentId } from '@freddie/freddie-attachment';
import { Service } from '@freddie/cordis';
import { LlmAdapter } from '@freddie/freddie-llm';
import { defineTool } from '@freddie/freddie-tools';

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

const COORDINATED = ['create', 'append', 'prepare', 'load', 'inspect', 'readFrom'];

export class PageSessionPersistence extends SessionPersistence {
  static inject = ['sessions', 'thebirdHost'];

  name = 'page-opfs';
  coordinator;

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
      if (imported !== undefined) await this.store.write(logOf(id), `${JSON.stringify(toHeaderLine(imported.meta))}\n${eventLines(imported.events, true)}\n`);
      return;
    }
    const { events, committedBytes } = scanLog(found.bytes);
    if (committedBytes < found.bytes.byteLength) return;
    const tail = await gm.tail(id, events, selection);
    if (tail.length > 0) await this.store.append(logOf(id), `${eventLines(tail, true)}\n`);
  }

  async loadStored(id, signal) {
    signal?.throwIfAborted();
    await this.materialize(id);
    const found = await this.store.read(logOf(id));
    if (!found) return undefined;
    const { meta, events, committedBytes } = scanLog(found.bytes);
    return {
      meta,
      events,
      revision: SessionPersistenceRevision(found.revision),
      ...committedBytes < found.bytes.byteLength ? { tornMarker: { truncateTo: committedBytes, recoveredEvents: [] } } : {},
    };
  }

  async readStoredRevision(id, signal) {
    signal?.throwIfAborted();
    const revision = await this.store.revision(logOf(id));
    return revision && SessionPersistenceRevision(revision);
  }

  async appendBatch(meta, events, isMaterialized) {
    const body = `${eventLines(events, true)}\n`;
    if (isMaterialized) await this.store.append(logOf(meta.id), body);
    else await this.store.write(logOf(meta.id), `${JSON.stringify(toHeaderLine(meta))}\n${body}`);
  }

  async commitRepair(meta, tornMarker, closers) {
    if (tornMarker !== undefined) await this.store.truncate(logOf(meta.id), tornMarker.truncateTo);
    const repaired = [...(tornMarker?.recoveredEvents ?? []), ...closers];
    if (repaired.length > 0) await this.appendBatch(meta, repaired, true);
  }

  async snapshots(signal) {
    const found = [];
    for (const name of (await this.store.list(SESSIONS)).filter((entry) => entry.endsWith('.jsonl'))) {
      signal?.throwIfAborted();
      const head = await this.store.read(`${SESSIONS}/${name}`, HEADER_LIMIT);
      const header = head && parseHeaderMeta(new TextDecoder().decode(head.bytes).split('\n')[0]);
      if (header) found.push({ header, revision: SessionPersistenceRevision(head.revision) });
    }
    const gm = this.ctx.get('gmSessions');
    if (gm === undefined) return found;
    const records = await gm.list();
    const mirrored = new Set(records.map((record) => record.id));
    const own = new Set(found.map((snapshot) => snapshot.header.id));
    if (!this.backfilled) {
      this.backfilled = true;
      this.backfill(found.filter((snapshot) => !mirrored.has(snapshot.header.id)), gm).catch((error) => this.ctx.logger.warn(`page-opfs: mirroring existing sessions into the gm store failed: ${String(error?.message ?? error)}`));
    }
    for (const record of records) if (!own.has(record.id)) found.push({ header: gm.headerOf(record), revision: SessionPersistenceRevision(`gm:${record.updatedAt}`) });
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

export class PageAttachments extends AttachmentStore {
  static inject = ['thebirdHost'];

  imageLimits = IMAGE_LIMITS;

  validateImage() {}

  async saveImage(input) {
    const id = AttachmentId(`att-${crypto.randomUUID()}`);
    await this.ctx.thebirdHost.store.write(`attachments/${id}`, input.data);
    return { id, mediaType: input.mediaType, byteLength: input.data.byteLength };
  }

  async readImage(ref, signal) {
    signal?.throwIfAborted();
    const found = await this.ctx.thebirdHost.store.read(`attachments/${ref.id}`);
    if (found === undefined) throw new Error(`attachment ${ref.id} is not stored in this page`);
    return { data: found.bytes, mediaType: ref.mediaType };
  }
}

const SETTINGS = 'settings.json';

export class PageSettings extends SettingsProvider {
  static inject = ['thebirdHost'];

  writable = true;
  writes = Promise.resolve();

  async load() {
    const text = await this.ctx.thebirdHost.store.text(SETTINGS);
    return text === undefined ? {} : JSON.parse(text);
  }

  persist(ns, section) {
    const write = this.writes.then(async () => this.ctx.thebirdHost.store.write(SETTINGS, JSON.stringify({ ...(await this.load()), [ns]: section }, null, 2)));
    this.writes = write.catch(() => {});
    return write;
  }
}

class CatalogAdapter extends LlmAdapter {
  constructor(provider, name, models) {
    super();
    this.provider = provider;
    this.name = name;
    this.models = models;
  }

  providerInfo(provider) {
    return { id: provider, name: this.name };
  }

  async listModels(provider) {
    return this.models.map((id) => ({ provider, id, name: id, inputModalities: ['text'] }));
  }

  async resolveModel(provider, model) {
    return { provider, id: model, name: model, inputModalities: ['text'], context: { contextWindow: 128_000 }, defaultMaxTokens: 8192 };
  }

  stream() {
    throw new Error('the page host runs model turns through agent-gm');
  }
}

export class PageModelCatalog {
  static inject = ['llm'];

  constructor(ctx, config) {
    ctx.llm.registerAdapter([config.provider], new CatalogAdapter(config.provider, config.name ?? config.provider, config.models));
  }
}

const DESKTOP_ACTIONS = ['list', 'open', 'focus', 'close', 'notify'];

export class PageDesktopTool {
  static inject = ['tools', 'thebirdHost'];

  constructor(ctx) {
    const { desktop } = ctx.thebirdHost;
    ctx.tools.register(defineTool({
      name: 'thebird_desktop',
      description: 'Talk to the desktop that hosts this page. list returns the interfaces (panels, webservers, craft apps, terminals) the page has registered as desktop windows. open, focus and close {id} ask the page and the desktop to open, raise or close that interface; the terminal cannot be closed. notify {title, body, level} shows a notification on the desktop.',
      parameters: {
        action: { type: 'string', required: true, enum: DESKTOP_ACTIONS, description: 'what to ask the desktop' },
        id: { type: 'string', description: 'interface id for open, focus and close' },
        title: { type: 'string', description: 'notification title' },
        body: { type: 'string', description: 'notification body' },
        level: { type: 'string', enum: ['info', 'warning', 'error'] },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        try {
          return JSON.stringify(await desktop({ ...args, op: args.action }));
        } catch (error) {
          return JSON.stringify({ error: String(error?.message ?? error) });
        }
      },
    }));
  }
}
