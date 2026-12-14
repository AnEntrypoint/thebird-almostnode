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

const memory = () => {
  const map = new Map();
  return {
    map,
    take: (key, signal) => {
      signal?.throwIfAborted();
      return map.get(key);
    },
    rows: (project, signal) => {
      signal?.throwIfAborted();
      return [...map.values()].map(project);
    },
  };
};

const revisionOf = (record) => SessionPersistenceRevision(`${record.events.length}`);
const metaOf = (record) => structuredClone(record.meta);
const stored = (record) => ({ meta: metaOf(record), events: structuredClone(record.events), revision: revisionOf(record) });

const COORDINATED = ['create', 'append', 'prepare', 'load', 'inspect', 'readFrom'];

export class PageSessionPersistence extends SessionPersistence {
  static inject = ['sessions'];

  name = 'page-memory';
  records = memory();
  coordinator;

  constructor(ctx, config = {}) {
    super(ctx);
    this.coordinator = new PersistenceCoordinator(ctx, this, {
      preparedSessionCacheSize: config.preparedSessionCacheSize ?? 8,
      writeBatchMaxDelayMs: config.writeBatchMaxDelayMs ?? 25,
    });
    for (const verb of COORDINATED) this[verb] = (...args) => this.coordinator[verb](...args);
  }

  locate(meta) {
    return { kind: 'memory', id: meta.id };
  }

  async loadStored(id, signal) {
    const record = this.records.take(id, signal);
    return record && stored(record);
  }

  async loadStoredFrom(id, fromSeq, signal) {
    const found = await this.loadStored(id, signal);
    return found && { ...found, events: found.events.filter((event) => event.seq >= fromSeq) };
  }

  async readStoredRevision(id, signal) {
    const record = this.records.take(id, signal);
    return record && revisionOf(record);
  }

  async appendBatch(meta, events) {
    const record = this.records.map.get(meta.id) ?? { meta: structuredClone(meta), events: [] };
    record.events.push(...structuredClone(events));
    this.records.map.set(meta.id, record);
  }

  async commitRepair(meta, tornMarker, closers) {
    this.records.map.get(meta.id)?.events.push(...structuredClone([...(tornMarker?.recoveredEvents ?? []), ...closers]));
  }

  async list(signal) {
    return this.records.rows(metaOf, signal);
  }

  listForeign(_root, signal) {
    return this.list(signal);
  }

  async listSnapshots(signal) {
    return this.records.rows((record) => ({ header: metaOf(record), revision: revisionOf(record) }), signal);
  }
}

const IMAGE_LIMITS = { maxImagesPerMessage: 4, maxMessageImageBytes: 8 * 1024 * 1024, mediaTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] };

export class PageAttachments extends AttachmentStore {
  imageLimits = IMAGE_LIMITS;
  images = memory();

  validateImage() {}

  async saveImage(input) {
    const id = AttachmentId(`att-${crypto.randomUUID()}`);
    this.images.map.set(id, { data: input.data, mediaType: input.mediaType });
    return { id, mediaType: input.mediaType, byteLength: input.data.byteLength };
  }

  async readImage(ref, signal) {
    const found = this.images.take(ref.id, signal);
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
