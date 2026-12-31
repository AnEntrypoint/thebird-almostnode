import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as json from "../py/json.js";
import * as re from "../py/re.js";
import * as sys from "../py/sys.js";
import * as threading from "../py/threading.js";
import { OrderedDict } from "../py/collections.js";
export const __name__ = "freefall.typed_text";
export let MAX_VALUES, MIN_VALUE_CHARS, WORD_ONLY_BELOW, KINDS, _lock, _values, _pattern, _form_meta, _QUOTES, _TYPE_START, _TYPE_BARE, _PLACEHOLDER, _LINE_SPLIT, _FREEFALL_SUFFIXES, _COMMAND_SEPS, _Span, SECRET_KINDS, _TYPE_QUOTED, _ESCAPES, ScrubbedStream;
MAX_VALUES = 512;
MIN_VALUE_CHARS = 3;
WORD_ONLY_BELOW = 6;
KINDS = $.tup("text", "payment", "credential", "password", "card number");
_lock = threading.Lock();
_values = OrderedDict();
_pattern = null;
_form_meta = $.dictOf();
_QUOTES = $.dictOf(["\"", "\""], ["'", "'"], ["“", "”"], ["”", "”"], ["‘", "’"], ["’", "’"], ["`", "`"]);
_TYPE_START = re.compile("\\b(type|write)(\\s*#\\s*\\d+)?(?:\\s+|\\s*:\\s*)([\"'“”‘’`])", re.I);
_TYPE_BARE = re.compile("(?:^|(?<=: )|(?<=  ))([\\s>*`-]*)(type|write)(\\s*#\\s*\\d+)?(?:\\s*:\\s*|\\s+)(?![\\[#\"'“”‘’`])([^\\r\\n]+)", re.M);
_PLACEHOLDER = re.compile("\\[typed \\d+ chars?: [a-z ]+\\]");
_LINE_SPLIT = re.compile("[^\\r\\n]+(?:\\r\\n|\\n|\\r)?|(?:\\r\\n|\\n|\\r)");
_FREEFALL_SUFFIXES = $.tup(" (always asks:", " (ok)", " (ok,", " (denied:", " (error:", " (refused:", " (skipped:", " (not drawn:", " (the focused element", " (password field", " (target is ", " (field \"", " (textfield \"", " (textarea \"", " (searchfield \"", " (combobox \"", " (password \"", " (button \"", " (link \"", " (menuitem \"", " (cell \"", " (row \"", " (tab \"", " (checkbox \"", " (radio \"", " (slider \"", " (document \"", " (terminal \"", " (text \"", " (image \"");
_COMMAND_SEPS = $.frozenset($.setOf(";", ",", ":", "then", "and", "|"));
export function kind_of(value, hint) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, hint] = $.bindKw(arguments, ["value", "hint"]);
  if (hint === undefined) hint = "text";
  let digits, $t1;
  digits = re.sub("[\\s-]", "", value);
  if ((($.le(13, ($t1 = $.len(digits))) && $.le($t1, 19)) && $m.isdigit(digits) && $.t(_luhn(digits)))) {
    return "card number";
  }
  return ($.in_(hint, KINDS) ? hint : "text");
}
export function _luhn(digits) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [digits] = $.bindKw(arguments, ["digits"]);
  let total, i, ch, d;
  total = 0;
  for ([i, ch] of $.iter($.enumerate($.reversed(digits)))) {
    d = $.int(ch);
    if ($.t($.mod(i, 2, $.percent))) {
      d = ($.gt(d, 4) ? $.sub($.mul(d, 2), 9) : $.mul(d, 2));
    }
    total = $.iadd(total, d);
  }
  return $.eq($.mod(total, 10, $.percent), 0);
}
export function placeholder(value, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, kind] = $.bindKw(arguments, ["value", "kind"]);
  if (kind === undefined) kind = null;
  let n, $t1;
  n = $.len(value);
  return ("[typed " + $.fmt(n) + " char" + $.fmt(($.eq(n, 1) ? "" : "s")) + ": " + $.fmt(($.t($t1 = kind) ? $t1 : _known_kind(value))) + "]");
}
export function _known_kind(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let hint, $t1, $t2, $t3;
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    hint = _values.get(value, "text");
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  return kind_of(value, hint);
}
export function remember(value, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, kind] = $.bindKw(arguments, ["value", "kind"]);
  if (kind === undefined) kind = "text";
  let old, $t1, $t2, $t3;
  if ((!$.isinstance(value, $.str) || !$.t(value))) {
    return null;
  }
  kind = ($.in_(kind, KINDS) ? kind : "text");
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    old = $m.pop(_values, value, null);
    if (((old != null) && $.gt($m.index(KINDS, old), $m.index(KINDS, kind)))) {
      kind = old;
    }
    $.setitem(_values, value, kind);
    while ($.gt($.len(_values), MAX_VALUES)) {
      _values.popitem($.kw({ last: false }));
    }
    _pattern = null;
    _form_meta = $.dictOf();
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function holds_password(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let values, v, $t1, $t2, $t3;
  if ((!$.isinstance(text, $.str) || !$.t(text))) {
    return false;
  }
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    values = (() => { const $r = []; for (const [v, k] of $.iter(_values.items())) { if (!($.eq(k, "password") && $.ge($.len(v), MIN_VALUE_CHARS))) continue; $r.push(v); } return $r; })();
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  for (v of $.iter(values)) {
    if ($.lt($.len(v), WORD_ONLY_BELOW)) {
      if ($.t(re.search(("(?<!\\w)" + $.fmt(re.escape(v)) + "(?!\\w)"), text))) {
        return true;
      }
    } else if ($.in_(v, text)) {
      return true;
    }
  }
  return false;
}
export function forget_all() {
  let $t1, $t2, $t3;
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    $m.clear(_values);
    _pattern = null;
    _form_meta = $.dictOf();
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function _escaped_forms(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let forms, esc, ensure_ascii;
  if (($m.isascii(value) && $m.isprintable(value) && !$.in_("\\", value) && !$.in_("\"", value))) {
    return $.tup();
  }
  forms = [];
  if (!$.eq((esc = _escaped(value)), value)) {
    $m.append(forms, esc);
  }
  for (ensure_ascii of $.iter($.tup(false, true))) {
    esc = $.slice(json.dumps(value, $.kw({ ensure_ascii })), 1, -1);
    if ((!$.eq(esc, value) && !$.in_(esc, forms))) {
      $m.append(forms, esc);
    }
  }
  return $.tuple(forms);
}
export function _unescape_quoted(body, quote) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, quote] = $.bindKw(arguments, ["body", "quote"]);
  return (($.eq(quote, "`") || !$.in_("\\", body)) ? body : _unescape(body));
}
export function _value_pattern() {
  let meta, word_only, v, hint, entry, short, esc, parts, form, e, $t1, $t2, $t3;
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    if ((_pattern == null)) {
      meta = $.dictOf();
      word_only = $.dictOf();
      for ([v, hint] of $.iter(_values.items())) {
        if ($.lt($.len(v), MIN_VALUE_CHARS)) {
          continue;
        }
        entry = $.tup($.len(v), kind_of(v, hint));
        short = $.lt($.len(v), WORD_ONLY_BELOW);
        $.setitem(meta, v, entry);
        $.setitem(word_only, v, short);
        for (esc of $.iter(_escaped_forms(v))) {
          if (!$.in_(esc, meta)) {
            $.setitem(meta, esc, entry);
            $.setitem(word_only, esc, short);
          }
        }
      }
      parts = [];
      for (form of $.iter($.sorted(meta, $.kw({ key: $.len, reverse: true })))) {
        e = re.escape(form);
        $m.append(parts, ($.t($.getitem(word_only, form)) ? ("(?<!\\w)" + $.fmt(e) + "(?!\\w)") : e));
      }
      _pattern = ($.t(parts) ? re.compile($m.join("|", parts)) : re.compile("(?!)"));
      _form_meta = meta;
    }
    return $.tup(_pattern, _form_meta);
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function _unescaped_quotes(line, start, end, close, escapes) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line, start, end, close, escapes] = $.bindKw(arguments, ["line", "start", "end", "close", "escapes"]);
  let qs, j;
  qs = [];
  j = start;
  while ($.lt(j, end)) {
    if (($.t(escapes) && $.eq($.getitem(line, j), "\\") && $.lt($.add(j, 1), end))) {
      j += 2;
      continue;
    }
    if ($.eq($.getitem(line, j), close)) {
      $m.append(qs, j);
    }
    j += 1;
  }
  return qs;
}
export function _is_word_char(ch) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ch] = $.bindKw(arguments, ["ch"]);
  return ($m.isalnum(ch) || $.eq(ch, "_"));
}
export function _is_command_sep(between) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [between] = $.bindKw(arguments, ["between"]);
  return $.in_($m.strip(between), _COMMAND_SEPS);
}
export function _is_freefall_suffix(tail, has_later) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tail, has_later] = $.bindKw(arguments, ["tail", "has_later"]);
  let depth, in_dq, i, n, close_paren, ch, after;
  if (!$m.startswith(tail, _FREEFALL_SUFFIXES)) {
    return false;
  }
  depth = 0;
  in_dq = false;
  i = 1;
  n = $.len(tail);
  close_paren = -1;
  while ($.lt(i, n)) {
    ch = $.getitem(tail, i);
    if ($.t(in_dq)) {
      if (($.eq(ch, "\\") && $.lt($.add(i, 1), n))) {
        i += 2;
        continue;
      }
      if ($.eq(ch, "\"")) {
        in_dq = false;
      }
    } else if ($.eq(ch, "\"")) {
      in_dq = true;
    } else if ($.eq(ch, "(")) {
      depth += 1;
    } else if ($.eq(ch, ")")) {
      depth -= 1;
      if ($.eq(depth, 0)) {
        close_paren = i;
        break;
      }
    }
    i += 1;
  }
  if (($.lt(close_paren, 0) || $.t(in_dq))) {
    return false;
  }
  after = $.slice(tail, $.add(close_paren, 1));
  return ($.t(has_later) ? _is_command_sep(after) : !$.t($m.strip(after)));
}
export function _strongest_kind(values) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [values] = $.bindKw(arguments, ["values"]);
  return $.max((function* ($first) { for (const v of $.iter($first)) { yield _known_kind(v); } })($.iter(values)), $.kw({ key: $.attr(KINDS, "index"), default: "text" }));
}
_Span = null;
export function _value_of(body, span) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, span] = $.bindKw(arguments, ["body", "span"]);
  let _, start, end, quote;
  [_, _, start, end, _, quote] = $.unpack(span, 6);
  return ((quote == null) ? $.slice(body, start, end) : _unescape_quoted($.slice(body, start, end), quote));
}
export function _bare_spans(body, end_idx, spans) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, end_idx, spans] = $.bindKw(arguments, ["body", "end_idx", "spans"]);
  let out, pieces, pos, n, at, verb_el, _start, _end, tail, _quote, text, printed, back, $t1, $t2;
  out = [];
  pieces = [];
  $t1 = 0;
  pos = $t1;
  n = $t1;
  for ([at, verb_el, _start, _end, tail, _quote] of $.iter(spans)) {
    $m.append(pieces, $.tup(n, pos, false));
    $m.append(out, $.slice(body, pos, at));
    n = $.iadd(n, $.sub(at, pos));
    text = ($.fmt(verb_el) + " [typed 0 chars: text]");
    $m.append(pieces, $.tup(n, at, true));
    $m.append(out, text);
    n = $.iadd(n, $.len(text));
    pos = tail;
  }
  $m.append(pieces, $.tup(n, pos, false));
  $m.append(out, $.slice(body, pos, end_idx));
  printed = $m.join("", out);
  back = function back(i) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [i] = $.bindKw(arguments, ["i"]);
    let o_start, orig, replaced;
    [o_start, orig, replaced] = $.unpack($.getitem((() => { const $r = []; for (const p of $.iter(pieces)) { if (!$.le($.getitem(p, 0), i)) continue; $r.push(p); } return $r; })(), -1), 3);
    return ($.t(replaced) ? orig : $.sub($.add(orig, i), o_start));
  };
  return (() => { const $r = []; for (const bm of $.iter(_TYPE_BARE.finditer(printed))) { $r.push($.tup(back(bm.start(2)), $.add(bm.group(2), ($.t($t2 = bm.group(3)) ? $t2 : "")), back(bm.start(4)), end_idx, end_idx, null)); } return $r; })();
}
export function _scrub_quoted_line(line) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line] = $.bindKw(arguments, ["line"]);
  let body, ending, end_idx, found, printed, spans, s, at, verb_el, start, val_end, tail, quote, last, _, first, main_printed, groups, value, g, g_end, g_tail, values, out, pos, $t1;
  body = $m.rstrip(line, "\r\n");
  ending = $.slice(line, $.len(body));
  end_idx = $.len(body);
  found = (() => { const $r = []; for (const [m, val_end, tail] of $.iter(_quoted_spans(body, end_idx))) { $r.push($.tup(m.start(), $.add(m.group(1), ($.t($t1 = m.group(2)) ? $t1 : "")), m.end(), val_end, tail, m.group(3))); } return $r; })();
  if (!$.t(found)) {
    return line;
  }
  printed = (() => { const $r = []; for (const s of $.iter(found)) { if (!!$.t(_PLACEHOLDER.fullmatch($m.strip(_value_of(body, s))))) continue; $r.push(s); } return $r; })();
  spans = [];
  for (s of $.iter(found)) {
    [at, verb_el, start, val_end, tail, quote] = $.unpack(s, 6);
    last = $m.rfind(body, _QUOTES.get(quote, quote), start, end_idx);
    if ($.gt($.add(last, 1), tail)) {
      [val_end, tail] = $.unpack($.tup(last, $.add(last, 1)), 2);
    }
    $m.append(spans, $.tup($.tup(at, verb_el, start, val_end, tail, quote), _value_of(body, s)));
  }
  [at, verb_el, start, _, _, quote] = $.unpack($.getitem(found, 0), 6);
  last = $m.rfind(body, _QUOTES.get(quote, quote), start, end_idx);
  first = ($.ge(last, 0) ? $.tup(at, verb_el, start, last, $.add(last, 1), quote) : $.tup(at, verb_el, start, end_idx, end_idx, quote));
  main_printed = ($.t(_PLACEHOLDER.fullmatch($m.strip($.slice(body, start, $.getitem(first, 3))))) ? [] : [first]);
  spans = $.iadd(spans, (() => { const $r = []; for (const b of $.iter($.add(_bare_spans(body, end_idx, main_printed), _bare_spans(body, end_idx, printed)))) { $r.push($.tup(b, _value_of(body, b))); } return $r; })());
  $m.sort(spans, $.kw({ key: ((sv) => $.tup($.getitem($.getitem(sv, 0), 0), ($.getitem($.getitem(sv, 0), 5) == null))) }));
  groups = [];
  for ([s, value] of $.iter(spans)) {
    if (($.t(groups) && $.lt($.getitem(s, 0), $.getitem($.getitem(groups, -1), 2)))) {
      [g, g_end, g_tail, values] = $.unpack($.getitem(groups, -1), 4);
      if ($.gt($.getitem(s, 4), g_tail)) {
        [g_end, g_tail] = $.unpack($.tup($.getitem(s, 3), $.getitem(s, 4)), 2);
      }
      $.setitem(groups, -1, $.tup(g, g_end, g_tail, [...$.spread(values), value]));
    } else {
      $m.append(groups, $.tup(s, $.getitem(s, 3), $.getitem(s, 4), [value]));
    }
  }
  out = [];
  pos = 0;
  for ([g, g_end, g_tail, values] of $.iter(groups)) {
    [at, verb_el, start, _, _, quote] = $.unpack(g, 6);
    $m.append(out, $.slice(body, pos, at));
    value = _value_of(body, $.tup(at, verb_el, start, $.max(start, g_end), g_tail, quote));
    if ($.t(_PLACEHOLDER.fullmatch($m.strip(value)))) {
      $m.append(out, $.slice(body, at, g_tail));
    } else {
      $m.append(out, ($.fmt(verb_el) + " " + $.fmt(placeholder(value, _strongest_kind([value, ...$.spread(values)])))));
    }
    pos = g_tail;
  }
  $m.append(out, $.slice(body, pos));
  $m.append(out, ending);
  return $m.join("", out);
}
export function _quoted_spans(body, end_idx) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, end_idx] = $.bindKw(arguments, ["body", "end_idx"]);
  let spans, pos, next_match, m, quote, close, escapes, start, all_qs, raw_val, tail_start, q0, later, has_later, limit, rest_qs_empty, after_q0, later_owns_quotes, tail_slice, can_stop, close_pos, $t1, $t2, $t3, $t4;
  spans = [];
  pos = 0;
  next_match = _TYPE_START.search(body, pos);
  while ((next_match != null)) {
    m = next_match;
    quote = m.group(3);
    close = _QUOTES.get(quote, quote);
    escapes = !$.eq(quote, "`");
    start = m.end();
    all_qs = _unescaped_quotes(body, start, end_idx, close, escapes);
    if (!$.t(all_qs)) {
      raw_val = $.slice(body, start, end_idx);
      tail_start = end_idx;
      next_match = null;
    } else {
      q0 = $.getitem(all_qs, 0);
      if ($.eq($.len(all_qs), 1)) {
        if (($.ge($.add(q0, 1), end_idx) || !$.t(_is_word_char($.getitem(body, $.add(q0, 1)))))) {
          [raw_val, tail_start] = $.unpack($.tup($.slice(body, start, q0), $.add(q0, 1)), 2);
        } else {
          [raw_val, tail_start] = $.unpack($.tup($.slice(body, start, end_idx), end_idx), 2);
        }
      } else {
        later = _TYPE_START.search(body, $.add(q0, 1));
        has_later = (later != null);
        limit = ((later != null) ? later.start() : end_idx);
        rest_qs_empty = !$.any((function* ($first) { for (const q of $.iter($first)) { yield $.lt(q, limit); } })($.iter($.slice(all_qs, 1))));
        after_q0 = $.next((function* ($first) { for (const q of $.iter($first)) { if (!$.ge(q, limit)) continue; yield q; } })($.iter($.slice(all_qs, 1))), null);
        later_owns_quotes = ((after_q0 == null) || $.any((function* ($first) { for (const tm of $.iter($first)) { yield $.eq($.sub(tm.end(), 1), after_q0); } })($.iter(_TYPE_START.finditer(body, limit, $.add(after_q0, 1))))));
        tail_slice = $.slice(body, $.add(q0, 1), limit);
        can_stop = ($.t($t4 = later_owns_quotes) ? ($.t($t3 = _is_freefall_suffix(tail_slice, has_later)) ? $t3 : ($.t($t2 = has_later) ? ($.t($t1 = rest_qs_empty) ? _is_command_sep(tail_slice) : $t1) : $t2)) : $t4);
        if ($.t(can_stop)) {
          [raw_val, tail_start] = $.unpack($.tup($.slice(body, start, q0), $.add(q0, 1)), 2);
        } else {
          close_pos = $.getitem(all_qs, -1);
          [raw_val, tail_start] = $.unpack($.tup($.slice(body, start, close_pos), $.add(close_pos, 1)), 2);
        }
      }
      next_match = _TYPE_START.search(body, tail_start);
    }
    $m.append(spans, $.tup(m, $.add(start, $.len(raw_val)), tail_start));
  }
  return spans;
}
export function scrub(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, pattern, form_meta, _replace;
  if ((!$.isinstance(text, $.str) || !$.t(text))) {
    return text;
  }
  out = $m.join("", (function* ($first) { for (const m of $.iter($first)) { yield _scrub_quoted_line(m.group(0)); } })($.iter(_LINE_SPLIT.finditer(text))));
  out = _TYPE_BARE.sub(((m) => { let $t1; return ($.fmt(m.group(1)) + $.fmt(m.group(2)) + $.fmt(($.t($t1 = m.group(3)) ? $t1 : "")) + " " + $.fmt(placeholder(m.group(4)))); }), out);
  [pattern, form_meta] = $.unpack(_value_pattern(), 2);
  if (!$.eq(pattern.pattern, "(?!)")) {
    _replace = function _replace(m) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
      let matched, info, n, kind;
      matched = m.group(0);
      info = form_meta.get(matched);
      if ((info != null)) {
        [n, kind] = $.unpack(info, 2);
        return ("[typed " + $.fmt(n) + " char" + $.fmt(($.eq(n, 1) ? "" : "s")) + ": " + $.fmt(kind) + "]");
      }
      return placeholder(matched);
    };
    out = pattern.sub(_replace, out);
  }
  return out;
}
SECRET_KINDS = $.sub($.frozenset(KINDS), $.setOf("text"));
export function _secret_kind(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let kind;
  kind = _known_kind(value);
  return ($.in_(kind, SECRET_KINDS) ? kind : null);
}
_TYPE_QUOTED = re.compile("\\b(type|write)(\\s*#\\s*\\d+)?(?:\\s+|\\s*:\\s*)(?:\"((?:[^\"\\\\\\r\\n]|\\\\.)*)\"|'((?:[^'\\\\\\r\\n]|\\\\.)*)'|“([^”\\r\\n]*)”|`([^`\\r\\n]*)`)", re.I);
_ESCAPES = $.dictOf(["n", "\n"], ["t", "\t"], ["\"", "\""], ["'", "'"], ["\\", "\\"]);
export function _unescape(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let out, i;
  [out, i] = $.unpack($.tup([], 0), 2);
  while ($.lt(i, $.len(value))) {
    if (($.eq($.getitem(value, i), "\\") && $.lt($.add(i, 1), $.len(value)))) {
      $m.append(out, _ESCAPES.get($.getitem(value, $.add(i, 1)), $.add("\\", $.getitem(value, $.add(i, 1)))));
      i += 2;
      continue;
    }
    $m.append(out, $.getitem(value, i));
    i += 1;
  }
  return $m.join("", out);
}
export function _escaped(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  return $m.replace($m.replace($m.replace($m.replace(value, "\\", "\\\\"), "\"", "\\\""), "\n", "\\n"), "\t", "\\t");
}
export function _secret_line(m) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
  let verb, el, raw, value, kind, $t1, $t2;
  [verb, el] = $.unpack($.tup(m.group(1), ($.t($t1 = m.group(2)) ? $t1 : "")), 2);
  raw = $.next((function* ($first) { for (const v of $.iter($first)) { if (!(v != null)) continue; yield v; } })($.iter($.slice(m.groups(), 2))));
  value = (((m.group(3) != null) || (m.group(4) != null)) ? _unescape(raw) : raw);
  if (($.t(_PLACEHOLDER.fullmatch($m.strip(value))) || ((kind = ($.t($t2 = _secret_kind(value)) ? $t2 : _secret_kind(raw))) == null))) {
    return m.group(0);
  }
  return ($.fmt(verb) + $.fmt(el) + " " + $.fmt(placeholder(value, kind)));
}
export function _anywhere(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  if ($.lt($.len(value), MIN_VALUE_CHARS)) {
    return false;
  }
  return !($m.isdigit(value) && $.lt($.len(value), WORD_ONLY_BELOW));
}
export function scrub_secrets(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, secrets, value, kind, mark, bare, form, e, $t1, $t2, $t3;
  if ((!$.isinstance(text, $.str) || !$.t(text))) {
    return text;
  }
  out = _TYPE_QUOTED.sub(_secret_line, text);
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    secrets = (() => { const $r = []; for (const [v, k] of $.iter(_values.items())) { $r.push($.tup(v, kind_of(v, k))); } return $r; })();
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  secrets = $.sorted((function* ($first) { for (const [v, k] of $.iter($first)) { if (!$.in_(k, SECRET_KINDS)) continue; yield $.tup(v, k); } })($.iter(secrets)), $.kw({ key: ((vk) => $.len($.getitem(vk, 0))), reverse: true }));
  for ([value, kind] of $.iter(secrets)) {
    mark = placeholder(value, kind);
    bare = ("\\b(type|write)(\\s*#\\s*\\d+)?(\\s+|\\s*:\\s*)" + $.fmt(re.escape(value)) + "(?=$|[\\s),;])");
    out = re.sub(bare, (($default1_mark) => ((m, mark) => { let $t1; if (mark === undefined) mark = $default1_mark; return ($.fmt(m.group(1)) + $.fmt(($.t($t1 = m.group(2)) ? $t1 : "")) + " " + $.fmt(mark)); }))(mark), out, $.kw({ flags: re.I }));
    if ($.t(_anywhere(value))) {
      for (form of $.iter($.dict.fromkeys($.tup(value, ...$.spread(_escaped_forms(value)))))) {
        e = re.escape(form);
        out = re.sub(($.lt($.len(form), WORD_ONLY_BELOW) ? ("(?<!\\w)" + $.fmt(e) + "(?!\\w)") : e), mark, out);
      }
    }
  }
  return out;
}
ScrubbedStream = $.cls(class ScrubbedStream extends $.PyObject {
  __init__(inner) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [inner] = $.bindKw(arguments, ["inner"]);
    const self = this;
    self._inner = inner;
  }
  write(s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
    const self = this;
    self._inner.write(scrub(s));
    return $.len(s);
  }
  writelines(lines) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
    const self = this;
    let line;
    for (line of $.iter(lines)) {
      self.write(line);
    }
  }
  __getattr__(name) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
    const self = this;
    return $.getattr(self._inner, name);
  }
});
ScrubbedStream.__module__ = "freefall.typed_text";
export function scrub_console() {
  let name, stream;
  for (name of $.iter($.tup("stdout", "stderr"))) {
    stream = $.getattr(sys, name);
    if (((stream != null) && !$.isinstance(stream, ScrubbedStream))) {
      $.setattr(sys, name, ScrubbedStream(stream));
    }
  }
}
const $default2_keep = $.frozenset();
export function scrub_obj(obj, keep) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [obj, keep] = $.bindKw(arguments, ["obj", "keep"]);
  if (keep === undefined) keep = $default2_keep;
  if ($.isinstance(obj, $.str)) {
    return scrub(obj);
  }
  if ($.isinstance(obj, $.dict)) {
    return (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(obj.items())) { $r.set(k, ($.in_(k, keep) ? v : scrub_obj(v))); } return $r; })();
  }
  if ($.isinstance(obj, $.tup($.list, $.tuple))) {
    return (() => { const $r = []; for (const v of $.iter(obj)) { $r.push(scrub_obj(v)); } return $r; })();
  }
  return obj;
}
export const $set = (name, value) => {
  switch (name) {
    case "kind_of": kind_of = value; break;
    case "_luhn": _luhn = value; break;
    case "placeholder": placeholder = value; break;
    case "_known_kind": _known_kind = value; break;
    case "remember": remember = value; break;
    case "holds_password": holds_password = value; break;
    case "forget_all": forget_all = value; break;
    case "_escaped_forms": _escaped_forms = value; break;
    case "_unescape_quoted": _unescape_quoted = value; break;
    case "_value_pattern": _value_pattern = value; break;
    case "_unescaped_quotes": _unescaped_quotes = value; break;
    case "_is_word_char": _is_word_char = value; break;
    case "_is_command_sep": _is_command_sep = value; break;
    case "_is_freefall_suffix": _is_freefall_suffix = value; break;
    case "_strongest_kind": _strongest_kind = value; break;
    case "_value_of": _value_of = value; break;
    case "_bare_spans": _bare_spans = value; break;
    case "_scrub_quoted_line": _scrub_quoted_line = value; break;
    case "_quoted_spans": _quoted_spans = value; break;
    case "scrub": scrub = value; break;
    case "_secret_kind": _secret_kind = value; break;
    case "_unescape": _unescape = value; break;
    case "_escaped": _escaped = value; break;
    case "_secret_line": _secret_line = value; break;
    case "_anywhere": _anywhere = value; break;
    case "scrub_secrets": scrub_secrets = value; break;
    case "scrub_console": scrub_console = value; break;
    case "scrub_obj": scrub_obj = value; break;
    case "MAX_VALUES": MAX_VALUES = value; break;
    case "MIN_VALUE_CHARS": MIN_VALUE_CHARS = value; break;
    case "WORD_ONLY_BELOW": WORD_ONLY_BELOW = value; break;
    case "KINDS": KINDS = value; break;
    case "_lock": _lock = value; break;
    case "_values": _values = value; break;
    case "_pattern": _pattern = value; break;
    case "_form_meta": _form_meta = value; break;
    case "_QUOTES": _QUOTES = value; break;
    case "_TYPE_START": _TYPE_START = value; break;
    case "_TYPE_BARE": _TYPE_BARE = value; break;
    case "_PLACEHOLDER": _PLACEHOLDER = value; break;
    case "_LINE_SPLIT": _LINE_SPLIT = value; break;
    case "_FREEFALL_SUFFIXES": _FREEFALL_SUFFIXES = value; break;
    case "_COMMAND_SEPS": _COMMAND_SEPS = value; break;
    case "_Span": _Span = value; break;
    case "SECRET_KINDS": SECRET_KINDS = value; break;
    case "_TYPE_QUOTED": _TYPE_QUOTED = value; break;
    case "_ESCAPES": _ESCAPES = value; break;
    case "ScrubbedStream": ScrubbedStream = value; break;
    default: throw new $.AttributeError(name);
  }
};
