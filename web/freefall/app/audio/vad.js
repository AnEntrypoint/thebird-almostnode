import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as array from "../../py/array.js";
import * as math from "../../py/math.js";
export const __name__ = "freefall.audio.vad";
export let VADEvent, EnergyVAD;
export function rms_dbfs(pcm) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm] = $.bindKw(arguments, ["pcm"]);
  let s, acc;
  s = array.array("h");
  s.frombytes($.slice(pcm, null, $.mul($.floordiv($.len(pcm), 2), 2)));
  if (!$.t(s)) {
    return -120.0;
  }
  acc = $.truediv($.sum((function* ($first) { for (const x of $.iter($first)) { yield $.mul(x, x); } })($.iter(s))), $.len(s));
  if ($.le(acc, 0)) {
    return -120.0;
  }
  return $.mul(20, math.log10($.truediv(math.sqrt(acc), 32768.0)));
}
VADEvent = $.cls(class VADEvent extends $.PyObject {
});
$.dataclass(VADEvent, [["kind"], ["pcm", $.bytesLit("")], ["t", 0.0], ["breaks", $.tup()]], {"floats": ["t"]});
VADEvent.__module__ = "freefall.audio.vad";
EnergyVAD = $.cls(class EnergyVAD extends $.PyObject {
  get _t() {
    const self = this;
    return $.truediv(self._total_samples, self.rate);
  }
  feed(...$args) {
    let [pcm, emit_speech] = $.params($args, ["pcm"], false, ["emit_speech"], false);
    if (emit_speech === undefined) emit_speech = true;
    const self = this;
    let samples, db, voiced, out, escaped;
    if (!$.t(pcm)) {
      return [];
    }
    samples = $.floordiv($.len(pcm), 2);
    self._total_samples = $.iadd(self._total_samples, samples);
    db = rms_dbfs(pcm);
    voiced = $.gt(db, $.max(self.min_db, $.add(self.noise_db, self.margin_db)));
    if ((!$.t(voiced) && !$.t(self._active))) {
      self.noise_db = $.add($.mul(0.95, self.noise_db), $.mul(0.05, db));
    }
    out = [];
    if (!$.t(self._active)) {
      self._pre = $.slice($.add(self._pre, [pcm]), -10);
      self._voiced_samples = ($.t(voiced) ? $.add(self._voiced_samples, samples) : 0);
      self._peak_db = ($.t(voiced) ? $.max(self._peak_db, db) : -120.0);
      if ($.ge($.mul(self._voiced_samples, 1000), $.mul(self.start_ms, self.rate))) {
        self._active = true;
        self._silent_samples = 0;
        self._steady_samples = 0;
        self._buf = $.bytearray($m.join($.bytesLit(""), self._pre));
        self._pre_bytes = $.len(self._buf);
        self._breaks = [];
        $m.append(out, VADEvent("start", $.kw({ t: self._t })));
      }
      return out;
    }
    $m.extend(self._buf, pcm);
    if ($.t(voiced)) {
      self._peak_db = $.max(self._peak_db, db);
    }
    if (($.t(voiced) && $.ge($.mul(self._silent_samples, 1000), $.mul(self.hangover_ms, self.rate)))) {
      $m.append(self._breaks, ($.len(self._buf) - $.len(pcm)));
    }
    self._silent_samples = ($.t(voiced) ? 0 : $.add(self._silent_samples, samples));
    self._steady(db, voiced, samples);
    if ($.t(emit_speech)) {
      $m.append(out, VADEvent("speech", $.bytes(self._buf), self._t, $.tuple(self._breaks)));
    }
    escaped = ($.gt(self.noise_escape_ms, 0) && $.ge($.mul(self._steady_samples, 1000), $.mul(self.noise_escape_ms, self.rate)));
    if ($.t(escaped)) {
      self.noise_db = $.max(self.noise_db, self._steady_hi);
    }
    if ($.t(voiced)) {
      self._verdict = null;
    }
    if (($.t(escaped) || $.ge($.truediv($.truediv($.len(self._buf), 2), self.rate), self.max_utterance_s) || $.t(self._silence_done()))) {
      $m.append(out, VADEvent("end", $.bytes(self._buf), self._t, $.tuple(self._breaks)));
      self._breaks = [];
      self._active = false;
      self._verdict = null;
      self._voiced_samples = 0;
      self._peak_db = -120.0;
      self._buf = $.bytearray();
      self._pre = [];
    }
    return out;
  }
  _silence_done() {
    const self = this;
    let silent_ms, spoken_s, need;
    silent_ms = $.truediv($.mul(self._silent_samples, 1000), self.rate);
    if ($.ge(silent_ms, $.max(self.max_hangover_ms, self.hangover_ms))) {
      return true;
    }
    if ($.lt(silent_ms, self.hangover_ms)) {
      return false;
    }
    spoken_s = $.max(0.0, $.sub($.truediv($.truediv($.sub($.len(self._buf), self._pre_bytes), 2), self.rate), $.truediv(silent_ms, 1000)));
    if ((self.end_check != null)) {
      if ((self._verdict == null)) {
        self._verdict = self.end_check($.bytes(self._buf));
      }
      if ((self._verdict === false)) {
        return false;
      }
      if (((self._verdict === true) && $.le(spoken_s, self.end_check_short_s))) {
        return true;
      }
    }
    need = self.hangover_ms;
    if ($.gt(self.hangover_per_s_ms, 0)) {
      need = $.min($.max(self.max_hangover_ms, self.hangover_ms), $.add(self.hangover_ms, $.mul(self.hangover_per_s_ms, spoken_s)));
    }
    return $.ge(silent_ms, need);
  }
  utterance() {
    const self = this;
    return ($.t(self._active) ? $.bytes(self._buf) : $.bytesLit(""));
  }
  _steady(db, voiced, samples) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [db, voiced, samples] = $.bindKw(arguments, ["db", "voiced", "samples"]);
    const self = this;
    let lo, hi, $t1;
    if (!$.t(voiced)) {
      return null;
    }
    if ($.gt(db, $.sub(self._peak_db, self.noise_escape_db))) {
      self._steady_samples = 0;
      return null;
    }
    [lo, hi] = $.unpack($.tup($.min(self._steady_lo, db), $.max(self._steady_hi, db)), 2);
    if (($.t(self._steady_samples) && $.le($.sub(hi, lo), self.noise_steady_db))) {
      [self._steady_lo, self._steady_hi] = $.unpack($.tup(lo, hi), 2);
      self._steady_samples = $.iadd(self._steady_samples, samples);
    } else {
      $t1 = db;
      self._steady_lo = $t1;
      self._steady_hi = $t1;
      self._steady_samples = samples;
    }
  }
  flush() {
    const self = this;
    let pcm, breaks;
    if (($.t(self._active) && $.t(self._buf))) {
      self._active = false;
      [pcm, self._buf] = $.unpack($.tup($.bytes(self._buf), $.bytearray()), 2);
      [breaks, self._breaks] = $.unpack($.tup($.tuple(self._breaks), []), 2);
      return [VADEvent("end", pcm, self._t, breaks)];
    }
    return [];
  }
});
$.dataclass(EnergyVAD, [["rate", 16000], ["margin_db", 12.0], ["min_db", -45.0], ["start_ms", 90], ["hangover_ms", 500], ["noise_escape_ms", 750], ["noise_escape_db", 10.0], ["noise_steady_db", 6.0], ["max_utterance_s", 20.0], ["noise_db", -60.0], ["hangover_per_s_ms", 0.0], ["max_hangover_ms", 2500], ["end_check", null], ["end_check_short_s", 3.0], ["_verdict", null], ["_pre_bytes", 0], ["_breaks", null, () => $.call($.list)], ["_voiced_samples", 0], ["_silent_samples", 0], ["_steady_samples", 0], ["_steady_lo", 0.0], ["_steady_hi", 0.0], ["_peak_db", -120.0], ["_active", false], ["_buf", null, () => $.call($.bytearray)], ["_pre", null, () => $.call($.list)], ["_total_samples", 0]], {"floats": ["margin_db", "min_db", "noise_escape_db", "noise_steady_db", "max_utterance_s", "noise_db", "hangover_per_s_ms", "end_check_short_s", "_steady_lo", "_steady_hi", "_peak_db"]});
EnergyVAD.__module__ = "freefall.audio.vad";
export const $set = (name, value) => {
  switch (name) {
    case "rms_dbfs": rms_dbfs = value; break;
    case "VADEvent": VADEvent = value; break;
    case "EnergyVAD": EnergyVAD = value; break;
    default: throw new $.AttributeError(name);
  }
};
