import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as httpx from "../../py/httpx.js";
export const __name__ = "freefall.decide.failure";
export let CREDIT, SIGN_IN, NETWORK, TIMEOUT, SERVICE, OTHER, STEADY, _CREDIT_WORDS, _SIGN_IN_WORDS, _WHY, _ASK;
[CREDIT, SIGN_IN, NETWORK, TIMEOUT, SERVICE, OTHER] = $.unpack($.tup("credit", "sign-in", "network", "timeout", "service", "other"), 6);
STEADY = $.frozenset($.setOf(TIMEOUT));
_CREDIT_WORDS = $.tup("insufficient_quota", "insufficient quota", "quota", "credit", "billing", "payment required");
_SIGN_IN_WORDS = $.tup("api key", "api_key", "unauthorized", "invalid key", "incorrect api key", "authentication");
_WHY = $.dictOf([CREDIT, "its account has no credit left"], [SIGN_IN, "its sign-in was refused"], [NETWORK, "it could not be reached"], [TIMEOUT, "it did not answer in time"], [SERVICE, "its service is failing"], [OTHER, "it failed"]);
export function _status(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let status, response, code;
  status = $.getattr(exc, "status", null);
  if (($.isinstance(status, $.int) && !$.isinstance(status, $.bool))) {
    return status;
  }
  response = $.getattr(exc, "response", null);
  code = $.getattr(response, "status_code", null);
  return (($.isinstance(code, $.int) && !$.isinstance(code, $.bool)) ? code : null);
}
export function _text(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let $t1;
  try {
    return $m.lower($.str(exc));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return "";
    } else {
      throw $e1;
    }
  }
}
export function failure_class(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let status, text, body, $t1;
  status = _status(exc);
  text = _text(exc);
  try {
    body = $.getattr($.getattr(exc, "response", null), "text", "");
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      body = "";
    } else {
      throw $e1;
    }
  }
  if ($.isinstance(body, $.str)) {
    text = $.iadd(text, $.add(" ", $m.lower($.slice(body, null, 2000))));
  }
  if (($.eq(status, 402) || ($.in_(status, $.tup(403, 429)) && $.any((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, text); } })($.iter(_CREDIT_WORDS)))))) {
    return CREDIT;
  }
  if (($.in_(status, $.tup(401, 403)) || ((status == null) && $.any((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, text); } })($.iter(_SIGN_IN_WORDS)))))) {
    return SIGN_IN;
  }
  if ($.isinstance(exc, $.tup($.TimeoutError, asyncio.TimeoutError, httpx.TimeoutException))) {
    return TIMEOUT;
  }
  if ($.isinstance(exc, $.tup(httpx.TransportError, $.ConnectionError, $.OSError))) {
    return NETWORK;
  }
  if (((status != null) && ($.eq(status, 429) || $.ge(status, 500)))) {
    return SERVICE;
  }
  return OTHER;
}
export function refusal_class(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let status;
  status = _status(exc);
  if (((status == null) || $.lt(status, 400))) {
    return null;
  }
  if (($.eq(status, 402) || $.in_("no credit left", _text(exc)))) {
    return CREDIT;
  }
  if ($.in_(status, $.tup(401, 403))) {
    return SIGN_IN;
  }
  return OTHER;
}
_ASK = $.dictOf([CREDIT, "The online safety check's account has no credit left"], [SIGN_IN, "The online safety check refused its key"], [OTHER, "The online safety check refused the request"]);
export function ask_notice(cls) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cls] = $.bindKw(arguments, ["cls"]);
  return ($.fmt(_ASK.get(cls, $.getitem(_ASK, OTHER))) + ", so Freefall asks before each action.");
}
export function notice(cls) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cls] = $.bindKw(arguments, ["cls"]);
  return ("The online safety check is unavailable (" + $.fmt(_WHY.get(cls, $.getitem(_WHY, OTHER))) + "), so Freefall is using its local safety check instead.");
}
export const $set = (name, value) => {
  switch (name) {
    case "_status": _status = value; break;
    case "_text": _text = value; break;
    case "failure_class": failure_class = value; break;
    case "refusal_class": refusal_class = value; break;
    case "ask_notice": ask_notice = value; break;
    case "notice": notice = value; break;
    case "CREDIT": CREDIT = value; break;
    case "SIGN_IN": SIGN_IN = value; break;
    case "NETWORK": NETWORK = value; break;
    case "TIMEOUT": TIMEOUT = value; break;
    case "SERVICE": SERVICE = value; break;
    case "OTHER": OTHER = value; break;
    case "STEADY": STEADY = value; break;
    case "_CREDIT_WORDS": _CREDIT_WORDS = value; break;
    case "_SIGN_IN_WORDS": _SIGN_IN_WORDS = value; break;
    case "_WHY": _WHY = value; break;
    case "_ASK": _ASK = value; break;
    default: throw new $.AttributeError(name);
  }
};
