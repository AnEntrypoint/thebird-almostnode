import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as re from "../py/re.js";
import { parse } from "../py/urllib.js";
import { TLDS } from "./tlds.js";
export const __name__ = "freefall.open_links";
export let SCHEME, _NETWORK_OR_DEVICE, _PROGRAM, _DOMAIN, APP_NAMES_LIKE_HOSTS, FILE_LIKE_TLDS, FILE_APPS, MAX_LINK_CHARS, REFUSED, PATH_REFUSED, INVALID;
SCHEME = re.compile("^[a-zA-Z][a-zA-Z0-9+.-]*:");
_NETWORK_OR_DEVICE = re.compile("^[\\\\/]{2}");
_PROGRAM = re.compile("\\.(?:exe|bat|cmd|ps1|lnk|msi|msp|com|scr|pif|vbs|vbe|js|jse|wsf|wsh|hta|cpl|msc|reg|url|appref-ms)[. ]*$", $.or_(re.I, re.ASCII));
_DOMAIN = re.compile("(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}", $.or_(re.I, re.ASCII));
APP_NAMES_LIKE_HOSTS = $.frozenset($.setOf("zoom.us", "draw.io", "battle.net"));
FILE_LIKE_TLDS = $.frozenset($.setOf("am", "bz", "cc", "java", "mk", "ml", "mm", "mov", "pl", "pm", "ps", "py", "rs", "sc", "sh", "so", "tf", "zip"));
FILE_APPS = $.frozenset($.setOf("finder", "xcode", "visual studio code", "code", "cursor", "windsurf", "zed", "nova", "bbedit", "sublime text", "textedit", "file explorer", "explorer", "files", "nautilus", "dolphin"));
MAX_LINK_CHARS = 200;
REFUSED = "open_scheme_refused: use an HTTP or HTTPS link or a mailto draft";
PATH_REFUSED = "open_path_refused: open a folder on this computer, not a program, a network share or a device";
INVALID = "open_invalid_url: check the address and encode spaces as %20";
export function instant_link(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let host, domain, _, port, local, real;
  host = $.getitem(re.split("[/#?]", name, $.kw({ maxsplit: 1 })), 0);
  [domain, _, port] = $.unpack($m.partition(host, ":"), 3);
  local = ($m.startswith($m.lower(domain), $.tup("com.", "org.", "net.", "io.")) && $.ge($m.count(domain, "."), 2));
  local = $.ior(local, $m.endswith($m.lower(domain), $.tup(".app", ".exe", ".txt", ".md", ".pdf", ".docx", ".xlsx")));
  local = $.ior(local, $.in_($m.lower(domain), APP_NAMES_LIKE_HOSTS));
  real = $.in_($m.lower($.getitem($m.rpartition(domain, "."), 2)), TLDS);
  if ((!$.t(local) && $.t(real) && $.t(_DOMAIN.fullmatch(domain)) && (!$.t(port) || $m.isdecimal(port)))) {
    return $.add("https://", name);
  }
  if ($.t(SCHEME.match(name))) {
    return name;
  }
  return null;
}
export function planner_link(name, front) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name, front] = $.bindKw(arguments, ["name", "front"]);
  if (front === undefined) front = null;
  let link, host;
  name = $m.strip(name);
  link = instant_link(name);
  if ((!$.t(link) || !$m.startswith(link, "https://") || $.eq(link, name))) {
    return null;
  }
  host = $.getitem($m.partition($.getitem(re.split("[/#?]", name, $.kw({ maxsplit: 1 })), 0), ":"), 0);
  if ($.eq($m.count(host, "."), 1)) {
    if ($.in_($m.lower($.getitem($m.rpartition(host, "."), 2)), FILE_LIKE_TLDS)) {
      return null;
    }
    if (($.t(front) && $.in_($m.casefold($m.strip(front)), FILE_APPS))) {
      return null;
    }
  }
  if (($.gt($.len(link), MAX_LINK_CHARS) || $.t(link_error(link)))) {
    return null;
  }
  return link;
}
export function link_error(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let url, $t1;
  name = $m.strip(name);
  if ($.t(_NETWORK_OR_DEVICE.match(name))) {
    return PATH_REFUSED;
  }
  if (($.eq(name, "~") || $m.startswith(name, $.tup("~/", "~\\")))) {
    return ($.t(_PROGRAM.search(name)) ? PATH_REFUSED : null);
  }
  if (!$.t(SCHEME.match(name))) {
    return null;
  }
  if (!$.in_($m.lower($.getitem($m.partition(name, ":"), 0)), $.setOf("http", "https", "mailto"))) {
    return REFUSED;
  }
  if (($.t(re.search("[\\s\\\\\"<>]|%(?![0-9a-fA-F]{2})", name)) || !$m.isprintable(parse.unquote(name)))) {
    return INVALID;
  }
  try {
    url = parse.urlsplit(name);
    if ($.eq(url.scheme, "mailto")) {
      if (($m.startswith($.slice(name, 7), "//") || $.in_("#", name) || !$.t(re.fullmatch("[^@/:,;?&%]+@[\\w.-]+", url.path)))) {
        return INVALID;
      }
      if (($.t(url.query) && $.any((function* ($first) { for (const field of $.iter($first)) { yield (!$.in_($m.lower($.getitem($m.partition(field, "="), 0)), $.setOf("subject", "body")) || !$.in_("=", field)); } })($.iter($m.split(url.query, "&")))))) {
        return INVALID;
      }
    } else if ((!$.t(url.hostname) || $.in_("@", url.netloc) || $.in_("%", url.netloc) || $.eq(url.port, 0) || $m.endswith(url.netloc, ":"))) {
      return INVALID;
    }
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return INVALID;
    } else {
      throw $e1;
    }
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "instant_link": instant_link = value; break;
    case "planner_link": planner_link = value; break;
    case "link_error": link_error = value; break;
    case "SCHEME": SCHEME = value; break;
    case "_NETWORK_OR_DEVICE": _NETWORK_OR_DEVICE = value; break;
    case "_PROGRAM": _PROGRAM = value; break;
    case "_DOMAIN": _DOMAIN = value; break;
    case "APP_NAMES_LIKE_HOSTS": APP_NAMES_LIKE_HOSTS = value; break;
    case "FILE_LIKE_TLDS": FILE_LIKE_TLDS = value; break;
    case "FILE_APPS": FILE_APPS = value; break;
    case "MAX_LINK_CHARS": MAX_LINK_CHARS = value; break;
    case "REFUSED": REFUSED = value; break;
    case "PATH_REFUSED": PATH_REFUSED = value; break;
    case "INVALID": INVALID = value; break;
    default: throw new $.AttributeError(name);
  }
};
