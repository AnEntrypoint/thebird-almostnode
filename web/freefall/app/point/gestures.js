import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
export const __name__ = "freefall.point.gestures";
export let MOVE_MIN_PX, DRAG_MIN_PX, SCROLL_PX, MAX_SCROLL_TICKS, Gesture, Lane;
MOVE_MIN_PX = 3;
DRAG_MIN_PX = 4;
SCROLL_PX = 40;
MAX_SCROLL_TICKS = 500;
Gesture = $.cls(class Gesture extends $.PyObject {
});
$.dataclass(Gesture, [["kind"], ["x"], ["y"], ["ticks", 0]], {"frozen": true, "floats": ["x", "y"]});
Gesture.__module__ = "freefall.point.gestures";
export function classify(rows, held, button_threshold, scroll_threshold, scroll_gain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows, held, button_threshold, scroll_threshold, scroll_gain] = $.bindKw(arguments, ["rows", "held", "button_threshold", "scroll_threshold", "scroll_gain"]);
  if (button_threshold === undefined) button_threshold = 0.5;
  if (scroll_threshold === undefined) scroll_threshold = 0.5;
  if (scroll_gain === undefined) scroll_gain = 1.0;
  let x, y, left, scroll, ticks, presses, $t1;
  [x, y] = $.unpack($.tup($.getitem($.getitem(rows, -1), 0), $.getitem($.getitem(rows, -1), 1)), 2);
  left = (() => { const $r = []; for (const r of $.iter(rows)) { $r.push($.gt($.getitem(r, 2), button_threshold)); } return $r; })();
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield $.gt($.getitem(r, 3), button_threshold); } })($.iter(rows)))) {
    return Gesture("right", x, y);
  }
  scroll = $.mul($.sum((function* ($first) { for (const r of $.iter($first)) { if (!$.ge($.abs($.getitem(r, 4)), scroll_threshold)) continue; yield $.getitem(r, 4); } })($.iter(rows))), scroll_gain);
  if ($.t(scroll)) {
    ticks = ($.t($t1 = $.int(scroll)) ? $t1 : ($.gt(scroll, 0) ? 1 : -1));
    ticks = $.max($.neg(MAX_SCROLL_TICKS), $.min(MAX_SCROLL_TICKS, ticks));
    return Gesture("scroll", x, y, ticks);
  }
  presses = $.sum((function* ($first) { for (const [before, now] of $.iter($first)) { if (!($.t(now) && !$.t(before))) continue; yield 1; } })($.iter($.zip([held, ...$.spread($.slice(left, null, -1))], left))));
  if ($.ge(presses, 2)) {
    return Gesture("double", x, y);
  }
  if ($.all(left)) {
    return Gesture("hold", x, y);
  }
  if ($.t(held)) {
    return Gesture("release", x, y);
  }
  if (($.t($.getitem(left, 0)) || $.t(presses))) {
    return Gesture("click", x, y);
  }
  return Gesture("move", x, y);
}
export function to_px(x, y, capture) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y, capture] = $.bindKw(arguments, ["x", "y", "capture"]);
  let px, py;
  px = $.round($.add(capture.x, $.mul($.min($.max(x, 0.0), 1.0), capture.w)));
  py = $.round($.add(capture.y, $.mul($.min($.max(y, 0.0), 1.0), capture.h)));
  return $.tup($.min(px, $.sub($.add(capture.x, capture.w), 1)), $.min(py, $.sub($.add(capture.y, capture.h), 1)));
}
Lane = $.cls(class Lane extends $.PyObject {
  get held() {
    const self = this;
    return (self.hold_from != null);
  }
  lines(g) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [g] = $.bindKw(arguments, ["g"]);
    const self = this;
    let x, y, out, sx, sy, last, $t1;
    [x, y] = $.unpack(to_px(g.x, g.y, self.capture), 2);
    out = [];
    if ($.eq(g.kind, "hold")) {
      if ((self.hold_from == null)) {
        self.hold_from = $.tup(x, y);
      }
    } else if ($.eq(g.kind, "release")) {
      [sx, sy] = $.unpack(($.t($t1 = self.hold_from) ? $t1 : $.tup(x, y)), 2);
      self.hold_from = null;
      if ($.lt($.add($.abs($.sub(sx, x)), $.abs($.sub(sy, y))), DRAG_MIN_PX)) {
        [x, y] = $.unpack($.tup(sx, sy), 2);
        $m.append(out, ("click " + $.fmt(x) + " " + $.fmt(y)));
      } else {
        $m.append(out, ("drag " + $.fmt(sx) + " " + $.fmt(sy) + " " + $.fmt(x) + " " + $.fmt(y)));
      }
    } else if ($.t(self.held)) {
      self.hold_from = null;
    }
    if ($.eq(g.kind, "click")) {
      $m.append(out, ("click " + $.fmt(x) + " " + $.fmt(y)));
    } else if ($.eq(g.kind, "double")) {
      $m.append(out, ("double " + $.fmt(x) + " " + $.fmt(y)));
    } else if ($.eq(g.kind, "right")) {
      $m.append(out, ("click " + $.fmt(x) + " " + $.fmt(y) + " right"));
    } else if ($.eq(g.kind, "scroll")) {
      $m.append(out, ("scroll " + $.fmt(x) + " " + $.fmt(y) + " 0 " + $.fmt($.mul($.neg(g.ticks), SCROLL_PX))));
    } else if ($.eq(g.kind, "move")) {
      last = self.cursor;
      if (((last == null) || $.ge($.add($.abs($.sub($.getitem(last, 0), x)), $.abs($.sub($.getitem(last, 1), y))), MOVE_MIN_PX))) {
        $m.append(out, ("move " + $.fmt(x) + " " + $.fmt(y)));
      }
    }
    if ($.t(out)) {
      self.cursor = $.tup(x, y);
    }
    $m.extend(self.sent, out);
    return out;
  }
});
$.dataclass(Lane, [["capture"], ["cursor", null], ["hold_from", null], ["sent", null, () => $.call($.list)]], {});
Lane.__module__ = "freefall.point.gestures";
export function presses_twice(rows, threshold) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows, threshold] = $.bindKw(arguments, ["rows", "threshold"]);
  if (threshold === undefined) threshold = 0.5;
  let column, down;
  for (column of $.iter($.tup(2, 3))) {
    down = (() => { const $r = []; for (const r of $.iter(rows)) { $r.push($.ge($.getitem(r, column), threshold)); } return $r; })();
    if ($.ge($.sum((function* ($first) { for (const [before, now] of $.iter($first)) { if (!($.t(now) && !$.t(before))) continue; yield 1; } })($.iter($.zip([false, ...$.spread($.slice(down, null, -1))], down)))), 2)) {
      return true;
    }
  }
  return false;
}
export const $set = (name, value) => {
  switch (name) {
    case "classify": classify = value; break;
    case "to_px": to_px = value; break;
    case "presses_twice": presses_twice = value; break;
    case "MOVE_MIN_PX": MOVE_MIN_PX = value; break;
    case "DRAG_MIN_PX": DRAG_MIN_PX = value; break;
    case "SCROLL_PX": SCROLL_PX = value; break;
    case "MAX_SCROLL_TICKS": MAX_SCROLL_TICKS = value; break;
    case "Gesture": Gesture = value; break;
    case "Lane": Lane = value; break;
    default: throw new $.AttributeError(name);
  }
};
