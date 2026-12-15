import { SettingsProvider } from '@freddie/freddie-settings';
import { GM_LINKS } from './gm-link.js';

const SETTINGS = 'settings.json';

export class PageSettings extends SettingsProvider {
  static inject = ['thebirdHost'];

  writable = true;
  writes = Promise.resolve();
  reads = Promise.resolve();

  constructor(ctx) {
    super(ctx);
    const { gmSync } = ctx.thebirdHost;
    if (gmSync !== undefined) ctx.effect(() => gmSync.subscribe(() => this.reconcile()), 'pageSettings.gmChanges');
  }

  linkOf(ns) {
    return this.ctx.thebirdHost.gmSync === undefined ? undefined : GM_LINKS[ns];
  }

  async stored() {
    const text = await this.ctx.thebirdHost.store?.text(SETTINGS);
    return text === undefined ? {} : JSON.parse(text);
  }

  async load() {
    const stored = await this.stored();
    const gm = this.ctx.thebirdHost.gm();
    const linked = this.ctx.thebirdHost.gmSync === undefined ? [] : Object.keys(GM_LINKS);
    return Object.fromEntries([...new Set([...Object.keys(stored), ...linked])].map((ns) => {
      const link = this.linkOf(ns);
      return [ns, link === undefined ? stored[ns] : { ...stored[ns], ...link.read(gm, stored[ns] ?? {}) }];
    }));
  }

  reconcile() {
    this.reads = this.reads.then(async () => {
      if (!this.isStopped()) this.publish(await this.load());
    }).catch((error) => this.ctx.logger.warn(`page settings: reading the gm settings failed: ${String(error?.message ?? error)}`));
    return this.reads;
  }

  persist(ns, section) {
    const { gm, gmSync, store } = this.ctx.thebirdHost;
    const link = this.linkOf(ns);
    const write = this.writes.then(async () => {
      if (store === undefined) throw new Error('the page host has no store to save settings in');
      await store.write(SETTINGS, JSON.stringify({ ...(await this.stored()), [ns]: link === undefined ? section : link.keep(section) }, null, 2));
      if (link !== undefined) gmSync.write(link.write(section, gm()));
    });
    this.writes = write.catch(() => {});
    return write;
  }
}
