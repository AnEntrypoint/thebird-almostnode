import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as unicodedata from "../py/unicodedata.js";
export const __name__ = "freefall.console";
export let _WIDE, _ZERO;
_WIDE = $.frozenset($.setOf("W", "F"));
_ZERO = $.frozenset($.setOf("Mn", "Me", "Cf"));
export function display_width(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let width, ch;
  width = 0;
  for (ch of $.iter(text)) {
    if ($.in_(unicodedata.category(ch), _ZERO)) {
      continue;
    }
    width = $.iadd(width, ($.in_(unicodedata.east_asian_width(ch), _WIDE) ? 2 : 1));
  }
  return width;
}
export function truncate(text, width, ellipsis) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, width, ellipsis] = $.bindKw(arguments, ["text", "width", "ellipsis"]);
  if (ellipsis === undefined) ellipsis = "...";
  let keep, kept, used, ch, step;
  if ($.le(display_width(text), width)) {
    return text;
  }
  keep = $.sub(width, display_width(ellipsis));
  kept = [];
  used = 0;
  for (ch of $.iter(text)) {
    step = display_width(ch);
    if ($.gt($.add(used, step), keep)) {
      break;
    }
    $m.append(kept, ch);
    used = $.iadd(used, step);
  }
  return $.add($m.join("", kept), ellipsis);
}
export function pad(text, width, align) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, width, align] = $.bindKw(arguments, ["text", "width", "align"]);
  if (align === undefined) align = "<";
  let fill, left;
  fill = $.max(0, $.sub(width, display_width(text)));
  if ($.eq(align, ">")) {
    return $.add($.mul(" ", fill), text);
  }
  if ($.eq(align, "^")) {
    left = $.floordiv(fill, 2);
    return $.add($.add($.mul(" ", left), text), $.mul(" ", $.sub(fill, left)));
  }
  return $.add(text, $.mul(" ", fill));
}
export const $set = (name, value) => {
  switch (name) {
    case "display_width": display_width = value; break;
    case "truncate": truncate = value; break;
    case "pad": pad = value; break;
    case "_WIDE": _WIDE = value; break;
    case "_ZERO": _ZERO = value; break;
    default: throw new $.AttributeError(name);
  }
};
