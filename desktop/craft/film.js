import { ADTS, BufferSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSample, VideoSampleSource } from 'mediabunny';
import { FILM_PART } from './video.js';

const TICKS = 254_016_000_000;
const AAC_DELAY = 1024;

const soundOf = async (bytes) => {
  const track = await new Input({ formats: [ADTS], source: new BufferSource(bytes) }).getPrimaryAudioTrack();
  const decoderConfig = await track.getDecoderConfig();
  const source = new EncodedAudioPacketSource('aac');
  return { source, async add() {
    for await (const packet of new EncodedPacketSink(track).packets()) await source.add(packet.clone({ timestamp: packet.timestamp - AAC_DELAY / decoderConfig.sampleRate }), { decoderConfig });
    source.close();
  } };
};

const rateOf = (shown) => [Math.round(shown), Math.round(shown) * 1000 / 1001].find((rate) => Math.abs(rate - shown) < 0.001) ?? shown;

export const makeMp4 = async (app, { frames, output, range, settings }, tell, signal) => {
  const step = TICKS / rateOf(Number(output.fps));
  const seconds = (number) => number * step / TICKS;
  const make = async (format, from, to) => {
    const { result } = await app.execute('file.exportMedia', { path: `/files/${FILM_PART}.${format}`, settings: { ...settings, format, captionSidecar: null }, range: 'custom', startTime: Math.round(range.start + from * step), endTime: Math.round(range.start + to * step), wait: true });
    return app.readFile(result.path);
  };

  const film = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const pictures = new VideoSampleSource({ codec: 'avc', bitrate: output.targetKbps ? output.targetKbps * 1000 : QUALITY_HIGH, keyFrameInterval: seconds(output.keyframeDistance) });
  film.addVideoTrack(pictures, { frameRate: 1 / seconds(1) });
  const sound = settings.includeAudio && await soundOf(await make('aac', 0, frames));
  if (sound) film.addAudioTrack(sound.source);
  await film.start();
  if (sound) await sound.add();
  for (let number = 0; number < frames; number++) {
    signal.throwIfAborted();
    const picture = await createImageBitmap(new Blob([await make('png', number, number + 1)]));
    const sample = new VideoSample(picture, { timestamp: seconds(number), duration: seconds(1) });
    await pictures.add(sample);
    sample.close();
    picture.close();
    tell(number + 1, frames);
  }
  await film.finalize();
  return film.target.buffer;
};
