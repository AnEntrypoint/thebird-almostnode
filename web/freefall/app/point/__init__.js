import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import { Awaitable, Callable, Protocol } from "../../py/typing.js";
import { Config, split_spec } from "../config.js";
import { DexterPointer, PointerError, PointResult, check_url, cleartext_remote } from "./dexter.js";
export const __name__ = "freefall.point";
export let __all__, Pointer;
__all__ = ["Pointer", "PointResult", "PointerError", "get_pointer", "pointer_url", "guard_for"];
Pointer = $.cls(class Pointer extends $.PyObject {
  *point(...$args) {
    let [instruction, frames, dispatch, should_stop] = $.params($args, ["instruction"], false, ["frames", "dispatch", "should_stop"], false);
    if (should_stop === undefined) should_stop = $.Ellipsis;
    const self = this;
  }
});
Pointer.__module__ = "freefall.point";
export function pointer_url(spec, cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, cfg] = $.bindKw(arguments, ["spec", "cfg"]);
  let vendor, rest, url, $t1;
  [vendor, rest] = $.unpack(split_spec(spec), 2);
  if (!$.eq(vendor, "dexter")) {
    throw PointerError(("unknown pointer " + $.fmt(spec, "", "r") + " (use dexter or dexter:ws://host:port/ws)"));
  }
  url = ($.t($t1 = rest) ? $t1 : cfg.dexter_url);
  if (!$.t(url)) {
    throw PointerError("pointer dexter needs FREEFALL_DEXTER_URL (for example ws://127.0.0.1:8770/ws)");
  }
  check_url(url);
  if (($.t(cleartext_remote(url)) && !$.t(cfg.dexter_allow_cleartext))) {
    throw PointerError(($.fmt(url) + " would send app frames to another host unencrypted. Use wss:// or an SSH tunnel to a 127.0.0.1 port, or set FREEFALL_DEXTER_ALLOW_CLEARTEXT=1 on a network you trust"));
  }
  return url;
}
export function guard_for(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let box, x0, y0, x1, y1, exc, $t1, check;
  if (!$.t(cfg.pointer_guard_box)) {
    return null;
  }
  box = cfg.pointer_guard_box;
  try {
    [x0, y0, x1, y1] = $.unpack((function* ($first) { for (const v of $.iter($first)) { yield $.int(v); } })($.iter($m.split(box, ","))), 4);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      exc = $e;
      throw $.thrown(PointerError(("pointer_guard_box must be x0,y0,x1,y1 (got " + $.fmt(box, "", "r") + ")")), exc);
    } else {
      throw $e1;
    }
  }
  if (($.lt($.min(x0, y0), 0) || $.le(x1, x0) || $.le(y1, y0))) {
    throw PointerError(("pointer_guard_box must be x0,y0,x1,y1 with 0 <= x0 < x1 and 0 <= y0 < y1 (got " + $.fmt(box, "", "r") + ")"));
  }
  check = $.module("freefall.privacy").check;
  return ((jpeg) => check(jpeg, $.tup(x0, y0, x1, y1)));
}
export function get_pointer(spec, cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, cfg] = $.bindKw(arguments, ["spec", "cfg"]);
  let __version__;
  if ((!$.t(spec) || $.in_($m.lower($m.strip(spec)), $.tup("off", "none")))) {
    return null;
  }
  __version__ = $.module("freefall").__version__;
  return DexterPointer(pointer_url(spec, cfg), $.kw({ key: cfg.api_key("dexter"), max_seconds: cfg.pointer_max_seconds, max_presses: cfg.pointer_max_presses, guard: guard_for(cfg), package_version: ("freefall-" + $.fmt(__version__)) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "pointer_url": pointer_url = value; break;
    case "guard_for": guard_for = value; break;
    case "get_pointer": get_pointer = value; break;
    case "__all__": __all__ = value; break;
    case "Pointer": Pointer = value; break;
    default: throw new $.AttributeError(name);
  }
};
