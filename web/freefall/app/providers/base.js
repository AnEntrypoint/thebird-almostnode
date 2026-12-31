import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as math from "../../py/math.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import * as httpx from "../../py/httpx.js";
import { Protocol, runtime_checkable } from "../../py/typing.js";
export const __name__ = "freefall.providers.base";
export let __all__, Delta, ProviderError, BLIP_STATUS, BLIP_WAIT_S, BLIP_MAX_WAIT_S, _HTTP_STATUS, StreamTiming, Provider;
__all__ = ["Frame", "Message", "ToolSpec", "Provider", "StreamTiming", "ProviderError", "Delta"];
Delta = $.cls(class Delta extends $.StrSubclass {
  __new__(text, offset, attempt) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, offset, attempt] = $.bindKw(arguments, ["text", "offset", "attempt"]);
    if (attempt === undefined) attempt = 0;
    const cls = this;
    let d;
    d = super.__new__(cls, text);
    d.offset = offset;
    d.attempt = attempt;
    return d;
  }
});
Delta.__module__ = "freefall.providers.base";
ProviderError = $.cls(class ProviderError extends $.RuntimeError {
  __init__(...$args) {
    let [args, status, retry_after] = $.params($args, [], true, ["status", "retry_after"], false);
    if (status === undefined) status = null;
    if (retry_after === undefined) retry_after = null;
    const self = this;
    let redact;
    redact = $.module("freefall.redact").redact;
    super.__init__(...$.spread((function* ($first) { for (const a of $.iter($first)) { yield ($.isinstance(a, $.str) ? redact(a) : a); } })($.iter(args))));
    self.status = status;
    self.retry_after = retry_after;
  }
});
ProviderError.__module__ = "freefall.providers.base";
ProviderError.__params__ = ["status", "retry_after"];
BLIP_STATUS = $.frozenset($.setOf(429, 500, 502, 503, 504));
BLIP_WAIT_S = 1.0;
BLIP_MAX_WAIT_S = 5.0;
_HTTP_STATUS = re.compile("\\bHTTP (\\d{3})\\b");
export function parse_retry_after(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let s, $t1, $t2;
  try {
    s = $.float($m.strip(($.t($t1 = value) ? $t1 : "")));
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ValueError)) {
      return null;
    } else {
      throw $e2;
    }
  }
  return (($.ge(s, 0) && $.t(math.isfinite(s))) ? s : null);
}
export function* _chain(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let seen, e, $t1;
  seen = $.setOf_();
  e = exc;
  while (((e != null) && !$.in_($.id(e), seen))) {
    seen.add($.id(e));
    yield e;
    e = ($.t($t1 = e.__cause__) ? $t1 : e.__context__);
  }
}
export function _status(e) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
  let status, m, resp;
  status = ($.isinstance(e, ProviderError) ? $.getattr(e, "status", null) : null);
  if (((status == null) && $.isinstance(e, ProviderError))) {
    m = _HTTP_STATUS.search($.str(e));
    status = ($.t(m) ? $.int(m.group(1)) : null);
  }
  if (((status == null) && ((resp = _error_response(e)) != null))) {
    status = resp.status_code;
  }
  return status;
}
export function _error_response(e) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
  return ($.isinstance(e, httpx.HTTPStatusError) ? e.response : null);
}
export function _network(e) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
  return $.isinstance(e, $.tup(httpx.TimeoutException, httpx.ConnectError, httpx.ReadError, httpx.RemoteProtocolError));
}
export function blip_delay(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let e, wait, resp;
  for (e of $.iter(_chain(exc))) {
    if ($.in_(_status(e), BLIP_STATUS)) {
      wait = $.getattr(e, "retry_after", null);
      if (((wait == null) && ((resp = _error_response(e)) != null))) {
        wait = parse_retry_after($.attr(resp, "headers").get("retry-after"));
      }
      return ((wait != null) ? $.min(BLIP_MAX_WAIT_S, wait) : BLIP_WAIT_S);
    }
    if ($.t(_network(e))) {
      return BLIP_WAIT_S;
    }
  }
  return null;
}
export function next_step(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let e, status;
  for (e of $.iter(_chain(exc))) {
    status = _status(e);
    if ($.in_(status, $.tup(401, 403))) {
      return "Re-enter the key in Settings > Models (or check the key variable for the command line).";
    }
    if ($.eq(status, 429)) {
      return "Wait a minute or pick another model.";
    }
    if ($.in_(status, BLIP_STATUS)) {
      return "Try again in a minute or pick another model.";
    }
    if ($.t(_network(e))) {
      return "Check your connection or proxy, then try again.";
    }
  }
  return null;
}
export function unreadable_reply(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let text;
  if (!$.isinstance(exc, ProviderError)) {
    return false;
  }
  text = $m.lower($.str(exc));
  return ($.in_("xml syntax error", text) || $.in_("tool call parsing failed", text));
}
StreamTiming = $.cls(class StreamTiming extends $.PyObject {
  mark_headers() {
    const self = this;
    if ((self.headers_at == null)) {
      self.headers_at = time.monotonic();
    }
  }
  mark_token() {
    const self = this;
    if ((self.first_token_at == null)) {
      self.first_token_at = time.monotonic();
    }
  }
  mark_done() {
    const self = this;
    self.done_at = time.monotonic();
  }
});
$.dataclass(StreamTiming, [["request_start", null, () => $.call(time.monotonic)], ["headers_at", null], ["first_token_at", null], ["done_at", null], ["input_tokens", null], ["output_tokens", null], ["cost_usd", null], ["truncated", false]], {"floats": ["request_start", "headers_at", "first_token_at", "done_at", "cost_usd"]});
StreamTiming.__module__ = "freefall.providers.base";
Provider = $.cls(class Provider extends $.PyObject {
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    const self = this;
  }
});
Provider.__module__ = "freefall.providers.base";
Provider.__protocol__ = ["name", "supports_images", "supports_audio_in", "stream"];
Provider.__runtime_protocol__ = true;
export const $set = (name, value) => {
  switch (name) {
    case "parse_retry_after": parse_retry_after = value; break;
    case "_chain": _chain = value; break;
    case "_status": _status = value; break;
    case "_error_response": _error_response = value; break;
    case "_network": _network = value; break;
    case "blip_delay": blip_delay = value; break;
    case "next_step": next_step = value; break;
    case "unreadable_reply": unreadable_reply = value; break;
    case "__all__": __all__ = value; break;
    case "Delta": Delta = value; break;
    case "ProviderError": ProviderError = value; break;
    case "BLIP_STATUS": BLIP_STATUS = value; break;
    case "BLIP_WAIT_S": BLIP_WAIT_S = value; break;
    case "BLIP_MAX_WAIT_S": BLIP_MAX_WAIT_S = value; break;
    case "_HTTP_STATUS": _HTTP_STATUS = value; break;
    case "StreamTiming": StreamTiming = value; break;
    case "Provider": Provider = value; break;
    default: throw new $.AttributeError(name);
  }
};
