import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as threading from "../../py/threading.js";
import * as time from "../../py/time.js";
import { Frame } from "../types.js";
import { ChangeGate, encode_jpeg } from "./gate.js";
import { FrameRing } from "./ring.js";
export const __name__ = "freefall.capture.capturer";
export let Capturer;
Capturer = $.cls(class Capturer extends $.PyObject {
  __init__(...$args) {
    let [backend, display, clock, ring, fps, max_edge, jpeg_quality, gate, on_frame, on_capture_lost] = $.params($args, ["backend", "display", "clock", "ring"], false, ["fps", "max_edge", "jpeg_quality", "gate", "on_frame", "on_capture_lost"], false);
    if (ring === undefined) ring = null;
    if (fps === undefined) fps = 4.0;
    if (max_edge === undefined) max_edge = 1280;
    if (jpeg_quality === undefined) jpeg_quality = 70;
    if (gate === undefined) gate = null;
    if (on_frame === undefined) on_frame = null;
    if (on_capture_lost === undefined) on_capture_lost = null;
    const self = this;
    let $t1, $t2;
    self.backend = backend;
    self.display = display;
    self.clock = clock;
    self.ring = ($.t($t1 = ring) ? $t1 : FrameRing());
    self.fps = fps;
    self.max_edge = max_edge;
    self.jpeg_quality = jpeg_quality;
    self.gate = ($.t($t2 = gate) ? $t2 : ChangeGate());
    self.on_frame = on_frame;
    self.on_capture_lost = on_capture_lost;
    self._stop = threading.Event();
    self._thread = null;
    self.stats = $.dictOf(["grabs", 0], ["kept", 0], ["errors", 0], ["grab_ms", 0.0], ["encode_ms", 0.0]);
    self.last_error = null;
  }
  capture_once() {
    const self = this;
    let t, t0, img, t1, keep, changed, score, newest, jpeg, frame, rect, $t1, $t2;
    t = self.clock.now();
    t0 = time.monotonic();
    img = self.backend.grab(self.display, self.max_edge);
    t1 = time.monotonic();
    $t1 = self.stats;
    $.setitem($t1, "grabs", $.getitem($t1, "grabs") + 1);
    $.setitem(self.stats, "grab_ms", $.round($.mul($.sub(t1, t0), 1000), 1));
    [keep, changed, score] = $.unpack(self.gate.check(img, t), 3);
    if (!$.t(keep)) {
      newest = self.ring.newest();
      if ((newest != null)) {
        $.setitem(newest.meta, "verified_t", t);
      }
      return null;
    }
    jpeg = encode_jpeg(img, self.jpeg_quality);
    $.setitem(self.stats, "encode_ms", $.round($.mul($.sub(time.monotonic(), t1), 1000), 1));
    $t2 = self.stats;
    $.setitem($t2, "kept", $.getitem($t2, "kept") + 1);
    frame = Frame($.kw({ jpeg, width: img.width, height: img.height, t, display: self.display, changed, diff: $.round(score, 2), meta: $.dictOf(["grab_ms", $.getitem(self.stats, "grab_ms")], ["encode_ms", $.getitem(self.stats, "encode_ms")], ["backend", self.backend.name]) }));
    rect = $.getattr(self.gate, "rect", null);
    if ((rect != null)) {
      $.setitem(frame.meta, "changed_rect", $.list(rect));
    }
    self.ring.push(frame);
    if ($.t(self.on_frame)) {
      self.on_frame(frame);
    }
    return frame;
  }
  _run() {
    const self = this;
    let period, start, exc, elapsed, $t1, $t2;
    period = $.truediv(1.0, $.max(self.fps, 0.1));
    while (!$.t($.attr(self, "_stop").is_set())) {
      start = time.monotonic();
      try {
        self.capture_once();
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          exc = $e;
          $t2 = self.stats;
          $.setitem($t2, "errors", $.getitem($t2, "errors") + 1);
          self.last_error = $.str(exc);
          if (((self.on_capture_lost != null) && !$.t($.attr(self, "_stop").is_set()) && (self.ring.newest() != null))) {
            self.on_capture_lost();
            break;
          }
        } else {
          throw $e1;
        }
      }
      elapsed = $.sub(time.monotonic(), start);
      $.attr(self, "_stop").wait($.max(0.0, $.sub(period, elapsed)));
    }
  }
  start() {
    const self = this;
    if ((self._thread == null)) {
      self._thread = threading.Thread($.kw({ target: $.attr(self, "_run"), name: "freefall-capture", daemon: true }));
      self._thread.start();
    }
    return self;
  }
  stop() {
    const self = this;
    $.attr(self, "_stop").set();
    if ($.t(self._thread)) {
      $m.join(self._thread, $.kw({ timeout: 2.0 }));
      self._thread = null;
    }
  }
});
Capturer.__module__ = "freefall.capture.capturer";
export const $set = (name, value) => {
  switch (name) {
    case "Capturer": Capturer = value; break;
    default: throw new $.AttributeError(name);
  }
};
