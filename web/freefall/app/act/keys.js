import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as sys from "../../py/sys.js";
export const __name__ = "freefall.act.keys";
export let KEY_CODES, ALIASES, MODIFIER_FLAGS, MODIFIERS;
KEY_CODES = $.dictOf(["a", 0], ["s", 1], ["d", 2], ["f", 3], ["h", 4], ["g", 5], ["z", 6], ["x", 7], ["c", 8], ["v", 9], ["b", 11], ["q", 12], ["w", 13], ["e", 14], ["r", 15], ["y", 16], ["t", 17], ["o", 31], ["u", 32], ["i", 34], ["p", 35], ["l", 37], ["j", 38], ["k", 40], ["n", 45], ["m", 46], ["1", 18], ["2", 19], ["3", 20], ["4", 21], ["6", 22], ["5", 23], ["9", 25], ["7", 26], ["8", 28], ["0", 29], ["=", 24], ["+", 24], ["-", 27], ["]", 30], ["[", 33], ["'", 39], [";", 41], ["\\", 42], [",", 43], ["/", 44], [".", 47], ["`", 50], ["return", 36], ["tab", 48], ["space", 49], ["delete", 51], ["escape", 53], ["forwarddelete", 117], ["home", 115], ["end", 119], ["pageup", 116], ["pagedown", 121], ["left", 123], ["right", 124], ["down", 125], ["up", 126], ["help", 114], ["capslock", 57], ["f1", 122], ["f2", 120], ["f3", 99], ["f4", 118], ["f5", 96], ["f6", 97], ["f7", 98], ["f8", 100], ["f9", 101], ["f10", 109], ["f11", 103], ["f12", 111], ["volumeup", 72], ["volumedown", 73], ["mute", 74], ["cmd", 55], ["shift", 56], ["option", 58], ["control", 59], ["fn", 63], ["rightcmd", 54], ["rightshift", 60], ["rightoption", 61], ["rightcontrol", 62]);
ALIASES = $.dictOf(["command", "cmd"], ["meta", "cmd"], ["super", "cmd"], ["win", "cmd"], ["⌘", "cmd"], ["rightwin", "rightcmd"], ["rightalt", "rightoption"], ["rightctrl", "rightcontrol"], ["alt", "option"], ["opt", "option"], ["⌥", "option"], ["ctrl", "control"], ["ctl", "control"], ["⌃", "control"], ["⇧", "shift"], ["enter", "return"], ["ret", "return"], ["↩", "return"], ["esc", "escape"], ["backspace", "delete"], ["bksp", "delete"], ["del", "forwarddelete"], ["pgup", "pageup"], ["pgdn", "pagedown"], ["page_up", "pageup"], ["page_down", "pagedown"], ["arrowleft", "left"], ["arrowright", "right"], ["arrowup", "up"], ["arrowdown", "down"], ["spacebar", "space"], ["minus", "-"], ["equal", "="], ["equals", "="], ["comma", ","], ["period", "."], ["slash", "/"], ["backslash", "\\"], ["semicolon", ";"], ["quote", "'"], ["backtick", "`"], ["grave", "`"], ["plus", "+"]);
MODIFIER_FLAGS = $.dictOf(["shift", 131072], ["control", 262144], ["option", 524288], ["cmd", 1048576], ["fn", 8388608], ["rightshift", 131072], ["rightcontrol", 262144], ["rightoption", 524288], ["rightcmd", 1048576]);
MODIFIERS = $.frozenset(MODIFIER_FLAGS);
export function normalize_key(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let k;
  k = $m.lower($m.strip(name));
  if (!$.t(k)) {
    return null;
  }
  if (($.eq($.len(k), 1) && $.in_(k, KEY_CODES))) {
    return k;
  }
  if (($.eq(sys.platform, "win32") && $.eq(k, "delete"))) {
    return "forwarddelete";
  }
  k = ALIASES.get(k, k);
  return ($.in_(k, KEY_CODES) ? k : null);
}
export function parse_combo(combo) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [combo] = $.bindKw(arguments, ["combo"]);
  let text, parts, keys, p, n, $t1;
  text = $m.strip(combo);
  if ($.eq(text, "+")) {
    return null;
  }
  parts = (() => { const $r = []; for (const p of $.iter($m.split($m.replace(text, " ", ""), "+"))) { $r.push(p); } return $r; })();
  if (($.t(parts) && $.eq($.getitem(parts, -1), "") && $m.endswith(text, "++"))) {
    parts = $.add($.slice(parts, null, -2), ["+"]);
  }
  keys = [];
  for (p of $.iter(parts)) {
    if (!$.t(p)) {
      return null;
    }
    n = normalize_key(p);
    if ((n == null)) {
      return null;
    }
    $m.append(keys, n);
  }
  return ($.t($t1 = keys) ? $t1 : null);
}
export function flags_for(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  let f, k;
  f = 0;
  for (k of $.iter(keys)) {
    f = $.ior(f, MODIFIER_FLAGS.get(k, 0));
  }
  return f;
}
export const $set = (name, value) => {
  switch (name) {
    case "normalize_key": normalize_key = value; break;
    case "parse_combo": parse_combo = value; break;
    case "flags_for": flags_for = value; break;
    case "KEY_CODES": KEY_CODES = value; break;
    case "ALIASES": ALIASES = value; break;
    case "MODIFIER_FLAGS": MODIFIER_FLAGS = value; break;
    case "MODIFIERS": MODIFIERS = value; break;
    default: throw new $.AttributeError(name);
  }
};
