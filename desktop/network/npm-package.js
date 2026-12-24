const REGISTRY = 'https://registry.npmjs.org/';

const ask = async (url, signal) => {
  const response = await fetch(url, { signal, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
};

const counted = (size, tell) => {
  let taken = 0;
  let last;
  return new TransformStream({
    transform(bytes, out) {
      out.enqueue(bytes);
      taken += bytes.length;
      const percent = Math.floor(100 * taken / size);
      if (percent !== last) tell(`\r${last = percent} %${percent === 100 ? '\n' : ''}`);
    },
  });
};

export const npmPackage = async ({ args: [name], stdout, stderr, isTTY, signal }) => {
  const { dist } = await (await ask(`${REGISTRY}${name}`, signal)).json();
  const { headers, body } = await ask(dist.tarball, signal);
  const size = Number(headers.get('content-length'));
  const screen = stderr.getWriter();
  const text = new TextEncoder();
  const tell = (line) => size && isTTY.stderr && screen.write(text.encode(line));
  const [checked, used] = body.pipeThrough(counted(size, tell)).tee();
  const [bytes] = await Promise.all([new Response(checked).arrayBuffer(), used.pipeThrough(new DecompressionStream('gzip')).pipeTo(stdout)]);
  const sum = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-512', bytes))));
  if (dist.integrity !== `sha512-${sum}`) throw new Error(`${name}: the download is damaged`);
};
