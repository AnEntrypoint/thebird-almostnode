import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as ipaddress from "../../py/ipaddress.js";
import * as time from "../../py/time.js";
import * as uuid from "../../py/uuid.js";
import * as wire from "./wire.js";
import { deque } from "../../py/collections.js";
import { BytesIO } from "../../py/io.js";
import { parse } from "../../py/urllib.js";
import { Image, ImageDraw } from "../../py/pil.js";
import { ws_proxy } from "../config.js";
import { Lane, classify, presses_twice, to_px } from "./gestures.js";
import { Rect } from "./wire.js";
import { asyncio as asyncio$2 } from "../../py/websockets.js";
export const __name__ = "freefall.point.dexter";
export let JPEG_QUALITY, LIT, WARMUP_TIMEOUT_S, STEP_TIMEOUT_S, OPEN_TIMEOUT_S, CURSOR, PRESSES, PointerError, PointResult, _Steps, DexterPointer;
JPEG_QUALITY = 50;
LIT = 24;
WARMUP_TIMEOUT_S = 240.0;
STEP_TIMEOUT_S = 10.0;
OPEN_TIMEOUT_S = 10.0;
CURSOR = [$.tup(0, 0), $.tup(0, 17), $.tup(4, 13), $.tup(7, 20), $.tup(10, 19), $.tup(7, 12), $.tup(12, 12)];
PRESSES = $.tup("click", "double", "drag", "scroll");
PointerError = $.cls(class PointerError extends $.ValueError {
});
PointerError.__module__ = "freefall.point.dexter";
PointResult = $.cls(class PointResult extends $.PyObject {
  summary() {
    const self = this;
    let s, ordered;
    s = ("pointer " + $.fmt(self.status));
    if ($.t(self.detail)) {
      s = $.iadd(s, (" (" + $.fmt(self.detail) + ")"));
    }
    if ($.t(self.step_ms)) {
      ordered = $.sorted(self.step_ms);
      s = $.iadd(s, (", " + $.fmt(self.steps) + " steps, step median " + $.fmt($.getitem(ordered, $.floordiv($.len(ordered), 2)), ".0f") + " ms, max " + $.fmt($.getitem(ordered, -1), ".0f") + " ms"));
    }
    if ($.t(self.inference_ms)) {
      ordered = $.sorted(self.inference_ms);
      s = $.iadd(s, (", inference median " + $.fmt($.getitem(ordered, $.floordiv($.len(ordered), 2)), ".0f") + " ms"));
    }
    s = $.iadd(s, (", setup " + $.fmt(self.setup_ms, ".0f") + " ms"));
    if ((self.first_press_ms != null)) {
      s = $.iadd(s, (", first press " + $.fmt(self.first_press_ms, ".0f") + " ms"));
    }
    return s;
  }
});
$.dataclass(PointResult, [["status"], ["detail", ""], ["steps", 0], ["step_ms", null, () => $.call($.list)], ["inference_ms", null, () => $.call($.list)], ["lines", null, () => $.call($.list)], ["setup_ms", 0.0], ["first_press_ms", null], ["capture", null]], {"floats": ["setup_ms", "first_press_ms"]});
PointResult.__module__ = "freefall.point.dexter";
export function check_url(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let parts, has_userinfo, $t1, $t2;
  try {
    parts = parse.urlsplit(url);
    has_userinfo = ((parts.username != null) || (parts.password != null) || $.in_("@", parts.netloc));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      throw $.thrown(PointerError("dexter url is not a valid URL"), null);
    } else {
      throw $e1;
    }
  }
  if (($.t(has_userinfo) || $.in_("@", $.getitem($m.split(url, "/ws", 1), 0)))) {
    throw PointerError("dexter url must not carry a user or password; set FREEFALL_DEXTER_KEY instead");
  }
  if ((!$.in_(parts.scheme, $.tup("ws", "wss")) || !$.t(parts.hostname))) {
    throw PointerError(("dexter url must be ws:// or wss://host:port/ws (got scheme " + $.fmt(($.t($t2 = parts.scheme) ? $t2 : "none"), "", "r") + ")"));
  }
  if ((!$.eq(parts.path, "/ws") || $.t(parts.query) || $.t(parts.fragment))) {
    throw PointerError("dexter-server speaks on the /ws path only");
  }
  return url;
}
export function is_loopback(host) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host] = $.bindKw(arguments, ["host"]);
  let $t1;
  if (!$.t(host)) {
    return false;
  }
  if ($.eq($m.lower(host), "localhost")) {
    return true;
  }
  try {
    return ipaddress.ip_address(host).is_loopback;
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return false;
    } else {
      throw $e1;
    }
  }
}
export function* probe(url, key, timeout, connect) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url, key, timeout, connect] = $.bindKw(arguments, ["url", "key", "timeout", "connect"]);
  if (key === undefined) key = null;
  if (timeout === undefined) timeout = 3.0;
  if (connect === undefined) connect = null;
  let pointer, t0, ws, exc, _, cfg, ms, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
  pointer = DexterPointer(url, $.kw({ key, connect }));
  t0 = time.perf_counter();
  try {
    $t1 = asyncio.timeout(timeout);
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      ws = (yield* pointer._open());
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, $.Exception)) {
      exc = $e;
      throw $.thrown(PointerError(("cannot reach " + $.fmt(url) + " (" + $.fmt($.type(exc).__name__) + ")")), exc);
    } else {
      throw $e4;
    }
  }
  try {
    try {
      yield* ws.send(wire.config(pointer.package_version));
      [_, cfg] = $.unpack((yield* pointer._expect(ws, $.setOf("server_config"), timeout)), 2);
    } catch ($e5) {
      const $e = $.exc($e5);
      if ($.isinstance($e, PointerError)) {
        throw $e;
      } else if ($.isinstance($e, $.Exception)) {
        exc = $e;
        throw $.thrown(PointerError(($.fmt(url) + " answered but not as a dexter-server (" + $.fmt($.type(exc).__name__) + ": " + $.fmt($.slice($.str(exc), null, 120)) + ")")), exc);
      } else {
        throw $e5;
      }
    }
  } finally {
    try {
      yield* $.close(ws);
    } catch ($e6) {
      const $e = $.exc($e6);
      if ($.isinstance($e, $.Exception)) {
      } else {
        throw $e6;
      }
    }
  }
  ms = $.mul($.sub(time.perf_counter(), t0), 1000);
  return ("model " + $.fmt(($.t($t7 = cfg.model) ? $t7 : "unnamed")) + ", " + $.fmt(cfg.control_hz) + " Hz, handshake " + $.fmt(ms, ".0f") + " ms");
}
export function cleartext_remote(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let parts;
  parts = parse.urlsplit(url);
  return ($.eq(parts.scheme, "ws") && !$.t(is_loopback(parts.hostname)));
}
export function lit_bbox(img) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [img] = $.bindKw(arguments, ["img"]);
  return img.convert("L").point(((v) => ($.gt(v, LIT) ? 255 : 0))).getbbox();
}
_Steps = $.cls(class _Steps extends $.PyObject {
  due(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    if ((self.last_request == null)) {
      return true;
    }
    return (!$.t(self.awaiting) && $.ge(frame, self.request_after) && $.ge($.sub(frame, self.last_request), self.stride));
  }
  requested(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    self.last_request = frame;
    self.awaiting = true;
  }
  take(actions, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [actions, frame] = $.bindKw(arguments, ["actions", "frame"]);
    const self = this;
    let start, end, offset;
    start = $.max(frame, self.steps_end);
    end = $.add(start, $.len(actions.rows));
    self.steps_end = end;
    self.awaiting = false;
    offset = $.sub(actions.first_frame_id, actions.read_frame_id);
    self.request_after = ($.t(presses_twice(actions.rows)) ? end : $.add(start, $.max(1, $.sub($.len(actions.rows), offset))));
    $m.extend(self.rows, (function* ($first) { for (const [i, row] of $.iter($first)) { yield $.tup($.add(start, i), row); } })($.iter($.enumerate(actions.rows))));
  }
});
$.dataclass(_Steps, [["stride"], ["last_request", null], ["awaiting", false], ["request_after", 0], ["steps_end", 0], ["rows", null, () => $.call(deque)]], {});
_Steps.__module__ = "freefall.point.dexter";
const $default1_should_stop = (() => false);
DexterPointer = $.cls(class DexterPointer extends $.PyObject {
  __init__(...$args) {
    let [url, key, max_seconds, guard, draw_cursor, package_version, connect, max_presses, max_scrolls] = $.params($args, ["url"], false, ["key", "max_seconds", "guard", "draw_cursor", "package_version", "connect", "max_presses", "max_scrolls"], false);
    if (key === undefined) key = null;
    if (max_seconds === undefined) max_seconds = 20.0;
    if (guard === undefined) guard = null;
    if (draw_cursor === undefined) draw_cursor = true;
    if (package_version === undefined) package_version = "freefall";
    if (connect === undefined) connect = null;
    if (max_presses === undefined) max_presses = 2;
    if (max_scrolls === undefined) max_scrolls = 10;
    const self = this;
    self.url = check_url(url);
    self.key = key;
    self.max_seconds = max_seconds;
    self.max_presses = max_presses;
    self.max_scrolls = max_scrolls;
    self.guard = guard;
    self.draw_cursor = draw_cursor;
    self.package_version = package_version;
    self._connect = connect;
  }
  _source(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let im, $t1, $t2, $t3;
    if ((self.guard != null)) {
      self.guard(frame.jpeg);
    }
    $t1 = Image.open(BytesIO(frame.jpeg), $.kw({ formats: ["JPEG"] }));
    im = $.enter($t1);
    $t2 = true;
    try {
      im.load();
      return im.convert("RGB");
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  _encode(img, capture, cursor) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [img, capture, cursor] = $.bindKw(arguments, ["img", "capture", "cursor"]);
    const self = this;
    let crop, cx, cy, pts, buf;
    crop = img.crop($.tup(capture.x, capture.y, $.add(capture.x, capture.w), $.add(capture.y, capture.h)));
    if (($.t(self.draw_cursor) && (cursor != null))) {
      [cx, cy] = $.unpack($.tup($.sub($.getitem(cursor, 0), capture.x), $.sub($.getitem(cursor, 1), capture.y)), 2);
      pts = (() => { const $r = []; for (const [dx, dy] of $.iter(CURSOR)) { $r.push($.tup($.add(cx, dx), $.add(cy, dy))); } return $r; })();
      ImageDraw.Draw(crop).polygon(pts, $.kw({ fill: $.tup(255, 255, 255), outline: $.tup(0, 0, 0) }));
    }
    buf = BytesIO();
    crop.save(buf, "JPEG", $.kw({ quality: JPEG_QUALITY }));
    return buf.getvalue();
  }
  *_open() {
    const self = this;
    let headers;
    if ((self._connect != null)) {
      return (yield* self._connect($.attr(self, "url")));
    }
    headers = ($.t(self.key) ? $.dictOf(["Authorization", ("Bearer " + $.fmt(self.key))]) : null);
    return (yield* asyncio$2.connect($.attr(self, "url"), $.kw({ additional_headers: headers, compression: null, max_size: $.lshift(1, 20), open_timeout: OPEN_TIMEOUT_S, proxy: ws_proxy($.attr(self, "url")) })));
  }
  static *_expect(ws, kinds, timeout) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ws, kinds, timeout] = $.bindKw(arguments, ["ws", "kinds", "timeout"]);
    let deadline, left, raw, kind, value, $t1, $t2, $t3;
    deadline = $.add(time.monotonic(), timeout);
    while (true) {
      left = $.sub(deadline, time.monotonic());
      if ($.le(left, 0)) {
        throw PointerError(("no " + $.fmt($m.join("/", $.sorted(kinds))) + " from dexter-server in " + $.fmt(timeout, ".0f") + " s"));
      }
      $t1 = asyncio.timeout(left);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        raw = (yield* ws.recv());
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
      [kind, value] = $.unpack(wire.decode(raw), 2);
      if ($.in_(kind, kinds)) {
        return $.tup(kind, value);
      }
      if (!$.in_(kind, $.tup("obs_ack", "keepalive", "actions"))) {
        throw PointerError(("unexpected " + $.fmt(kind) + " from dexter-server"));
      }
    }
  }
  *point(...$args) {
    let [instruction, frames, dispatch, should_stop, stop_after_press] = $.params($args, ["instruction"], false, ["frames", "dispatch", "should_stop", "stop_after_press"], false);
    if (should_stop === undefined) should_stop = $default1_should_stop;
    if (stop_after_press === undefined) stop_after_press = false;
    const self = this;
    let t_start, frame, img, exc, ws, $t1, $t2, $t3, $t4;
    self._stop_after_press = stop_after_press;
    if (!$.t($m.strip(instruction))) {
      return PointResult("error", "empty instruction");
    }
    t_start = time.perf_counter();
    frame = frames.newest();
    if ((frame == null)) {
      return PointResult("error", "no frame");
    }
    try {
      img = self._source(frame);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        return PointResult("error", ("frame guard: " + $.fmt(exc)));
      } else {
        throw $e1;
      }
    }
    try {
      ws = (yield* self._open());
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        return PointResult("error", ("cannot reach dexter-server at " + $.fmt($.attr(self, "url")) + ": " + $.fmt($.type(exc).__name__)));
      } else {
        throw $e2;
      }
    }
    try {
      try {
        return (yield* self._session(ws, instruction, frames, frame, img, dispatch, should_stop, t_start));
      } catch ($e3) {
        const $e = $.exc($e3);
        if ($.isinstance($e, PointerError) || $.isinstance($e, wire.WireError)) {
          exc = $e;
          return PointResult("error", $.slice($.str(exc), null, 300));
        } else if ($.isinstance($e, $.OSError) || $.isinstance($e, $.TimeoutError)) {
          exc = $e;
          return PointResult("error", ("dexter-server connection: " + $.fmt($.type(exc).__name__)));
        } else if ($.isinstance($e, $.Exception)) {
          exc = $e;
          return PointResult("error", ("dexter-server: " + $.fmt($.type(exc).__name__) + ": " + $.fmt($.slice($.str(exc), null, 200))));
        } else {
          throw $e3;
        }
      }
    } finally {
      try {
        yield* $.close(ws);
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e4;
        }
      }
    }
  }
  *_session(ws, instruction, frames, frame, img, dispatch, should_stop, t_start) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ws, instruction, frames, frame, img, dispatch, should_stop, t_start] = $.bindKw(arguments, ["ws", "instruction", "frames", "frame", "img", "dispatch", "should_stop", "t_start"]);
    const self = this;
    let _, cfg, size, display, box, wanted, kind, value, capture, lane, sid, result, $t1;
    yield* ws.send(wire.config(self.package_version));
    [_, cfg] = $.unpack((yield* self._expect(ws, $.setOf("server_config"), OPEN_TIMEOUT_S)), 2);
    if ((!$.t(cfg.image_on_every_capture) || !$.eq(cfg.combine, "play_steps"))) {
      throw PointerError("this dexter-server does not serve a step model");
    }
    size = $.tup(frame.width, frame.height);
    display = Rect(0, 0, ...$.spread(size));
    box = lit_bbox(img);
    wanted = ($.t(box) ? Rect($.getitem(box, 0), $.getitem(box, 1), $.sub($.getitem(box, 2), $.getitem(box, 0)), $.sub($.getitem(box, 3), $.getitem(box, 1))) : display);
    yield* ws.send(wire.view(display, wanted));
    [kind, value] = $.unpack((yield* self._expect(ws, $.setOf("view_set", "view_refused"), OPEN_TIMEOUT_S)), 2);
    if (($.eq(kind, "view_refused") && !$.eq(wanted, display))) {
      yield* ws.send(wire.view(display, display));
      [kind, value] = $.unpack((yield* self._expect(ws, $.setOf("view_set", "view_refused"), OPEN_TIMEOUT_S)), 2);
    }
    if ($.eq(kind, "view_refused")) {
      throw PointerError(("dexter-server refused the " + $.fmt($.getitem(size, 0)) + "x" + $.fmt($.getitem(size, 1)) + " frame: " + $.fmt(value)));
    }
    capture = value;
    if (($.lt(capture.x, 0) || $.lt(capture.y, 0) || $.gt($.add(capture.x, capture.w), $.getitem(size, 0)) || $.gt($.add(capture.y, capture.h), $.getitem(size, 1)))) {
      throw PointerError(("dexter-server set a view " + $.fmt(capture) + " outside the " + $.fmt($.getitem(size, 0)) + "x" + $.fmt($.getitem(size, 1)) + " frame"));
    }
    lane = Lane(capture, $.kw({ cursor: $.tup($.add(capture.x, $.floordiv(capture.w, 2)), $.add(capture.y, $.floordiv(capture.h, 2))) }));
    yield* ws.send(wire.warmup(self._encode(img, capture, lane.cursor)));
    yield* self._expect(ws, $.setOf("warmup_done"), WARMUP_TIMEOUT_S);
    sid = $.add("ff_", $.slice($.attr(uuid.uuid4(), "hex"), null, 20));
    yield* ws.send(wire.session("session_begin", sid));
    yield* self._expect(ws, $.setOf("session_ready"), OPEN_TIMEOUT_S);
    result = PointResult("timeout", $.kw({ capture }));
    result.setup_ms = $.mul($.sub(time.perf_counter(), t_start), 1000);
    try {
      yield* self._play(ws, sid, cfg, instruction, frames, frame, img, lane, dispatch, should_stop, result);
    } finally {
      result.lines = $.list(lane.sent);
      try {
        yield* ws.send(wire.session("session_end", sid));
        yield* self._expect(ws, $.setOf("session_ended"), 2.0);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
    return result;
  }
  *_play(ws, sid, cfg, instruction, frames, frame, img, lane, dispatch, should_stop, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ws, sid, cfg, instruction, frames, frame, img, lane, dispatch, should_stop, result] = $.bindKw(arguments, ["ws", "sid", "cfg", "instruction", "frames", "frame", "img", "lane", "dispatch", "should_stop", "result"]);
    const self = this;
    let hz, steps, queue, failed, requested_at, state, cx, cy, t0, ending, used, dropped, drop, frame_now, sender, receiver, send_task, recv_task, seq, cached, last_frame_id, fid, newest, exc, _, row, request, key, jpeg, $t1, $t2, $t3, $t4, $t5, $t6;
    hz = cfg.control_hz;
    steps = _Steps(cfg.request_stride);
    queue = asyncio.Queue();
    failed = [];
    requested_at = $.dictOf();
    state = [0.5, 0.5, 0.0, 0.0, 0.0];
    [cx, cy] = $.unpack(lane.cursor, 2);
    $t1 = $.unpack($.tup($.truediv($.sub(cx, lane.capture.x), lane.capture.w), $.truediv($.sub(cy, lane.capture.y), lane.capture.h)), 2);
    $.setitem(state, 0, $t1[0]);
    $.setitem(state, 1, $t1[1]);
    t0 = time.perf_counter();
    ending = [];
    used = $.dictOf([false, 0], [true, 0]);
    dropped = [];
    drop = function drop(reason) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
      $m.append(dropped, reason);
      [result.status, result.detail] = $.unpack($.tup("error", reason), 2);
      while (!$.t(queue.empty())) {
        queue.get_nowait();
      }
    };
    frame_now = function frame_now() {
      return $.int($.mul($.sub(time.perf_counter(), t0), hz));
    };
    sender = function* sender() {
      let line, ok, exc, $t1;
      while (true) {
        line = (yield* queue.get());
        if (((line == null) || $.t(dropped))) {
          return null;
        }
        try {
          ok = (yield* dispatch(line));
        } catch ($e1) {
          const $e = $.exc($e1);
          if ($.isinstance($e, $.Exception)) {
            exc = $e;
            ok = false;
            $m.append(failed, ($.fmt(line) + ": " + $.fmt($.type(exc).__name__)));
          } else {
            throw $e1;
          }
        }
        if (!$.t(ok)) {
          $m.append(failed, line);
          return null;
        }
        if (((result.first_press_ms == null) && $.in_($.getitem($m.split(line), 0), PRESSES))) {
          result.first_press_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
          if ($.t(self._stop_after_press)) {
            $m.append(ending, "pressed");
            return null;
          }
        }
      }
    };
    receiver = function* receiver() {
      let kind, value, sent, g, line, verb, $t1;
      while (true) {
        [kind, value] = $.unpack(wire.decode((yield* ws.recv())), 2);
        if (!$.eq(kind, "actions")) {
          if ($.in_(kind, $.tup("obs_ack", "keepalive"))) {
            continue;
          }
          throw PointerError(("unexpected " + $.fmt(kind) + " during a session"));
        }
        if (!$.eq(value.session_id, sid)) {
          throw PointerError("actions for another session");
        }
        sent = $m.pop(requested_at, value.read_frame_id, null);
        if ((sent != null)) {
          $m.append(result.step_ms, $.mul($.sub(time.perf_counter(), sent), 1000));
        }
        $m.append(result.inference_ms, value.inference_ms);
        result.steps = result.steps + 1;
        steps.take(value, frame_now());
        if ($.in_(value.step_status, $.tup("complete", "impossible"))) {
          $m.append(ending, ($.eq(value.step_status, "complete") ? "done" : "impossible"));
          return null;
        }
        g = classify(value.rows, lane.held, cfg.button_threshold, cfg.scroll_threshold, cfg.scroll_gain);
        for (line of $.iter(lane.lines(g))) {
          verb = $.getitem($m.split(line), 0);
          $t1 = $.eq(verb, "scroll");
          $.setitem(used, $t1, $.iadd($.getitem(used, $t1), $.in_(verb, PRESSES)));
          if (($.gt($.getitem(used, false), self.max_presses) || $.gt($.getitem(used, true), self.max_scrolls))) {
            result.detail = ("press limit (" + $.fmt(self.max_presses) + " clicks, " + $.fmt(self.max_scrolls) + " scrolls) reached");
            $m.append(ending, "stopped");
            return null;
          }
          queue.put_nowait(line);
        }
      }
    };
    yield* ws.send(wire.instruction(sid, instruction, 0));
    send_task = asyncio.create_task(sender());
    recv_task = asyncio.create_task(receiver());
    seq = frame.seq;
    cached = $.tup(null, $.bytesLit(""));
    last_frame_id = -1;
    try {
      while (true) {
        if ($.t(ending)) {
          result.status = $.getitem(ending, 0);
          break;
        }
        if ($.t(recv_task.done())) {
          recv_task.result();
          result.status = ($.t(ending) ? $.getitem(ending, 0) : "error");
          break;
        }
        if (($.t(failed) || $.t(send_task.done()))) {
          [result.status, result.detail] = $.unpack($.tup("stopped", ("command not run: " + $.fmt(($.t(failed) ? $.getitem(failed, 0) : "?")))), 2);
          break;
        }
        yield* asyncio.sleep(0);
        if ($.t(should_stop())) {
          [result.status, result.detail] = $.unpack($.tup("stopped", "interrupted"), 2);
          break;
        }
        if ($.gt($.sub(time.perf_counter(), t0), self.max_seconds)) {
          [result.status, result.detail] = $.unpack($.tup("timeout", ("no done after " + $.fmt(self.max_seconds, ".0f") + " s")), 2);
          break;
        }
        fid = frame_now();
        if ($.le(fid, last_frame_id)) {
          yield* asyncio.sleep($.sub($.truediv($.add(last_frame_id, 1), hz), $.sub(time.perf_counter(), t0)));
          continue;
        }
        last_frame_id = fid;
        newest = frames.newest();
        if (((newest != null) && !$.eq(newest.seq, seq))) {
          if (!$.eq($.tup(newest.width, newest.height), $.tup(frame.width, frame.height))) {
            drop("frame size changed");
            break;
          }
          try {
            img = self._source(newest);
          } catch ($e2) {
            const $e = $.exc($e2);
            if ($.isinstance($e, $.Exception)) {
              exc = $e;
              drop(("frame guard refused a frame mid-run: " + $.fmt($.slice($.str(exc), null, 200))));
              break;
            } else {
              throw $e2;
            }
          }
          seq = newest.seq;
        }
        while (($.t(steps.rows) && $.le($.getitem($.getitem(steps.rows, 0), 0), fid))) {
          [_, row] = $.unpack(steps.rows.popleft(), 2);
          state = [$.getitem(row, 0), $.getitem(row, 1), $.float($.gt($.getitem(row, 2), cfg.button_threshold)), $.float($.gt($.getitem(row, 3), cfg.button_threshold)), ($.ge($.abs($.getitem(row, 4)), cfg.scroll_threshold) ? $.getitem(row, 4) : 0.0)];
        }
        request = steps.due(fid);
        if ($.t(request)) {
          steps.requested(fid);
          $.setitem(requested_at, fid, time.perf_counter());
        }
        key = $.tup(seq, _cursor_px(state, lane.capture));
        if (!$.eq(key, $.getitem(cached, 0))) {
          cached = $.tup(key, self._encode(img, lane.capture, $.getitem(key, 1)));
        }
        jpeg = $.getitem(cached, 1);
        yield* ws.send(wire.obs(sid, jpeg, $.tuple(state), fid, $.truediv(fid, hz), request));
        $.setitem(state, 4, 0.0);
      }
    } finally {
      recv_task.cancel();
      queue.put_nowait(null);
      yield* asyncio.gather(recv_task, $.kw({ return_exceptions: true }));
      try {
        $t3 = asyncio.timeout(STEP_TIMEOUT_S);
        yield* $t3.__aenter__();
        $t4 = true;
        try {
          yield* send_task;
        } catch ($e5) {
          $t4 = false;
          if (!$.t((yield* $t3.__aexit__($.exc($e5).constructor, $.exc($e5), null)))) throw $e5;
        } finally {
          if ($t4) yield* $t3.__aexit__(null, null, null);
        }
      } catch ($e6) {
        const $e = $.exc($e6);
        if ($.isinstance($e, $.TimeoutError)) {
          send_task.cancel();
          if ($.eq(result.status, "done")) {
            [result.status, result.detail] = $.unpack($.tup("timeout", "waiting for command acknowledgement"), 2);
          }
        } else {
          throw $e6;
        }
      }
      if (($.t(failed) && !$.in_(result.status, $.tup("stopped", "error")))) {
        [result.status, result.detail] = $.unpack($.tup("stopped", ("command not run: " + $.fmt($.getitem(failed, 0)))), 2);
      }
    }
  }
});
$.classattr(DexterPointer, "name", "dexter");
$.staticmethod(DexterPointer, "_expect");
DexterPointer.__module__ = "freefall.point.dexter";
export function _cursor_px(state, capture) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [state, capture] = $.bindKw(arguments, ["state", "capture"]);
  return to_px($.getitem(state, 0), $.getitem(state, 1), capture);
}
export const $set = (name, value) => {
  switch (name) {
    case "check_url": check_url = value; break;
    case "is_loopback": is_loopback = value; break;
    case "probe": probe = value; break;
    case "cleartext_remote": cleartext_remote = value; break;
    case "lit_bbox": lit_bbox = value; break;
    case "_cursor_px": _cursor_px = value; break;
    case "JPEG_QUALITY": JPEG_QUALITY = value; break;
    case "LIT": LIT = value; break;
    case "WARMUP_TIMEOUT_S": WARMUP_TIMEOUT_S = value; break;
    case "STEP_TIMEOUT_S": STEP_TIMEOUT_S = value; break;
    case "OPEN_TIMEOUT_S": OPEN_TIMEOUT_S = value; break;
    case "CURSOR": CURSOR = value; break;
    case "PRESSES": PRESSES = value; break;
    case "PointerError": PointerError = value; break;
    case "PointResult": PointResult = value; break;
    case "_Steps": _Steps = value; break;
    case "DexterPointer": DexterPointer = value; break;
    default: throw new $.AttributeError(name);
  }
};
