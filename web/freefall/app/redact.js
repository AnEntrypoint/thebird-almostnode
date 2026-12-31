import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as io from "../py/io.js";
import * as logging from "../py/logging.js";
import * as os from "../py/os.js";
import * as re from "../py/re.js";
import * as sys from "../py/sys.js";
import * as urllib from "../py/urllib.js";
import * as traceback from "../py/traceback.js";
import { parse } from "../py/urllib.js";
export const __name__ = "freefall.redact";
export let MARK, _extra_envs, _SECRET_SUFFIXES, _MIN_SECRET_LEN, _AUTH_SCHEMES, MAX_SCAN, _TOKEN, _Q, _PATTERNS, _CUT_LEN, _KEY_SHAPED, RedactingStream, RedactingFilter, _KEYISH_RUN, _LONG_PIECE, _BASE64_MIN, _SUPPORT_ID, _ID_LABEL, _URL;
MARK = "[redacted]";
_extra_envs = $.setOf_();
_SECRET_SUFFIXES = $.tup("_API_KEY", "_KEY", "_TOKEN", "_SECRET");
_MIN_SECRET_LEN = 8;
_AUTH_SCHEMES = "(?:Token|ApiKey|API-Key|OAuth|Digest|Negotiate|Hawk|Mutual|HOBA|MAC|HMAC|AWS4-HMAC-SHA256|SCRAM-SHA-[0-9]+)";
MAX_SCAN = (64 * 1024);
_TOKEN = re.compile("\\S+");
export function _scrub_url_credentials(match) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
  let token, start, at;
  token = match.group(0);
  start = $m.find(token, "://");
  if ($.lt(start, 0)) {
    return token;
  }
  at = $m.rfind(token, "@");
  if ($.lt(at, $.add(start, 3))) {
    return token;
  }
  return $.add($.add($.add($.slice(token, null, start), "://"), MARK), $.slice(token, at));
}
_Q = "[\"']?";
_PATTERNS = [$.tup(re.compile("\\b(Bearer|Basic)\\s+[A-Za-z0-9._~+/=\\-]{6,}", re.I), $.add("\\1 ", MARK)), $.tup(re.compile($.add($.add($.add($.add($.add("(authorization", _Q), "\\s*[:=]\\s*"), _Q), _AUTH_SCHEMES), "\\s+)[^\\s\\\"',;&}]{6,}"), re.I), $.add("\\1", MARK)), $.tup(re.compile($.add($.add($.add($.add($.add($.add($.add($.add("(authorization", _Q), "\\s*[:=]\\s*"), _Q), ")(?!\\s*"), _Q), "\\s*(?:(?:Bearer|Basic)|"), _AUTH_SCHEMES), ")\\b)[^\\r\\n\\\"']+"), re.I), $.add("\\1", MARK)), $.tup(re.compile("([?&;](?:key|api[_-]?key|apikey|access[_-]?token|token|secret|sig|signature|x-amz-signature|x-amz-security-token|x-amz-credential|x-goog-signature|x-goog-credential)=)[^&\\s\\\"'<>]+", re.I), $.add("\\1", MARK)), $.tup(re.compile($.add($.add($.add($.add($.add($.add("((?:x-goog-api-key|x-api-key|api[_-]?key|access[_-]?token|authorization)", _Q), "\\s*[:=]\\s*"), _Q), ")(?!Bearer\\b|Basic\\b|"), _AUTH_SCHEMES), "\\b)[^\\s\\\"',;&}]{6,}"), re.I), $.add("\\1", MARK)), $.tup(re.compile($.add($.add($.add($.add("(\\b(?:signature|accountkey|sharedaccesskey|sharedaccesssignature)(?:", _Q), "\\s*=|[\\\"']\\s*:)\\s*"), _Q), ")[^\\s\\\"',;&}]{6,}"), re.I), $.add("\\1", MARK)), $.tup(re.compile("\\bsk-[A-Za-z0-9_\\-]{8,}"), MARK), $.tup(re.compile("\\bxox[abposr]-[A-Za-z0-9\\-]{8,}"), MARK), $.tup(re.compile("\\bvck_[A-Za-z0-9_\\-]{16,}"), MARK), $.tup(re.compile("\\bAIza[0-9A-Za-z_\\-]{30,}"), MARK), $.tup(re.compile("\\beyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{4,}\\.[A-Za-z0-9_-]{4,}"), MARK)];
export function remember_env(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  if ($.t(name)) {
    _extra_envs.add(name);
  }
}
export function _secret_env_names() {
  let names, DEFAULT_KEY_ENVS;
  DEFAULT_KEY_ENVS = $.module("freefall.config").DEFAULT_KEY_ENVS;
  names = $.or_((() => { const $r = $.setOf(); for (const envs of $.iter(DEFAULT_KEY_ENVS.values())) { for (const n of $.iter(envs)) { $r.add(n); } } return $r; })(), _extra_envs);
  names = $.ior(names, (() => { const $r = $.setOf(); for (const k of $.iter(os.environ)) { if (!$m.endswith($m.upper(k), _SECRET_SUFFIXES)) continue; $r.add(k); } return $r; })());
  return names;
}
export function configured_secrets() {
  let values, name, value, v;
  values = $.setOf_();
  for (name of $.iter(_secret_env_names())) {
    value = os.environ.get(name, "");
    for (v of $.iter($.tup(value, $m.strip(value)))) {
      values.add(v);
      values.add(parse.quote(v, $.kw({ safe: "" })));
    }
  }
  return $.sorted((function* ($first) { for (const v of $.iter($first)) { if (!$.ge($.len(v), _MIN_SECRET_LEN)) continue; yield v; } })($.iter(values)), $.kw({ key: $.len, reverse: true }));
}
export function proxy_passwords() {
  let proxies, out, url, password, $t1, $t2;
  try {
    proxies = urllib.request.getproxies();
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return [];
    } else {
      throw $e1;
    }
  }
  out = $.setOf_();
  for (url of $.iter(proxies.values())) {
    try {
      password = parse.urlsplit(($.in_("://", url) ? url : ("//" + $.fmt(url)))).password;
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.ValueError)) {
        continue;
      } else {
        throw $e2;
      }
    }
    if ($.t(password)) {
      out = $.ior(out, $.setOf(password, parse.unquote(password)));
    }
  }
  return $.sorted(out);
}
export function _secret_values(extra) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [extra] = $.bindKw(arguments, ["extra"]);
  if (extra === undefined) extra = $.tup();
  let candidates;
  candidates = $.tup(...$.spread(proxy_passwords()), ...$.spread(extra));
  return $.sorted($.setOf(...$.spread(configured_secrets()), ...$.spread((function* ($first) { for (const v of $.iter($first)) { if (!($.t(v) && $.ge($.len(v), _MIN_SECRET_LEN))) continue; yield v; } })($.iter(candidates)))), $.kw({ key: $.len, reverse: true }));
}
_CUT_LEN = 12;
_KEY_SHAPED = re.compile("(?=.*[0-9])(?=.*[A-Za-z])[A-Za-z0-9._~+/=\\-]{16,}");
export function _scrub_cut(text, value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, value] = $.bindKw(arguments, ["text", "value"]);
  let n, head, tail, i, j, k;
  n = _CUT_LEN;
  [head, tail] = $.unpack($.tup($.slice(value, null, n), $.slice(value, $.neg(n))), 2);
  i = $m.find(text, head);
  while ($.ge(i, 0)) {
    j = $.add(i, n);
    while (($.lt(j, $.len(text)) && $.lt($.sub(j, i), $.len(value)) && $.eq($.getitem(text, j), $.getitem(value, $.sub(j, i))))) {
      j += 1;
    }
    text = $.add($.add($.slice(text, null, i), MARK), $.slice(text, j));
    i = $m.find(text, head, $.add(i, $.len(MARK)));
  }
  i = $m.find(text, tail);
  while ($.ge(i, 0)) {
    j = i;
    k = $.sub($.sub($.len(value), n), 1);
    while (($.gt(j, 0) && $.ge(k, 0) && $.eq($.getitem(text, $.sub(j, 1)), $.getitem(value, k)))) {
      [j, k] = $.unpack($.tup($.sub(j, 1), $.sub(k, 1)), 2);
    }
    text = $.add($.add($.slice(text, null, j), MARK), $.slice(text, $.add(i, n)));
    i = $m.find(text, tail, $.add(j, $.len(MARK)));
  }
  return text;
}
export function _scrub(...$args) {
  let [text, values, keep_tail, lowered] = $.params($args, ["text", "values"], false, ["keep_tail", "lowered"], false);
  if (keep_tail === undefined) keep_tail = false;
  if (lowered === undefined) lowered = null;
  let rest, folded, rest_folded, value, low, pattern, repl;
  if (!$.t(text)) {
    return text;
  }
  rest = "";
  if ($.gt($.len(text), MAX_SCAN)) {
    [text, rest] = $.unpack($.tup($.slice(text, null, MAX_SCAN), ($.t(keep_tail) ? $.slice(text, MAX_SCAN) : "")), 2);
  }
  folded = $m.lower(text);
  rest_folded = ($.t(rest) ? $m.lower(rest) : "");
  for ([value, low] of $.iter($.zip(values, ((lowered != null) ? lowered : (() => { const $r = []; for (const v of $.iter(values)) { $r.push($m.lower(v)); } return $r; })())))) {
    if ($.in_(low, folded)) {
      text = re.sub(re.escape(value), MARK, text, $.kw({ flags: re.I }));
      folded = $m.lower(text);
    }
    if (($.t(rest) && $.in_(low, rest_folded))) {
      rest = re.sub(re.escape(value), MARK, rest, $.kw({ flags: re.I }));
      rest_folded = $m.lower(rest);
    }
  }
  for (value of $.iter(values)) {
    if ((($.in_($.slice(value, null, _CUT_LEN), text) || $.in_($.slice(value, $.neg(_CUT_LEN)), text)) && $.t(_KEY_SHAPED.fullmatch(value)))) {
      text = _scrub_cut(text, value);
    }
  }
  if ($.in_("://", text)) {
    text = _TOKEN.sub(_scrub_url_credentials, text);
  }
  for ([pattern, repl] of $.iter(_PATTERNS)) {
    text = pattern.sub(repl, text);
  }
  return $.add(text, rest);
}
export function redact(text, extra) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, extra] = $.bindKw(arguments, ["text", "extra"]);
  if (extra === undefined) extra = $.tup();
  if (!$.t(text)) {
    return text;
  }
  return _scrub(text, _secret_values(extra));
}
export function redact_value(value, extra) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, extra] = $.bindKw(arguments, ["value", "extra"]);
  if (extra === undefined) extra = $.tup();
  let found, scrub, walk;
  found = [];
  scrub = function scrub(s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
    let values, lowered;
    if (!$.t(s)) {
      return s;
    }
    if (!$.t(found)) {
      values = _secret_values(extra);
      $m.append(found, $.tup(values, (() => { const $r = []; for (const v of $.iter(values)) { $r.push($m.lower(v)); } return $r; })()));
    }
    [values, lowered] = $.unpack($.getitem(found, 0), 2);
    return _scrub(s, values, $.kw({ keep_tail: true, lowered }));
  };
  walk = function walk(v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
    if ($.isinstance(v, $.str)) {
      return scrub(v);
    }
    if ($.isinstance(v, $.dict)) {
      return (() => { const $r = $.dictOf(); for (const [k, x] of $.iter(v.items())) { $r.set(($.isinstance(k, $.str) ? walk(k) : k), walk(x)); } return $r; })();
    }
    if ($.isinstance(v, $.tup($.list, $.tuple))) {
      return (() => { const $r = []; for (const x of $.iter(v)) { $r.push(walk(x)); } return $r; })();
    }
    if ($.isinstance(v, $.BaseException)) {
      return scrub(($.fmt($.type(v).__name__) + ": " + $.fmt(v)));
    }
    return v;
  };
  return walk(value);
}
RedactingStream = $.cls(class RedactingStream extends io.TextIOBase {
  __init__(stream) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [stream] = $.bindKw(arguments, ["stream"]);
    const self = this;
    self._stream = stream;
  }
  write(s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
    const self = this;
    self._stream.write(($.t(s) ? redact_value(s) : s));
    return $.len(s);
  }
  flush() {
    const self = this;
    if (!$.t($.getattr(self._stream, "closed", false))) {
      self._stream.flush();
    }
  }
  close() {
    const self = this;
  }
  isatty() {
    const self = this;
    return self._stream.isatty();
  }
  fileno() {
    const self = this;
    return self._stream.fileno();
  }
  writable() {
    const self = this;
    return true;
  }
  get encoding() {
    const self = this;
    return $.getattr(self._stream, "encoding", "utf-8");
  }
  __getattr__(name) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
    const self = this;
    return $.getattr(self._stream, name);
  }
});
RedactingStream.__module__ = "freefall.redact";
RedactingFilter = $.cls(class RedactingFilter extends logging.Filter {
  filter(record) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [record] = $.bindKw(arguments, ["record"]);
    const self = this;
    let msg, $t1;
    try {
      msg = record.getMessage();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        msg = $.str(record.msg);
      } else {
        throw $e1;
      }
    }
    [record.msg, record.args] = $.unpack($.tup(redact_value(msg), $.tup()), 2);
    if (($.t(record.exc_info) && ($.getitem(record.exc_info, 1) != null))) {
      record.exc_text = redact_value($m.rstrip($m.join("", traceback.format_exception(...$.spread(record.exc_info))), "\n"));
    }
    if ($.t(record.stack_info)) {
      record.stack_info = redact_value(record.stack_info);
    }
    return true;
  }
});
RedactingFilter.__module__ = "freefall.redact";
export function install_output_redaction() {
  let factory, scrub, make_record;
  if ((!$.isinstance(sys.stdout, RedactingStream) && (sys.stdout != null))) {
    $.setattr(sys, "stdout", RedactingStream(sys.stdout));
  }
  if ((!$.isinstance(sys.stderr, RedactingStream) && (sys.stderr != null))) {
    $.setattr(sys, "stderr", RedactingStream(sys.stderr));
  }
  factory = logging.getLogRecordFactory();
  if ($.t($.getattr(factory, "_redacting", false))) {
    return null;
  }
  scrub = RedactingFilter();
  make_record = function make_record(...$args) {
    let [args, kwargs] = $.params($args, [], true, [], true);
    let record;
    record = factory(...$.spread(args), $.kw({ ...$.obj(kwargs) }));
    scrub.filter(record);
    return record;
  };
  make_record._redacting = true;
  logging.setLogRecordFactory(make_record);
}
export function describe_error(...$args) {
  let [exc, limit, with_type] = $.params($args, ["exc", "limit"], false, ["with_type"], false);
  if (limit === undefined) limit = 300;
  if (with_type === undefined) with_type = true;
  let text;
  text = ($.t(with_type) ? ($.fmt($.type(exc).__name__) + ": " + $.fmt(exc)) : $.str(exc));
  return $.slice(redact(text), null, limit);
}
_KEYISH_RUN = re.compile("(?<![A-Za-z0-9_\\-*+/=])[A-Za-z0-9_\\-*+/=]{12,}(?![A-Za-z0-9_\\-*+/=])");
_LONG_PIECE = 16;
_BASE64_MIN = 20;
_SUPPORT_ID = re.compile("(?:req_|gen-)[A-Za-z0-9]", re.I);
_ID_LABEL = re.compile("\\b(?:request[\\s_-]?id|cf[\\s_-]?ray|trace[\\s_-]?id|trace|correlation[\\s_-]?id)[\\\"']?\\s*(?:[:=]|is)?\\s*[\\\"'`(]?\\s*$", re.I);
export function _looks_random(piece) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [piece] = $.bindKw(arguments, ["piece"]);
  let digits, letters;
  if ($.lt($.len(piece), _LONG_PIECE)) {
    return false;
  }
  digits = $.sum((function* ($first) { for (const c of $.iter($first)) { yield $m.isdigit(c); } })($.iter(piece)));
  letters = $.sum((function* ($first) { for (const c of $.iter($first)) { yield $m.isalpha(c); } })($.iter(piece)));
  return ($.ge(digits, 2) && $.ge(letters, 2) && $.ge($.len($.setOf_(piece)), 10));
}
export function _looks_base64(run) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [run] = $.bindKw(arguments, ["run"]);
  let compact, kinds, switches;
  compact = $m.join("", (function* ($first) { for (const c of $.iter($first)) { if (!$m.isalnum(c)) continue; yield c; } })($.iter(run)));
  if (($.lt($.len(compact), _BASE64_MIN) || !$.t(_looks_random(compact)))) {
    return false;
  }
  kinds = (() => { const $r = []; for (const c of $.iter(compact)) { $r.push(($m.isdigit(c) ? "d" : ($m.isupper(c) ? "u" : "l"))); } return $r; })();
  switches = $.sum((function* ($first) { for (const [a, b] of $.iter($first)) { yield !$.eq(a, b); } })($.iter($.zip(kinds, $.slice(kinds, 1)))));
  return $.ge(switches, (0.3 * $.len(compact)));
}
export function _is_support_id(match) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
  let run, before;
  run = match.group(0);
  if ($.t(_SUPPORT_ID.match(run))) {
    return true;
  }
  before = $.slice(match.string, $.max(0, $.sub(match.start(), 40)), match.start());
  return $.bool(_ID_LABEL.search(before));
}
export function _scrub_keyish(match) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
  let run;
  run = match.group(0);
  if ($.t(_is_support_id(match))) {
    return run;
  }
  if (($.in_("****", run) && $.t(re.search("[A-Za-z0-9]", run)))) {
    return MARK;
  }
  if ($.any((function* ($first) { for (const p of $.iter($first)) { yield _looks_random(p); } })($.iter(re.split("[-_*+/=]", run))))) {
    return MARK;
  }
  if (($.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, run); } })($.iter("+/="))) && $.t(_looks_base64(run)))) {
    return MARK;
  }
  return run;
}
export function scrub_long_tokens(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  if (!$.t(text)) {
    return text;
  }
  return _KEYISH_RUN.sub(_scrub_keyish, $.slice(text, null, MAX_SCAN));
}
export function redact_provider_text(text, extra) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, extra] = $.bindKw(arguments, ["text", "extra"]);
  if (extra === undefined) extra = $.tup();
  return scrub_long_tokens(redact(text, extra));
}
_URL = re.compile("\\b[A-Za-z][A-Za-z0-9+.\\-]*://[^\\s'\\\"<>]+");
export function _url_end(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let end, host_start, host_end, paren, open_at, i, ch;
  end = $.len(url);
  host_start = $.add($m.find(url, "://"), 3);
  host_end = $.min((function* ($first) { for (const j of $.iter($first)) { if (!$.ge(j, 0)) continue; yield j; } })($.iter((function* ($first) { for (const c of $.iter($first)) { yield $m.find(url, c, host_start); } })($.iter("/?#")))), $.kw({ default: end }));
  paren = $.min((function* ($first) { for (const j of $.iter($first)) { if (!$.ge(j, 0)) continue; yield j; } })($.iter((function* ($first) { for (const c of $.iter($first)) { yield $m.find(url, c, host_start, host_end); } })($.iter("()")))), $.kw({ default: -1 }));
  if ($.ge(paren, 0)) {
    end = paren;
  }
  open_at = [];
  for ([i, ch] of $.iter($.enumerate($.slice(url, null, end)))) {
    if ($.eq(ch, "(")) {
      $m.append(open_at, i);
    } else if ($.eq(ch, ")")) {
      if ($.t(open_at)) {
        $m.pop(open_at);
      } else {
        end = i;
        break;
      }
    }
  }
  if (($.t(open_at) && $.lt($.getitem(open_at, 0), end))) {
    end = $.getitem(open_at, 0);
  }
  while (($.t(end) && $.in_($.getitem(url, $.sub(end, 1)), ".,;:!?"))) {
    end -= 1;
  }
  return end;
}
export function _url_origin(match) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
  let whole, end, url, tail, scheme_end, at, parts, host, port, rest, $t1;
  whole = match.group(0);
  end = _url_end(whole);
  [url, tail] = $.unpack($.tup($.slice(whole, null, end), $.slice(whole, end)), 2);
  if ($.t(tail)) {
    tail = ($.in_("://", tail) ? _URL.sub(_url_origin, tail) : tail);
  }
  scheme_end = $m.find(url, "://");
  at = $m.rfind(url, "@");
  if ($.gt(at, scheme_end)) {
    url = $.add($.slice(url, null, $.add(scheme_end, 3)), $.slice(url, $.add(at, 1)));
  }
  try {
    parts = parse.urlsplit(url);
    host = parts.hostname;
    port = parts.port;
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return $.add("[url]", tail);
    } else {
      throw $e1;
    }
  }
  if (!$.t(host)) {
    return $.add("[url]", tail);
  }
  rest = (($.t($m.strip(parts.path, "/")) || $.t(parts.query) || $.t(parts.fragment)) ? "/…" : "");
  return ($.fmt(parts.scheme) + "://" + $.fmt(host) + $.fmt(($.t(port) ? (":" + $.fmt(port)) : "")) + $.fmt(rest) + $.fmt(tail));
}
export function error_text(exc, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc, limit] = $.bindKw(arguments, ["exc", "limit"]);
  if (limit === undefined) limit = 300;
  let name, detail, request, url, host, text, $t1;
  name = $.type(exc).__name__;
  detail = $m.strip($.str(exc));
  if ($.eq(name, "JSONDecodeError")) {
    detail = ("the reply was not valid JSON (" + $.fmt(detail) + ")");
  }
  try {
    request = $.getattr(exc, "request", null);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.RuntimeError)) {
      request = null;
    } else {
      throw $e1;
    }
  }
  url = $.getattr(request, "url", null);
  host = ((url != null) ? $.getattr(url, "host", null) : null);
  text = (($.eq(name, "ProviderError") && $.t(detail)) ? detail : ($.t(detail) ? ($.fmt(name) + ": " + $.fmt(detail)) : name));
  if (($.t(host) && !$.in_(host, detail))) {
    text = $.iadd(text, (" (" + $.fmt(host) + ")"));
  }
  text = _URL.sub(_url_origin, redact(text));
  return $.slice($m.join(" ", $m.split(text)), null, limit);
}
export function safe_error(exc, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc, limit] = $.bindKw(arguments, ["exc", "limit"]);
  if (limit === undefined) limit = 300;
  let name, text;
  name = $.type(exc).__name__;
  text = scrub_long_tokens(error_text(exc, $.kw({ limit: MAX_SCAN })));
  if ((!$.eq(text, name) && !$m.startswith(text, $.add(name, ":")))) {
    text = ($.fmt(name) + ": " + $.fmt(text));
  }
  return $.slice(text, null, limit);
}
export const $set = (name, value) => {
  switch (name) {
    case "_scrub_url_credentials": _scrub_url_credentials = value; break;
    case "remember_env": remember_env = value; break;
    case "_secret_env_names": _secret_env_names = value; break;
    case "configured_secrets": configured_secrets = value; break;
    case "proxy_passwords": proxy_passwords = value; break;
    case "_secret_values": _secret_values = value; break;
    case "_scrub_cut": _scrub_cut = value; break;
    case "_scrub": _scrub = value; break;
    case "redact": redact = value; break;
    case "redact_value": redact_value = value; break;
    case "install_output_redaction": install_output_redaction = value; break;
    case "describe_error": describe_error = value; break;
    case "_looks_random": _looks_random = value; break;
    case "_looks_base64": _looks_base64 = value; break;
    case "_is_support_id": _is_support_id = value; break;
    case "_scrub_keyish": _scrub_keyish = value; break;
    case "scrub_long_tokens": scrub_long_tokens = value; break;
    case "redact_provider_text": redact_provider_text = value; break;
    case "_url_end": _url_end = value; break;
    case "_url_origin": _url_origin = value; break;
    case "error_text": error_text = value; break;
    case "safe_error": safe_error = value; break;
    case "MARK": MARK = value; break;
    case "_extra_envs": _extra_envs = value; break;
    case "_SECRET_SUFFIXES": _SECRET_SUFFIXES = value; break;
    case "_MIN_SECRET_LEN": _MIN_SECRET_LEN = value; break;
    case "_AUTH_SCHEMES": _AUTH_SCHEMES = value; break;
    case "MAX_SCAN": MAX_SCAN = value; break;
    case "_TOKEN": _TOKEN = value; break;
    case "_Q": _Q = value; break;
    case "_PATTERNS": _PATTERNS = value; break;
    case "_CUT_LEN": _CUT_LEN = value; break;
    case "_KEY_SHAPED": _KEY_SHAPED = value; break;
    case "RedactingStream": RedactingStream = value; break;
    case "RedactingFilter": RedactingFilter = value; break;
    case "_KEYISH_RUN": _KEYISH_RUN = value; break;
    case "_LONG_PIECE": _LONG_PIECE = value; break;
    case "_BASE64_MIN": _BASE64_MIN = value; break;
    case "_SUPPORT_ID": _SUPPORT_ID = value; break;
    case "_ID_LABEL": _ID_LABEL = value; break;
    case "_URL": _URL = value; break;
    default: throw new $.AttributeError(name);
  }
};
