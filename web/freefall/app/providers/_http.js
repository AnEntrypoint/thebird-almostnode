import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as json from "../../py/json.js";
import * as re from "../../py/re.js";
import * as httpx from "../../py/httpx.js";
import { monotonic } from "../../py/time.js";
import { WeakKeyDictionary } from "../../py/weakref.js";
import { _is_loopback } from "../config.js";
import { redact_provider_text } from "../redact.js";
import { ProviderError, parse_retry_after } from "./base.js";
export const __name__ = "freefall.providers._http";
export let DEFAULT_TIMEOUT, LOCAL_TIMEOUT, USER_AGENT, KEEPALIVE_S, LIMITS, WARM_TIMEOUT, WARM_REUSE_S, _warmed_until, _warming, _clients, DRAIN_S, _finishing, DONE, _UNPARSED, _MAX_PENDING_LINES, _PARTIAL_NUM, _NUM_TAILS;
DEFAULT_TIMEOUT = httpx.Timeout($.kw({ connect: 10.0, read: 60.0, write: 30.0, pool: 10.0 }));
LOCAL_TIMEOUT = httpx.Timeout($.kw({ connect: 10.0, read: 300.0, write: 30.0, pool: 10.0 }));
export function timeout_for(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let host, $t1;
  try {
    host = httpx.URL(url).host;
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return DEFAULT_TIMEOUT;
    } else {
      throw $e1;
    }
  }
  return (($.t(host) && $.t(_is_loopback(host))) ? LOCAL_TIMEOUT : DEFAULT_TIMEOUT);
}
USER_AGENT = "freefall/0.1";
KEEPALIVE_S = 120.0;
LIMITS = httpx.Limits($.kw({ keepalive_expiry: KEEPALIVE_S }));
WARM_TIMEOUT = httpx.Timeout(5.0);
WARM_REUSE_S = 10.0;
_warmed_until = WeakKeyDictionary();
_warming = $.setOf_();
_clients = $.dictOf();
export function _origin(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let target;
  target = httpx.URL(url);
  return ($.fmt(target.scheme) + "://" + $.fmt($m.decode(target.netloc, "ascii")));
}
export function client(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  if (base_url === undefined) base_url = "";
  let loop, entry, c;
  loop = asyncio.get_running_loop();
  entry = _clients.get(base_url);
  if (((entry == null) || ($.getitem(entry, 0) !== loop) || $.t($.getitem(entry, 1).is_closed))) {
    c = httpx.AsyncClient($.kw({ timeout: timeout_for(base_url), headers: $.dictOf(["user-agent", USER_AGENT]), trust_env: !$.t(_is_loopback(httpx.URL(base_url).host)), limits: LIMITS }));
    $.setitem(_clients, base_url, $.tup(loop, c));
  } else {
    c = $.getitem(entry, 1);
  }
  return c;
}
export function* warm(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  let target, pool, resp, options, $t1;
  if (!$.t(base_url)) {
    return false;
  }
  try {
    target = httpx.URL(base_url);
    if ((!$.eq(target.scheme, "https") || !$.t(target.host) || $.t(_is_loopback(target.host)))) {
      return false;
    }
    pool = client(base_url);
    if ($.lt(monotonic(), _warmed_until.get(pool, 0.0))) {
      return true;
    }
    if ($.in_(pool, _warming)) {
      return false;
    }
    _warming.add(pool);
    try {
      resp = (yield* pool.head($.add(_origin(base_url), "/"), $.kw({ timeout: WARM_TIMEOUT })));
      yield* resp.aclose();
    } finally {
      _warming.discard(pool);
    }
    options = $.attr(resp, "headers").get_list("connection", $.kw({ split_commas: true }));
    if (($.in_(resp.http_version, $.tup("HTTP/1.1", "HTTP/2")) && $.all((function* ($first) { for (const opt of $.iter($first)) { yield !$.eq($m.lower($m.strip(opt)), "close"); } })($.iter(options))))) {
      $.setitem(_warmed_until, pool, $.add(monotonic(), WARM_REUSE_S));
    }
    return true;
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, asyncio.CancelledError)) {
      throw $e;
    } else if ($.isinstance($e, $.Exception)) {
      return false;
    } else {
      throw $e1;
    }
  }
}
export function* aclose_all() {
  let loop, key;
  loop = asyncio.get_running_loop();
  for (key of $.iter((() => { const $r = []; for (const [k, [owner, _]] of $.iter(_clients.items())) { if (!(owner === loop)) continue; $r.push(k); } return $r; })())) {
    yield* $.getitem($m.pop(_clients, key), 1).aclose();
  }
}
export function _safe_error_text(body, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, limit] = $.bindKw(arguments, ["body", "limit"]);
  if (limit === undefined) limit = 400;
  let text, data, err, code, $t1, $t2, $t3, $t4, $t5;
  text = $m.decode(body, "utf-8", "replace");
  try {
    data = json.loads(text);
    err = ($.isinstance(data, $.dict) ? data.get("error", data) : data);
    if (($.isinstance(err, $.list) && $.t(err) && $.isinstance($.getitem(err, 0), $.dict))) {
      err = $.getitem(err, 0).get("error", $.getitem(err, 0));
    }
    if ($.isinstance(err, $.dict)) {
      text = $.str(($.t($t3 = err.get("message")) ? $t3 : ($.t($t2 = err.get("type")) ? $t2 : ($.t($t1 = err.get("status")) ? $t1 : err))));
      code = ($.t($t4 = err.get("code")) ? $t4 : err.get("status"));
      if (($.isinstance(code, $.tup($.str, $.int)) && !$.in_($.str(code), text))) {
        text = ($.fmt(text) + " (" + $.fmt(code) + ")");
      }
    } else {
      text = $.str(err);
    }
  } catch ($e5) {
    const $e = $.exc($e5);
    if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.AttributeError)) {
    } else {
      throw $e5;
    }
  }
  return $.slice(redact_provider_text(text), null, limit);
}
DRAIN_S = 1.0;
_finishing = $.setOf_();
export function* drain(rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest] = $.bindKw(arguments, ["rest"]);
  let _, $t1, $t2, $t3, $t4, $t5, $t6;
  try {
    $t1 = asyncio.timeout(DRAIN_S);
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      $t4 = $aio.aiter(rest);
      while (true) {
        $t5 = yield* $aio.anext($t4);
        if ($t5.done) break;
        _ = $t5.value;
      }
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
  } catch ($e6) {
    const $e = $.exc($e6);
    if ($.isinstance($e, $.TimeoutError) || $.isinstance($e, httpx.HTTPError) || $.isinstance($e, ProviderError)) {
    } else {
      throw $e6;
    }
  }
}
export function finish_later(resp, rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [resp, rest] = $.bindKw(arguments, ["resp", "rest"]);
  let finish, task;
  finish = function* finish() {
    try {
      yield* drain(rest);
    } finally {
      yield* resp.aclose();
    }
  };
  task = asyncio.create_task(finish());
  _finishing.add(task);
  task.add_done_callback($.attr(_finishing, "discard"));
}
DONE = $.object();
export function _sse_data(resp, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [resp, lines] = $.bindKw(arguments, ["resp", "lines"]);
  return $aio.agen((function* () {
    let saw_data, in_event, line, data, stripped, kind, $t1, $t2, $t3;
    saw_data = false;
    in_event = false;
    $t1 = $aio.aiter(lines);
    while (true) {
      $t2 = yield* $aio.anext($t1);
      if ($t2.done) break;
      line = $t2.value;
      if (!$.t(line)) {
        in_event = false;
        yield $aio.item(null);
      } else if ($m.startswith(line, "data:")) {
        data = $m.removeprefix($.slice(line, 5), " ");
        stripped = $m.strip(data);
        if (!$.t(stripped)) {
          if ($.t(in_event)) {
            yield $aio.item(data);
          }
          continue;
        }
        saw_data = true;
        if ($.eq(stripped, "[DONE]")) {
          yield $aio.item(null);
          yield $aio.item(DONE);
          return null;
        }
        in_event = true;
        yield $aio.item(data);
      }
    }
    if (!$.t(saw_data)) {
      kind = ($.t($t3 = $.getitem($m.split($.attr(resp, "headers").get("content-type", ""), ";"), 0)) ? $t3 : "no content type");
      throw ProviderError(($.fmt($.attr(resp, "url").host) + " sent no stream events (reply type " + $.fmt(kind) + ")"));
    }
    yield $aio.item(null);
  }).call(this));
}
_UNPARSED = $.object();
_MAX_PENDING_LINES = 256;
_PARTIAL_NUM = re.compile("^-?(?:0|[1-9]\\d*)(?:\\.\\d*)?(?:[eE][+-]?\\d*)?$");
_NUM_TAILS = $.tup("-", ".", "e", "E", "e+", "e-", "E+", "E-");
export function _incomplete_json_object(raw, exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, exc] = $.bindKw(arguments, ["raw", "exc"]);
  let tail;
  if (!$m.startswith($m.lstrip(raw), "{")) {
    return false;
  }
  if (($.eq(exc.pos, $.len(raw)) || $m.startswith(exc.msg, "Unterminated string"))) {
    return true;
  }
  tail = $.slice(raw, exc.pos);
  return ($.any((function* ($first) { for (const kw of $.iter($first)) { yield $m.startswith(kw, tail); } })($.iter($.tup("true", "false", "null")))) || $.in_(tail, _NUM_TAILS) || $.bool(_PARTIAL_NUM.match(tail)));
}
export function _parse_sse_lines(parts) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [parts] = $.bindKw(arguments, ["parts"]);
  let joined_nl, exc_nl, can_continue, joined_cat, exc_cat, $t1, $t2, $t3, $t4;
  joined_nl = $m.join("\n", parts);
  try {
    return $.tup(json.loads(joined_nl, $.kw({ strict: $.eq($.len(parts), 1) })), false);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, json.JSONDecodeError)) {
      exc_nl = $e;
      can_continue = _incomplete_json_object(joined_nl, exc_nl);
    } else {
      throw $e1;
    }
  }
  if ($.gt($.len(parts), 1)) {
    joined_cat = $m.join("", parts);
    try {
      return $.tup(json.loads(joined_cat), false);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, json.JSONDecodeError)) {
        exc_cat = $e;
        can_continue = ($.t($t3 = can_continue) ? $t3 : _incomplete_json_object(joined_cat, exc_cat));
      } else {
        throw $e2;
      }
    }
  }
  return $.tup(_UNPARSED, ($.t($t4 = can_continue) ? $.lt($.len(parts), _MAX_PENDING_LINES) : $t4));
}
export function model_not_found_hint(model_spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model_spec] = $.bindKw(arguments, ["model_spec"]);
  let vendor;
  vendor = $.getitem($m.partition(model_spec, ":"), 0);
  return (" Freefall asked this server for the model \"" + $.fmt(model_spec) + "\", from the `provider` setting. Pick a model the server has: in the app, Settings > Models; in ~/.config/freefall/config.toml, provider = \"" + $.fmt(vendor) + ":<model name>\".");
}
export function sse_json(...$args) {
  let [url, headers, payload, timing, base_url, model_spec, last] = $.params($args, ["url"], false, ["headers", "payload", "timing", "base_url", "model_spec", "last"], false);
  if (timing === undefined) timing = null;
  if (base_url === undefined) base_url = "";
  if (model_spec === undefined) model_spec = "";
  if (last === undefined) last = null;
  return $aio.agen((function* () {
    let c, resp, handed_off, body, text, lines, pending, data, candidate, event, can_continue, $t1, $t2, $t3;
    c = client(($.t($t1 = base_url) ? $t1 : _origin(url)));
    resp = (yield* c.send(c.build_request("POST", url, $.kw({ headers, json: payload })), $.kw({ stream: true })));
    handed_off = false;
    try {
      if ($.t(timing)) {
        timing.mark_headers();
      }
      if ($.ge(resp.status_code, 400)) {
        body = (yield* resp.aread());
        text = ("HTTP " + $.fmt(resp.status_code) + " from " + $.fmt(httpx.URL(url).host) + ": " + $.fmt(_safe_error_text(body)));
        if (($.eq(resp.status_code, 404) && $.t(model_spec))) {
          text = $.iadd(text, model_not_found_hint(model_spec));
        }
        throw ProviderError(text, $.kw({ status: resp.status_code, retry_after: parse_retry_after($.attr(resp, "headers").get("retry-after")) }));
      }
      lines = resp.aiter_lines();
      pending = [];
      $t2 = $aio.aiter(_sse_data(resp, lines));
      while (true) {
        $t3 = yield* $aio.anext($t2);
        if ($t3.done) break;
        data = $t3.value;
        if ((data === DONE)) {
          handed_off = true;
          finish_later(resp, lines);
          return null;
        }
        if ((data == null)) {
          $m.clear(pending);
          continue;
        }
        candidate = ($.t(pending) ? [...$.spread(pending), data] : [data]);
        [event, can_continue] = $.unpack(_parse_sse_lines(candidate), 2);
        if ((event === _UNPARSED)) {
          if ($.t(can_continue)) {
            pending = candidate;
            continue;
          }
          if (!$.t(pending)) {
            continue;
          }
          $m.clear(pending);
          [event, can_continue] = $.unpack(_parse_sse_lines([data]), 2);
          if ((event === _UNPARSED)) {
            if ($.t(can_continue)) {
              pending = [data];
            }
            continue;
          }
        } else {
          $m.clear(pending);
        }
        if ($.isinstance(event, $.dict)) {
          if (((last != null) && $.t(last(event)))) {
            handed_off = true;
            finish_later(resp, lines);
            yield $aio.item(event);
            return null;
          }
          yield $aio.item(event);
        }
      }
    } finally {
      if (!$.t(handed_off)) {
        yield* resp.aclose();
      }
    }
  }).call(this));
}
export function* post_json(...$args) {
  let [url, headers, payload, base_url, timeout] = $.params($args, ["url"], false, ["headers", "payload", "base_url", "timeout"], false);
  if (base_url === undefined) base_url = "";
  if (timeout === undefined) timeout = null;
  let c, resp, data, $t1, $t2, $t3;
  c = client(($.t($t1 = base_url) ? $t1 : _origin(url)));
  resp = (yield* c.post(url, $.kw({ headers, json: payload, timeout: ($.t($t2 = timeout) ? $t2 : timeout_for(url)) })));
  if ($.ge(resp.status_code, 400)) {
    throw ProviderError(("HTTP " + $.fmt(resp.status_code) + " from " + $.fmt(httpx.URL(url).host) + ": " + $.fmt(_safe_error_text(resp.content))), $.kw({ status: resp.status_code, retry_after: parse_retry_after($.attr(resp, "headers").get("retry-after")) }));
  }
  try {
    data = resp.json();
  } catch ($e3) {
    const $e = $.exc($e3);
    if ($.isinstance($e, $.ValueError)) {
      throw $.thrown(ProviderError(("invalid JSON from " + $.fmt(httpx.URL(url).host))), null);
    } else {
      throw $e3;
    }
  }
  if (!$.isinstance(data, $.dict)) {
    throw ProviderError(("unexpected response from " + $.fmt(httpx.URL(url).host)));
  }
  return data;
}
export const $set = (name, value) => {
  switch (name) {
    case "timeout_for": timeout_for = value; break;
    case "_origin": _origin = value; break;
    case "client": client = value; break;
    case "warm": warm = value; break;
    case "aclose_all": aclose_all = value; break;
    case "_safe_error_text": _safe_error_text = value; break;
    case "drain": drain = value; break;
    case "finish_later": finish_later = value; break;
    case "_sse_data": _sse_data = value; break;
    case "_incomplete_json_object": _incomplete_json_object = value; break;
    case "_parse_sse_lines": _parse_sse_lines = value; break;
    case "model_not_found_hint": model_not_found_hint = value; break;
    case "sse_json": sse_json = value; break;
    case "post_json": post_json = value; break;
    case "DEFAULT_TIMEOUT": DEFAULT_TIMEOUT = value; break;
    case "LOCAL_TIMEOUT": LOCAL_TIMEOUT = value; break;
    case "USER_AGENT": USER_AGENT = value; break;
    case "KEEPALIVE_S": KEEPALIVE_S = value; break;
    case "LIMITS": LIMITS = value; break;
    case "WARM_TIMEOUT": WARM_TIMEOUT = value; break;
    case "WARM_REUSE_S": WARM_REUSE_S = value; break;
    case "_warmed_until": _warmed_until = value; break;
    case "_warming": _warming = value; break;
    case "_clients": _clients = value; break;
    case "DRAIN_S": DRAIN_S = value; break;
    case "_finishing": _finishing = value; break;
    case "DONE": DONE = value; break;
    case "_UNPARSED": _UNPARSED = value; break;
    case "_MAX_PENDING_LINES": _MAX_PENDING_LINES = value; break;
    case "_PARTIAL_NUM": _PARTIAL_NUM = value; break;
    case "_NUM_TAILS": _NUM_TAILS = value; break;
    default: throw new $.AttributeError(name);
  }
};
