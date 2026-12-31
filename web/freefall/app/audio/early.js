import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as time from "../../py/time.js";
import { voice_stays_local } from "./local_speech.js";
import { SILENCE_DBFS } from "./utterance.js";
import { rms_dbfs } from "./vad.js";
export const __name__ = "freefall.audio.early";
export let MODES, DIGITAL_SILENCE_DB, WINDOW_MS, EarlyStats, EarlyTranscriber;
MODES = $.tup("auto", "on", "off");
DIGITAL_SILENCE_DB = -100.0;
WINDOW_MS = 30;
export function check_mode(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let mode, $t1;
  mode = $m.lower($m.strip($.str(($.t($t1 = value) ? $t1 : "auto"))));
  if (!$.in_(mode, MODES)) {
    throw $.ValueError(("stt_early must be one of " + $.fmt($m.join(", ", MODES)) + " (got " + $.fmt(value, "", "r") + ")"));
  }
  return mode;
}
export function early_enabled(config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [config] = $.bindKw(arguments, ["config"]);
  let mode, $t1;
  mode = check_mode($.getattr(config, "stt_early", "auto"));
  if ($.eq(mode, "off")) {
    return false;
  }
  if ($.eq(mode, "on")) {
    return true;
  }
  try {
    return voice_stays_local(config);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return false;
    } else {
      throw $e1;
    }
  }
}
EarlyStats = $.cls(class EarlyStats extends $.PyObject {
});
$.dataclass(EarlyStats, [["started", 0], ["used", 0], ["discarded", 0], ["wait_ms", 0.0]], {"floats": ["wait_ms"]});
EarlyStats.__module__ = "freefall.audio.early";
EarlyTranscriber = $.cls(class EarlyTranscriber extends $.PyObject {
  get floor_db() {
    const self = this;
    return ((self._room_db == null) ? self.noise_db : $.max(self.noise_db, self._room_db));
  }
  _pause_needed_ms() {
    const self = this;
    return $.mul(self.pause_ms, ((self._room_db != null) ? self.room_pause_factor : 1));
  }
  _learn_room(db) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [db] = $.bindKw(arguments, ["db"]);
    const self = this;
    let steady, loud_room, $t1;
    if (($.le(self.room_lead_ms, 0) || (self._room_db != null) || $.le(db, DIGITAL_SILENCE_DB))) {
      return null;
    }
    if ((self._lead_db == null)) {
      if ($.ge($.mul($.len(self._lead), WINDOW_MS), self.room_lead_ms)) {
        return null;
      }
      $m.append(self._lead, db);
      steady = $.le($.sub($.max(self._lead), $.min(self._lead)), self.room_steady_db);
      loud_room = ($.lt(self.min_db, ($t1 = $.min(self._lead))) && $.le($t1, self.room_max_db));
      if (($.ge($.mul($.len(self._lead), WINDOW_MS), self.room_lead_ms) && $.t(steady) && $.t(loud_room))) {
        self._lead_db = $.min(self._lead);
      }
      return null;
    }
    if ($.ge(db, $.add(self._lead_db, self.room_below_db))) {
      self._room_db = self._lead_db;
    }
  }
  get _window_bytes() {
    const self = this;
    return $.max(2, ($.int($.truediv($.mul(self.rate, WINDOW_MS), 1000)) * 2));
  }
  _level(window) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [window] = $.bindKw(arguments, ["window"]);
    const self = this;
    let db, floor, sound;
    db = rms_dbfs(window);
    self._learn_room(db);
    floor = self.floor_db;
    if ($.gt(db, $.max(self.min_db, $.add(floor, self.margin_db)))) {
      return "voice";
    }
    sound = $.gt(db, $.max(self.after_min_db, $.add(floor, self.after_margin_db)));
    if ((!$.t(self._heard) || !$.t(sound))) {
      self.noise_db = $.add($.mul(0.95, self.noise_db), $.mul(0.05, db));
      if ((self._snap_noise_db != null)) {
        self.noise_db = $.min(self.noise_db, self._snap_noise_db);
      }
    }
    return ($.t(sound) ? "sound" : "quiet");
  }
  feed(chunk, audio) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [chunk, audio] = $.bindKw(arguments, ["chunk", "audio"]);
    const self = this;
    let data, step, whole, i, level, $t1;
    data = $.add(self._rest, chunk);
    step = self._window_bytes;
    whole = $.sub($.len(data), $.mod($.len(data), step, $.percent));
    self._rest = $.slice(data, whole);
    for (i of $.iter($.range(0, whole, step))) {
      level = self._level($.slice(data, i, $.add(i, step)));
      if (($.eq(level, "quiet") || ($.eq(level, "sound") && !$.t(self._heard)))) {
        self._silent = $.iadd(self._silent, $.floordiv(step, 2));
        continue;
      }
      if ($.eq(level, "voice")) {
        self._heard = true;
      }
      self._silent = 0;
      if ($.t(self._valid)) {
        self._valid = false;
        $t1 = self.stats;
        $t1.discarded = $t1.discarded + 1;
      }
    }
    if (($.t(self._heard) && $.ge($.mul(self._silent, 1000), $.mul(self._pause_needed_ms(), self.rate)) && !$.t(self._valid) && ((self._task == null) || $.t(self._task.done())))) {
      self._start(($.callable(audio) ? audio() : $.bytes(audio)));
    }
  }
  _start(pcm) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm] = $.bindKw(arguments, ["pcm"]);
    const self = this;
    let loop, $t1, $t2;
    try {
      loop = asyncio.get_running_loop();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.RuntimeError)) {
        return null;
      } else {
        throw $e1;
      }
    }
    self._snap_noise_db = self.floor_db;
    self._valid = true;
    $t2 = self.stats;
    $t2.started = $t2.started + 1;
    self._task = loop.create_task(self.stt.transcribe(pcm, self.rate));
    self._rest = $.bytesLit("");
  }
  *take() {
    const self = this;
    let task, valid, t0, text, $t1, $t2, $t3, $t4;
    [task, valid] = $.unpack($.tup(self._task, self._valid), 2);
    [self._task, self._valid, self._snap_noise_db] = $.unpack($.tup(null, false, null), 3);
    if ((task == null)) {
      return null;
    }
    if (!$.t(valid)) {
      task.cancel();
      yield* asyncio.gather(task, $.kw({ return_exceptions: true }));
      return null;
    }
    if (($.t(self._rest) && !$.eq(self._level(self._rest), "quiet"))) {
      task.cancel();
      yield* asyncio.gather(task, $.kw({ return_exceptions: true }));
      $t1 = self.stats;
      $t1.discarded = $t1.discarded + 1;
      return null;
    }
    t0 = time.perf_counter();
    try {
      text = (yield* task);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, asyncio.CancelledError)) {
        throw $e;
      } else if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e2;
      }
    }
    if (!$.t($m.strip(($.t($t3 = text) ? $t3 : "")))) {
      return null;
    }
    $t4 = self.stats;
    $t4.used = $t4.used + 1;
    self.stats.wait_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    return text;
  }
  cancel() {
    const self = this;
    let task;
    task = self._task;
    if ((task != null)) {
      if ($.t(task.done())) {
        if (!$.t(task.cancelled())) {
          task.exception();
        }
      } else {
        task.cancel();
      }
    }
    [self._task, self._valid, self._snap_noise_db] = $.unpack($.tup(null, false, null), 3);
  }
});
$.dataclass(EarlyTranscriber, [["stt"], ["rate"], ["pause_ms", 250], ["margin_db", 12.0], ["min_db", -45.0], ["after_margin_db", 6.0], ["after_min_db", $.add(SILENCE_DBFS, 3.0)], ["noise_db", -60.0], ["stats", null, () => $.call(EarlyStats)], ["_heard", false], ["_silent", 0], ["_snap_noise_db", null], ["_valid", false], ["_task", null], ["_rest", $.bytesLit("")], ["room_lead_ms", 0], ["room_steady_db", 6.0], ["room_below_db", 10.0], ["room_pause_factor", 2.0], ["room_max_db", -30.0], ["_lead", null, () => $.call($.list)], ["_lead_db", null], ["_room_db", null]], {"floats": ["margin_db", "min_db", "after_margin_db", "after_min_db", "noise_db", "_snap_noise_db", "room_steady_db", "room_below_db", "room_pause_factor", "room_max_db", "_lead_db", "_room_db"]});
EarlyTranscriber.__module__ = "freefall.audio.early";
export const $set = (name, value) => {
  switch (name) {
    case "check_mode": check_mode = value; break;
    case "early_enabled": early_enabled = value; break;
    case "MODES": MODES = value; break;
    case "DIGITAL_SILENCE_DB": DIGITAL_SILENCE_DB = value; break;
    case "WINDOW_MS": WINDOW_MS = value; break;
    case "EarlyStats": EarlyStats = value; break;
    case "EarlyTranscriber": EarlyTranscriber = value; break;
    default: throw new $.AttributeError(name);
  }
};
