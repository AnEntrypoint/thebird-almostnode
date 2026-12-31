import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as math from "../../py/math.js";
import * as threading from "../../py/threading.js";
import { deque } from "../../py/collections.js";
export const __name__ = "freefall.capture.ring";
export let META_GRACE_S, FrameRing;
META_GRACE_S = 0.05;
FrameRing = $.cls(class FrameRing extends $.PyObject {
  __init__(size) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [size] = $.bindKw(arguments, ["size"]);
    if (size === undefined) size = 8;
    const self = this;
    self._frames = deque($.kw({ maxlen: size }));
    self._lock = threading.Lock();
    self._waiters = $.setOf_();
    self._seq = 0;
    self.last_changed_t = null;
    self.changes = 0;
    self._saw_meta = false;
  }
  push(...$args) {
    let [frame, seq] = $.params($args, ["frame"], false, ["seq"], false);
    if (seq === undefined) seq = null;
    const self = this;
    let waiters, $t1, $t2, $t3;
    $t1 = self._lock;
    $.enter($t1);
    $t2 = true;
    try {
      self._seq = ((seq == null) ? $.add(self._seq, 1) : seq);
      frame.seq = self._seq;
      $m.append($.attr(self, "_frames"), frame);
      if ($.t(frame.meta.get("meta_received"))) {
        self._saw_meta = true;
      }
      if ($.t(frame.changed)) {
        self.last_changed_t = frame.t;
        self.changes = self.changes + 1;
      }
      waiters = self._take_waiters();
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    self._wake(waiters);
    return frame;
  }
  notify() {
    const self = this;
    let waiters, $t1, $t2, $t3;
    $t1 = self._lock;
    $.enter($t1);
    $t2 = true;
    try {
      if ((!$.t(self._saw_meta) && $.any((function* ($first) { for (const f of $.iter($first)) { yield f.meta.get("meta_received"); } })($.iter($.attr(self, "_frames")))))) {
        self._saw_meta = true;
      }
      waiters = self._take_waiters();
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    self._wake(waiters);
  }
  _take_waiters() {
    const self = this;
    let waiters;
    [waiters, self._waiters] = $.unpack($.tup(self._waiters, $.setOf_()), 2);
    return waiters;
  }
  static _wake(waiters) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [waiters] = $.bindKw(arguments, ["waiters"]);
    let loop, ready, $t1;
    for ([loop, ready] of $.iter(waiters)) {
      try {
        loop.call_soon_threadsafe($.attr(ready, "set"));
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.RuntimeError)) {
          if (!$.t(loop.is_closed())) {
            throw $e;
          }
        } else {
          throw $e1;
        }
      }
    }
  }
  latest(n) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [n] = $.bindKw(arguments, ["n"]);
    if (n === undefined) n = 1;
    const self = this;
    let $t1, $t2, $t3;
    $t1 = self._lock;
    $.enter($t1);
    $t2 = true;
    try {
      return ($.gt(n, 0) ? $.slice($.list($.attr(self, "_frames")), $.neg(n)) : []);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  newest() {
    const self = this;
    let $t1, $t2, $t3;
    $t1 = self._lock;
    $.enter($t1);
    $t2 = true;
    try {
      return ($.t($.attr(self, "_frames")) ? $.getitem($.attr(self, "_frames"), -1) : null);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  get seq() {
    const self = this;
    return self._seq;
  }
  changed_after(t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
    const self = this;
    let f, $t1, $t2, $t3;
    $t1 = self._lock;
    $.enter($t1);
    $t2 = true;
    try {
      for (f of $.iter($.attr(self, "_frames"))) {
        if (($.t(f.changed) && $.gt(f.t, t))) {
          return f;
        }
      }
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return null;
  }
  *wait_for(predicate, timeout, poll) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [predicate, timeout, poll] = $.bindKw(arguments, ["predicate", "timeout", "poll"]);
    if (poll === undefined) poll = null;
    const self = this;
    let loop, deadline, f, remaining, ready, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10;
    loop = asyncio.get_running_loop();
    deadline = $.add(loop.time(), timeout);
    while (true) {
      $t1 = self._lock;
      $.enter($t1);
      $t2 = true;
      try {
        for (f of $.iter($.attr(self, "_frames"))) {
          if ($.t(predicate(f))) {
            return f;
          }
        }
        remaining = $.sub(deadline, loop.time());
        if ($.le(remaining, 0)) {
          return null;
        }
        if ((poll == null)) {
          ready = asyncio.Event();
          self._waiters.add($.tup(loop, ready));
        }
      } catch ($e3) {
        $t2 = false;
        if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
      } finally {
        if ($t2) $t1.__exit__(null, null, null);
      }
      if ((poll != null)) {
        yield* asyncio.sleep($.min(poll, remaining));
        continue;
      }
      try {
        try {
          $t4 = asyncio.timeout_at(deadline);
          yield* $t4.__aenter__();
          $t5 = true;
          try {
            yield* ready.wait();
          } catch ($e6) {
            $t5 = false;
            if (!$.t((yield* $t4.__aexit__($.exc($e6).constructor, $.exc($e6), null)))) throw $e6;
          } finally {
            if ($t5) yield* $t4.__aexit__(null, null, null);
          }
        } catch ($e7) {
          const $e = $.exc($e7);
          if ($.isinstance($e, $.TimeoutError)) {
            continue;
          } else {
            throw $e7;
          }
        }
      } finally {
        $t8 = self._lock;
        $.enter($t8);
        $t9 = true;
        try {
          self._waiters.discard($.tup(loop, ready));
        } catch ($e10) {
          $t9 = false;
          if (!$.t($t8.__exit__($.exc($e10).constructor, $.exc($e10), null))) throw $e10;
        } finally {
          if ($t9) $t8.__exit__(null, null, null);
        }
      }
    }
  }
  *wait_first(timeout) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timeout] = $.bindKw(arguments, ["timeout"]);
    if (timeout === undefined) timeout = 5.0;
    const self = this;
    return (yield* self.wait_for(((f) => true), timeout));
  }
  *wait_next_after(...$args) {
    let [seq, t, timeout, client_t, accepted] = $.params($args, ["seq", "t", "timeout", "client_t"], false, ["accepted"], false);
    if (accepted === undefined) accepted = null;
    const self = this;
    let loop, grace, grace_elapsed, wake, ready;
    loop = asyncio.get_running_loop();
    grace = null;
    grace_elapsed = false;
    wake = function wake() {
      grace_elapsed = true;
      self.notify();
    };
    ready = function ready(f) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
      if (((f !== $.getitem($.attr(self, "_frames"), -1)) || $.le(f.seq, seq) || !$.t(shows_after(f, t, client_t)))) {
        return false;
      }
      if (((client_t == null) || (_finite_time(f.meta.get("captured")) != null) || $.t(f.meta.get("meta_received")))) {
        return true;
      }
      if ($.t(self._saw_meta)) {
        return false;
      }
      if ((f === accepted)) {
        return true;
      }
      if (((grace == null) && $.gt(timeout, 0))) {
        grace = loop.call_later(META_GRACE_S, wake);
      }
      return grace_elapsed;
    };
    try {
      return (yield* self.wait_for(ready, timeout));
    } finally {
      if ((grace != null)) {
        grace.cancel();
      }
    }
  }
  *wait_change_after(t, timeout, client_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t, timeout, client_t] = $.bindKw(arguments, ["t", "timeout", "client_t"]);
    if (client_t === undefined) client_t = null;
    const self = this;
    let loop, seen, timers, wake, shows, h;
    loop = asyncio.get_running_loop();
    seen = $.dictOf();
    timers = $.dictOf();
    wake = function wake(key) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [key] = $.bindKw(arguments, ["key"]);
      $m.pop(timers, key, null);
      self.notify();
    };
    shows = function shows(f) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
      let now, end;
      if (!($.t(f.changed) && $.t(shows_after(f, t, client_t)))) {
        return false;
      }
      if (((client_t == null) || $.in_("captured", f.meta) || $.t(f.meta.get("meta_received")))) {
        return true;
      }
      now = loop.time();
      end = $.add(seen.setdefault($.id(f), now), META_GRACE_S);
      if ($.ge(now, end)) {
        return true;
      }
      if (!$.in_($.id(f), timers)) {
        $.setitem(timers, $.id(f), loop.call_at(end, wake, $.id(f)));
      }
      return false;
    };
    try {
      return (yield* self.wait_for(shows, timeout));
    } finally {
      for (h of $.iter(timers.values())) {
        h.cancel();
      }
    }
  }
});
$.staticmethod(FrameRing, "_wake");
FrameRing.__module__ = "freefall.capture.ring";
export function _finite_time(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  if (($.isinstance(value, $.tup($.int, $.float)) && !$.isinstance(value, $.bool) && $.t(math.isfinite(value)))) {
    return $.float(value);
  }
  return null;
}
export function shows_after(f, t, client_t) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f, t, client_t] = $.bindKw(arguments, ["f", "t", "client_t"]);
  let captured, client_ts;
  if ((client_t != null)) {
    captured = _finite_time(f.meta.get("captured"));
    if ((captured != null)) {
      return $.gt(captured, client_t);
    }
    client_ts = _finite_time(f.meta.get("client_ts"));
    if (((client_ts != null) && $.lt(client_ts, client_t))) {
      return false;
    }
  }
  return $.gt(f.t, t);
}
export const $set = (name, value) => {
  switch (name) {
    case "_finite_time": _finite_time = value; break;
    case "shows_after": shows_after = value; break;
    case "META_GRACE_S": META_GRACE_S = value; break;
    case "FrameRing": FrameRing = value; break;
    default: throw new $.AttributeError(name);
  }
};
