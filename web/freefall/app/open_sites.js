import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as re from "../py/re.js";
export const __name__ = "freefall.open_sites";
export let SITES, _LEAD, _TAIL;
SITES = $.dictOf(["youtube", "https://youtube.com"], ["github", "https://github.com"], ["gmail", "https://mail.google.com"], ["google drive", "https://drive.google.com"], ["google docs", "https://docs.google.com"], ["google maps", "https://maps.google.com"], ["wikipedia", "https://wikipedia.org"], ["reddit", "https://reddit.com"], ["linkedin", "https://linkedin.com"]);
_LEAD = re.compile("^(?:the\\s+)");
_TAIL = re.compile("\\s+(?:website|web\\s+site|site)$");
export function site_for(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let key;
  if (!$.isinstance(name, $.str)) {
    return null;
  }
  key = $m.join(" ", $m.split($m.lower($m.strip($m.strip(name), "\"'“”‘’"))));
  key = _TAIL.sub("", _LEAD.sub("", key));
  return SITES.get(key);
}
export const $set = (name, value) => {
  switch (name) {
    case "site_for": site_for = value; break;
    case "SITES": SITES = value; break;
    case "_LEAD": _LEAD = value; break;
    case "_TAIL": _TAIL = value; break;
    default: throw new $.AttributeError(name);
  }
};
