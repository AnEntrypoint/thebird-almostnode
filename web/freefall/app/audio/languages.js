import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
export const __name__ = "freefall.audio.languages";
export let LANGUAGES, _CODE;
LANGUAGES = $.dictOf(["en", "English"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["pt", "Portuguese"], ["ar", "Arabic"], ["hi", "Hindi"], ["zh", "Chinese"], ["ja", "Japanese"], ["ko", "Korean"], ["ru", "Russian"], ["it", "Italian"], ["nl", "Dutch"], ["pl", "Polish"], ["tr", "Turkish"], ["uk", "Ukrainian"]);
_CODE = re.compile("^[a-z]{2,3}$");
export function normalize_language(code) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [code] = $.bindKw(arguments, ["code"]);
  let raw, base, $t1;
  raw = $m.replace($m.lower($m.strip(($.t($t1 = code) ? $t1 : ""))), "_", "-");
  if ($.in_(raw, $.setOf("", "auto", "detect"))) {
    return "";
  }
  base = $.getitem($m.split(raw, "-", 1), 0);
  if (!$.t(_CODE.match(base))) {
    throw $.ValueError(("unknown language " + $.fmt(code, "", "r") + ": use an ISO 639-1 code such as es, fr or pt-BR, or auto"));
  }
  return base;
}
export function language_name(code) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [code] = $.bindKw(arguments, ["code"]);
  let base;
  base = normalize_language(code);
  return LANGUAGES.get(base, base);
}
export const $set = (name, value) => {
  switch (name) {
    case "normalize_language": normalize_language = value; break;
    case "language_name": language_name = value; break;
    case "LANGUAGES": LANGUAGES = value; break;
    case "_CODE": _CODE = value; break;
    default: throw new $.AttributeError(name);
  }
};
