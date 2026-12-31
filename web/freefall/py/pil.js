import { Exception, NotImplementedError, OSError, TypeError, ValueError, cls, takeKw, toTuple, tup } from './core.js';
import { decodeJpeg, encodeJpeg, zlibSync } from '../../vendor/freefall-deps/freefall-deps.js';

const DecompressionBombError = cls(class DecompressionBombError extends Exception {});
const UnidentifiedImageError = cls(class UnidentifiedImageError extends OSError {});
const MAX_IMAGE_PIXELS = 89478485;
const BANDS = { L: 1, RGB: 3, RGBA: 4 };
const luma = (r, g, b) => (r * 19595 + g * 38470 + b * 7471 + 0x8000) >> 16;

const jpegSize = (data) => {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (data[at + 5] << 8) | data[at + 6], width: (data[at + 7] << 8) | data[at + 8], mode: data[at + 9] === 1 ? 'L' : 'RGB' };
    }
    at += 2 + ((data[at + 2] << 8) | data[at + 3]);
  }
  return null;
};

const crc = (() => {
  const table = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  return (bytes) => {
    let c = 0xffffffff;
    for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
})();
const chunk = (type, body) => {
  const out = new Uint8Array(body.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  out.set(body, 8);
  view.setUint32(body.length + 8, crc(out.subarray(4, body.length + 8)));
  return out;
};
const png = (image) => {
  const { width, height, mode, data } = image;
  const bands = BANDS[mode];
  const stride = width * bands;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 1;
    for (let x = 0; x < stride; x++) raw[y * (stride + 1) + 1 + x] = (data[y * stride + x] - (x >= bands ? data[y * stride + x - bands] : 0)) & 255;
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, mode === 'L' ? 0 : mode === 'RGB' ? 2 : 6, 0, 0, 0], 8);
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', header), chunk('IDAT', zlibSync(raw, { level: 6 })), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const PRECISION = 22;
const coefficients = (input, output) => {
  const scale = input / output;
  const filterScale = Math.max(scale, 1);
  const support = filterScale;
  const ksize = Math.ceil(support) * 2 + 1;
  const bounds = [];
  const weights = new Int32Array(output * ksize);
  for (let out = 0; out < output; out++) {
    const center = (out + 0.5) * scale;
    const first = Math.max(0, Math.trunc(center - support + 0.5));
    const count = Math.min(input, Math.trunc(center + support + 0.5)) - first;
    const k = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      let x = Math.abs((i + first - center + 0.5) / filterScale);
      x = x < 1 ? 1 - x : 0;
      k.push(x);
      total += x;
    }
    for (let i = 0; i < count; i++) {
      const w = total ? k[i] / total : 0;
      weights[out * ksize + i] = Math.trunc((w < 0 ? -0.5 : 0.5) + w * (1 << PRECISION));
    }
    bounds.push([first, count]);
  }
  return { ksize, bounds, weights };
};
const pass = (data, width, height, bands, size, horizontal) => {
  const input = horizontal ? width : height;
  const { ksize, bounds, weights } = coefficients(input, size);
  const outWidth = horizontal ? size : width;
  const outHeight = horizontal ? height : size;
  const out = new Uint8Array(outWidth * outHeight * bands);
  const step = horizontal ? bands : width * bands;
  for (let y = 0; y < outHeight; y++)
    for (let x = 0; x < outWidth; x++) {
      const [first, count] = bounds[horizontal ? x : y];
      const offset = (horizontal ? x : y) * ksize;
      const base = horizontal ? (y * width + first) * bands : (first * width + x) * bands;
      for (let c = 0; c < bands; c++) {
        let sum = 1 << (PRECISION - 1);
        for (let i = 0; i < count; i++) sum += data[base + i * step + c] * weights[offset + i];
        const value = sum >> PRECISION;
        out[(y * outWidth + x) * bands + c] = value < 0 ? 0 : value > 255 ? 255 : value;
      }
    }
  return out;
};

