const PIECE = 4 * 1024 * 1024;
const RANGE = /^bytes=(\d+)-(\d+)$/;
const OPEN = { preventClose: true };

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

export const fetchPieces = async (url, init) => {
  const size = import.meta.env.THEBIRD_IMAGE_SIZE;
  const [folder] = url.split('?');
  const range = RANGE.exec(init?.headers?.range);
  if (!size || !range || !folder.endsWith('.erofs')) return fetch(url, init);
  const start = Number(range[1]);
  const end = Math.min(size, Number(range[2]) + 1);
  const pieces = await Promise.all(piecesOf(size).flatMap(([from, to], number) => (from < end && to > start
    ? [pieceOf(`${folder}/${number}`, init, to - from, Math.max(start, from) - from, Math.min(end, to) - from)]
    : [])));
  const { readable, writable } = new TransformStream();
  (async () => {
    for (const write of pieces) await write(writable);
    await writable.close();
  })().catch((error) => writable.abort(error).catch(() => {}));
  return new Response(readable, { status: 206, headers: { 'content-range': `bytes ${start}-${end - 1}/${size}` } });
};
