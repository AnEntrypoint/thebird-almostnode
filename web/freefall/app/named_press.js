import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as re from "../py/re.js";
import { element_describe, element_name, element_names, element_role } from "./commands.js";
import { PROMPT_VALUE_CHARS, SECURE_ROLES } from "./elements.js";
import { PRESSABLE_ROLES, _same_name, is_chrome } from "./instant.js";
export const __name__ = "freefall.named_press";
export let NAMED_WAIT_S, NAMED_SEEN_S, SEEN_KINDS, NAMED_QUIET_S, RESULTS_QUIET_S, MAX_CANDIDATES, ROLE_WORDS, ROLE_ALIASES, _ROLE_RE, NOT_ACTED_ON, TEXT_ROW_ROLES, ROW_WORDS, RESULTS_ADDRESS, ADDRESS_ROLES, RESULT_ROW_ROLES, SKIP_AD_NAMES, SKIP_ROLES, AD_MARK, Resolution, FINDER_BUNDLE, CUT_SHORT, CUT_SHORT_HINT;
NAMED_WAIT_S = 6.0;
NAMED_SEEN_S = 1.5;
SEEN_KINDS = $.frozenset($.setOf("ambiguous", "hidden", "secure", "behind_layer"));
NAMED_QUIET_S = 0.25;
RESULTS_QUIET_S = 0.5;
MAX_CANDIDATES = 6;
ROLE_WORDS = $.dictOf(["button", $.frozenset($.setOf("button", "menubutton", "popupbutton"))], ["link", $.frozenset($.setOf("link"))], ["tab", $.frozenset($.setOf("tab", "radiobutton", "tabitem", "page tab"))], ["checkbox", $.frozenset($.setOf("checkbox", "check box"))], ["radio", $.frozenset($.setOf("radiobutton", "radio", "radio button"))], ["menuitem", $.frozenset($.setOf("menuitem", "menu item", "menubaritem"))], ["menu", $.frozenset($.setOf("menubutton", "menubaritem", "popupbutton"))], ["popup", $.frozenset($.setOf("popupbutton", "combobox"))], ["field", $.frozenset($.setOf("textfield", "searchfield", "textarea", "combobox", "edit", "text", "entry"))], ["row", $.frozenset($.setOf("row", "cell", "listitem", "outlinerow", "list item", "dataitem"))], ["cell", $.frozenset($.setOf("cell", "row", "listitem", "list item", "dataitem"))], ["item", $.frozenset($.setOf("cell", "row", "listitem", "list item", "image", "group", "dataitem"))], ["disclosure", $.frozenset($.setOf("disclosuretriangle"))]);
ROLE_ALIASES = $.dictOf(["btn", "button"], ["check", "checkbox"], ["toggle", "checkbox"], ["switch", "checkbox"], ["radiobutton", "radio"], ["option", "radio"], ["menu_item", "menuitem"], ["popupbutton", "popup"], ["dropdown", "popup"], ["combobox", "popup"], ["textfield", "field"], ["textbox", "field"], ["input", "field"], ["searchfield", "field"], ["listitem", "row"], ["file", "item"], ["folder", "item"], ["icon", "item"]);
_ROLE_RE = re.compile("[\\s_-]+");
export function role_word(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  let w;
  w = _ROLE_RE.sub("", $m.lower($m.strip(word)));
  w = ROLE_ALIASES.get(w, w);
  return ($.in_(w, ROLE_WORDS) ? w : null);
}
export function _role_of(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return element_role(el);
}
export function _pressable(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return $.in_(el.get("role"), PRESSABLE_ROLES);
}
NOT_ACTED_ON = $.frozenset($.setOf("statictext", "text", "label", "image", "group", "heading", "scrollarea", "splitgroup", "toolbar", "window", "webarea", "layoutarea", "layoutitem", "unknown", "element"));
TEXT_ROW_ROLES = $.frozenset($.setOf("statictext", "text", "label"));
ROW_WORDS = $.frozenset($.setOf("row", "item", "menuitem"));
export function _layer_row(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return ($.bool(el.get("layer")) && $.in_(_role_of(el), TEXT_ROW_ROLES) && $.bool(element_name(el)));
}
export function _role_matches(el, role) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, role] = $.bindKw(arguments, ["el", "role"]);
  let $t1, $t2, $t3, $t4;
  if ((role == null)) {
    return ($.t($t2 = _pressable(el)) ? $t2 : ($.t($t1 = !$.in_(_role_of(el), NOT_ACTED_ON)) ? $t1 : _layer_row(el)));
  }
  return ($.t($t4 = $.in_(_role_of(el), $.getitem(ROLE_WORDS, role))) ? $t4 : ($.t($t3 = $.in_(role, ROW_WORDS)) ? _layer_row(el) : $t3));
}
export function _named(el, want) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, want] = $.bindKw(arguments, ["el", "want"]);
  let first;
  first = element_name(el);
  if ($.t(first)) {
    return $.eq(_same_name(first), want);
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield $.eq(_same_name(n), want); } })($.iter(element_names(el))));
}
export function _leads(el, want) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, want] = $.bindKw(arguments, ["el", "want"]);
  let first;
  first = element_name(el);
  return ($.bool(el.get("layer")) && $.bool(first) && $m.startswith(_same_name(first), $.add(want, " ")));
}
RESULTS_ADDRESS = re.compile("/results\\?|/search\\?|[?&](?:q|query|search_query|k|p|text|wd)=", re.I);
ADDRESS_ROLES = $.frozenset($.setOf("textfield", "searchfield", "textarea", "combobox", "field"));
RESULT_ROW_ROLES = $.or_($.getitem(ROLE_WORDS, "link"), $.getitem(ROLE_WORDS, "row"));
export function results_address(elements) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [elements] = $.bindKw(arguments, ["elements"]);
  let el, value, $t1;
  for (el of $.iter(elements)) {
    if (($.in_(_role_of(el), ADDRESS_ROLES) && $.any((function* ($first) { for (const k of $.iter($first)) { yield $.in_(k, $m.lower(element_name(el))); } })($.iter($.tup("address", "smart search")))))) {
      value = $.str(($.t($t1 = el.get("value")) ? $t1 : ""));
      if ($.t(RESULTS_ADDRESS.search(value))) {
        return value;
      }
    }
  }
  return null;
}
export function _starts_result(el, want) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, want] = $.bindKw(arguments, ["el", "want"]);
  let full, title;
  if (($.lt($.len($m.split(want)), 2) || !$.in_(_role_of(el), RESULT_ROW_ROLES))) {
    return false;
  }
  full = element_name(el);
  title = _same_name(full);
  if (($m.startswith(title, want) && !$m.isalnum($.slice(title, $.len(want), ($.len(want) + 1))))) {
    return true;
  }
  return ($.gt($.len(full), PROMPT_VALUE_CHARS) && $.eq(_same_name($.slice(full, null, PROMPT_VALUE_CHARS)), want));
}
SKIP_AD_NAMES = $.frozenset($.setOf("skip ad", "skip ads"));
SKIP_ROLES = $.or_($.getitem(ROLE_WORDS, "button"), $.getitem(ROLE_WORDS, "link"));
AD_MARK = re.compile("^\\s*(?:sponsored|skip\\s+ads?|ad(?:\\s*[·•]|\\s+\\d+\\s+of\\s+\\d+)?|advertisement)\\b", re.I);
export function _skips(el, want, ad) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, want, ad] = $.bindKw(arguments, ["el", "want", "ad"]);
  let name, $t1, $t2, $t3;
  name = _same_name(element_name(el));
  if (!$.in_(_role_of(el), SKIP_ROLES)) {
    return false;
  }
  return ($.t($t3 = $.in_(name, SKIP_AD_NAMES)) ? $t3 : ($.t($t2 = $.eq(name, "skip")) ? ($.t($t1 = $.in_(want, SKIP_AD_NAMES)) ? ad : $t1) : $t2));
}
Resolution = $.cls(class Resolution extends $.PyObject {
  get found() {
    const self = this;
    return (self.n != null);
  }
});
$.dataclass(Resolution, [["n", null], ["reason", ""], ["kind", ""], ["candidates", null, () => $.call($.list)], ["by_start", false]], {});
Resolution.__module__ = "freefall.named_press";
export function _row(n, el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [n, el] = $.bindKw(arguments, ["n", "el"]);
  let where, off;
  where = ($.t(el.get("layer")) ? (" (in open " + $.fmt($.getitem(el, "layer")) + ")") : "");
  off = ((el.get("enabled") === false) ? " (disabled)" : "");
  return ("#" + $.fmt(n) + " " + $.fmt(element_describe(el)) + $.fmt(off) + $.fmt(where));
}
export function _near(elements, want, role) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [elements, want, role] = $.bindKw(arguments, ["elements", "want", "role"]);
  let words, out, n, el, name;
  words = $m.split(want);
  out = [];
  for ([n, el] of $.iter(elements.items())) {
    name = _same_name(element_name(el));
    if ((!$.t(name) || $.in_(el.get("role"), SECURE_ROLES))) {
      continue;
    }
    if (($.in_(want, name) || $.in_(name, want) || ($.t(words) && $.all((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, name); } })($.iter(words)))))) {
      if (((role == null) || $.t(_role_matches(el, role)) || $.t(_pressable(el)))) {
        $m.append(out, _row(n, el));
      }
    }
    if ($.ge($.len(out), MAX_CANDIDATES)) {
      break;
    }
  }
  return out;
}
export function resolve(table, name, role, seen_layers) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name, role, seen_layers] = $.bindKw(arguments, ["table", "name", "role", "seen_layers"]);
  if (role === undefined) role = null;
  if (seen_layers === undefined) seen_layers = null;
  let want, elements, named, hits, what, also, ad, ways, way, leading, by_start, layers_now, on_top, new_layers, dialog, shown, rows, many, hidden, others, kinds, cut, n, el, $t1, $t2, $t3, $t4;
  if ((table == null)) {
    return Resolution($.kw({ reason: "no element table for the screen now", kind: "no_table" }));
  }
  want = _same_name(name);
  if (!$.t(want)) {
    return Resolution($.kw({ reason: "the name is empty", kind: "missing" }));
  }
  elements = (() => { const $r = $.dictOf(); for (const [n, el] of $.iter(table.elements.items())) { if (!!$.t(is_chrome(el))) continue; $r.set(n, el); } return $r; })();
  named = (() => { const $r = []; for (const [n, el] of $.iter(elements.items())) { if (!$.t(_named(el, want))) continue; $r.push($.tup(n, el)); } return $r; })();
  hits = (() => { const $r = []; for (const [n, el] of $.iter(named)) { if (!$.t(_role_matches(el, role))) continue; $r.push($.tup(n, el)); } return $r; })();
  what = ($.t(role) ? ($.fmt(role) + " \"" + $.fmt(name) + "\"") : ("\"" + $.fmt(name) + "\""));
  also = null;
  if (!$.t(hits)) {
    if (($.eq(want, "skip") || $.in_(want, SKIP_AD_NAMES))) {
      ad = $.any((function* ($first) { for (const el of $.iter($first)) { yield AD_MARK.match($.str(($.t($t1 = el.get("value")) ? $t1 : element_name(el)))); } })($.iter(elements.values())));
      ways = [((el) => _skips(el, want, ad))];
    } else {
      ways = [((el) => _leads(el, want))];
      if ((results_address(elements.values()) != null)) {
        $m.append(ways, ((el) => _starts_result(el, want)));
      }
    }
    for (way of $.iter(ways)) {
      hits = (() => { const $r = []; for (const [n, el] of $.iter(elements.items())) { if (!($.t(way(el)) && $.t(_role_matches(el, role)))) continue; $r.push($.tup(n, el)); } return $r; })();
      if ($.t(hits)) {
        also = way;
        break;
      }
    }
  }
  leading = ((also != null) && !$.eq(want, "skip") && !$.in_(want, SKIP_AD_NAMES));
  by_start = ($.t($t3 = leading) ? ($.t($t2 = $.gt($.len(ways), 1)) ? (also === $.getitem(ways, 1)) : $t2) : $t3);
  if ($.any((function* ($first) { for (const [_, el] of $.iter($first)) { yield $.in_(el.get("role"), SECURE_ROLES); } })($.iter(hits)))) {
    return Resolution($.kw({ reason: ($.fmt(what) + " is a password field: it is never pressed by name"), kind: "secure" }));
  }
  layers_now = (() => { const $r = $.setOf(); for (const el of $.iter(elements.values())) { if (!$.t(el.get("layer"))) continue; $r.add($.getitem(el, "layer")); } return $r; })();
  if (($.t(hits) && $.t(layers_now))) {
    on_top = (() => { const $r = []; for (const [n, el] of $.iter(hits)) { if (!$.t(el.get("layer"))) continue; $r.push($.tup(n, el)); } return $r; })();
    new_layers = ((seen_layers != null) ? $.sub(layers_now, $.setOf_(seen_layers)) : $.setOf_());
    if (($.t(new_layers) && !$.t(on_top))) {
      dialog = $.next((function* ($first) { for (const el of $.iter($first)) { if (!($.t(el.get("layer")) && $.t(el.get("dialog")))) continue; yield el.get("dialog"); } })($.iter(elements.values())), "");
      shown = ($.t(dialog) ? (": " + $.fmt($.slice(dialog, null, 120))) : "");
      rows = $.slice((() => { const $r = []; for (const [n, el] of $.iter(elements.items())) { if (!($.t(el.get("layer")) && $.t(_pressable(el)))) continue; $r.push(_row(n, el)); } return $r; })(), null, MAX_CANDIDATES);
      return Resolution($.kw({ reason: ("a " + $.fmt($.getitem($.sorted(new_layers), 0)) + " opened over " + $.fmt(what) + $.fmt(shown)), kind: "behind_layer", candidates: rows }));
    }
    if ($.t(on_top)) {
      hits = on_top;
    }
  }
  if ($.gt($.len(hits), 1)) {
    many = ($.t(leading) ? ($.fmt($.len(hits)) + " rows start with " + $.fmt(what)) : ($.fmt($.len(hits)) + " controls are called " + $.fmt(what)));
    return Resolution($.kw({ reason: many, kind: "ambiguous", candidates: (() => { const $r = []; for (const [n, el] of $.iter($.slice(hits, null, MAX_CANDIDATES))) { $r.push(_row(n, el)); } return $r; })() }));
  }
  hidden = (() => { const $r = []; for (const el of $.iter(table.offscreen)) { if (!($.t(_role_matches(el, role)) && ($.t(_named(el, want)) || ((also != null) && $.t(also(el)))))) continue; $r.push(el); } return $r; })();
  if (($.t(hits) && $.t(hidden))) {
    return Resolution($.kw({ reason: ("one more " + $.fmt(what) + " is scrolled out of view"), kind: "hidden", candidates: (() => { const $r = []; for (const [n, el] of $.iter(hits)) { $r.push(_row(n, el)); } return $r; })() }));
  }
  if (!$.t(hits)) {
    others = $.slice((() => { const $r = []; for (const [n, el] of $.iter(named)) { if (!!$.in_(el.get("role"), SECURE_ROLES)) continue; $r.push(_row(n, el)); } return $r; })(), null, MAX_CANDIDATES);
    if ($.t(others)) {
      kinds = $.sorted((() => { const $r = $.setOf(); for (const [_, el] of $.iter(named)) { $r.add(_role_of(el)); } return $r; })());
      return Resolution($.kw({ reason: ("no " + $.fmt(($.t($t4 = role) ? $t4 : "pressable control")) + " is called \"" + $.fmt(name) + "\" (that name is on: " + $.fmt($m.join(", ", kinds)) + ")"), kind: "missing", candidates: others }));
    }
    cut = ($.t(table.truncated) ? (" " + $.fmt(CUT_SHORT)) : "");
    return Resolution($.kw({ reason: ("nothing on screen is called " + $.fmt(what) + $.fmt(cut)), kind: "missing", candidates: _near(elements, want, role) }));
  }
  [n, el] = $.unpack($.getitem(hits, 0), 2);
  if ((el.get("enabled") === false)) {
    return Resolution($.kw({ reason: ($.fmt(what) + " is disabled"), kind: "disabled", candidates: [_row(n, el)] }));
  }
  return Resolution($.kw({ n, kind: "found", by_start }));
}
FINDER_BUNDLE = "com.apple.finder";
export function finder_icon(table, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name] = $.bindKw(arguments, ["table", "name"]);
  let want, hits, el, $t1;
  if ((table == null)) {
    return null;
  }
  want = _same_name(name);
  if (!$.t(want)) {
    return null;
  }
  hits = (() => { const $r = []; for (const [n, el] of $.iter(table.elements.items())) { if (!(!$.t(is_chrome(el)) && $.eq(_role_of(el), "image") && $.t(_named(el, want)))) continue; $r.push(n); } return $r; })();
  if (!$.eq($.len(hits), 1)) {
    return null;
  }
  el = $.getitem(table.elements, $.getitem(hits, 0));
  if (($.t(el.get("layer")) || (el.get("enabled") === false) || $.in_(el.get("role"), SECURE_ROLES))) {
    return null;
  }
  if ($.any((function* ($first) { for (const o of $.iter($first)) { yield ($.t($t1 = $.eq(_role_of(o), "image")) ? _named(o, want) : $t1); } })($.iter(table.offscreen)))) {
    return null;
  }
  return $.getitem(hits, 0);
}
export function refusal(line, res, waited_s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line, res, waited_s] = $.bindKw(arguments, ["line", "res", "waited_s"]);
  let waited, rows, seen, cut;
  waited = ($.ge(waited_s, 0.05) ? (" after " + $.fmt(waited_s, ".1f") + " s") : "");
  rows = $m.join("; ", res.candidates);
  seen = ($.t(rows) ? (" The screen has: " + $.fmt(rows) + ".") : "");
  cut = (($.eq(res.kind, "missing") && $m.endswith(res.reason, CUT_SHORT)) ? CUT_SHORT_HINT : "");
  return $.add(($.fmt(line) + " did not run: " + $.fmt(res.reason) + $.fmt(waited) + "." + $.fmt(seen) + " The lines after it were skipped. Look at the new screenshot; press a control by its #N, or by a name the list shows exactly."), cut);
}
CUT_SHORT = "(the table was cut short)";
CUT_SHORT_HINT = " The element list was cut short, so a control you see in the screenshot may have no row and no name finds it: use the app's menu bar or its keyboard shortcut (to change the view, for example), or click it at its place in the screenshot, rather than pressing that name again.";
export const $set = (name, value) => {
  switch (name) {
    case "role_word": role_word = value; break;
    case "_role_of": _role_of = value; break;
    case "_pressable": _pressable = value; break;
    case "_layer_row": _layer_row = value; break;
    case "_role_matches": _role_matches = value; break;
    case "_named": _named = value; break;
    case "_leads": _leads = value; break;
    case "results_address": results_address = value; break;
    case "_starts_result": _starts_result = value; break;
    case "_skips": _skips = value; break;
    case "_row": _row = value; break;
    case "_near": _near = value; break;
    case "resolve": resolve = value; break;
    case "finder_icon": finder_icon = value; break;
    case "refusal": refusal = value; break;
    case "NAMED_WAIT_S": NAMED_WAIT_S = value; break;
    case "NAMED_SEEN_S": NAMED_SEEN_S = value; break;
    case "SEEN_KINDS": SEEN_KINDS = value; break;
    case "NAMED_QUIET_S": NAMED_QUIET_S = value; break;
    case "RESULTS_QUIET_S": RESULTS_QUIET_S = value; break;
    case "MAX_CANDIDATES": MAX_CANDIDATES = value; break;
    case "ROLE_WORDS": ROLE_WORDS = value; break;
    case "ROLE_ALIASES": ROLE_ALIASES = value; break;
    case "_ROLE_RE": _ROLE_RE = value; break;
    case "NOT_ACTED_ON": NOT_ACTED_ON = value; break;
    case "TEXT_ROW_ROLES": TEXT_ROW_ROLES = value; break;
    case "ROW_WORDS": ROW_WORDS = value; break;
    case "RESULTS_ADDRESS": RESULTS_ADDRESS = value; break;
    case "ADDRESS_ROLES": ADDRESS_ROLES = value; break;
    case "RESULT_ROW_ROLES": RESULT_ROW_ROLES = value; break;
    case "SKIP_AD_NAMES": SKIP_AD_NAMES = value; break;
    case "SKIP_ROLES": SKIP_ROLES = value; break;
    case "AD_MARK": AD_MARK = value; break;
    case "Resolution": Resolution = value; break;
    case "FINDER_BUNDLE": FINDER_BUNDLE = value; break;
    case "CUT_SHORT": CUT_SHORT = value; break;
    case "CUT_SHORT_HINT": CUT_SHORT_HINT = value; break;
    default: throw new $.AttributeError(name);
  }
};