class PILImage {
  constructor(mode, width, height, data, source = null) {
    this.mode = mode;
    this.width = width;
    this.height = height;
    this.pixels = data;
    this.source = source;
    this.format = source ? 'JPEG' : null;
  }
  get size() {
    return tup(this.width, this.height);
  }
  paste(source, box = null, mask = null) {
    const at = box === null ? null : [...box];
    const image = source instanceof PILImage ? (source.mode === this.mode ? source : source.convert(this.mode)) : null;
    const x0 = at ? at[0] : 0;
    const y0 = at ? at[1] : 0;
    const width = at?.length === 4 ? at[2] - x0 : image ? image.width : this.width - x0;
    const height = at?.length === 4 ? at[3] - y0 : image ? image.height : this.height - y0;
    if (image && (width !== image.width || height !== image.height)) throw new ValueError('images do not match');
    if (mask !== null && (mask.width !== width || mask.height !== height)) throw new ValueError('images do not match');
    const bands = BANDS[this.mode];
    const color = image ? null : ink(this.mode, source);
    const from = image?.data;
    const into = this.data;
    const coverage = mask?.data;
    const step = mask ? BANDS[mask.mode] : 0;
    for (let y = Math.max(0, -y0); y < Math.min(height, this.height - y0); y++)
      for (let x = Math.max(0, -x0); x < Math.min(width, this.width - x0); x++) {
        const share = coverage ? coverage[(y * width + x) * step + step - 1] : 255;
        for (let c = 0; c < bands; c++) {
          const out = ((y0 + y) * this.width + x0 + x) * bands + c;
          const tone = image ? from[(y * width + x) * bands + c] : color[c];
          const mixed = tone * share + into[out] * (255 - share) + 128;
          into[out] = ((mixed >> 8) + mixed) >> 8;
        }
      }
  }
  get data() {
    if (!this.pixels) this.load();
    return this.pixels;
  }
  load() {
    if (this.pixels) return;
    let decoded;
    try {
      decoded = decodeJpeg(this.source, { useTArray: true, formatAsRGBA: true, tolerantDecoding: true, maxResolutionInMP: 200, maxMemoryUsageInMB: 2048 });
    } catch (error) {
      throw new OSError(`broken data stream when reading image file: ${error.message}`);
    }
    const bands = BANDS[this.mode];
    const out = new Uint8Array(this.width * this.height * bands);
    for (let i = 0; i < this.width * this.height; i++) for (let c = 0; c < bands; c++) out[i * bands + c] = decoded.data[i * 4 + c];
    this.pixels = out;
  }
  copy() {
    return new PILImage(this.mode, this.width, this.height, this.data.slice());
  }
  close() {}
  __enter__() {
    return this;
  }
  __exit__() {}
  tobytes() {
    return this.data.slice();
  }
  crop(box) {
    const [left, top, right, bottom] = [...box].map((v) => Math.round(v));
    if (right < left) throw new ValueError("Coordinate 'right' is less than 'left'");
    if (bottom < top) throw new ValueError("Coordinate 'lower' is less than 'upper'");
    const width = right - left;
    const height = bottom - top;
    const bands = BANDS[this.mode];
    const data = this.data;
    const out = new Uint8Array(width * height * bands);
    const from = Math.max(0, left);
    const to = Math.min(this.width, right);
    for (let y = Math.max(0, top); y < Math.min(this.height, bottom); y++)
      if (to > from) out.set(data.subarray((y * this.width + from) * bands, (y * this.width + to) * bands), ((y - top) * width + from - left) * bands);
    return new PILImage(this.mode, width, height, out);
  }
  convert(mode) {
    if (!(mode in BANDS)) throw new ValueError(`conversion to ${mode} is not supported`);
    if (mode === this.mode) return this.copy();
    const from = BANDS[this.mode];
    const to = BANDS[mode];
    const data = this.data;
    const count = this.width * this.height;
    const out = new Uint8Array(count * to);
    for (let i = 0; i < count; i++) {
      const r = data[i * from];
      const g = from === 1 ? r : data[i * from + 1];
      const b = from === 1 ? r : data[i * from + 2];
      if (to === 1) out[i] = luma(r, g, b);
      else {
        out[i * to] = r;
        out[i * to + 1] = g;
        out[i * to + 2] = b;
        if (to === 4) out[i * to + 3] = from === 4 ? data[i * from + 3] : 255;
      }
    }
    return new PILImage(mode, this.width, this.height, out);
  }
  resize(size) {
    const [width, height] = [...size];
    if (width <= 0 || height <= 0) throw new ValueError('height and width must be > 0');
    const bands = BANDS[this.mode];
    let data = this.data;
    if (width !== this.width) data = pass(data, this.width, this.height, bands, width, true);
    if (height !== this.height) data = pass(data, width, this.height, bands, height, false);
    return new PILImage(this.mode, width, height, data === this.data ? data.slice() : data);
  }
  reduce(factor) {
    const [across, down] = typeof factor === 'number' ? [factor, factor] : [...factor];
    if (across < 1 || down < 1) throw new ValueError('scale must be > 0');
    const bands = BANDS[this.mode];
    const width = Math.floor((this.width + across - 1) / across);
    const height = Math.floor((this.height + down - 1) / down);
    const out = new Uint8Array(width * height * bands);
    const data = this.data;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const right = Math.min(this.width, (x + 1) * across);
        const bottom = Math.min(this.height, (y + 1) * down);
        const count = (right - x * across) * (bottom - y * down);
        for (let c = 0; c < bands; c++) {
          let sum = count >> 1;
          for (let v = y * down; v < bottom; v++) for (let u = x * across; u < right; u++) sum += data[(v * this.width + u) * bands + c];
          out[(y * width + x) * bands + c] = Math.floor((sum * Math.floor(16777216 / count)) / 16777216);
        }
      }
    return new PILImage(this.mode, width, height, out);
  }
  thumbnail(size) {
    let [x, y] = [...size].map(Math.floor);
    if (x >= this.width && y >= this.height) return;
    const aspect = this.width / this.height;
    const rounded = (value, error) => Math.max(error(Math.ceil(value)) < error(Math.floor(value)) ? Math.ceil(value) : Math.floor(value), 1);
    if (x / y >= aspect) x = rounded(y * aspect, (n) => Math.abs(aspect - n / y));
    else y = rounded(x / aspect, (n) => (n === 0 ? 0 : Math.abs(aspect - x / n)));
    const small = this.resize(tup(x, y));
    this.pixels = small.data;
    this.width = small.width;
    this.height = small.height;
    this.source = null;
  }
  point(map) {
    const table = new Uint8Array(256 * BANDS[this.mode]);
    for (let i = 0; i < table.length; i++) table[i] = Math.max(0, Math.min(255, Math.trunc(Number(map(i % 256)))));
    const bands = BANDS[this.mode];
    const data = this.data;
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = table[(i % bands) * 256 + data[i]];
    return new PILImage(this.mode, this.width, this.height, out);
  }
  histogram() {
    const bands = BANDS[this.mode];
    const out = Array(256 * bands).fill(0);
    const data = this.data;
    for (let i = 0; i < data.length; i++) out[(i % bands) * 256 + data[i]]++;
    return out;
  }
  getextrema() {
    const bands = BANDS[this.mode];
    const data = this.data;
    const found = Array.from({ length: bands }, () => [255, 0]);
    for (let i = 0; i < data.length; i++) {
      const band = found[i % bands];
      if (data[i] < band[0]) band[0] = data[i];
      if (data[i] > band[1]) band[1] = data[i];
    }
    return bands === 1 ? toTuple(found[0]) : toTuple(found.map((b) => toTuple(b)));
  }
  getbbox() {
    const bands = BANDS[this.mode];
    const data = this.data;
    let left = this.width;
    let top = this.height;
    let right = 0;
    let bottom = 0;
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) {
        const at = (y * this.width + x) * bands;
        let lit = false;
        for (let c = 0; c < bands; c++) lit ||= data[at + c] !== 0;
        if (!lit) continue;
        if (x < left) left = x;
        if (x >= right) right = x + 1;
        if (y < top) top = y;
        bottom = y + 1;
      }
    return right ? tup(left, top, right, bottom) : null;
  }
  getpixel(at) {
    const [x, y] = [...at];
    const bands = BANDS[this.mode];
    const start = (y * this.width + x) * bands;
    return bands === 1 ? this.data[start] : toTuple([...this.data.subarray(start, start + bands)]);
  }
  putpixel(at, color) {
    const [x, y] = [...at];
    paint(this, x, y, ink(this.mode, color));
  }
  save(target, ...args) {
    const named = takeKw(args) ?? {};
    const format = String(args[0] ?? named.format ?? (typeof target === 'string' ? target.split('.').pop() : '')).toUpperCase();
    let bytes;
    if (format === 'PNG') bytes = png(this);
    else if (format === 'JPEG' || format === 'JPG') {
      if (this.mode === 'RGBA') throw new OSError('cannot write mode RGBA as JPEG');
      const rgba = this.convert('RGBA');
      bytes = encodeJpeg({ data: rgba.data, width: this.width, height: this.height }, named.quality ?? 75).data;
    } else throw new ValueError(`unknown file extension: ${format}`);
    target.write(new Uint8Array(bytes));
  }
}

