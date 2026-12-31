import * as $ from "../../py/rt.js";
export const __name__ = "freefall.brain.planned_window";
export let Window, IN_WINDOW_KEYS, IN_WINDOW_SHORTCUTS, Binding, PlannedWindow;
Window = null;
IN_WINDOW_KEYS = $.frozenset($.setOf("delete", "forwarddelete", "left", "right", "up", "down", "home", "end", "tab"));
IN_WINDOW_SHORTCUTS = $.frozenset($.setOf("a", "c", "x", "v", "z", "l"));
export function keeps_window(cmd, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, platform] = $.bindKw(arguments, ["cmd", "platform"]);
  let v, a, text, keys, mod, rest;
  [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
  if ($.eq(v, "type")) {
    text = a.get("text", "");
    return (!$.in_("\n", text) && !$.in_("\r", text));
  }
  if ($.eq(v, "press")) {
    keys = $.setOf_(a.get("keys", $.tup()));
    mod = ($.eq(platform, "macos") ? "cmd" : "control");
    rest = $.sub(keys, $.setOf("shift"));
    if (($.t(rest) && $.le(rest, IN_WINDOW_KEYS))) {
      return true;
    }
    return ($.le($.sub(keys, $.setOf(mod)), IN_WINDOW_SHORTCUTS) && $.in_(mod, keys) && $.eq($.len(keys), 2));
  }
  if ($.in_(v, $.tup("move", "scroll"))) {
    return true;
  }
  return $.in_(v, $.tup("wait", "say", "note", "answer", "done", "inspect", "task", "point", "el_point"));
}
Binding = $.cls(class Binding extends $.PyObject {
});
$.dataclass(Binding, [["window"], ["replaced", false]], {});
Binding.__module__ = "freefall.brain.planned_window";
PlannedWindow = $.cls(class PlannedWindow extends $.PyObject {
  __init__() {
    const self = this;
    self.window = null;
    self.seen = false;
  }
  drop() {
    const self = this;
    self.window = null;
    self.seen = false;
  }
  clicked(window) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [window] = $.bindKw(arguments, ["window"]);
    const self = this;
    self.window = window;
    self.seen = false;
  }
  look(front) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [front] = $.bindKw(arguments, ["front"]);
    const self = this;
    if ((self.window == null)) {
      return null;
    }
    if (((front != null) && $.eq(front, self.window))) {
      self.seen = true;
    } else {
      self.drop();
    }
  }
  ran(cmd, platform) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, platform] = $.bindKw(arguments, ["cmd", "platform"]);
    const self = this;
    if (((self.window != null) && !$.t(keeps_window(cmd, platform)))) {
      self.drop();
    }
  }
  at_prompt(front, kind) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [front, kind] = $.bindKw(arguments, ["front", "kind"]);
    if (kind === undefined) kind = null;
    const self = this;
    let win;
    if (((self.window == null) || !$.t(self.seen) || (front == null))) {
      return null;
    }
    win = self.window;
    if ($.eq($.getitem(front, 1), $.getitem(win, 1))) {
      if ((kind != null)) {
        return null;
      }
      if (!$.eq(front, win)) {
        return Binding(win, $.kw({ replaced: true }));
      }
    }
    return Binding(win);
  }
});
PlannedWindow.__module__ = "freefall.brain.planned_window";
export const $set = (name, value) => {
  switch (name) {
    case "keeps_window": keeps_window = value; break;
    case "Window": Window = value; break;
    case "IN_WINDOW_KEYS": IN_WINDOW_KEYS = value; break;
    case "IN_WINDOW_SHORTCUTS": IN_WINDOW_SHORTCUTS = value; break;
    case "Binding": Binding = value; break;
    case "PlannedWindow": PlannedWindow = value; break;
    default: throw new $.AttributeError(name);
  }
};
