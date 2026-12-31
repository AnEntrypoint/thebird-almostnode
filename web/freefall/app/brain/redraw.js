import * as $ from "../../py/rt.js";
import * as io from "../../py/io.js";
import { Image, ImageChops } from "../../py/pil.js";
export const __name__ = "freefall.brain.redraw";
export let REDRAW_WAIT_S, REDRAW_QUIET_S, BAND_LEFT_PX, POINTER_BOX, PIXEL_DELTA, MIN_PIXELS, MIN_SHARE;
REDRAW_WAIT_S = 1.0;
REDRAW_QUIET_S = 0.4;
BAND_LEFT_PX = 32;
POINTER_BOX = $.tup(-8, -8, 32, 32);
PIXEL_DELTA = 48;
MIN_PIXELS = 30;
MIN_SHARE = 0.003;
export function band(rect, width, height) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rect, width, height] = $.bindKw(arguments, ["rect", "width", "height"]);
  let x, y, w, h, left, top, right, bottom;
  [x, y, w, h] = $.unpack(rect, 4);
  [left, top] = $.unpack($.tup($.max(0, $.sub(x, BAND_LEFT_PX)), $.max(0, y)), 2);
  [right, bottom] = $.unpack($.tup($.min(width, $.add(x, w)), $.min(height, $.add(y, h))), 2);
  return (($.gt(right, left) && $.gt(bottom, top)) ? $.tup(left, top, right, bottom) : null);
}
export function _grey(jpeg, box) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg, box] = $.bindKw(arguments, ["jpeg", "box"]);
  let im, $t1, $t2, $t3;
  $t1 = Image.open(io.BytesIO(jpeg));
  im = $.enter($t1);
  $t2 = true;
  try {
    return im.convert("L").crop(box);
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function band_changed(before, after, rect, size, click) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [before, after, rect, size, click] = $.bindKw(arguments, ["before", "after", "rect", "size", "click"]);
  let box, a, b, diff, cx, cy, dx0, dy0, dx1, dy1, changed, area, $t1;
  box = band(rect, ...$.spread(size));
  if ((box == null)) {
    return false;
  }
  try {
    [a, b] = $.unpack($.tup(_grey(before, box), _grey(after, box)), 2);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError) || $.isinstance($e, $.ValueError)) {
      return false;
    } else {
      throw $e1;
    }
  }
  if (!$.eq(a.size, b.size)) {
    return false;
  }
  diff = ImageChops.difference(a, b).point(((v) => ($.gt(v, PIXEL_DELTA) ? 255 : 0)));
  if ((click != null)) {
    [cx, cy] = $.unpack($.tup($.sub($.getitem(click, 0), $.getitem(box, 0)), $.sub($.getitem(click, 1), $.getitem(box, 1))), 2);
    [dx0, dy0, dx1, dy1] = $.unpack(POINTER_BOX, 4);
    diff.paste(0, $.tup($.max(0, $.add(cx, dx0)), $.max(0, $.add(cy, dy0)), $.max(0, $.add(cx, dx1)), $.max(0, $.add(cy, dy1))));
  }
  changed = $.getitem(diff.histogram(), 255);
  area = $.mul($.getitem(a.size, 0), $.getitem(a.size, 1));
  return ($.ge(changed, MIN_PIXELS) && $.ge(changed, $.mul(MIN_SHARE, area)));
}
export const $set = (name, value) => {
  switch (name) {
    case "band": band = value; break;
    case "_grey": _grey = value; break;
    case "band_changed": band_changed = value; break;
    case "REDRAW_WAIT_S": REDRAW_WAIT_S = value; break;
    case "REDRAW_QUIET_S": REDRAW_QUIET_S = value; break;
    case "BAND_LEFT_PX": BAND_LEFT_PX = value; break;
    case "POINTER_BOX": POINTER_BOX = value; break;
    case "PIXEL_DELTA": PIXEL_DELTA = value; break;
    case "MIN_PIXELS": MIN_PIXELS = value; break;
    case "MIN_SHARE": MIN_SHARE = value; break;
    default: throw new $.AttributeError(name);
  }
};
