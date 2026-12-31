import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as sys from "../../py/sys.js";
import { deepcopy } from "../../py/copy.js";
import { ELEMENT_VERBS } from "../commands.js";
import { KillSwitch } from "../safety/killswitch.js";
import { HeldState, OSEvent, plan_events, release_all } from "./events.js";
import { KEY_CODES } from "./keys.js";
import { Mapping } from "./mapping.js";
export const __name__ = "freefall.act.executor";
export let INPUT_VERBS, ExecResult, MAX_COPIED_CHARS, Executor;
INPUT_VERBS = $.setOf("move", "click", "double", "drag", "scroll", "type", "press", "hold", "release", "wait");
export function type_refusal(n, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [n, limit] = $.bindKw(arguments, ["n", "limit"]);
  if ($.le(n, limit)) {
    return null;
  }
  return ("type of " + $.fmt(n) + " characters refused: this computer types at most " + $.fmt(limit) + " characters in one type line. Nothing was typed. Split the text into type lines of at most " + $.fmt(limit) + " characters each.");
}
ExecResult = $.cls(class ExecResult extends $.PyObject {
});
$.dataclass(ExecResult, [["command"], ["events", null, () => $.call($.list)], ["posted_t", null], ["posted_client_t", null], ["injected", false], ["error", null], ["unconfirmed", false], ["opened_app", null], ["observed", null], ["opened_kind", null], ["via", null], ["unverified", null], ["copied_text", null], ["refusal_detail", null]], {"floats": ["posted_t", "posted_client_t"]});
ExecResult.__module__ = "freefall.act.executor";
MAX_COPIED_CHARS = 500;
export function take_copied_text(verb, observed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, observed] = $.bindKw(arguments, ["verb", "observed"]);
  let copied;
  copied = ($.isinstance(observed, $.dict) ? $m.pop(observed, "copied_text", null) : null);
  if ((!$.eq(verb, "press") || !$.isinstance(copied, $.str) || !$.t($m.strip(copied)))) {
    return null;
  }
  return $.slice(copied, null, MAX_COPIED_CHARS);
}
Executor = $.cls(class Executor extends $.PyObject {
  __init__(backend, clock, killswitch, live) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [backend, clock, killswitch, live] = $.bindKw(arguments, ["backend", "clock", "killswitch", "live"]);
    if (killswitch === undefined) killswitch = null;
    if (live === undefined) live = false;
    const self = this;
    let $t1;
    self.backend = backend;
    self.clock = clock;
    self.killswitch = ($.t($t1 = killswitch) ? $t1 : KillSwitch());
    self.live = live;
    self.user_event_count = null;
    self.held = HeldState();
    self.pointer = null;
    self.pressed_at = null;
    self.release_errors = [];
  }
  *execute(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let res, limit, mapping, exc, $t1, $t2, $t3;
    res = ExecResult(cmd);
    if ($.in_(cmd.verb, ELEMENT_VERBS)) {
      res.error = "element commands need a client with an element table";
      return res;
    }
    if (($.eq(cmd.verb, "open") && $.t(self.live))) {
      res.error = "open needs the Freefall app client";
      return res;
    }
    if (($.eq(cmd.verb, "copy") && $.t(self.live))) {
      res.error = "copy needs the Freefall app client";
      return res;
    }
    if (!$.in_(cmd.verb, INPUT_VERBS)) {
      res.posted_t = self.clock.now();
      return res;
    }
    limit = $.getattr(self.backend, "max_type_chars", null);
    if (($.eq(cmd.verb, "type") && (limit != null))) {
      res.error = type_refusal($.len(cmd.args.get("text", "")), limit);
      if ($.t(res.error)) {
        return res;
      }
    }
    try {
      mapping = ((frame != null) ? Mapping.for_frame(frame) : null);
      res.events = plan_events(cmd, mapping, deepcopy(self.held));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        res.error = $.str(exc);
        return res;
      } else {
        throw $e1;
      }
    }
    try {
      yield* self._post_events(res);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.BaseException)) {
        self.release_all();
        throw $e;
      } else {
        throw $e2;
      }
    }
    if ($.t(res.error)) {
      self.release_all();
    }
    res.posted_t = self.clock.now();
    res.injected = ($.t($t3 = self.live) ? (res.error == null) : $t3);
    return res;
  }
  *_post_events(res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [res] = $.bindKw(arguments, ["res"]);
    const self = this;
    let ev, exc, prev, count, before, posted, index, virtual_key, $t1;
    if (($.eq(sys.platform, "win32") && $.in_(res.command.verb, $.setOf("press", "hold")) && !$.t(self.killswitch.stopped))) {
      virtual_key = $.module("freefall.act.windows").virtual_key;
      try {
        for (ev of $.iter($.attr(res, "events"))) {
          if ($.eq(ev.kind, "key_down")) {
            virtual_key(ev.key);
          }
        }
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.ValueError)) {
          exc = $e;
          res.error = $.str(exc);
          return null;
        } else {
          throw $e1;
        }
      }
    }
    prev = null;
    count = (($.t(self.live) && $.eq(res.command.verb, "type")) ? self.user_event_count : null);
    before = ((count != null) ? count() : 0);
    posted = 0;
    for ([index, ev] of $.iter($.enumerate($.attr(res, "events"), 1))) {
      if ($.t(self.killswitch.stopped)) {
        res.error = "stopped by kill switch";
        break;
      }
      if ($.eq(ev.kind, "sleep")) {
        yield* asyncio.sleep($.truediv(ev.ms, 1000.0));
        continue;
      }
      if (($.t(self.live) && (prev != null) && $.eq(prev.kind, "mouse_move") && $.eq(ev.kind, "mouse_down"))) {
        yield* asyncio.sleep(0.015);
      }
      if ($.t(self.killswitch.stopped)) {
        res.error = "stopped by kill switch";
        break;
      }
      self.backend.post(ev);
      posted = index;
      if (($.t(self.live) && $.eq(ev.kind, "unicode"))) {
        yield* asyncio.sleep(0);
        if ($.t(self.killswitch.stopped)) {
          res.error = "stopped by kill switch";
          break;
        }
        if (((count != null) && !$.eq(count(), before))) {
          res.error = "typing interrupted by user input";
          break;
        }
      }
      if (($.eq(ev.kind, "key_down") && !$.in_(ev.key, $.attr(self.held, "keys")))) {
        $m.append($.attr(self.held, "keys"), ev.key);
      } else if (($.eq(ev.kind, "key_up") && $.in_(ev.key, $.attr(self.held, "keys")))) {
        $m.remove($.attr(self.held, "keys"), ev.key);
      } else if ($.eq(ev.kind, "mouse_down")) {
        self.held.button = ev.button;
        self.pressed_at = (((ev.x != null) && (ev.y != null)) ? $.tup(ev.x, ev.y) : $.attr(self, "pointer"));
      } else if ($.eq(ev.kind, "mouse_up")) {
        self.held.button = null;
        self.pressed_at = null;
      }
      if (((ev.x != null) && (ev.y != null))) {
        self.pointer = $.tup(ev.x, ev.y);
      }
      prev = ev;
    }
    if (($.t(self.live) && $.t(res.error))) {
      $.delSlice($.attr(res, "events"), posted, null);
    }
  }
  release_all() {
    const self = this;
    let back, evs, x, y, posted, ev, exc, $t1;
    self.release_errors = [];
    self.held.keys = (() => { const $r = []; for (const k of $.iter($.attr(self.held, "keys"))) { if (!$.in_(k, KEY_CODES)) continue; $r.push(k); } return $r; })();
    back = ($.t(self.held.button) ? self.pressed_at : null);
    evs = release_all(deepcopy(self.held));
    if ((back != null)) {
      [x, y] = $.unpack(back, 2);
      evs = $.add([OSEvent("mouse_drag", x, y, $.kw({ button: $.getitem(evs, 0).button }))], (() => { const $r = []; for (const e of $.iter(evs)) { $r.push(($.eq(e.kind, "mouse_up") ? OSEvent("mouse_up", x, y, $.kw({ button: e.button })) : e)); } return $r; })());
    }
    posted = [];
    for (ev of $.iter(evs)) {
      try {
        self.backend.post(ev);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          exc = $e;
          $m.append(self.release_errors, ($.fmt(ev.describe()) + ": " + $.fmt(exc)));
          continue;
        } else {
          throw $e1;
        }
      }
      $m.append(posted, ev);
      if (($.eq(ev.kind, "mouse_drag") && (back != null))) {
        self.pointer = back;
      } else if ($.eq(ev.kind, "mouse_up")) {
        self.held.button = null;
        self.pressed_at = null;
      } else if (($.eq(ev.kind, "key_up") && $.in_(ev.key, $.attr(self.held, "keys")))) {
        $m.remove($.attr(self.held, "keys"), ev.key);
      }
    }
    return posted;
  }
});
Executor.__module__ = "freefall.act.executor";
export const $set = (name, value) => {
  switch (name) {
    case "type_refusal": type_refusal = value; break;
    case "take_copied_text": take_copied_text = value; break;
    case "INPUT_VERBS": INPUT_VERBS = value; break;
    case "ExecResult": ExecResult = value; break;
    case "MAX_COPIED_CHARS": MAX_COPIED_CHARS = value; break;
    case "Executor": Executor = value; break;
    default: throw new $.AttributeError(name);
  }
};
