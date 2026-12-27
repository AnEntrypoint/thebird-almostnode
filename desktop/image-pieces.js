const PIECE = 4 * 1024 * 1024;
const RANGE = /^bytes=(\d+)-(\d+)$/;
const OPEN = { preventClose: true };

export const CHUNK = 256 * 1024;
export const GUEST_CHUNK = 1024 ** 2;
export const WARM = 'kwimage-';
export const chunkUrl = (disk, number) => `${disk}/chunk-${number}`;
export const piecesOf = (size) => Array.from({ length: Math.ceil(size / PIECE) }, (_, number) => [number * PIECE, Math.min(size, (number + 1) * PIECE)]);

const pieceOf = async (url, init, size, from, to) => {
  let at = from;
  const ask = async (cache) => {
    const answer = await fetch(url, { ...init, headers: { range: `bytes=${at}-${to - 1}` }, cache });
    if (answer.status === 206 && answer.headers.get('content-range') === `bytes ${at}-${to - 1}/${size}`) return answer.body;
    await answer.body?.cancel();
    if (cache !== 'reload') return ask('reload');
    throw new Error(`${url}: range ${at}-${to - 1}: HTTP ${answer.status}`);
  };
  const counted = () => new TransformStream({ transform(bytes, out) { at += bytes.length; out.enqueue(bytes); } });
  const body = await ask(init.cache === 'no-store' ? 'no-store' : 'force-cache');

  return async (writable) => {
    await body.pipeThrough(counted()).pipeTo(writable, OPEN);
    if (at < to) await (await ask('reload')).pipeThrough(counted()).pipeTo(writable, OPEN);
    if (at !== to) throw new Error(`${url}: ended at ${at} of ${to}`);
  };
};

const fromSite = (disk, init, size, start, end) => piecesOf(size).flatMap(([from, to], number) => (from < end && to > start
  ? [pieceOf(`${disk}/${number}`, init, to - from, Math.max(start, from) - from, Math.min(end, to) - from)]
  : []));

const held = async (disk, first, count) => {
  const cache = await globalThis.caches?.open(WARM + disk.slice(disk.lastIndexOf('/') + 1)).catch(() => undefined);
  return Promise.all(Array.from({ length: count }, async (_, at) => (await cache?.match(chunkUrl(disk, first + at)))?.blob()));
};

const writersOf = async (disk, init, size, start, end) => {
  const first = Math.floor(start / CHUNK);
  const writers = [];
  let missed = null;
  let at = start;
  for (const [index, blob] of (await held(disk, first, Math.ceil(end / CHUNK) - first)).entries()) {
    const from = (first + index) * CHUNK;
    const until = Math.min(end, from + CHUNK);
    if (blob?.size === Math.min(CHUNK, size - from)) {
      if (missed !== null) writers.push(...fromSite(disk, init, size, missed, at));
      missed = null;
      const piece = blob.slice(at - from, until - from);
      writers.push((writable) => piece.stream().pipeTo(writable, OPEN));
    } else missed ??= at;
    at = until;
  }
  if (missed !== null) writers.push(...fromSite(disk, init, size, missed, end));
  return Promise.all(writers);
};

export const fetchPieces = async (url, init) => {
  const size = import.meta.env.THEBIRD_IMAGE_SIZE;
  const [disk] = url.split('?');
  const range = RANGE.exec(init?.headers?.range);
  if (!size || !range || !disk.endsWith('.erofs')) return fetch(url, init);
  const start = Number(range[1]);
  const end = Math.min(size, Number(range[2]) + 1);
  const writers = await writersOf(disk, init, size, start, end);
  const { readable, writable } = new TransformStream();
  (async () => {
    for (const write of writers) await write(writable);
    await writable.close();
  })().catch((error) => writable.abort(error).catch(() => {}));
  return new Response(readable, { status: 206, headers: { 'content-range': `bytes ${start}-${end - 1}/${size}` } });
};
