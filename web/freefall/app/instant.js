import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as math from "../py/math.js";
import * as re from "../py/re.js";
import * as unicodedata from "../py/unicodedata.js";
import { parse_combo } from "./act/keys.js";
import { resolve_platform } from "./platforms.js";
import { MAX_TYPE_CHARS, element_name, quote, MAX_OPEN_CHARS as MAX_LINK_CHARS } from "./commands.js";
import { SECURE_ROLES } from "./elements.js";
import { instant_link, link_error } from "./open_links.js";
export const __name__ = "freefall.instant";
export let REPEAT_WINDOW_S, NOTCH_PX, DEFAULT_NOTCHES, MAX_NOTCHES, MAX_OPEN_CHARS, PAGE_FRACTION, MAX_PAGES, _TASKY, _ARTICLE, _OPEN_NAME, _CLIENT_FOLDERS, _POLITE, _PLEASE_SUFFIX, _SCROLL, _NUM, _PAGE_SCROLL, _PAGE_KEY, _ANOTHER_PAGE, _TAB, _SWITCH, _NOT_AN_APP, _ZOOM, _CLICK, _SHORTCUT_PHRASES, _SHORTCUT, BROWSER_ONLY, _BROWSER_NAMES, _BROWSER_FAMILY, _REPEAT, InstantError, TableChanged, Intent, _NAMED, MAX_NAME_CHARS, MAX_NAME_WORDS, _NOT_A_NAME, PRESSABLE_ROLES, _CHROME_NAMES;
REPEAT_WINDOW_S = 15.0;
NOTCH_PX = 120;
DEFAULT_NOTCHES = 3;
MAX_NOTCHES = 30;
MAX_OPEN_CHARS = 60;
PAGE_FRACTION = 0.85;
MAX_PAGES = 10;
_TASKY = re.compile("\\b(and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if)\\b|[,;:!?]", re.I);
_ARTICLE = re.compile("^(a|an|the|my|some|this|that|new)\\b", re.I);
_OPEN_NAME = re.compile("^[\\w .'&+~/-]+$");
_CLIENT_FOLDERS = $.frozenset($m.split("home|home folder|desktop|documents|downloads|pictures|music|movies|public|applications", "|"));
_POLITE = re.compile("^(?:please\\s+|hey\\s+freefall[,\\s]+|freefall[,\\s]+|can you\\s+|could you\\s+)+", re.I);
_PLEASE_SUFFIX = re.compile("\\splease[.!]*$", re.I);
_SCROLL = re.compile("^scroll\\s+(up|down)(?:\\s+(?:by\\s+)?(\\d{1,3})(?:\\s+(?:times|notches|steps|lines))?|\\s+(a\\s+(?:little\\s+)?bit|a\\s+little|a\\s+lot|more))?$");
_NUM = $.dictOf(["a", 1], ["one", 1], ["1", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5]);
_PAGE_SCROLL = re.compile("^(?:scroll|go|move)\\s+(up|down)\\s+(?:by\\s+)?(?:(half)\\s+(?:a\\s+|of\\s+a\\s+)?|(a|one|two|three|four|five|\\d{1,2})\\s+(?:full\\s+|whole\\s+|entire\\s+)?)(?:page|screen)s?$");
_PAGE_KEY = re.compile("^page\\s+(up|down)$");
_ANOTHER_PAGE = re.compile("^(?:another|one\\s+more|next)\\s+(?:full\\s+)?(?:page|screen)$|^another(?:\\s+one)?$");
_TAB = re.compile("^(?:(?:go|switch)\\s+to\\s+)?(?:the\\s+)?(next|previous|prev)\\s+tab$");
_SWITCH = re.compile("^switch\\s+to\\s+(.+)$", re.I);
_NOT_AN_APP = $.frozenset($.or_($.or_($.or_($.setOf("tab", "tabs", "window", "windows", "mode", "theme", "view", "account", "profile", "desktop", "space", "screen"), $.setOf("page", "list", "grid", "column", "columns", "one", "other", "next", "previous", "last", "first")), $.setOf("incognito", "fullscreen", "full", "split", "dark", "light", "english", "language", "keyboard", "layout")), $.setOf("drive", "background", "guide", "private", "dry-run", "it", "this", "that", "them", "him", "her")));
_ZOOM = re.compile("^zoom\\s+(in|out)$");
_CLICK = re.compile("^(?:(double|right)[\\s-]+)?click(?:\\s+(?:here|there|it|that))?$");
_SHORTCUT_PHRASES = $.dictOf(["find", "find|find\\s+(?:on|in)\\s+(?:this\\s+|the\\s+)?page|(?:open|show)\\s+(?:the\\s+)?find(?:\\s+bar)?|search\\s+(?:on\\s+)?(?:this|the)\\s+page|abr[ea]\\s+(?:la\\s+)?barra\\s+de\\s+b[uú]squeda|buscar\\s+en\\s+(?:la|esta)\\s+p[aá]gina"], ["back", "(?:go\\s+)?back|go\\s+back\\s+a\\s+page|(?:ir\\s+)?atr[aá]s|vuelve\\s+atr[aá]s|volver(?:\\s+atr[aá]s)?|regresar"], ["forward", "go\\s+forward|(?:ir\\s+)?adelante|avanzar"], ["reload", "(?:reload|refresh)(?:\\s+(?:the|this)\\s+page)?|(?:recarga|recargar|actualiza|actualizar)(?:\\s+(?:la|esta)\\s+p[aá]gina)?"], ["new_tab", "(?:open\\s+)?(?:a\\s+)?new\\s+tab|(?:abr[ea]\\s+)?(?:una\\s+)?nueva\\s+pesta[nñ]a"], ["undo", "undo(?:\\s+(?:that|it|this))?|deshac(?:er|e)(?:\\s+eso)?"]);
_SHORTCUT = re.compile($.add($.add("^(?:", $m.join("|", (function* ($first) { for (const [name, rx] of $.iter($first)) { yield ("(?P<" + $.fmt(name) + ">" + $.fmt(rx) + ")"); } })($.iter(_SHORTCUT_PHRASES.items())))), ")$"));
BROWSER_ONLY = $.frozenset($.setOf("find", "back", "forward", "reload", "new_tab"));
_BROWSER_NAMES = $.frozenset($.setOf("chrome", "msedge", "edge", "arc", "orion", "zen", "zen browser", "duckduckgo", "librewolf", "tor browser", "mullvad browser", "waterfox", "floorp", "vivaldi", "sigmaos", "dia", "comet", "thorium", "yandex", "whale", "naver whale", "epiphany", "gnome web", "konqueror"));
_BROWSER_FAMILY = re.compile("^(?:google\\s+chrome|chromium|microsoft\\s+edge|mozilla\\s+firefox|firefox|safari|brave(?:\\s+browser)?|opera)(?:\\s.*)?$");
export function is_browser(app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
  let name;
  if (!$.isinstance(app, $.str)) {
    return false;
  }
  name = $m.strip(re.sub("\\.exe$", "", $m.lower($m.strip(app))));
  return ($.in_(name, _BROWSER_NAMES) || $.bool(_BROWSER_FAMILY.match(name)));
}
export function _shortcut_keys(name, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name, platform] = $.bindKw(arguments, ["name", "platform"]);
  let mac, key;
  mac = $.eq(resolve_platform(platform), "macos");
  if ($.eq(name, "back")) {
    return ($.t(mac) ? $.tup("cmd", "[") : $.tup("alt", "left"));
  }
  if ($.eq(name, "forward")) {
    return ($.t(mac) ? $.tup("cmd", "]") : $.tup("alt", "right"));
  }
  key = $.getitem($.dictOf(["find", "f"], ["reload", "r"], ["new_tab", "t"], ["undo", "z"]), name);
  return $.tup(($.t(mac) ? "cmd" : "control"), key);
}
_REPEAT = re.compile("^(?:(again|once\\s+more|one\\s+more\\s+time|keep\\s+going|keep\\s+scrolling|scroll\\s+more|more)|((?:a\\s+)?(?:little|tiny|bit|wee)(?:\\s+bit)?\\s+more))$");
InstantError = $.cls(class InstantError extends $.ValueError {
});
InstantError.__module__ = "freefall.instant";
TableChanged = $.cls(class TableChanged extends InstantError {
});
TableChanged.__module__ = "freefall.instant";
Intent = $.cls(class Intent extends $.PyObject {
});
$.dataclass(Intent, [["kind"], ["text", ""], ["keys", $.tup()], ["dx", 0], ["dy", 0], ["button", "left"], ["count", 1], ["scale", 1.0], ["pages", 0.0], ["switch", false], ["local", false], ["element", 0]], {"frozen": true, "floats": ["scale", "pages"]});
Intent.__module__ = "freefall.instant";
export function _quoted(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  s = $m.strip(s);
  if (($.ge($.len(s), 2) && $.eq($.getitem(s, 0), $.getitem(s, -1)) && $.in_($.getitem(s, 0), "\"'“"))) {
    return $.slice(s, 1, -1);
  }
  if (($.ge($.len(s), 2) && $.eq($.getitem(s, 0), "“") && $.eq($.getitem(s, -1), "”"))) {
    return $.slice(s, 1, -1);
  }
  return null;
}
export function _open_target(rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest] = $.bindKw(arguments, ["rest"]);
  let name, app_n, folder_n;
  name = $m.strip(re.sub("^(the|my)\\s+", "", rest, $.kw({ flags: re.I })));
  [name, app_n] = $.unpack(re.subn("\\s(app|application)$", "", name, $.kw({ flags: re.I })), 2);
  name = $m.strip(name);
  [name, folder_n] = $.unpack(re.subn("\\sfolder$", "", name, $.kw({ flags: re.I })), 2);
  name = $m.strip(name);
  if ((!$.t(name) || $.gt($.len(name), MAX_OPEN_CHARS) || $.gt($.len($m.split(name)), 4) || !$.t(_OPEN_NAME.match(name)) || $.t(_ARTICLE.match(name)) || $.t(_TASKY.search(name)) || $.in_($m.lower(name), $.setOf("tab", "window", "it", "this", "that", "up", "a new tab", "new tab")))) {
    return null;
  }
  return $.tup(name, $.gt(app_n, 0), $.gt(folder_n, 0));
}
export function _home_folder(home, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [home, name] = $.bindKw(arguments, ["home", "name"]);
  let root, entry, $t1;
  if (($.in_("/", name) || $.in_("\\", name) || $.in_("..", name) || $m.startswith(name, $.tup(".", "~")))) {
    return null;
  }
  if ($.in_($m.casefold(name), _CLIENT_FOLDERS)) {
    return null;
  }
  try {
    root = home.resolve();
    for (entry of $.iter($.sorted(home.iterdir(), $.kw({ key: ((p) => $.tup(!$.eq(p.name, name), p.name)) })))) {
      if (($.eq($m.casefold(entry.name), $m.casefold(name)) && $.t(entry.is_dir()) && $.t(entry.resolve().is_relative_to(root)))) {
        return entry.name;
      }
    }
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError)) {
      return null;
    } else {
      throw $e1;
    }
  }
  return null;
}
export function _task_between_quotes(body, mark) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, mark] = $.bindKw(arguments, ["body", "mark"]);
  let _, tail, gap, separators, $t1, $t2, $t3;
  body = re.sub("\\\\.", "", body);
  if ($.eq(mark, "“")) {
    body = $m.replace(body, "”", mark);
  } else if ($.eq(mark, "'")) {
    body = re.sub("(?<=\\w)'(?=\\w)", "", body);
  }
  [_, _, tail] = $.unpack($m.partition(body, mark), 3);
  [gap, _, _] = $.unpack($m.rpartition(tail, mark), 3);
  separators = " ,;:!?";
  return $.bool(($.t($t3 = gap) ? ($.t($t2 = $.in_($.getitem(gap, 0), separators)) ? ($.t($t1 = $m.endswith(gap, " ")) ? _TASKY.match($m.lstrip(gap, separators)) : $t1) : $t2) : $t3));
}
export function match(...$args) {
  let [text, last_scroll, now, platform, app, home] = $.params($args, ["text"], false, ["last_scroll", "now", "platform", "app", "home"], false);
  if (last_scroll === undefined) last_scroll = null;
  if (now === undefined) now = null;
  if (platform === undefined) platform = null;
  if (app === undefined) app = null;
  if (home === undefined) home = null;
  let request, please, match_open, rest, quoted, link, retry, s, low, verb_match, verb, m, q, body, parsed, name, is_app, is_folder, found, to, sign, notches, word, n, t, dx, dy, keys, shortcut, chord, words, modifier, $t1, $t2, $t3, $t4, $t5, $t6;
  if ((!$.isinstance(text, $.str) || $.in_("\n", $m.strip(text)) || $.gt($.len(text), $.add(MAX_TYPE_CHARS, 16)))) {
    return null;
  }
  request = _POLITE.sub("", $m.strip(text));
  if ($.t((please = _PLEASE_SUFFIX.search(request)))) {
    request = $m.removesuffix($m.rstrip($.slice(request, null, please.start())), ",");
  }
  if ($.t((match_open = re.fullmatch("open\\s+(.+)", request, re.I)))) {
    rest = $.getitem(match_open, 1);
    quoted = _quoted(rest);
    if (((quoted != null) || !$.any((function* ($first) { for (const c of $.iter($first)) { yield $m.isspace(c); } })($.iter(rest))))) {
      link = instant_link(($.t($t1 = quoted) ? $t1 : rest));
      if (((quoted == null) && $m.endswith(rest, ".") && !$.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, rest); } })($.iter("/#?"))) && ((link == null) || !$m.startswith(link, "https://")))) {
        retry = instant_link($.slice(rest, null, -1));
        if (((retry != null) && $m.startswith(retry, "https://"))) {
          link = retry;
        }
      }
      if ($.t(link)) {
        return Intent("open", $.kw({ text: link }));
      }
    }
  }
  s = $m.strip($m.rstrip($m.replace(request, "’", "'"), " .!"));
  if (!$.t(s)) {
    return null;
  }
  low = $m.lower(s);
  verb_match = re.match("^(\\S+)(?:\\s+(.*))?$", s, re.S);
  if ((verb_match == null)) {
    return null;
  }
  verb = $m.lower(verb_match.group(1));
  rest = $m.strip(($.t($t2 = verb_match.group(2)) ? $t2 : ""));
  if (!$.any((function* ($first) { for (const q of $.iter($first)) { yield $.in_(q, s); } })($.iter("\"'“”‘«»")))) {
    m = _SHORTCUT.match($m.strip($m.lstrip(unicodedata.normalize("NFC", low), "¡¿")));
    if (($.t(m) && $.t(m.lastgroup))) {
      if (($.in_(m.lastgroup, BROWSER_ONLY) && !$.t(is_browser(app)))) {
        return null;
      }
      return Intent("press", $.kw({ keys: _shortcut_keys(m.lastgroup, platform) }));
    }
  }
  if (($.eq(verb, "type") && $.t(rest))) {
    q = _quoted(rest);
    if ((q != null)) {
      if ($.t(_task_between_quotes(q, $.getitem(rest, 0)))) {
        return null;
      }
      body = q;
    } else {
      body = rest;
      if (($.t(_ARTICLE.match(body)) || $.t(_TASKY.search(body)))) {
        return null;
      }
    }
    if ((!$.t(body) || $.gt($.len(body), MAX_TYPE_CHARS) || $.in_("\n", body) || !$m.isprintable(body))) {
      return null;
    }
    return Intent("type", $.kw({ text: body }));
  }
  if (($.eq(verb, "open") && $.t(rest))) {
    parsed = _open_target(rest);
    if ((parsed == null)) {
      return null;
    }
    [name, is_app, is_folder] = $.unpack(parsed, 3);
    if (($.t(is_app) && $.in_($m.casefold(name), _CLIENT_FOLDERS) && $.eq(resolve_platform(platform), "macos"))) {
      return Intent("open", $.kw({ text: ($.fmt(name) + " app"), local: true }));
    }
    if (($.t(is_folder) && (home != null) && $.t((found = _home_folder(home, name))))) {
      return Intent("open", $.kw({ text: $.add("~/", found), local: true }));
    }
    if (($.t(is_folder) && $.in_($m.casefold(name), _CLIENT_FOLDERS) && $.eq(resolve_platform(platform), "macos"))) {
      return Intent("open", $.kw({ text: ($.fmt(name) + " folder"), local: true }));
    }
    return Intent("open", $.kw({ text: name, local: ($.t($t3 = is_app) ? $t3 : is_folder) }));
  }
  if (($.t((to = _SWITCH.match(s))) && !$.t(_TAB.match(low)))) {
    parsed = _open_target($.getitem(to, 1));
    if ((parsed != null)) {
      [name, is_app, is_folder] = $.unpack(parsed, 3);
      if ((!$.in_(".", name) && !$.in_("/", name) && !$.t($.and_($.setOf_($m.split($m.lower(name))), _NOT_AN_APP)))) {
        return Intent("open", $.kw({ text: name, switch: true, local: ($.t($t4 = is_app) ? $t4 : is_folder) }));
      }
    }
    return null;
  }
  m = _SCROLL.match(low);
  if ($.t(m)) {
    sign = ($.eq(m.group(1), "down") ? 1 : -1);
    notches = DEFAULT_NOTCHES;
    if ($.t(m.group(2))) {
      notches = $.int(m.group(2));
      if (!($.le(1, notches) && $.le(notches, MAX_NOTCHES))) {
        return null;
      }
    } else if ($.t(m.group(3))) {
      word = m.group(3);
      notches = ($.in_("lot", word) ? 8 : ($.eq(word, "more") ? DEFAULT_NOTCHES : 1));
    }
    return Intent("scroll", $.kw({ dy: $.mul($.mul(sign, notches), NOTCH_PX) }));
  }
  m = _PAGE_SCROLL.match(low);
  if ($.t(m)) {
    sign = ($.eq(m.group(1), "down") ? 1 : -1);
    if ($.t(m.group(2))) {
      return Intent("scroll", $.kw({ pages: $.mul(sign, 0.5) }));
    }
    word = m.group(3);
    n = _NUM.get(word);
    if ((n == null)) {
      if (!$m.isdecimal(word)) {
        return null;
      }
      n = $.int(word);
    }
    if (!($.le(1, n) && $.le(n, MAX_PAGES))) {
      return null;
    }
    return Intent("scroll", $.kw({ pages: $.float($.mul(sign, n)) }));
  }
  m = _PAGE_KEY.match(low);
  if ($.t(m)) {
    return Intent("scroll", $.kw({ pages: ($.eq(m.group(1), "down") ? 1.0 : -1.0) }));
  }
  if ($.t(_ANOTHER_PAGE.match(low))) {
    if (((last_scroll != null) && (now != null))) {
      [t, dx, dy] = $.unpack(last_scroll, 3);
      if ((($.le(0, ($t5 = $.sub(now, t))) && $.le($t5, REPEAT_WINDOW_S)) && ($.t(dx) || $.t(dy)))) {
        return Intent("repeat", $.kw({ dx, dy }));
      }
    }
    if (($m.startswith(low, "another") && !$.in_("page", low) && !$.in_("screen", low))) {
      return null;
    }
    return Intent("scroll", $.kw({ pages: 1.0 }));
  }
  m = _TAB.match(low);
  if ($.t(m)) {
    keys = ($.eq(m.group(1), "next") ? $.tup("control", "tab") : $.tup("control", "shift", "tab"));
    return Intent("press", $.kw({ keys }));
  }
  m = _ZOOM.match(low);
  if ($.t(m)) {
    shortcut = ($.eq(resolve_platform(platform), "macos") ? "cmd" : "control");
    return Intent("press", $.kw({ keys: ($.eq(m.group(1), "in") ? $.tup(shortcut, "=") : $.tup(shortcut, "-")) }));
  }
  if (($.eq(verb, "press") && $.t(rest))) {
    chord = re.sub("^(the\\s+)", "", rest, $.kw({ flags: re.I }));
    chord = $m.strip(re.sub("\\s(key|keys)$", "", chord, $.kw({ flags: re.I })));
    words = $m.split($m.replace(chord, "+", " "));
    if ((!$.t(words) || $.gt($.len(words), 5))) {
      return null;
    }
    keys = parse_combo($m.join("+", words));
    if ((keys == null)) {
      return null;
    }
    return Intent("press", $.kw({ keys: $.tuple(keys) }));
  }
  m = _CLICK.match(low);
  if ($.t(m)) {
    modifier = m.group(1);
    if ($.eq(modifier, "double")) {
      return Intent("click", $.kw({ count: 2 }));
    }
    if ($.eq(modifier, "right")) {
      return Intent("click", $.kw({ button: "right" }));
    }
    return Intent("click");
  }
  m = _REPEAT.match(low);
  if (($.t(m) && (last_scroll != null) && (now != null))) {
    [t, dx, dy] = $.unpack(last_scroll, 3);
    if ((($.le(0, ($t6 = $.sub(now, t))) && $.le($t6, REPEAT_WINDOW_S)) && ($.t(dx) || $.t(dy)))) {
      return Intent("repeat", $.kw({ dx, dy, scale: ($.t(m.group(2)) ? 0.5 : 1.0) }));
    }
  }
  return null;
}
_NAMED = re.compile("^(press|click)\\s+(.+)$", $.or_(re.I, re.S));
MAX_NAME_CHARS = 60;
MAX_NAME_WORDS = 6;
_NOT_A_NAME = $.frozenset($.setOf("here", "there", "it", "that", "this", "them", "on", "me", "again", "twice"));
PRESSABLE_ROLES = $.frozenset($.setOf("AXButton", "AXCheckBox", "AXRadioButton", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXLink", "AXTab", "AXDisclosureTriangle", "button", "link", "tab", "menuitem", "checkbox", "radio"));
_CHROME_NAMES = $.frozenset($.setOf("WindowSharingSessionButton"));
export function is_chrome(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return $.any((function* ($first) { for (const k of $.iter($first)) { yield $.in_(el.get(k), _CHROME_NAMES); } })($.iter($.tup("title", "label", "id"))));
}
export function _inside(el, rect) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, rect] = $.bindKw(arguments, ["el", "rect"]);
  let cx, cy, x, y, w, h;
  [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.truediv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.truediv($.getitem(el, "h"), 2))), 2);
  [x, y, w, h] = $.unpack(rect, 4);
  return (($.le(x, cx) && $.lt(cx, $.add(x, w))) && ($.le(y, cy) && $.lt(cy, $.add(y, h))));
}
export function app_windows(rects, table) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rects, table] = $.bindKw(arguments, ["rects", "table"]);
  let count, rect, held;
  count = 0;
  for (rect of $.iter(rects)) {
    if (!($.isinstance(rect, $.list) && $.eq($.len(rect), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.int); } })($.iter(rect))))) {
      return null;
    }
    held = (() => { const $r = []; for (const el of $.iter(table.elements.values())) { if (!$.t(_inside(el, rect))) continue; $r.push(el); } return $r; })();
    if (($.t(held) && $.all((function* ($first) { for (const el of $.iter($first)) { yield is_chrome(el); } })($.iter(held))))) {
      continue;
    }
    count += 1;
  }
  return count;
}
export function _is_key(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  let chord, parts;
  chord = re.sub("^the\\s+", "", $m.strip(words), $.kw({ flags: re.I }));
  chord = $m.strip(re.sub("\\s(key|keys)$", "", chord, $.kw({ flags: re.I })));
  parts = $m.split($m.replace(chord, "+", " "));
  return ($.bool(parts) && $.le($.len(parts), 5) && (parse_combo($m.join("+", parts)) != null));
}
export function button_name(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let request, please, s, m, rest, quoted, name;
  if ((!$.isinstance(text, $.str) || $.in_("\n", $m.strip(text)) || $.gt($.len(text), $.mul(4, MAX_NAME_CHARS)))) {
    return null;
  }
  request = _POLITE.sub("", $m.strip(text));
  if ($.t((please = _PLEASE_SUFFIX.search(request)))) {
    request = $m.removesuffix($m.rstrip($.slice(request, null, please.start())), ",");
  }
  s = $m.strip($m.rstrip($m.replace(request, "’", "'"), " .!"));
  m = _NAMED.match(s);
  if ((m == null)) {
    return null;
  }
  rest = $m.strip(m.group(2));
  quoted = _quoted(rest);
  if ((quoted != null)) {
    name = quoted;
  } else {
    name = re.sub("^(?:on\\s+)?(?:the\\s+)?", "", rest, $.kw({ flags: re.I }));
    name = re.sub("\\s+button$", "", name, $.kw({ flags: re.I }));
  }
  name = $m.join(" ", $m.split(name));
  if ((!$.t(name) || $.gt($.len(name), MAX_NAME_CHARS) || $.gt($.len($m.split(name)), MAX_NAME_WORDS) || !$m.isprintable(name) || $.any((function* ($first) { for (const q of $.iter($first)) { yield $.in_(q, name); } })($.iter("\"“”«»"))) || $.in_($m.casefold(name), _NOT_A_NAME) || $.t(_is_key(rest)) || $.t(_is_key(name)))) {
    return null;
  }
  return name;
}
export function _same_name(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let s;
  s = $m.join(" ", $m.split($m.casefold(unicodedata.normalize("NFC", name))));
  return $m.rstrip($m.removesuffix($m.removesuffix(s, "…"), "..."));
}
export function named_control(table, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name] = $.bindKw(arguments, ["table", "name"]);
  let want, elements, hits, hidden, n, el;
  if (((table == null) || $.t(table.truncated) || !$.t(name))) {
    return null;
  }
  want = _same_name(name);
  if (!$.t(want)) {
    return null;
  }
  elements = (() => { const $r = $.dictOf(); for (const [n, el] of $.iter(table.elements.items())) { if (!!$.t(is_chrome(el))) continue; $r.set(n, el); } return $r; })();
  hits = (() => { const $r = []; for (const [n, el] of $.iter(elements.items())) { if (!($.in_(el.get("role"), PRESSABLE_ROLES) && $.eq(_same_name(element_name(el)), want))) continue; $r.push($.tup(n, el)); } return $r; })();
  hidden = $.any((function* ($first) { for (const el of $.iter($first)) { yield $.eq(_same_name(element_name(el)), want); } })($.iter(table.offscreen)));
  if ((!$.eq($.len(hits), 1) || $.t(hidden))) {
    return null;
  }
  [n, el] = $.unpack($.getitem(hits, 0), 2);
  if (($.in_(el.get("role"), SECURE_ROLES) || (el.get("enabled") === false))) {
    return null;
  }
  if (($.any((function* ($first) { for (const e of $.iter($first)) { yield e.get("layer"); } })($.iter(elements.values()))) && !$.t(el.get("layer")))) {
    return null;
  }
  return n;
}
export function _scaled(v, k) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v, k] = $.bindKw(arguments, ["v", "k"]);
  if (!$.t(v)) {
    return 0;
  }
  return $.int(math.copysign($.max(40, $.round($.mul($.abs(v), k))), v));
}
export function plan(intent, width, height, pointer) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [intent, width, height, pointer] = $.bindKw(arguments, ["intent", "width", "height", "pointer"]);
  if (pointer === undefined) pointer = null;
  let x, y, k, dy, error, $t1, $t2;
  if (($.le(width, 0) || $.le(height, 0))) {
    throw InstantError("no screen frame yet");
  }
  if (((pointer != null) && !(($.le(0, ($t1 = $.getitem(pointer, 0))) && $.lt($t1, width)) && ($.le(0, ($t2 = $.getitem(pointer, 1))) && $.lt($t2, height))))) {
    pointer = null;
  }
  [x, y] = $.unpack(((pointer != null) ? pointer : $.tup($.floordiv(width, 2), $.floordiv(height, 2))), 2);
  k = intent.kind;
  if ($.eq(k, "scroll")) {
    dy = intent.dy;
    if ($.t(intent.pages)) {
      dy = $.int(math.copysign($.max(NOTCH_PX, $.round($.mul($.mul($.abs(intent.pages), height), PAGE_FRACTION))), intent.pages));
    }
    return [("scroll " + $.fmt(x) + " " + $.fmt(y) + " " + $.fmt(intent.dx) + " " + $.fmt(dy))];
  }
  if ($.eq(k, "repeat")) {
    return [("scroll " + $.fmt(x) + " " + $.fmt(y) + " " + $.fmt(_scaled(intent.dx, intent.scale)) + " " + $.fmt(_scaled(intent.dy, intent.scale)))];
  }
  if ($.eq(k, "press")) {
    return [$.add("press ", $m.join("+", $.attr(intent, "keys")))];
  }
  if ($.eq(k, "element")) {
    if ($.lt(intent.element, 1)) {
      throw InstantError("no control by that name");
    }
    return [("press #" + $.fmt(intent.element))];
  }
  if ($.eq(k, "type")) {
    return [$.add("type ", quote(intent.text))];
  }
  if ($.eq(k, "open")) {
    if ($.t((error = link_error(intent.text)))) {
      throw InstantError(error);
    }
    if ($.gt($.len(intent.text), MAX_LINK_CHARS)) {
      throw InstantError(("open address exceeds " + $.fmt(MAX_LINK_CHARS) + " characters"));
    }
    return [$.add("open ", quote(intent.text))];
  }
  if ($.eq(k, "click")) {
    if ((pointer == null)) {
      throw InstantError("Point at what to click, then hold the talk keys and say “click”: the pointer is not over the screen Freefall sees.");
    }
    if ($.eq($.attr(intent, "count"), 2)) {
      return [("double " + $.fmt(x) + " " + $.fmt(y))];
    }
    return [$.add(("click " + $.fmt(x) + " " + $.fmt(y)), ($.eq(intent.button, "right") ? " right" : ""))];
  }
  throw InstantError(("unknown instant command " + $.fmt(k, "", "r")));
}
export function _finite_number(v) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
  let $t1, $t2;
  return ($.t($t2 = $.isinstance(v, $.tup($.int, $.float))) ? ($.t($t1 = !$.isinstance(v, $.bool)) ? math.isfinite(v) : $t1) : $t2);
}
export function pointer_in_frame(gx, gy, frame, displays) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [gx, gy, frame, displays] = $.bindKw(arguments, ["gx", "gy", "frame", "displays"]);
  let region, ox, oy, w_pt, h_pt, d, lx, ly, $t1;
  if (!($.t(_finite_number(gx)) && $.t(_finite_number(gy)))) {
    return null;
  }
  region = frame.meta.get("region");
  if (($.isinstance(region, $.list) && $.eq($.len(region), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield _finite_number(v); } })($.iter(region))))) {
    [ox, oy, w_pt, h_pt] = $.unpack(region, 4);
  } else {
    d = displays.get(frame.meta.get("display"));
    if (!$.t(d)) {
      return null;
    }
    try {
      [ox, oy] = $.unpack($.tup($.getitem($.getitem(d, "origin"), 0), $.getitem($.getitem(d, "origin"), 1)), 2);
      [w_pt, h_pt] = $.unpack($.tup($.getitem(d, "width_pt"), $.getitem(d, "height_pt")), 2);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.KeyError) || $.isinstance($e, $.IndexError) || $.isinstance($e, $.TypeError)) {
        return null;
      } else {
        throw $e1;
      }
    }
    if (!$.all((function* ($first) { for (const v of $.iter($first)) { yield _finite_number(v); } })($.iter($.tup(ox, oy, w_pt, h_pt))))) {
      return null;
    }
    [ox, oy, w_pt, h_pt] = $.unpack($.tup($.float(ox), $.float(oy), $.float(w_pt), $.float(h_pt)), 4);
  }
  if (!($.gt(w_pt, 0) && $.gt(h_pt, 0))) {
    return null;
  }
  [lx, ly] = $.unpack($.tup($.sub(gx, ox), $.sub(gy, oy)), 2);
  if (!(($.le(0, lx) && $.lt(lx, w_pt)) && ($.le(0, ly) && $.lt(ly, h_pt)))) {
    return null;
  }
  return $.tup($.int($.truediv($.mul(lx, frame.width), w_pt)), $.int($.truediv($.mul(ly, frame.height), h_pt)));
}
export const $set = (name, value) => {
  switch (name) {
    case "is_browser": is_browser = value; break;
    case "_shortcut_keys": _shortcut_keys = value; break;
    case "_quoted": _quoted = value; break;
    case "_open_target": _open_target = value; break;
    case "_home_folder": _home_folder = value; break;
    case "_task_between_quotes": _task_between_quotes = value; break;
    case "match": match = value; break;
    case "is_chrome": is_chrome = value; break;
    case "_inside": _inside = value; break;
    case "app_windows": app_windows = value; break;
    case "_is_key": _is_key = value; break;
    case "button_name": button_name = value; break;
    case "_same_name": _same_name = value; break;
    case "named_control": named_control = value; break;
    case "_scaled": _scaled = value; break;
    case "plan": plan = value; break;
    case "_finite_number": _finite_number = value; break;
    case "pointer_in_frame": pointer_in_frame = value; break;
    case "REPEAT_WINDOW_S": REPEAT_WINDOW_S = value; break;
    case "NOTCH_PX": NOTCH_PX = value; break;
    case "DEFAULT_NOTCHES": DEFAULT_NOTCHES = value; break;
    case "MAX_NOTCHES": MAX_NOTCHES = value; break;
    case "MAX_OPEN_CHARS": MAX_OPEN_CHARS = value; break;
    case "PAGE_FRACTION": PAGE_FRACTION = value; break;
    case "MAX_PAGES": MAX_PAGES = value; break;
    case "_TASKY": _TASKY = value; break;
    case "_ARTICLE": _ARTICLE = value; break;
    case "_OPEN_NAME": _OPEN_NAME = value; break;
    case "_CLIENT_FOLDERS": _CLIENT_FOLDERS = value; break;
    case "_POLITE": _POLITE = value; break;
    case "_PLEASE_SUFFIX": _PLEASE_SUFFIX = value; break;
    case "_SCROLL": _SCROLL = value; break;
    case "_NUM": _NUM = value; break;
    case "_PAGE_SCROLL": _PAGE_SCROLL = value; break;
    case "_PAGE_KEY": _PAGE_KEY = value; break;
    case "_ANOTHER_PAGE": _ANOTHER_PAGE = value; break;
    case "_TAB": _TAB = value; break;
    case "_SWITCH": _SWITCH = value; break;
    case "_NOT_AN_APP": _NOT_AN_APP = value; break;
    case "_ZOOM": _ZOOM = value; break;
    case "_CLICK": _CLICK = value; break;
    case "_SHORTCUT_PHRASES": _SHORTCUT_PHRASES = value; break;
    case "_SHORTCUT": _SHORTCUT = value; break;
    case "BROWSER_ONLY": BROWSER_ONLY = value; break;
    case "_BROWSER_NAMES": _BROWSER_NAMES = value; break;
    case "_BROWSER_FAMILY": _BROWSER_FAMILY = value; break;
    case "_REPEAT": _REPEAT = value; break;
    case "InstantError": InstantError = value; break;
    case "TableChanged": TableChanged = value; break;
    case "Intent": Intent = value; break;
    case "_NAMED": _NAMED = value; break;
    case "MAX_NAME_CHARS": MAX_NAME_CHARS = value; break;
    case "MAX_NAME_WORDS": MAX_NAME_WORDS = value; break;
    case "_NOT_A_NAME": _NOT_A_NAME = value; break;
    case "PRESSABLE_ROLES": PRESSABLE_ROLES = value; break;
    case "_CHROME_NAMES": _CHROME_NAMES = value; break;
    default: throw new $.AttributeError(name);
  }
};