const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff', yellow: '#ffff00', cyan: '#00ffff', magenta: '#ff00ff', gray: '#808080', grey: '#808080', silver: '#c0c0c0', maroon: '#800000', olive: '#808000', navy: '#000080', purple: '#800080', teal: '#008080', orange: '#ffa500', pink: '#ffc0cb', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9', darkgrey: '#a9a9a9', brown: '#a52a2a' };
const parseColor = (text) => {
  const hex = (NAMED[text.toLowerCase()] ?? text).match(/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/)?.[1];
  if (!hex) throw new ValueError(`unknown color specifier: '${text}'`);
  const wide = hex.length > 4 ? hex : [...hex].map((c) => c + c).join('');
  return wide.match(/../g).map((pair) => parseInt(pair, 16));
};
const ink = (mode, given) => {
  const color = typeof given === 'string' ? parseColor(given) : given;
  if (typeof color === 'number') return mode === 'L' ? [color] : [color, color, color, 255].slice(0, BANDS[mode]);
  const parts = [...color];
  if (mode === 'L') return [luma(parts[0], parts[1], parts[2])];
  if (mode === 'RGBA' && parts.length === 3) parts.push(255);
  return parts.slice(0, BANDS[mode]);
};
const paint = (image, x, y, color) => {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const bands = BANDS[image.mode];
  for (let c = 0; c < bands; c++) image.data[(y * image.width + x) * bands + c] = color[c];
};
const line = (image, [x0, y0], [x1, y1], color) => {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  for (let x = x0, y = y0; ; ) {
    paint(image, x, y, color);
    if (x === x1 && y === y1) return;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
};

class PILDraw {
  constructor(image) {
    this.image = image;
  }
  text() {
    throw new NotImplementedError('ImageDraw.text needs fonts, which are not here');
  }
  rectangle(box, ...args) {
    const named = takeKw(args) ?? {};
    const flat = [...box].flatMap((v) => (typeof v === 'number' ? [v] : [...v]));
    const [x0, y0, x1, y1] = flat.map((v) => Math.round(v));
    if (x1 < x0) throw new ValueError('x1 must be greater than or equal to x0');
    if (y1 < y0) throw new ValueError('y1 must be greater than or equal to y0');
    const fill = args[0] ?? named.fill ?? null;
    const outline = args[1] ?? named.outline ?? null;
    const image = this.image;
    if (fill !== null) {
      const color = ink(image.mode, fill);
      for (let y = Math.max(0, y0); y <= Math.min(image.height - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(image.width - 1, x1); x++) paint(image, x, y, color);
    }
    if (outline !== null) {
      const color = ink(image.mode, outline);
      for (const [a, b] of [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]]) line(image, a, b, color);
    }
  }
  polygon(points, ...args) {
    const named = takeKw(args) ?? {};
    const fill = args[0] ?? named.fill ?? null;
    const outline = args[1] ?? named.outline ?? null;
    const vertices = [...points].map((p) => [...p].map((v) => Math.round(v)));
    const image = this.image;
    if (fill !== null) {
      const color = ink(image.mode, fill);
      const top = Math.max(0, Math.min(...vertices.map((p) => p[1])));
      const bottom = Math.min(image.height - 1, Math.max(...vertices.map((p) => p[1])));
      for (let y = top; y <= bottom; y++) {
        const crossings = [];
        vertices.forEach(([x0, y0], i) => {
          const [x1, y1] = vertices[(i + 1) % vertices.length];
          if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) crossings.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        });
        crossings.sort((a, b) => a - b);
        for (let i = 0; i + 1 < crossings.length; i += 2) for (let x = Math.round(crossings[i]); x <= Math.round(crossings[i + 1]); x++) paint(image, x, y, color);
      }
    }
    const edge = outline ?? fill;
    if (edge !== null) {
      const color = ink(image.mode, edge);
      vertices.forEach((from, i) => line(image, from, vertices[(i + 1) % vertices.length], color));
    }
  }
}

