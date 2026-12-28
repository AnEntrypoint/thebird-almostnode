import { KW } from 'unkernel-page/kw.ts';

const READER = ['-u', '-I', '/opt/thebird/freefall/elements.py'];
const READ_MS = 5000;
const MOST = 150;
const SHADOW = 64;

async function* linesOf(stream) {
  const decoder = new TextDecoder();
  let held = '';
  for await (const chunk of stream) {
    const parts = (held + decoder.decode(chunk, { stream: true })).split('\n');
    held = parts.pop();
    yield* parts;
  }
}

export const createReader = () => {
  let running;
  const start = async () => {
    const process = await KW.vm.spawn('python3', READER, { pty: false, user: 'user' });
    return { writer: process.stdin.getWriter(), lines: linesOf(process.stdout) };
  };
  const ask = async () => {
    const { writer, lines } = await (running ??= start());
    await writer.write(new TextEncoder().encode('\n'));
    const { value } = await lines.next();
    return JSON.parse(value);
  };
  const stop = () => {
    running?.then(({ writer }) => writer.close()).catch(() => {});
    running = undefined;
  };
  return {
    stop,
    async read() {
      try {
        return await Promise.race([ask(), new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), READ_MS))]);
      } catch (error) {
        KW.report('warn', `freefall cannot read the elements of the windows: ${error.message}`);
        stop();
        return [];
      }
    },
  };
};

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const place = (surfaces, tops) => {
  const out = [];
  surfaces.forEach((surface, at) => {
    const fits = surface.popup
      ? ({ popup, w, h }) => popup && surface.width - w >= -1 && surface.width - w <= SHADOW && surface.height - h >= -1 && surface.height - h <= SHADOW
      : ({ popup, title, w, h }) => !popup && title === surface.title && Math.abs(w - surface.width) <= 1 && Math.abs(h - surface.height) <= 1;
    const fitting = tops.filter(fits);
    if (!fitting.length || fitting.some((top) => JSON.stringify(top.elements) !== JSON.stringify(fitting[0].elements))) return;
    const [sx, sy] = [surface.w / surface.width, surface.h / surface.height];
    const above = surfaces.slice(at + 1);
    for (const { x, y, w, h, ...rest } of fitting[0].elements) {
      const box = { x: Math.round(surface.x + x * sx), y: Math.round(surface.y + y * sy), w: Math.round(w * sx), h: Math.round(h * sy) };
      if (out.length < MOST && !above.some((upper) => overlap(box, upper))) out.push({ n: out.length + 1, ...rest, ...box });
    }
  });
  return out;
};

export const under = (elements, [x, y]) => elements.filter((e) => x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h).sort((a, b) => a.w * a.h - b.w * b.h || a.n - b.n)[0];

export const identity = (element) => element && JSON.stringify([element.role, element.title, element.x, element.y, element.w, element.h]);
