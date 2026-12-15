const TIMESCALE = 90000;
const AVC_CODECS = ['avc1.640033', 'avc1.64002A', 'avc1.4D0033', 'avc1.42E01F'];

const u32 = (value) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const u16 = (value) => [(value >>> 8) & 255, value & 255];
const ascii = (text) => [...text].map((char) => char.charCodeAt(0));
const zeros = (count) => new Array(count).fill(0);

const join = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const box = (type, ...children) => {
  const body = join(children.map((child) => (child instanceof Uint8Array ? child : Uint8Array.from(child))));
  return join([Uint8Array.from([...u32(body.length + 8), ...ascii(type)]), body]);
};

const fullBox = (type, version, flags, ...children) => box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...children);

const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].flatMap(u32);

const runs = (values) => {
  const out = [];
  for (const value of values) {
    if (out.length && out.at(-1)[1] === value) out.at(-1)[0]++;
    else out.push([1, value]);
  }
  return out;
};

const moov = ({ samples, description, width, height, mdatOffset }) => {
  const durations = samples.map((sample) => sample.duration);
  const total = durations.reduce((sum, value) => sum + value, 0);
  const keys = samples.flatMap((sample, index) => (sample.key ? [index + 1] : []));
  const sampleEntry = box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x00480000), u32(0x00480000), u32(0), u16(1), zeros(32), u16(0x18), [255, 255], box('avcC', description));
  const stbl = box('stbl',
    fullBox('stsd', 0, 0, u32(1), sampleEntry),
    fullBox('stts', 0, 0, u32(runs(durations).length), runs(durations).flatMap(([count, delta]) => [...u32(count), ...u32(delta)])),
    fullBox('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
    fullBox('stsc', 0, 0, u32(1), u32(1), u32(samples.length), u32(1)),
    fullBox('stsz', 0, 0, u32(0), u32(samples.length), samples.flatMap((sample) => u32(sample.data.length))),
    fullBox('stco', 0, 0, u32(1), u32(mdatOffset)));
  const minf = box('minf', fullBox('vmhd', 0, 1, zeros(8)), box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))), stbl);
  const mdia = box('mdia', fullBox('mdhd', 0, 0, u32(0), u32(0), u32(TIMESCALE), u32(total), u16(0x55c4), u16(0)), fullBox('hdlr', 0, 0, u32(0), ascii('vide'), zeros(12), [...ascii('VideoHandler'), 0]), minf);
  const trak = box('trak', fullBox('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(total), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width << 16), u32(height << 16)), mdia);
  return box('moov', fullBox('mvhd', 0, 0, u32(0), u32(0), u32(TIMESCALE), u32(total), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2)), trak);
};

export const muxMp4 = ({ samples, description, width, height }) => {
  if (!samples.length) throw new Error('muxMp4: no samples');
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'));
  const moovSize = moov({ samples, description, width, height, mdatOffset: 0 }).length;
  const head = moov({ samples, description, width, height, mdatOffset: ftyp.length + moovSize + 8 });
  return join([ftyp, head, Uint8Array.from([...u32(8 + samples.reduce((sum, sample) => sum + sample.data.length, 0)), ...ascii('mdat')]), ...samples.map((sample) => sample.data)]);
};

const even = (value) => value - (value % 2);

export const canTranscode = (scope = globalThis) => typeof scope.ImageDecoder === 'function' && typeof scope.VideoEncoder === 'function';

export const gifToMp4 = async (bytes, { bitrate = 4_000_000, scope = globalThis } = {}) => {
  if (!canTranscode(scope)) throw new Error('this browser has no ImageDecoder and VideoEncoder (WebCodecs), so a GIF cannot be turned into MP4 here');
  const decoder = new scope.ImageDecoder({ data: bytes, type: 'image/gif' });
  await decoder.tracks.ready;
  const count = decoder.tracks.selectedTrack.frameCount;
  const first = await decoder.decode({ frameIndex: 0 });
  const width = even(first.image.displayWidth);
  const height = even(first.image.displayHeight);
  first.image.close();
  let config;
  for (const codec of AVC_CODECS) {
    const candidate = { codec, width, height, bitrate, framerate: 30, avc: { format: 'avc' } };
    if ((await scope.VideoEncoder.isConfigSupported(candidate)).supported) {
      config = candidate;
      break;
    }
  }
  if (!config) throw new Error('this browser has no H.264 encoder for ' + width + 'x' + height);
  const samples = [];
  let description;
  let failure;
  const encoder = new scope.VideoEncoder({
    output: (chunk, metadata) => {
      if (metadata?.decoderConfig?.description) description = new Uint8Array(metadata.decoderConfig.description);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', timestamp: chunk.timestamp, duration: chunk.duration ?? 0 });
    },
    error: (error) => {
      failure = error;
    },
  });
  encoder.configure(config);
  let clock = 0;
  for (let index = 0; index < count && !failure; index++) {
    const { image } = await decoder.decode({ frameIndex: index });
    const duration = image.duration || 100_000;
    const frame = new scope.VideoFrame(image, { timestamp: clock, duration, visibleRect: { x: 0, y: 0, width, height } });
    encoder.encode(frame, { keyFrame: index % 60 === 0 });
    frame.close();
    image.close();
    clock += duration;
  }
  await encoder.flush();
  encoder.close();
  decoder.close();
  if (failure) throw failure;
  if (!description || !samples.length) throw new Error('the H.264 encoder produced no decoder configuration');
  const ticks = (micro) => Math.round((micro * TIMESCALE) / 1_000_000);
  const timed = samples.map((sample, index) => ({ ...sample, duration: Math.max(1, ticks((samples[index + 1]?.timestamp ?? clock) - sample.timestamp)) }));
  return { bytes: muxMp4({ samples: timed, description, width, height }), width, height, frames: samples.length };
};
