import * as $ from "../../py/rt.js";
import * as io from "../../py/io.js";
import { Image, ImageChops, ImageStat } from "../../py/pil.js";
export const __name__ = "freefall.capture.gate";
export let THUMB, CELL, LOCAL_PER_THRESHOLD, CARET_W, CARET_H, ChangeGate;
THUMB = $.tup(96, 60);
export function fit_size(width, height, max_edge) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [width, height, max_edge] = $.bindKw(arguments, ["width", "height", "max_edge"]);
  let long_edge, s;
  if (($.le(width, 0) || $.le(height, 0) || $.le(max_edge, 0))) {
    throw $.ValueError("fit_size dimensions and max_edge must be positive");
  }
  long_edge = $.max(width, height);
  if ($.le(long_edge, max_edge)) {
    return $.tup(width, height);
  }
  s = $.truediv(max_edge, long_edge);
  return $.tup($.max(1, $.round($.mul(width, s))), $.max(1, $.round($.mul(height, s))));
}
export function downscale(img, max_edge) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [img, max_edge] = $.bindKw(arguments, ["img", "max_edge"]);
  let size;
  size = fit_size(img.width, img.height, max_edge);
  if ($.eq(size, img.size)) {
    return img;
  }
  return img.resize(size, Image.Resampling.BILINEAR);
}
export function encode_jpeg(img, quality) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [img, quality] = $.bindKw(arguments, ["img", "quality"]);
  if (quality === undefined) quality = 70;
  let buf;
  if (!$.eq(img.mode, "RGB")) {
    img = img.convert("RGB");
  }
  buf = io.BytesIO();
  img.save(buf, $.kw({ format: "JPEG", quality, optimize: false }));
  return buf.getvalue();
}
export function thumbnail(img) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [img] = $.bindKw(arguments, ["img"]);
  return img.convert("L").resize(THUMB, Image.Resampling.BILINEAR);
}
export function diff_score(a, b) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
  if ((a == null)) {
    return 255.0;
  }
  return $.float($.getitem(ImageStat.Stat(ImageChops.difference(a, b)).mean, 0));
}
CELL = 4;
LOCAL_PER_THRESHOLD = 4.0;
CARET_W = 4;
CARET_H = 48;
export function moved_rect(a, b, level) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b, level] = $.bindKw(arguments, ["a", "b", "level"]);
  let box;
  box = ImageChops.difference(a, b).point(((v) => ($.gt(v, level) ? 255 : 0))).getbbox();
  return ((box == null) ? null : [$.getitem(box, 0), $.getitem(box, 1), $.sub($.getitem(box, 2), $.getitem(box, 0)), $.sub($.getitem(box, 3), $.getitem(box, 1))]);
}
ChangeGate = $.cls(class ChangeGate extends $.PyObject {
  __init__(threshold, heartbeat_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [threshold, heartbeat_s] = $.bindKw(arguments, ["threshold", "heartbeat_s"]);
    if (threshold === undefined) threshold = 1.5;
    if (heartbeat_s === undefined) heartbeat_s = 2.0;
    const self = this;
    self.threshold = threshold;
    self.heartbeat_s = heartbeat_s;
    self.last_thumb = null;
    self.last_kept_t = null;
    self.rect = [];
    self._last_gray = null;
    self._last_bytes = null;
    self._last_cells = null;
  }
  check(img, t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [img, t] = $.bindKw(arguments, ["img", "t"]);
    const self = this;
    let gray, raw, th, cells, rect, same_size, score, changed, local, full, r, caret, heartbeat, keep, $t1, $t2, $t3;
    gray = img.convert("L");
    raw = gray.tobytes();
    th = null;
    cells = null;
    rect = [];
    same_size = ((self._last_gray != null) && $.eq(self._last_gray.size, gray.size));
    if (($.t(same_size) && $.gt(self.threshold, 0) && $.eq(raw, self._last_bytes))) {
      [score, changed] = $.unpack($.tup(0.0, false), 2);
    } else {
      th = gray.resize(THUMB, Image.Resampling.BILINEAR);
      score = diff_score(self.last_thumb, th);
      changed = ($.ge(score, self.threshold) || !$.t(same_size));
      local = $.mul(LOCAL_PER_THRESHOLD, self.threshold);
      if ($.t(changed)) {
        full = [0, 0, gray.width, gray.height];
        if (!$.t(same_size)) {
          rect = full;
        } else {
          rect = ($.t($t1 = moved_rect(self._last_gray, gray, local)) ? $t1 : ($.eq(raw, self._last_bytes) ? [] : full));
        }
      } else if ($.t(same_size)) {
        if ((self._last_cells == null)) {
          self._last_cells = self._last_gray.reduce(CELL);
        }
        cells = gray.reduce(CELL);
        if ($.gt($.getitem(ImageChops.difference(self._last_cells, cells).getextrema(), 1), local)) {
          r = moved_rect(self._last_gray, gray, local);
          caret = ((r != null) && $.le($.getitem(r, 2), CARET_W) && $.le($.getitem(r, 3), CARET_H));
          changed = !$.t(caret);
          rect = ($.t($t2 = r) ? $t2 : []);
        }
      }
    }
    heartbeat = ((self.last_kept_t == null) || $.ge($.sub(t, self.last_kept_t), self.heartbeat_s));
    keep = ($.t($t3 = changed) ? $t3 : heartbeat);
    if ($.t(keep)) {
      if ((th != null)) {
        self.last_thumb = th;
        [self._last_gray, self._last_bytes, self._last_cells] = $.unpack($.tup(gray, raw, cells), 3);
      }
      self.last_kept_t = t;
    }
    self.rect = ($.t(changed) ? rect : []);
    return $.tup(keep, changed, score);
  }
});
ChangeGate.__module__ = "freefall.capture.gate";
export const $set = (name, value) => {
  switch (name) {
    case "fit_size": fit_size = value; break;
    case "downscale": downscale = value; break;
    case "encode_jpeg": encode_jpeg = value; break;
    case "thumbnail": thumbnail = value; break;
    case "diff_score": diff_score = value; break;
    case "moved_rect": moved_rect = value; break;
    case "THUMB": THUMB = value; break;
    case "CELL": CELL = value; break;
    case "LOCAL_PER_THRESHOLD": LOCAL_PER_THRESHOLD = value; break;
    case "CARET_W": CARET_W = value; break;
    case "CARET_H": CARET_H = value; break;
    case "ChangeGate": ChangeGate = value; break;
    default: throw new $.AttributeError(name);
  }
};
