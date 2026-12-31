import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as time from "../py/time.js";
import { BytesIO } from "../py/io.js";
import { Image, ImageChops, ImageDraw } from "../py/pil.js";
export const __name__ = "freefall.privacy";
export let LIT, MAX_LIT_OUTSIDE, FrameGuard;
LIT = 24;
MAX_LIT_OUTSIDE = 0.02;
export function _box(box) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [box] = $.bindKw(arguments, ["box"]);
  let values, x0, y0, x1, y1;
  values = ($.isinstance(box, $.tup($.tuple, $.list)) ? $.list(box) : null);
  if (((values == null) || !$.eq($.len(values), 4) || $.any((function* ($first) { for (const v of $.iter($first)) { yield ($.isinstance(v, $.bool) || !$.isinstance(v, $.tup($.int, $.float))); } })($.iter(values))))) {
    throw $.ValueError(("box must be four numbers (got " + $.fmt(box, "", "r") + ")"));
  }
  [x0, y0, x1, y1] = $.unpack((function* ($first) { for (const v of $.iter($first)) { yield $.int(v); } })($.iter(values)), 4);
  if (($.lt(x1, x0) || $.lt(y1, y0))) {
    throw $.ValueError(("box needs x0 <= x1 and y0 <= y1 (got " + $.fmt(box, "", "r") + ")"));
  }
  return $.tup(x0, y0, x1, y1);
}
export function lit_outside(jpeg, box) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg, box] = $.bindKw(arguments, ["jpeg", "box"]);
  let x0, y0, x1, y1, im, g, mask, lit, hist, inside, $t1, $t2, $t3;
  [x0, y0, x1, y1] = $.unpack(_box(box), 4);
  $t1 = Image.open(BytesIO(jpeg));
  im = $.enter($t1);
  $t2 = true;
  try {
    g = im.convert("L");
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  mask = Image.new("L", g.size, 255);
  ImageDraw.Draw(mask).rectangle($.tup(x0, y0, x1, y1), $.kw({ fill: 0 }));
  lit = g.point(((v) => ($.gt(v, LIT) ? 255 : 0)));
  hist = ImageChops.multiply(lit, mask).histogram();
  inside = $.mul($.max(0, $.add($.sub($.min(x1, $.sub(g.width, 1)), $.max(x0, 0)), 1)), $.max(0, $.add($.sub($.min(y1, $.sub(g.height, 1)), $.max(y0, 0)), 1)));
  return $.truediv($.getitem(hist, 255), $.max(1, $.sub($.mul(g.width, g.height), inside)));
}
export function box_around(points, margin_x, margin_y) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [points, margin_x, margin_y] = $.bindKw(arguments, ["points", "margin_x", "margin_y"]);
  if (margin_x === undefined) margin_x = 60;
  if (margin_y === undefined) margin_y = 80;
  if (!$.t(points)) {
    throw $.ValueError("box_around needs at least one rect");
  }
  return $.tup($.sub($.min((function* ($first) { for (const p of $.iter($first)) { yield $.getitem(p, 0); } })($.iter(points))), margin_x), $.sub($.min((function* ($first) { for (const p of $.iter($first)) { yield $.getitem(p, 1); } })($.iter(points))), margin_y), $.add($.max((function* ($first) { for (const p of $.iter($first)) { yield $.add($.getitem(p, 0), $.getitem(p, 2)); } })($.iter(points))), margin_x), $.add($.max((function* ($first) { for (const p of $.iter($first)) { yield $.add($.getitem(p, 1), $.getitem(p, 3)); } })($.iter(points))), margin_y));
}
export function lit_outside_rects(jpeg, rects, pad) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg, rects, pad] = $.bindKw(arguments, ["jpeg", "rects", "pad"]);
  if (pad === undefined) pad = 6;
  let im, $t1, $t2, $t3;
  $t1 = Image.open(BytesIO(jpeg));
  im = $.enter($t1);
  $t2 = true;
  try {
    return _lit_outside_rects(im.convert("L"), _rects(rects), pad);
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function _lit_outside_rects(g, rects, pad) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [g, rects, pad] = $.bindKw(arguments, ["g", "rects", "pad"]);
  if (pad === undefined) pad = 6;
  let keep, draw, x, y, w, h, outside, lit;
  keep = Image.new("L", g.size, 255);
  draw = ImageDraw.Draw(keep);
  for ([x, y, w, h] of $.iter(rects)) {
    draw.rectangle($.tup($.sub(x, pad), $.sub(y, pad), $.add($.add(x, w), pad), $.add($.add(y, h), pad)), $.kw({ fill: 0 }));
  }
  outside = $.getitem(keep.histogram(), 255);
  lit = g.point(((v) => ($.gt(v, LIT) ? 255 : 0)));
  return $.truediv($.getitem(ImageChops.multiply(lit, keep).histogram(), 255), $.max(1, outside));
}
export function _rects(rects) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rects] = $.bindKw(arguments, ["rects"]);
  let out, r;
  out = [];
  for (r of $.iter(($.isinstance(rects, $.list) ? rects : []))) {
    if ((!$.isinstance(r, $.list) || !$.eq($.len(r), 4))) {
      continue;
    }
    if ($.any((function* ($first) { for (const v of $.iter($first)) { yield ($.isinstance(v, $.bool) || !$.isinstance(v, $.tup($.int, $.float))); } })($.iter(r)))) {
      continue;
    }
    if (($.le($.getitem(r, 2), 0) || $.le($.getitem(r, 3), 0))) {
      continue;
    }
    $m.append(out, $.list($.map($.int, r)));
  }
  return out;
}
FrameGuard = $.cls(class FrameGuard extends $.PyObject {
  __init__(rects, size, limit) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rects, size, limit] = $.bindKw(arguments, ["rects", "size", "limit"]);
    if (rects === undefined) rects = null;
    if (size === undefined) size = null;
    if (limit === undefined) limit = 0.005;
    const self = this;
    let $t1, $t2;
    self.by_size = $.dictOf();
    self.unknown = null;
    self.any_size = ((size == null) ? _rects(($.t($t1 = rects) ? $t1 : [])) : []);
    if ((size != null)) {
      self.learn(size, ($.t($t2 = rects) ? $t2 : []));
    }
    self.limit = limit;
    self.passed = 0;
    self.blocked = 0;
    self.held = 0;
    self.held_since = null;
    self.max_held_s = 2.0;
    self.tripped = null;
    self.worst = 0.0;
    self.log = [];
  }
  held_too_long() {
    const self = this;
    if ((!$.t(self.tripped) && (self.held_since != null) && $.gt($.sub(time.monotonic(), self.held_since), self.max_held_s))) {
      self.tripped = ("frames held (unknown size) for over " + $.fmt(self.max_held_s, "g") + " s");
    }
    return $.bool(self.tripped);
  }
  learn(size, rects) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [size, rects] = $.bindKw(arguments, ["size", "rects"]);
    const self = this;
    let key;
    if (!($.isinstance(size, $.tup($.list, $.tuple)) && $.eq($.len(size), 2))) {
      return null;
    }
    key = $.tup($.int($.getitem(size, 0)), $.int($.getitem(size, 1)));
    $.setitem(self.by_size, key, _rects(rects));
    if (($.t($.getitem(self.by_size, key)) && $.eq(self.unknown, key))) {
      self.unknown = null;
    }
  }
  __call__(jpeg) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg] = $.bindKw(arguments, ["jpeg"]);
    const self = this;
    let im, size, rects, frac, ok, now, $t1, $t2, $t3;
    if ($.t(self.tripped)) {
      self.blocked = self.blocked + 1;
      return false;
    }
    $t1 = Image.open(BytesIO(jpeg));
    im = $.enter($t1);
    $t2 = true;
    try {
      size = im.size;
      rects = ($.in_(size, self.by_size) ? $.getitem(self.by_size, size) : self.any_size);
      frac = ($.t(rects) ? _lit_outside_rects(im.convert("L"), rects) : 1.0);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    ok = ($.bool(rects) && $.le(frac, self.limit));
    if ($.lt($.len($.attr(self, "log")), 64)) {
      $m.append($.attr(self, "log"), $.tup($.getitem(size, 0), $.getitem(size, 1), $.round(frac, 4), ok));
    }
    now = time.monotonic();
    if (!$.t(rects)) {
      self.unknown = size;
      self.held = self.held + 1;
      if ((self.held_since == null)) {
        self.held_since = now;
      } else if ($.gt($.sub(now, self.held_since), self.max_held_s)) {
        self.tripped = ("frames held (unknown size " + $.fmt($.getitem(size, 0)) + "x" + $.fmt($.getitem(size, 1)) + ") for over " + $.fmt(self.max_held_s, "g") + " s");
      }
      return false;
    }
    self.held_since = null;
    self.worst = $.max(self.worst, frac);
    if ($.t(ok)) {
      self.passed = self.passed + 1;
    } else {
      self.blocked = self.blocked + 1;
      self.tripped = ($.fmt($.getitem(size, 0)) + "x" + $.fmt($.getitem(size, 1)) + " frame " + $.fmt(frac, ".2%") + " lit outside the target's windows");
    }
    return ok;
  }
});
FrameGuard.__module__ = "freefall.privacy";
const $default1_limit = MAX_LIT_OUTSIDE;
export function check(jpeg, box, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg, box, limit] = $.bindKw(arguments, ["jpeg", "box", "limit"]);
  if (limit === undefined) limit = $default1_limit;
  let frac;
  frac = lit_outside(jpeg, box);
  if ($.gt(frac, limit)) {
    throw $.RuntimeError(("frame shows content outside the target app (" + $.fmt(frac, ".1%") + " lit); refusing to continue"));
  }
}
export const $set = (name, value) => {
  switch (name) {
    case "_box": _box = value; break;
    case "lit_outside": lit_outside = value; break;
    case "box_around": box_around = value; break;
    case "lit_outside_rects": lit_outside_rects = value; break;
    case "_lit_outside_rects": _lit_outside_rects = value; break;
    case "_rects": _rects = value; break;
    case "check": check = value; break;
    case "LIT": LIT = value; break;
    case "MAX_LIT_OUTSIDE": MAX_LIT_OUTSIDE = value; break;
    case "FrameGuard": FrameGuard = value; break;
    default: throw new $.AttributeError(name);
  }
};
