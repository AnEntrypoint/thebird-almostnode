import { Birdman, NOT_ACTIVE } from '../../vendor/birdman/client.js';
import { NEEDS_BIRDMAN, OLD_BIRDMAN, UNCLICKED_BIRDMAN } from './words.js';

const PRESENCE_MS = 3000;
const NO_SUCH_METHOD = -32601;

let client = null;
let joining = null;

const join = async () => {
  client?.dispose();
  client = new Birdman();
  await client.whenReady(PRESENCE_MS);
  return client;
};

const joined = () => {
  if (client?.ready) return Promise.resolve(client);
  joining ??= join().finally(() => (joining = null));
  return joining;
};

const refused = (message) => Response.json({ type: 'error', error: { type: 'permission_error', message: `thebird: ${message}` } }, { status: 403 });

export const throughBirdman = async (request, own) => {
  const headers = new Headers(request.headers);
  for (const [name, value] of new Headers(own)) headers.set(name, value);
  const body = new Uint8Array(await request.arrayBuffer());
  let birdman;
  try {
    birdman = await joined();
  } catch (error) {
    request.signal.throwIfAborted();
    return refused(error.code === NOT_ACTIVE ? UNCLICKED_BIRDMAN : NEEDS_BIRDMAN);
  }
  try {
    return await birdman.fetch(request.url, { method: request.method, headers: [...headers], body: body.length ? body : undefined, signal: request.signal });
  } catch (error) {
    if (error.code === NO_SUCH_METHOD) return refused(OLD_BIRDMAN);
    throw error;
  }
};
