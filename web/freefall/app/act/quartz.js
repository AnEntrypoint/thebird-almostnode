import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as time from "../../py/time.js";
export const __name__ = "freefall.act.quartz";
export let OUR_TAG, QuartzBackend, EVENT_KINDS, MAX_POSTED, DryRunBackend;
OUR_TAG = 96981502;
QuartzBackend = $.cls(class QuartzBackend extends $.PyObject {
  __init__() {
    const self = this;
    let Q;
    Q = $.installed("Quartz");
    self.Q = Q;
    self.source = Q.CGEventSourceCreate(Q.kCGEventSourceStateHIDSystemState);
    Q.CGEventSourceSetLocalEventsSuppressionInterval(self.source, 0.0);
    self.buttons_down = $.setOf_();
    self.down_codes = $.dictOf();
    self.down_flags = $.dictOf();
    self._layout_fp = null;
    self._char_table = $.dictOf();
  }
  _tag(ev) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev] = $.bindKw(arguments, ["ev"]);
    const self = this;
    self.Q.CGEventSetIntegerValueField(ev, self.Q.kCGEventSourceUserData, OUR_TAG);
  }
  _post(ev, flags) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev, flags] = $.bindKw(arguments, ["ev", "flags"]);
    const self = this;
    let Q;
    Q = self.Q;
    Q.CGEventSetFlags(ev, flags);
    self._tag(ev);
    Q.CGEventPost(Q.kCGHIDEventTap, ev);
  }
  _cursor() {
    const self = this;
    let p;
    p = self.Q.CGEventGetLocation(self.Q.CGEventCreate(null));
    return $.tup(p.x, p.y);
  }
  _mouse_types(button) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [button] = $.bindKw(arguments, ["button"]);
    const self = this;
    let Q;
    Q = self.Q;
    return $.getitem($.dictOf(["left", $.tup(Q.kCGEventLeftMouseDown, Q.kCGEventLeftMouseUp, Q.kCGEventLeftMouseDragged, Q.kCGMouseButtonLeft)], ["right", $.tup(Q.kCGEventRightMouseDown, Q.kCGEventRightMouseUp, Q.kCGEventRightMouseDragged, Q.kCGMouseButtonRight)], ["middle", $.tup(Q.kCGEventOtherMouseDown, Q.kCGEventOtherMouseUp, Q.kCGEventOtherMouseDragged, Q.kCGMouseButtonCenter)]), button);
  }
  _probe_char(code, flags) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [code, flags] = $.bindKw(arguments, ["code", "flags"]);
    const self = this;
    let probe, event, NSEvent, NSEventTypeKeyDown, $t1;
    NSEvent = $.getattr($.installed("AppKit"), "NSEvent");
    NSEventTypeKeyDown = $.getattr($.installed("AppKit"), "NSEventTypeKeyDown");
    probe = self.Q.CGEventCreateKeyboardEvent(self.source, code, true);
    self.Q.CGEventSetFlags(probe, flags);
    event = NSEvent.eventWithCGEvent_(probe);
    if ((!$.t(event) || !$.eq(event.type(), NSEventTypeKeyDown))) {
      return "";
    }
    return $m.lower(($.t($t1 = event.characters()) ? $t1 : ""));
  }
  _layout_table() {
    const self = this;
    let Q, layers, main_codes, table, flags, code, ch;
    Q = self.Q;
    layers = $.tup(0, Q.kCGEventFlagMaskShift, Q.kCGEventFlagMaskAlternate, $.or_(Q.kCGEventFlagMaskShift, Q.kCGEventFlagMaskAlternate));
    main_codes = $.tup(...$.spread($.range(51)), 93, 94);
    table = $.dictOf();
    for (flags of $.iter(layers)) {
      for (code of $.iter(main_codes)) {
        ch = self._probe_char(code, flags);
        if (($.eq($.len(ch), 1) && $.ge($.ord(ch), 32) && !$.in_(ch, table))) {
          $.setitem(table, ch, $.tup(code, flags));
        }
      }
    }
    return table;
  }
  character_stroke(key) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [key] = $.bindKw(arguments, ["key"]);
    const self = this;
    let fp_codes, fp, stroke;
    fp_codes = $.tup(0, 6, 10, 12, 24, 29, 30, 33, 43, 50);
    fp = $.tuple((function* ($first) { for (const code of $.iter($first)) { yield self._probe_char(code, 0); } })($.iter(fp_codes)));
    if ((!$.eq(fp, self._layout_fp) || !$.t(self._char_table))) {
      self._char_table = self._layout_table();
      self._layout_fp = fp;
    }
    stroke = self._char_table.get(key);
    if ((stroke == null)) {
      throw $.ValueError("unavailable key in active layout");
    }
    return stroke;
  }
  post(e) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
    const self = this;
    let Q, x, y, down_t, up_t, drag_t, btn, etype, ev, down, code, extra;
    Q = self.Q;
    if ($.eq(e.kind, "sleep")) {
      time.sleep($.truediv(e.ms, 1000.0));
      return null;
    }
    if ($.in_(e.kind, $.setOf("mouse_move", "mouse_down", "mouse_up", "mouse_drag"))) {
      [x, y] = $.unpack(((e.x != null) ? $.tup(e.x, e.y) : self._cursor()), 2);
      [down_t, up_t, drag_t, btn] = $.unpack(self._mouse_types(e.button), 4);
      if ($.eq(e.kind, "mouse_move")) {
        etype = ($.t(self.buttons_down) ? drag_t : Q.kCGEventMouseMoved);
      } else if ($.eq(e.kind, "mouse_down")) {
        etype = down_t;
        self.buttons_down.add(e.button);
      } else if ($.eq(e.kind, "mouse_up")) {
        etype = up_t;
        self.buttons_down.discard(e.button);
      } else {
        etype = drag_t;
      }
      ev = Q.CGEventCreateMouseEvent(self.source, etype, $.tup(x, y), btn);
      if ($.in_(e.kind, $.setOf("mouse_down", "mouse_up"))) {
        Q.CGEventSetIntegerValueField(ev, Q.kCGMouseEventClickState, e.click_state);
      }
      self._post(ev, e.flags);
      return null;
    }
    if ($.in_(e.kind, $.setOf("key_down", "key_up"))) {
      down = $.eq(e.kind, "key_down");
      code = self.down_codes.get(e.key);
      extra = self.down_flags.get(e.key, 0);
      if ((code == null)) {
        [code, extra] = $.unpack(($.eq($.len(e.key), 1) ? self.character_stroke(e.key) : $.tup(e.keycode, 0)), 2);
      }
      ev = Q.CGEventCreateKeyboardEvent(self.source, code, down);
      self._post(ev, $.or_(e.flags, extra));
      if ($.t(down)) {
        $.setitem(self.down_codes, e.key, code);
        $.setitem(self.down_flags, e.key, extra);
      } else {
        $m.pop(self.down_codes, e.key, null);
        $m.pop(self.down_flags, e.key, null);
      }
      return null;
    }
    if ($.eq(e.kind, "unicode")) {
      for (down of $.iter($.tup(true, false))) {
        ev = Q.CGEventCreateKeyboardEvent(self.source, 0, down);
        Q.CGEventKeyboardSetUnicodeString(ev, $.floordiv($.len($m.encode(e.text, "utf-16-le")), 2), e.text);
        self._post(ev, e.flags);
      }
      time.sleep(0.004);
      return null;
    }
    if ($.eq(e.kind, "scroll")) {
      ev = Q.CGEventCreateScrollWheelEvent(self.source, Q.kCGScrollEventUnitLine, 2, e.dy, e.dx);
      self._post(ev, e.flags);
      return null;
    }
    throw $.ValueError(("unknown event kind " + $.fmt(e.kind)));
  }
});
$.classattr(QuartzBackend, "name", "quartz");
QuartzBackend.__module__ = "freefall.act.quartz";
EVENT_KINDS = $.frozenset($.setOf("mouse_move", "mouse_down", "mouse_up", "mouse_drag", "key_down", "key_up", "scroll", "unicode", "sleep"));
MAX_POSTED = 1000;
const $default1_keep = MAX_POSTED;
DryRunBackend = $.cls(class DryRunBackend extends $.PyObject {
  __init__(keep) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keep] = $.bindKw(arguments, ["keep"]);
    if (keep === undefined) keep = $default1_keep;
    const self = this;
    self.posted = [];
    self.keep = keep;
  }
  post(e) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
    const self = this;
    if (!$.in_(e.kind, EVENT_KINDS)) {
      throw $.ValueError(("unknown event kind " + $.fmt(e.kind)));
    }
    $m.append(self.posted, e);
    if ($.gt($.len(self.posted), self.keep)) {
      $.delSlice(self.posted, null, $.sub($.len(self.posted), self.keep));
    }
  }
});
$.classattr(DryRunBackend, "name", "dry-run");
DryRunBackend.__module__ = "freefall.act.quartz";
export const $set = (name, value) => {
  switch (name) {
    case "OUR_TAG": OUR_TAG = value; break;
    case "QuartzBackend": QuartzBackend = value; break;
    case "EVENT_KINDS": EVENT_KINDS = value; break;
    case "MAX_POSTED": MAX_POSTED = value; break;
    case "DryRunBackend": DryRunBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
