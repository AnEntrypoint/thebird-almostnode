import { dataStores, runDataJob } from 'unkernel-page/data.ts';
import { decodeSnapshot, opfsAvailable } from 'unkernel-page/sdk.ts';
import { sessionInfo, sessionMismatch } from 'unkernel-page/session.ts';
import { DATA_DISK_NAME, dataDiskStore } from 'unkernel-page/../../js/web/disk.ts';
import { DEFAULT } from './sandbox.js';

const BLOCK = 4096;
const PUT_AT_ONCE = 512;
const folder = new URL(`${import.meta.env.BASE_URL}seed/`, location.href);

const unpack = async (file, bytes, { progress, arrived }) => {
  const response = await fetch(new URL(file, folder));
  if (!response.ok) throw new Error(`${response.url} answered ${response.status}`);
  const total = Number(response.headers.get('content-length'));
  let loaded = 0;
  let at = 0;
  const counted = new TransformStream({
    transform(part, controller) {
      loaded += part.length;
      progress(loaded, total);
      controller.enqueue(part);
    },
  });
  await response.body.pipeThrough(counted).pipeThrough(new DecompressionStream('gzip')).pipeTo(new WritableStream({
    write(part) {
      bytes.set(part, at);
      at += part.length;
      arrived(at);
    },
  }));
  if (at !== bytes.length) throw new Error(`${file} holds ${at} bytes, not ${bytes.length}`);
};

const keepDisk = async ({ identity: saved, gen }, blocks, bytes, inFiles) => {
  const { store, identity } = dataDiskStore(Number(/ size=(\d+) /.exec(saved)[1]));
  for (let at = 0; at < blocks.length; at += PUT_AT_ONCE) await store.save(blocks.slice(at, at + PUT_AT_ONCE).map((block, number) => [block, bytes.slice((at + number) * BLOCK, (at + number + 1) * BLOCK)]));
  await store.putMeta({ identity, uid: / uid=(\w+)$/.exec(saved)[1], gen, initialized: true });
  await store.close();
  if (inFiles) await runDataJob({ op: 'migrate' });
};

export const seeded = async ({ config, kernelUrl, distro, devices, progress }) => {
  if (!devices.net) return null;
  const [{ idb, opfs }, session, inFiles] = await Promise.all([dataStores(), sessionInfo(), config.datastore === 'opfs' && opfsAvailable()]);
  if (idb.exists || opfs.exists || session) return null;
  const answer = await fetch(new URL(`${config.cpus}.json`, folder), { cache: 'no-cache' });
  if (!answer.ok) return null;
  const { file, blocks, meta } = await answer.json();
  if (config.memMiB < meta.memoryMiB || sessionMismatch(meta, kernelUrl, devices, distro)) return null;

  const disks = JSON.parse(JSON.stringify(meta.disks).replaceAll(`thebird-${DEFAULT}-`, `${DATA_DISK_NAME}-`));
  const start = blocks.length * BLOCK;
  const bytes = new Uint8Array(start + meta.bytes);
  const disk = Promise.withResolvers();
  await Promise.all([
    unpack(file, bytes, { progress, arrived: (at) => at >= start && disk.resolve() }),
    disk.promise.then(() => keepDisk(disks.at(-1), blocks, bytes, inFiles)),
  ]);
  const snapshot = { ...decodeSnapshot(bytes.subarray(start)), disks };
  return { snapshot, meta: { ...meta, disks, saved: Date.now() } };
};
