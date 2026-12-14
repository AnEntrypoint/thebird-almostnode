import { DomainFacility } from '@freddie/freddie-storage/src/facility.js';
import { SessionPersistence, SessionPersistenceRevision, PersistenceCoordinator } from '@freddie/freddie-session-persistence';
import { AttachmentStore, AttachmentId } from '@freddie/freddie-attachment';
import { Service } from '@freddie/cordis';
import { LlmAdapter } from '@freddie/freddie-llm';
import { defineTool } from '@freddie/freddie-tools';

const memoryUnit = () => {
  const tables = {};
  let global = null;
  return {
    loadAll: async () => ({ tables: structuredClone(tables), global: structuredClone(global) }),
    putRecord: async (table, key, value) => {
      (tables[table] ??= {})[key] = structuredClone(value);
    },
    deleteRecord: async (table, key) => {
      delete (tables[table] ?? {})[key];
    },
    setGlobal: async (value) => {
      global = structuredClone(value);
    },
    close: async () => {},
  };
};

export class PageStorage extends Service {
  constructor(ctx) {
    super(ctx, 'storageDomain');
    const units = new Map();
    const facility = new DomainFacility(ctx, {
      kv: {
        open: async (descriptor) => {
          if (!units.has(descriptor.name)) units.set(descriptor.name, memoryUnit());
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

const revisionOf = (record) => SessionPersistenceRevision(`${record.events.length}`);

export class PageSessionPersistence extends SessionPersistence {
  static inject = ['sessions'];

  name = 'page-memory';
  records = new Map();
  coordinator;

  constructor(ctx, config = {}) {
    super(ctx);
    this.coordinator = new PersistenceCoordinator(ctx, this, {
      preparedSessionCacheSize: config.preparedSessionCacheSize ?? 8,
      writeBatchMaxDelayMs: config.writeBatchMaxDelayMs ?? 25,
    });
  }

  locate(meta) {
    return { kind: 'memory', id: meta.id };
  }

  create(meta) {
    return this.coordinator.create(meta);
  }

  append(id, events) {
    return this.coordinator.append(id, events);
  }

  prepare(id, signal) {
    return this.coordinator.prepare(id, signal);
  }

  load(id) {
    return this.coordinator.load(id);
  }

  inspect(id, signal) {
    return this.coordinator.inspect(id, signal);
  }

  readFrom(id, fromSeq, signal) {
    return this.coordinator.readFrom(id, fromSeq, signal);
  }

  async loadStored(id, signal) {
    signal?.throwIfAborted();
    const record = this.records.get(id);
    if (record === undefined) return undefined;
    return { meta: structuredClone(record.meta), events: structuredClone(record.events), revision: revisionOf(record) };
  }

  async loadStoredFrom(id, fromSeq, signal) {
    const stored = await this.loadStored(id, signal);
    if (stored === undefined) return undefined;
    return { ...stored, events: stored.events.filter((event) => event.seq >= fromSeq) };
  }

  async readStoredRevision(id, signal) {
    signal?.throwIfAborted();
    const record = this.records.get(id);
    return record === undefined ? undefined : revisionOf(record);
  }

  async appendBatch(meta, events) {
    const record = this.records.get(meta.id) ?? { meta: structuredClone(meta), events: [] };
    record.events.push(...structuredClone(events));
    this.records.set(meta.id, record);
  }

  async commitRepair(meta, tornMarker, closers) {
    const record = this.records.get(meta.id);
    if (record === undefined) return;
    record.events.push(...structuredClone([...(tornMarker?.recoveredEvents ?? []), ...closers]));
  }

  async list(signal) {
    signal?.throwIfAborted();
    return [...this.records.values()].map((record) => structuredClone(record.meta));
  }

  async listForeign(_root, signal) {
    return this.list(signal);
  }

  async listSnapshots(signal) {
    signal?.throwIfAborted();
    return [...this.records.values()].map((record) => ({ header: structuredClone(record.meta), revision: revisionOf(record) }));
  }
}

const IMAGE_LIMITS = { maxImagesPerMessage: 4, maxMessageImageBytes: 8 * 1024 * 1024, mediaTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] };

export class PageAttachments extends AttachmentStore {
  imageLimits = IMAGE_LIMITS;
  images = new Map();

  validateImage() {}

  async saveImage(input) {
    const id = AttachmentId(`att-${crypto.randomUUID()}`);
    this.images.set(id, { data: input.data, mediaType: input.mediaType });
    return { id, mediaType: input.mediaType, byteLength: input.data.byteLength };
  }

  async readImage(ref, signal) {
    signal?.throwIfAborted();
    const found = this.images.get(ref.id);
    if (found === undefined) throw new Error(`attachment ${ref.id} is not stored in this page`);
    return found;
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