const create = (mode, size, color = 0) => {
  if (!(mode in BANDS)) throw new ValueError(`unrecognized image mode: ${mode}`);
  const [width, height] = [...size];
  if (width < 0 || height < 0) throw new ValueError('Width and height must be >= 0');
  const out = new PILImage(mode, width, height, new Uint8Array(width * height * BANDS[mode]));
  if (color !== null && color !== 0) {
    const values = ink(mode, color);
    for (let i = 0; i < out.pixels.length; i++) out.pixels[i] = values[i % values.length];
  }
  return out;
};
const open = (source, ...args) => {
  takeKw(args);
  const data = typeof source.read === 'function' ? source.read() : source;
  if (!(data instanceof Uint8Array)) throw new TypeError('expected an image file');
  const info = jpegSize(data);
  if (!info || !info.width || !info.height) throw new UnidentifiedImageError('cannot identify image file');
  if (info.width * info.height > 2 * MAX_IMAGE_PIXELS) throw new DecompressionBombError('Image size exceeds limit, could be decompression bomb DOS attack.');
  return new PILImage(info.mode, info.width, info.height, null, data);
};

export const Image = { open, new: create, Image: PILImage, DecompressionBombError, UnidentifiedImageError, MAX_IMAGE_PIXELS, Resampling: { NEAREST: 0, BILINEAR: 2, BICUBIC: 3, LANCZOS: 1 } };
const same = (a, b, op) => {
  if (a.mode !== b.mode) throw new ValueError('images do not match');
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const bands = BANDS[a.mode];
  const left = a.data;
  const right = b.data;
  const out = new Uint8Array(width * height * bands);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width * bands; x++) out[y * width * bands + x] = op(left[y * a.width * bands + x], right[y * b.width * bands + x]);
  return new PILImage(a.mode, width, height, out);
};
export const ImageChops = {
  difference: (a, b) => same(a, b, (x, y) => Math.abs(x - y)),
  multiply: (a, b) => same(a, b, (x, y) => Math.trunc((x * y) / 255)),
};
const Stat = (image) => {
  const histogram = image.histogram();
  const bands = BANDS[image.mode];
  const count = [];
  const mean = [];
  const sum = [];
  for (let b = 0; b < bands; b++) {
    const slice = histogram.slice(b * 256, b * 256 + 256);
    const n = slice.reduce((a, c) => a + c, 0);
    const total = slice.reduce((a, c, v) => a + c * v, 0);
    count.push(n);
    sum.push(total);
    mean.push(total / n);
  }
  return { count, sum, mean };
};
export const ImageStat = { Stat };
export const ImageDraw = { Draw: (image) => new PILDraw(image) };
