const PICTURES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const SPACES = { 'Display P3': 'display-p3', sRGB: 'srgb' };
const PLANES = { 1: 1, 3: 3 };
const EXIF = 1058;
const PROFILE = 1039;

const withExif = (jpeg, exif) => {
  const size = exif.length + 8;
  return exif.length === 0 || size > 0xffff ? jpeg : new Blob([jpeg.slice(0, 2), new Uint8Array([0xff, 0xe1, size >> 8, size & 0xff]), 'Exif\0\0', exif, jpeg.slice(2)]);
};

const picture = (type) => async (_page, buffer) => {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const [channels, height, width, depth, planes] = [view.getUint16(12), view.getUint32(14), view.getUint32(18), view.getUint16(22), PLANES[view.getUint16(24)]];
  let at = 30 + view.getUint32(26);
  const layers = at + 4 + view.getUint32(at);
  const resources = new Map();
  for (at += 4; at < layers;) {
    const start = at + 10 + ((bytes[at + 6] + 2) & ~1);
    const size = view.getUint32(start - 4);
    resources.set(view.getUint16(at + 4), bytes.subarray(start, start + size));
    at = start + size + (size & 1);
  }
  const profile = new TextDecoder('latin1').decode(resources.get(PROFILE)).replaceAll('\0', '');
  const colorSpace = profile ? SPACES[Object.keys(SPACES).find((name) => profile.includes(name))] : 'srgb';
  at = layers + 4 + view.getUint32(layers);
  if (depth !== 8 || !planes || !colorSpace || view.getUint16(at) !== 1) throw new Error(`only an 8 bit picture in RGB or grey can be written as ${type}`);

  const size = width * height;
  const unpacked = new Uint8Array(size * channels);
  at += 2 + 2 * height * channels;
  for (let filled = 0; filled < unpacked.length;) {
    const run = view.getInt8(at++);
    if (run >= 0) unpacked.set(bytes.subarray(at, at += run + 1), filled);
    else unpacked.fill(bytes[at++], filled, filled + 1 - run);
    filled += Math.abs(run) + 1;
  }
  const seeThrough = type !== PICTURES.jpg && channels > planes && view.getInt16(layers + 8) < 0;
  const image = new ImageData(width, height, { colorSpace });
  for (let pixel = 0; pixel < size; pixel++) {
    const alpha = seeThrough ? unpacked[planes * size + pixel] : 255;
    for (let color = 0; color < 3; color++) image.data[4 * pixel + color] = 255 - (255 - unpacked[(color % planes) * size + pixel]) * 255 / alpha;
    image.data[4 * pixel + 3] = alpha;
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d', { colorSpace }).putImageData(image, 0, 0);
  const blob = await canvas.convertToBlob({ type, quality: 0.95 });
  return (type === PICTURES.jpg ? withExif(blob, resources.get(EXIF) ?? []) : blob).arrayBuffer();
};

const table = (format) => async (page) => Uint8Array.from(atob((await page.gridcraft.execute('file.saveBytes', { format })).base64), (letter) => letter.charCodeAt(0)).buffer;

export const CONVERTS = {
  gridcraft: { native: 'xlsx', csv: table('csv'), tsv: table('tsv') },
  photocraft: { native: 'psd', ...Object.fromEntries(Object.entries(PICTURES).map(([ending, type]) => [ending, picture(type)])) },
};
