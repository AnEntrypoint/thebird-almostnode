import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as array from "../../py/array.js";
import * as asyncio from "../../py/asyncio.js";
import * as os from "../../py/os.js";
import * as wave from "../../py/wave.js";
import { Path } from "../../py/pathlib.js";
import { monotonic } from "../../py/time.js";
export const __name__ = "freefall.audio.sources";
export let CHUNK_MS;
CHUNK_MS = 30;
export function _mix_wav(data, channels, rate) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data, channels, rate] = $.bindKw(arguments, ["data", "channels", "rate"]);
  let samples, frames, mixed, energy, loudest, residual, selected, heard_speech;
  heard_speech = $.module("freefall.audio.utterance").heard_speech;
  samples = $.memoryview(data).cast("h");
  frames = $.range(0, $.len(samples), channels);
  mixed = array.array("h", (function* ($first) { for (const i of $.iter($first)) { yield $.floordiv($.sum($.slice(samples, i, $.add(i, channels))), channels); } })($.iter(frames))).tobytes();
  if ((!$.t(mixed) || $.t(heard_speech(mixed, rate)))) {
    return mixed;
  }
  energy = (() => { const $r = []; for (const c of $.iter($.range(channels))) { $r.push($.sum((function* ($first) { for (const x of $.iter($first)) { yield $.mul(x, x); } })($.iter($.slice(samples, c, null, channels))))); } return $r; })();
  loudest = $.max($.range(channels), $.kw({ key: $.attr(energy, "__getitem__") }));
  if (!$.t($.getitem(energy, loudest))) {
    return mixed;
  }
  residual = $.sum((function* ($first) { for (const i of $.iter($first)) { yield ($.sum($.slice(samples, i, $.add(i, channels))) ** 2); } })($.iter(frames)));
  if ($.gt($.mul(residual, 100), $.getitem(energy, loudest))) {
    return mixed;
  }
  selected = $.slice(samples, loudest, null, channels).tobytes();
  return ($.t(heard_speech(selected, rate)) ? selected : mixed);
}
export function read_wav(path) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path] = $.bindKw(arguments, ["path"]);
  let w, rate, ch, frames, data, $t1, $t2, $t3;
  $t1 = wave.open($.str(path), "rb");
  w = $.enter($t1);
  $t2 = true;
  try {
    if (!$.eq(w.getsampwidth(), 2)) {
      throw $.ValueError("only 16-bit PCM WAV is supported");
    }
    rate = w.getframerate();
    if ($.le(rate, 0)) {
      throw $.ValueError("WAV sample rate must be positive");
    }
    ch = w.getnchannels();
    frames = w.getnframes();
    data = w.readframes(frames);
    if (!$.eq($.len(data), $.mul($.mul(frames, ch), 2))) {
      throw $.ValueError("truncated PCM WAV: audio ends before the declared frame count");
    }
    if ($.t(w.readframes(1))) {
      throw $.ValueError("truncated PCM WAV: incomplete final frame");
    }
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  return $.tup(($.eq(ch, 1) ? data : _mix_wav(data, ch, rate)), rate);
}
export function write_wav(path, pcm, rate) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path, pcm, rate] = $.bindKw(arguments, ["path", "pcm", "rate"]);
  let w, $t1, $t2, $t3;
  if ($.le(rate, 0)) {
    throw $.ValueError("WAV sample rate must be positive");
  }
  if ($.t($.mod($.len(pcm), 2, $.percent))) {
    throw $.ValueError("PCM16 audio must contain whole samples");
  }
  $t1 = wave.open($.str(path), "wb");
  w = $.enter($t1);
  $t2 = true;
  try {
    w.setnchannels(1);
    w.setsampwidth(2);
    w.setframerate(rate);
    w.writeframes(pcm);
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function resample(pcm, src, dst) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, src, dst] = $.bindKw(arguments, ["pcm", "src", "dst"]);
  let s, n, step, out, i, a, b, pos, j, frac;
  if ($.eq(src, dst)) {
    return pcm;
  }
  s = array.array("h");
  s.frombytes(pcm);
  n = $.int($.truediv($.mul($.len(s), dst), src));
  if ((($.gt(src, dst) && $.gt(dst, 0)) && $.eq($.mod(src, dst, $.percent), 0))) {
    step = $.floordiv(src, dst);
    return $.slice(s, null, $.mul(n, step), step).tobytes();
  }
  out = $.mul(array.array("h", [0]), n);
  if ($.eq($.mul(2, src), $.mul(3, dst))) {
    $.setSlice(out, null, null, $.slice(s, null, -1, 3), 2);
    for ([i, a, b] of $.iter($.zip($.range(1, n, 2), $.slice(s, 1, null, 3), $.slice(s, 2, null, 3)))) {
      $.setitem(out, i, $.int($.truediv($.add(a, b), 2)));
    }
    return out.tobytes();
  }
  for (i of $.iter($.range(n))) {
    pos = $.truediv($.mul(i, src), dst);
    j = $.int(pos);
    frac = $.sub(pos, j);
    a = ($.lt(j, $.len(s)) ? $.getitem(s, j) : 0);
    b = ($.lt($.add(j, 1), $.len(s)) ? $.getitem(s, $.add(j, 1)) : a);
    $.setitem(out, i, $.int($.add(a, $.mul($.sub(b, a), frac))));
  }
  return out.tobytes();
}
const $default1_chunk_ms = CHUNK_MS;
export function wav_chunks(path, realtime, chunk_ms) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path, realtime, chunk_ms] = $.bindKw(arguments, ["path", "realtime", "chunk_ms"]);
  if (realtime === undefined) realtime = true;
  if (chunk_ms === undefined) chunk_ms = $default1_chunk_ms;
  return $aio.agen((function* () {
    let source, pcm, rate, exc, step, started, i, deadline, $t1;
    source = ($m.startswith($.str(path), $.tup("~/", $.add("~", os.sep))) ? Path(path).expanduser() : path);
    try {
      [pcm, rate] = $.unpack(read_wav(source), 2);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError)) {
        exc = $e;
        if ($.eq(exc.filename, $.str(source))) {
          exc.filename = $.str(path);
        }
        throw $e;
      } else {
        throw $e1;
      }
    }
    step = $.mul($.max(1, $.floordiv($.mul(rate, chunk_ms), 1000)), 2);
    started = ($.t(realtime) ? monotonic() : 0.0);
    for (i of $.iter($.range(0, $.len(pcm), step))) {
      if ($.t(realtime)) {
        deadline = $.add(started, $.truediv($.min($.add(i, step), $.len(pcm)), $.mul(2, rate)));
        yield* asyncio.sleep($.max(0.0, $.sub(deadline, monotonic())));
      }
      yield $aio.item($.tup($.slice(pcm, i, $.add(i, step)), rate));
    }
  }).call(this));
}
const $default2_chunk_ms = CHUNK_MS;
export function mic_chunks(rate, chunk_ms) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rate, chunk_ms] = $.bindKw(arguments, ["rate", "chunk_ms"]);
  if (rate === undefined) rate = 16000;
  if (chunk_ms === undefined) chunk_ms = $default2_chunk_ms;
  return $aio.agen((function* () {
    let exc, loop, q, cb, blocksize, sd, $t1, $t2, $t3, $t4;
    try {
      sd = $.installed("sounddevice");
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.ImportError)) {
        exc = $e;
        throw $.thrown($.RuntimeError("live mic needs the voice extra: pip install 'freefall[voice]'"), exc);
      } else {
        throw $e1;
      }
    }
    loop = asyncio.get_running_loop();
    q = asyncio.Queue();
    cb = function cb(indata, frames, t, status) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [indata, frames, t, status] = $.bindKw(arguments, ["indata", "frames", "t", "status"]);
      loop.call_soon_threadsafe($.attr(q, "put_nowait"), $.bytes(indata));
    };
    blocksize = $.floordiv($.mul(rate, chunk_ms), 1000);
    $t2 = sd.RawInputStream($.kw({ samplerate: rate, channels: 1, dtype: "int16", blocksize, callback: cb }));
    $.enter($t2);
    $t3 = true;
    try {
      while (true) {
        yield $aio.item($.tup((yield* q.get()), rate));
      }
    } catch ($e4) {
      $t3 = false;
      if (!$.t($t2.__exit__($.exc($e4).constructor, $.exc($e4), null))) throw $e4;
    } finally {
      if ($t3) $t2.__exit__(null, null, null);
    }
  }).call(this));
}
export const $set = (name, value) => {
  switch (name) {
    case "_mix_wav": _mix_wav = value; break;
    case "read_wav": read_wav = value; break;
    case "write_wav": write_wav = value; break;
    case "resample": resample = value; break;
    case "wav_chunks": wav_chunks = value; break;
    case "mic_chunks": mic_chunks = value; break;
    case "CHUNK_MS": CHUNK_MS = value; break;
    default: throw new $.AttributeError(name);
  }
};
