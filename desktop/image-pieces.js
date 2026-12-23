const PIECE = 4 * 1024 * 1024;
const RANGE = /^bytes=(\d+)-(\d+)$/;

export const piecesOf = (size) => Array.from({ length: Math.ceil(size / PIECE) }, (_, number) => [number * PIECE, Math.min(size, (number + 1) * PIECE)]);

const joined = (responses) => {
  const { readable, writable } = new TransformStream();
  (async () => {
    for (const { body } of responses) await body.pipeTo(writable, { preventClose: true });
    await writable.close();
  })().catch((error) => writable.abort(error).catch(() => {}));
  return readable;
};

const ranged = async (url, init, range) => {
  const ask = (cache) => fetch(url, { ...init, headers: { range }, cache });
  const answer = await ask(init.cache === 'no-store' ? 'no-store' : 'force-cache');
  if (answer.status !== 200) return answer;
  await answer.body.cancel();
  return ask('reload');
};

export const fetchPieces = async (url, init) => {
  const size = import.meta.env.THEBIRD_IMAGE_SIZE;
  const [folder] = url.split('?');
  const range = RANGE.exec(init?.headers?.range);
  if (!size || !range || !folder.endsWith('.erofs')) return fetch(url, init);
  const start = Number(range[1]);
  const end = Math.min(size, Number(range[2]) + 1);
  const responses = await Promise.all(piecesOf(size).flatMap(([from, to], number) => (from < end && to > start
    ? [ranged(`${folder}/${number}`, init, `bytes=${Math.max(start, from) - from}-${Math.min(end, to) - from - 1}`)]
    : [])));
  const refused = responses.find(({ status }) => status !== 206);
  if (refused) return refused;
  return new Response(responses.length === 1 ? responses[0].body : joined(responses), { status: 206, headers: { 'content-range': `bytes ${start}-${end - 1}/${size}` } });
};
