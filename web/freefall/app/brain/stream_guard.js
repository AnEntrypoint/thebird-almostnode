import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import { Delta } from "../providers/base.js";
export const __name__ = "freefall.brain.stream_guard";
export let MAX_PENDING, StreamGuard;
MAX_PENDING = 256;
StreamGuard = $.cls(class StreamGuard extends $.PyObject {
  __init__() {
    const self = this;
    self.text = "";
    self.attempt = 0;
    self._got = "";
    self._pending = $.dictOf();
    self.repeats = 0;
    self.reordered = 0;
    self.restarts = 0;
    self.diverged = null;
  }
  get missing() {
    const self = this;
    return $.len(self._pending);
  }
  feed(chunk) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [chunk] = $.bindKw(arguments, ["chunk"]);
    const self = this;
    let o, s, end, have;
    if ((self.diverged != null)) {
      return "";
    }
    if (!$.isinstance(chunk, Delta)) {
      self._got = $.iadd(self._got, chunk);
      return self._emit();
    }
    if ($.lt(chunk.attempt, self.attempt)) {
      self.repeats = self.repeats + 1;
      return "";
    }
    if ($.gt(chunk.attempt, self.attempt)) {
      self.attempt = chunk.attempt;
      self.restarts = self.restarts + 1;
      self._got = "";
      $m.clear(self._pending);
    }
    [o, s] = $.unpack($.tup(chunk.offset, $.str(chunk)), 2);
    if ($.lt(o, 0)) {
      return self._stop("a chunk with a negative offset");
    }
    end = $.add(o, $.len(s));
    have = $.len(self._got);
    if ($.le(end, have)) {
      if (!$.eq($.slice(self._got, o, end), s)) {
        return self._stop("the same part of the reply arrived with different text");
      }
      self.repeats = self.repeats + 1;
      return "";
    }
    if ($.gt(o, have)) {
      if (!$.eq(self._pending.get(o, s), s)) {
        return self._stop("the same part of the reply arrived with different text");
      }
      if ($.in_(o, self._pending)) {
        self.repeats = self.repeats + 1;
        return "";
      }
      if ($.ge($.len(self._pending), MAX_PENDING)) {
        return self._stop("too many chunks out of order");
      }
      $.setitem(self._pending, o, s);
      self.reordered = self.reordered + 1;
      return "";
    }
    if (!$.eq($.slice(self._got, o), $.slice(s, null, $.sub(have, o)))) {
      return self._stop("the same part of the reply arrived with different text");
    }
    self._got = $.iadd(self._got, $.slice(s, $.sub(have, o)));
    self._drain();
    return self._emit();
  }
  _drain() {
    const self = this;
    let have, ready, o, s;
    while ($.t(self._pending)) {
      have = $.len(self._got);
      ready = (() => { const $r = []; for (const o of $.iter(self._pending)) { if (!$.le(o, have)) continue; $r.push(o); } return $r; })();
      if (!$.t(ready)) {
        return null;
      }
      for (o of $.iter($.sorted(ready))) {
        s = $m.pop(self._pending, o);
        if ($.le($.add(o, $.len(s)), $.len(self._got))) {
          if (!$.eq($.slice(self._got, o, $.add(o, $.len(s))), s)) {
            self._stop("the same part of the reply arrived with different text");
            return null;
          }
          continue;
        }
        if (!$.eq($.slice(self._got, o), $.slice(s, null, $.sub($.len(self._got), o)))) {
          self._stop("the same part of the reply arrived with different text");
          return null;
        }
        self._got = $.iadd(self._got, $.slice(s, $.sub($.len(self._got), o)));
      }
    }
  }
  _emit() {
    const self = this;
    let n, new$;
    if ((self.diverged != null)) {
      return "";
    }
    n = $.len(self.text);
    if ($.le($.len(self._got), n)) {
      if (!$.eq($.slice(self.text, null, $.len(self._got)), self._got)) {
        return self._stop("the model started its reply over with different lines");
      }
      return "";
    }
    if (!$.eq($.slice(self._got, null, n), self.text)) {
      return self._stop("the model started its reply over with different lines");
    }
    new$ = $.slice(self._got, n);
    self.text = self._got;
    return new$;
  }
  _stop(why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why] = $.bindKw(arguments, ["why"]);
    const self = this;
    self.diverged = why;
    $m.clear(self._pending);
    return "";
  }
});
StreamGuard.__module__ = "freefall.brain.stream_guard";
export const $set = (name, value) => {
  switch (name) {
    case "MAX_PENDING": MAX_PENDING = value; break;
    case "StreamGuard": StreamGuard = value; break;
    default: throw new $.AttributeError(name);
  }
};
