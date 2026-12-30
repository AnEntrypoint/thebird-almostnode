import { flushFs, peersApplied, pendingWrites } from '../shims/fs.js';
import { sandboxId } from '../shims/sandbox.js';
import { baseHref } from '../thebird-base.js';
import { driveChannel, driveDirectory } from './channel.js';
import { createService } from './service.js';
import { openJournal, openStore } from './store.js';

const log = (line) => console.log(`drive: ${line}`);

const siteClient = async () => {
  const reply = await fetch(new URL('web/drive/client.json', baseHref)).catch(() => null);
  return reply?.ok ? reply.json().catch(() => null) : null;
};

export const hostDrive = ({ root, seed }) => {
  if (!globalThis.navigator?.locks || !globalThis.BroadcastChannel) return;
  const channel = new BroadcastChannel(driveChannel());
  let service = null;

  channel.onmessage = async ({ data }) => {
    if (!service) return;
    if (data.facts) service.heard(data.facts);
    if (data.ask) channel.postMessage({ status: service.status() });
    if (data.picked && data.state === driveChannel()) {
      channel.postMessage({ taken: data.state });
      service.act('pick', { ids: data.picked }).catch((error) => channel.postMessage({ failed: error.message }));
    }
    if (data.id === undefined) return;
    try {
      channel.postMessage({ reply: data.id, result: await service.act(data.do, data.options) });
    } catch (error) {
      channel.postMessage({ reply: data.id, error: error.message });
    }
  };

  const serve = async () => {
    const opfs = await navigator.storage.getDirectory();
    const journal = await openJournal(await opfs.getDirectoryHandle(driveDirectory(), { create: true }));
    const store = openStore({ journal, durable: flushFs, unwritten: pendingWrites, log });
    service = createService({ root, seed, store, log, fetch: (...how) => fetch(...how), estimate: () => navigator.storage.estimate(), online: () => navigator.onLine, publish: (status) => channel.postMessage({ status }) });
    globalThis.addEventListener('online', () => service.back());
    globalThis.addEventListener('offline', () => service.say());
    service.heard({ sandbox: sandboxId(), site: await siteClient() ?? undefined });
    channel.postMessage({ hello: true, status: service.status() });
    await peersApplied();
    await service.start();
    await new Promise(() => {});
  };

  navigator.locks.request(driveChannel(), serve).catch((error) => {
    service = null;
    channel.postMessage({ failed: error.message });
    log(error.stack);
  });
};
