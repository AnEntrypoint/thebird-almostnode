const LEAST = 16 * 2 ** 20;
const GREW_MS = 1000;
const AGAIN_MS = 5000;
const RETRY_MS = 200;

const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const full = (error) => error?.name === 'QuotaExceededError';

export const roomChannel = () => new BroadcastChannel(`thebird-room-${globalThis.THEBIRD_SANDBOX ?? self.name}`);

export const held = (write) => {
  const again = (error) => {
    if (!full(error)) throw error;
    return after(RETRY_MS).then(() => held(write));
  };
  try {
    const writing = write();
    return writing instanceof Promise ? writing.catch(again) : writing;
  } catch (error) {
    return again(error);
  }
};

const roomFor = async (dir, wanted) => {
  const parts = [wanted];
  while (parts.at(-1) >= 2 * LEAST) parts.push(parts.at(-1) / 2);
  const files = await Promise.all(parts.map((_, at) => dir.open(`room${at}`, true)));
  let room = 0;
  try {
    for (const [at, file] of files.entries()) {
      if (room >= wanted) break;
      try {
        file.truncate(parts[at]);
        room += parts[at];
      } catch (error) {
        if (!full(error)) throw error;
      }
    }
  } finally {
    for (const file of files) {
      file.truncate(0);
      file.close();
    }
  }
  await Promise.all(files.map((_, at) => dir.remove(`room${at}`)));
  return room;
};

export const watchRoom = (disk) => {
  const channel = roomChannel();
  let planned = null;
  const plan = (ms) => (planned ??= setTimeout(look, ms));
  const look = async () => {
    if (disk.detached) return channel.close();
    const wanted = Math.max(0, Math.ceil(disk.size - disk.storedBytes));
    const room = await roomFor(disk.dir, wanted).catch((error) => (disk.log(`[thebird] the room for the disk is unknown: ${error.message}`), wanted));
    channel.postMessage(room < wanted ? room : null);
    planned = null;
    if (room < wanted) plan(AGAIN_MS);
  };
  channel.onmessage = () => plan(0);
  return () => plan(GREW_MS);
};
