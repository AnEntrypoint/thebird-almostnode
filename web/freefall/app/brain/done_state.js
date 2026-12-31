import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as datetime from "../../py/datetime.js";
import * as re from "../../py/re.js";
import { TYPE_CHECKING } from "../../py/typing.js";
import { parse } from "../../py/urllib.js";
export const __name__ = "freefall.brain.done_state";
export let SENT_BACK, _TIMER_TASK, _NUMBER_WORDS, _UNIT_S, _DURATION, _HALF_HOUR, _TIME_LEFT, TEXT_KEYS, TYPED_ROLES, TYPED_TIME_ONLY, _OPEN_PANE, _HYPHENS, _REMINDER_TASK, _WHEN, _NONE_SCHEDULED, _DAYS, _RELATIVE_DAY, _ON_WEEKDAY, _SHOWN_DAY, _REMINDER_ROW, _ASKED_TIME, _SHOWN_TIME, _REMINDER_WHAT, _WORD, _FILLER, _SAME_WORD, _EVENT_TASK, _LAYERS, EVENT_UNSAVED, QUICK_EVENT_UNSENT, EVENT_LENGTH, EVENT_TITLE_LENGTH, _TITLE_FIELD_IDS, RULES, _THIS_PAGE, _VIDEO_PATH, PAGE_LEFT, _LEAVES_PAGE, EVENT_CLOSED_UNSAVED, EVENT_CLOSED_FEEDBACK, FEEDBACK, PANE_FEEDBACK, REMINDER_FEEDBACK, REMINDER_TITLE_FEEDBACK, EVENT_FEEDBACK, EVENT_TITLE_FEEDBACK, QUICK_EVENT_FEEDBACK, PAGE_FEEDBACK;
SENT_BACK = 2;
_TIMER_TASK = re.compile("\\b(?:timer|countdown|count\\s+down)\\b", re.IGNORECASE);
_NUMBER_WORDS = $.dictOf(["a", 1], ["an", 1], ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10], ["fifteen", 15], ["twenty", 20], ["thirty", 30], ["forty", 40], ["forty-five", 45], ["sixty", 60], ["ninety", 90]);
_UNIT_S = $.dictOf(["h", 3600], ["m", 60], ["s", 1]);
_DURATION = re.compile($.add($.add("(?<![\\w.:])(\\d+(?:\\.\\d+)?|", $m.join("|", $.sorted($.map(re.escape, _NUMBER_WORDS), $.kw({ key: $.len, reverse: true })))), ")(?:\\s*|-)(h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?)\\b"), re.IGNORECASE);
_HALF_HOUR = re.compile("\\bhalf\\s+an?\\s+hour\\b", re.IGNORECASE);
_TIME_LEFT = re.compile("^\\s*(?:(\\d{1,2}):)?(\\d{1,3}):([0-5]\\d)\\s*$");
TEXT_KEYS = $.tup("title", "label", "value");
TYPED_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox");
export function asked_duration(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let total, number, unit, n, $t1;
  if ((!$.t(task) || !$.t(_TIMER_TASK.search(task)))) {
    return null;
  }
  total = ($.t(_HALF_HOUR.search(task)) ? 1800 : 0);
  for ([number, unit] of $.iter(_DURATION.findall(_HALF_HOUR.sub(" ", task)))) {
    n = ($m.isdigit($.getitem(number, 0)) ? $.float(number) : $.getitem(_NUMBER_WORDS, $m.lower(number)));
    total = $.iadd(total, $.round($.mul(n, $.getitem(_UNIT_S, $m.lower($.getitem(unit, 0))))));
  }
  return ($.t($t1 = total) ? $t1 : null);
}
export function times_left(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let out, row, k, text, m, h, mins, secs;
  out = [];
  for (row of $.iter(rows)) {
    for (k of $.iter(TEXT_KEYS)) {
      if (($.eq(k, "value") && $.in_(row.get("role"), TYPED_ROLES))) {
        continue;
      }
      text = row.get(k);
      if ((!$.isinstance(text, $.str) || !$.t((m = _TIME_LEFT.match(text))))) {
        continue;
      }
      [h, mins, secs] = $.unpack((function* ($first) { for (const g of $.iter($first)) { yield ($.t(g) ? $.int(g) : 0); } })($.iter(m.groups())), 3);
      $m.append(out, $.tup($.add($.add($.mul(h, 3600), $.mul(mins, 60)), secs), $m.strip(text)));
    }
  }
  return out;
}
TYPED_TIME_ONLY = "no timer shows a time; a time typed into a field is not a timer";
export function typed_time(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let $t1, $t2;
  return $.any((function* ($first) { for (const row of $.iter($first)) { yield ($.t($t2 = $.in_(row.get("role"), TYPED_ROLES)) ? ($.t($t1 = $.isinstance(row.get("value"), $.str)) ? _TIME_LEFT.match($.getitem(row, "value")) : $t1) : $t2); } })($.iter(rows)));
}
export function _say(seconds) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [seconds] = $.bindKw(arguments, ["seconds"]);
  let n, unit;
  if ($.eq($.mod(seconds, 3600, $.percent), 0)) {
    [n, unit] = $.unpack($.tup($.floordiv(seconds, 3600), "hour"), 2);
  } else if ($.eq($.mod(seconds, 60, $.percent), 0)) {
    [n, unit] = $.unpack($.tup($.floordiv(seconds, 60), "minute"), 2);
  } else {
    [n, unit] = $.unpack($.tup(seconds, "second"), 2);
  }
  return ($.fmt(n) + " " + $.fmt(unit) + $.fmt(($.eq(n, 1) ? "" : "s")));
}
export function timer_mismatch(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let asked, shown, slack, texts;
  asked = asked_duration(task);
  if ((asked == null)) {
    return null;
  }
  shown = times_left(rows);
  if (!$.t(shown)) {
    return ($.t(typed_time(rows)) ? TYPED_TIME_ONLY : null);
  }
  slack = $.max(60, $.floordiv(asked, 2));
  if ($.any((function* ($first) { for (const [s, _] of $.iter($first)) { yield ($.le($.sub(asked, slack), s) && $.le(s, $.add(asked, 1))); } })($.iter(shown)))) {
    return null;
  }
  texts = $m.join(", ", $.dict.fromkeys((function* ($first) { for (const [_, t] of $.iter($first)) { yield t; } })($.iter(shown))));
  return ("the timer reads " + $.fmt(texts) + ", not " + $.fmt(_say(asked)));
}
_OPEN_PANE = re.compile("\\bopen\\s+(?:the\\s+)?(.+?)\\s+(?:settings|preferences|pane|section)\\b", re.IGNORECASE);
_HYPHENS = $.str.maketrans($.dictOf(["‐", "-"], ["‑", "-"], ["‒", "-"], ["–", "-"]));
export function _flat(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $m.join(" ", $m.split($m.casefold($m.translate(text, _HYPHENS))));
}
export function pane_asked(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let m, $t1;
  m = _OPEN_PANE.search(($.t($t1 = task) ? $t1 : ""));
  return ($.t(m) ? $m.strip(m.group(1)) : null);
}
export function search_results_not_pane(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let pane, query, results, want, r, $t1, $t2, $t3;
  pane = pane_asked(task);
  if (!$.t(pane)) {
    return null;
  }
  query = $.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t2 = $.eq(r.get("role"), "AXSearchField")) ? $m.strip($.str(($.t($t1 = r.get("value")) ? $t1 : ""))) : $t2); } })($.iter(rows)));
  results = $.any((function* ($first) { for (const r of $.iter($first)) { yield $.in_("extension&", $.str(($.t($t3 = r.get("id")) ? $t3 : ""))); } })($.iter(rows)));
  if (!($.t(query) && $.t(results))) {
    return null;
  }
  want = _flat(pane);
  for (r of $.iter(rows)) {
    if (($.eq(r.get("role"), "AXStaticText") && !$.t(r.get("id")))) {
      if ($.any((function* ($first) { for (const k of $.iter($first)) { yield ($.isinstance(r.get(k), $.str) && $.eq(_flat($.getitem(r, k)), want)); } })($.iter(TEXT_KEYS)))) {
        return null;
      }
    }
  }
  return ("the window lists search results, and no " + $.fmt(pane) + " pane is open");
}
_REMINDER_TASK = re.compile("\\bremind(?:er)?\\b", re.IGNORECASE);
_WHEN = re.compile("\\b(?:today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon|midnight|next\\s+week|morning|evening|afternoon|at\\s+\\d{1,2}(?::\\d\\d)?|\\d{1,2}(?::\\d\\d)?\\s*[ap]\\.?m\\b)", re.IGNORECASE);
_NONE_SCHEDULED = re.compile("^\\s*Scheduled,\\s*0\\s+reminders?\\s*$", re.IGNORECASE);
export function reminder_undated(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let r, $t1, $t2, $t3;
  if ((!$.t(_REMINDER_TASK.search(($.t($t1 = task) ? $t1 : ""))) || !$.t(_WHEN.search(($.t($t2 = task) ? $t2 : ""))))) {
    return null;
  }
  for (r of $.iter(rows)) {
    if ($.any((function* ($first) { for (const k of $.iter($first)) { yield ($.t($t3 = $.isinstance(r.get(k), $.str)) ? _NONE_SCHEDULED.match($.getitem(r, k)) : $t3); } })($.iter(TEXT_KEYS)))) {
      return "no reminder has a date or time: Reminders shows Scheduled, 0 reminders";
    }
  }
  return null;
}
_DAYS = $.tup("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday");
_RELATIVE_DAY = re.compile("\\b(today|tonight|tomorrow)\\b(?!['’]s\\b)", re.IGNORECASE);
_ON_WEEKDAY = re.compile($.add($.add("\\b(?:on|next|this)\\s+(", $m.join("|", _DAYS)), ")\\b(?!['’]s\\b)"), re.IGNORECASE);
export function asked_day(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let found, $t1, $t2;
  found = (() => { const $r = $.setOf(); for (const m of $.iter(_RELATIVE_DAY.finditer(($.t($t1 = task) ? $t1 : "")))) { $r.add($m.casefold(m.group(1))); } return $r; })();
  found = $.ior(found, (() => { const $r = $.setOf(); for (const m of $.iter(_ON_WEEKDAY.finditer(($.t($t2 = task) ? $t2 : "")))) { $r.add($m.casefold(m.group(1))); } return $r; })());
  if (($.in_("tonight", found) && $.in_("today", found))) {
    found.discard("tonight");
  }
  return ($.eq($.len(found), 1) ? $m.pop(found) : null);
}
_SHOWN_DAY = re.compile($.add($.add("^\\s*(today|tomorrow|yesterday|", $m.join("|", _DAYS)), ")\\b"), re.IGNORECASE);
_REMINDER_ROW = re.compile("^\\s*(?:Incomplete|Completed),", re.IGNORECASE);
export function _day_of(word, today) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word, today] = $.bindKw(arguments, ["word", "today"]);
  word = $m.casefold(word);
  if ($.in_(word, $.tup("today", "tonight"))) {
    return today.weekday();
  }
  if ($.eq(word, "tomorrow")) {
    return $.add(today, datetime.timedelta($.kw({ days: 1 }))).weekday();
  }
  if ($.eq(word, "yesterday")) {
    return $.sub(today, datetime.timedelta($.kw({ days: 1 }))).weekday();
  }
  return ($.in_(word, _DAYS) ? $m.index(_DAYS, word) : null);
}
export function shown_days(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let out, r, texts, text, m, $t1, $t2, $t3;
  out = [];
  for (r of $.iter(rows)) {
    if ($.t(r.get("dialog"))) {
      continue;
    }
    if (($.eq(r.get("role"), "AXTextField") && $.eq($.str(($.t($t1 = r.get("placeholder")) ? $t1 : "")), "Add Date"))) {
      texts = [r.get("value")];
    } else {
      if (($.eq(r.get("role"), "AXCell") && $.t(_REMINDER_ROW.match($.str(($.t($t3 = r.get("label")) ? $t3 : "")))))) {
        texts = $.slice($m.split($.str($.getitem(r, "label")), ","), 1);
      } else {
        continue;
      }
    }
    for (text of $.iter(texts)) {
      if (($.isinstance(text, $.str) && $.t((m = _SHOWN_DAY.match(text))))) {
        $m.append(out, m.group(1));
      }
    }
  }
  return out;
}
export function reminder_wrong_day(task, rows, today) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows, today] = $.bindKw(arguments, ["task", "rows", "today"]);
  if (today === undefined) today = null;
  let asked, shown, $t1, $t2;
  if ((!$.t(_REMINDER_TASK.search(($.t($t1 = task) ? $t1 : ""))) || !$.t((asked = asked_day(task))))) {
    return null;
  }
  today = ($.t($t2 = today) ? $t2 : datetime.date.today());
  shown = shown_days(rows);
  if ((!$.t(shown) || $.any((function* ($first) { for (const s of $.iter($first)) { yield $.eq(_day_of(s, today), _day_of(asked, today)); } })($.iter(shown))))) {
    return null;
  }
  return ("the reminder shows another day than " + $.fmt(asked));
}
_ASKED_TIME = re.compile("\\b(\\d{1,2})(?::(\\d\\d))?\\s*([ap])\\.?\\s*m\\b\\.?|\\bat\\s+(\\d{1,2}):(\\d\\d)\\b|\\b(noon|midnight)\\b", re.IGNORECASE);
_SHOWN_TIME = re.compile("\\b(\\d{1,2}):(\\d\\d)(?:\\s*([AP])\\.?M\\b)?", re.IGNORECASE);
export function _hm(h, m, ap) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [h, m, ap] = $.bindKw(arguments, ["h", "m", "ap"]);
  if ($.t(ap)) {
    if (!($.le(1, h) && $.le(h, 12))) {
      return null;
    }
    h = $.add($.mod(h, 12, $.percent), ($.eq($m.lower(ap), "p") ? 12 : 0));
  }
  return ((($.le(0, h) && $.lt(h, 24)) && ($.le(0, m) && $.lt(m, 60))) ? $.tup(h, m) : null);
}
export function asked_time(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let found, m, $t1, $t2;
  found = $.setOf_();
  for (m of $.iter(_ASKED_TIME.finditer(($.t($t1 = task) ? $t1 : "")))) {
    if ($.t(m.group(6))) {
      found.add(($.eq($m.casefold(m.group(6)), "noon") ? $.tup(12, 0) : $.tup(0, 0)));
    } else if ($.t(m.group(4))) {
      found.add(_hm($.int(m.group(4)), $.int(m.group(5)), null));
    } else {
      found.add(_hm($.int(m.group(1)), $.int(($.t($t2 = m.group(2)) ? $t2 : 0)), m.group(3)));
    }
  }
  found.discard(null);
  return ($.eq($.len(found), 1) ? $m.pop(found) : null);
}
export function shown_times(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let out, r, texts, text, m, hm, $t1, $t2, $t3;
  out = [];
  for (r of $.iter(rows)) {
    if ($.t(r.get("dialog"))) {
      continue;
    }
    if (($.eq(r.get("role"), "AXTextField") && $.eq($.str(($.t($t1 = r.get("placeholder")) ? $t1 : "")), "Add Time"))) {
      texts = [r.get("value")];
    } else {
      if (($.eq(r.get("role"), "AXCell") && $.t(_REMINDER_ROW.match($.str(($.t($t3 = r.get("label")) ? $t3 : "")))))) {
        texts = $.slice($m.split($.str($.getitem(r, "label")), ","), 2);
      } else {
        continue;
      }
    }
    for (text of $.iter(texts)) {
      for (m of $.iter(_SHOWN_TIME.finditer(($.isinstance(text, $.str) ? text : "")))) {
        if (((hm = _hm($.int(m.group(1)), $.int(m.group(2)), m.group(3))) != null)) {
          $m.append(out, hm);
        }
      }
    }
  }
  return out;
}
export function reminder_wrong_time(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let asked, shown, h, m, $t1, $t2;
  if ((!$.t(_REMINDER_TASK.search(($.t($t1 = task) ? $t1 : ""))) || !$.t((asked = asked_time(task))))) {
    return null;
  }
  shown = shown_times(rows);
  if ((!$.t(shown) || $.in_(asked, shown))) {
    return null;
  }
  [h, m] = $.unpack(asked, 2);
  return ("the reminder shows another time than " + $.fmt(($.t($t2 = $.mod(h, 12, $.percent)) ? $t2 : 12)) + ":" + $.fmt(m, "02d") + " " + $.fmt(($.ge(h, 12) ? "PM" : "AM")));
}
_REMINDER_WHAT = re.compile("\\bremind\\s+(?:me\\s+)?(?:to|about|that)\\s+(.+?)(?=\\s+(?:today|tonight|tomorrow|on|next|this|at|by|in|every|each|from)\\b|\\s*[.,;!?]|\\s*$)", re.IGNORECASE);
_WORD = re.compile("[^\\W_]+", re.UNICODE);
_FILLER = $.frozenset($.or_($.setOf("the", "a", "an", "my", "our", "your", "and", "or", "to", "about", "for", "with", "re", "of"), $.setOf("at", "on", "in", "by", "from", "me", "remind")));
_SAME_WORD = $.dictOf(["mom", "mum"]);
export function _fold(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  let w;
  w = _SAME_WORD.get($m.casefold(word), $m.casefold(word));
  return (($.gt($.len(w), 3) && $m.endswith(w, "s") && !$m.endswith(w, "ss")) ? $.slice(w, null, -1) : w);
}
export function _content(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return (() => { const $r = []; for (const w of $.iter(_WORD.findall(text))) { if (!!$.in_($m.casefold(w), _FILLER)) continue; $r.push(_fold(w)); } return $r; })();
}
export function reminder_words(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let m, $t1;
  m = _REMINDER_WHAT.search(($.t($t1 = task) ? $t1 : ""));
  return ($.t(m) ? _content(m.group(1)) : []);
}
export function _titled(words, title) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words, title] = $.bindKw(arguments, ["words", "title"]);
  let have;
  have = $.setOf_(_content(title));
  return $.ge($.sum((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, have); } })($.iter(words))), $.neg($.floordiv($.mul(-2, $.len(words)), 3)));
}
export function reminder_untitled(task, rows, today) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows, today] = $.bindKw(arguments, ["task", "rows", "today"]);
  if (today === undefined) today = null;
  let asked, words, want, on_day, r, label, parts, m, $t1, $t2, $t3, $t4;
  if ((!$.t(_REMINDER_TASK.search(($.t($t1 = task) ? $t1 : ""))) || !$.t((asked = asked_day(task))) || !$.t((words = reminder_words(task))))) {
    return null;
  }
  today = ($.t($t2 = today) ? $t2 : datetime.date.today());
  want = _day_of(asked, today);
  on_day = [];
  for (r of $.iter(rows)) {
    label = $.str(($.t($t3 = r.get("label")) ? $t3 : ""));
    if (($.t(r.get("dialog")) || !$.eq(r.get("role"), "AXCell") || !$.t(_REMINDER_ROW.match(label)))) {
      continue;
    }
    parts = (() => { const $r = []; for (const p of $.iter($.slice($m.split(label, ","), 1))) { $r.push($m.strip(p)); } return $r; })();
    if ($.any((function* ($first) { for (const p of $.iter($first)) { yield ($.t($t4 = (m = _SHOWN_DAY.match(p))) ? $.eq(_day_of(m.group(1), today), want) : $t4); } })($.iter($.slice(parts, 1))))) {
      $m.append(on_day, ($.t(parts) ? $.getitem(parts, 0) : ""));
    }
  }
  if ((!$.t(on_day) || $.any((function* ($first) { for (const title of $.iter($first)) { yield _titled(words, title); } })($.iter(on_day))))) {
    return null;
  }
  return ("no reminder for " + $.fmt(asked) + " has \"" + $.fmt($m.join(" ", words)) + "\" in its title");
}
_EVENT_TASK = re.compile("\\b(?:calendar|event|appointment|meeting)s?\\b", re.IGNORECASE);
_LAYERS = $.tup("popover", "sheet", "dialog");
EVENT_UNSAVED = "the new item is not saved yet: its popover is still open";
QUICK_EVENT_UNSENT = "the new event is not created yet: its text is still in the Quick Event field";
EVENT_LENGTH = re.compile("\\s*\\bfor\\s+(?:about\\s+)?(?:\\d+(?:[.,]\\d+)?|an?|one|two|three|half\\s+an?)\\s*-?\\s*(?:minutes?|mins?|hours?|hrs?|h)\\b(?:\\s*(?:and\\s+)?\\d+\\s*(?:minutes?|mins?|m)\\b)?", re.IGNORECASE);
EVENT_TITLE_LENGTH = "the event's title still holds the length \"{length}\"";
_TITLE_FIELD_IDS = $.frozenset($.setOf("title-field"));
export function event_title_length(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let m, want, r, texts, $t1, $t2, $t3;
  if (!($.t(_EVENT_TASK.search(($.t($t1 = task) ? $t1 : ""))) || $.t(_WHEN.search(($.t($t2 = task) ? $t2 : ""))))) {
    return null;
  }
  m = EVENT_LENGTH.search(($.t($t3 = task) ? $t3 : ""));
  if ((m == null)) {
    return null;
  }
  want = _flat(m.group());
  for (r of $.iter(rows)) {
    if ($.eq(r.get("id"), "QuickEventCell")) {
      continue;
    }
    if (($.in_(r.get("id"), _TITLE_FIELD_IDS) || ($.eq(r.get("role"), "AXTextField") && $.eq(r.get("placeholder"), "New Event")))) {
      texts = [r.get("value")];
    } else if ($.eq(r.get("role"), "AXStaticText")) {
      texts = (() => { const $r = []; for (const k of $.iter(TEXT_KEYS)) { $r.push(r.get(k)); } return $r; })();
    } else {
      continue;
    }
    if ($.any((function* ($first) { for (const t of $.iter($first)) { yield ($.isinstance(t, $.str) && $.in_(want, _flat(t))); } })($.iter(texts)))) {
      return $m.format(EVENT_TITLE_LENGTH, $.kw({ length: $m.strip(m.group()) }));
    }
  }
  return null;
}
export function event_unsaved(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let opened, switch$, quick, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
  if (!($.t(_EVENT_TASK.search(($.t($t1 = task) ? $t1 : ""))) || $.t(_WHEN.search(($.t($t2 = task) ? $t2 : ""))))) {
    return null;
  }
  opened = (() => { const $r = []; for (const r of $.iter(rows)) { if (!($.in_(r.get("layer"), _LAYERS) || $.t(r.get("dialog")))) continue; $r.push(r); } return $r; })();
  switch$ = (() => { const $r = $.setOf(); for (const r of $.iter(rows)) { if (!$.eq(r.get("role"), "AXRadioButton")) continue; $r.add($m.casefold($m.strip($.str(($.t($t4 = r.get("label")) ? $t4 : ($.t($t3 = r.get("title")) ? $t3 : "")))))); } return $r; })();
  quick = $.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t6 = ($.eq(r.get("id"), "QuickEventCell") || $.eq($m.strip($.str(($.t($t7 = r.get("label")) ? $t7 : ""))), "New Quick Event"))) ? $m.strip($.str(($.t($t5 = r.get("value")) ? $t5 : ""))) : $t6); } })($.iter(opened)));
  if ($.t(quick)) {
    return QUICK_EVENT_UNSENT;
  }
  if ($.le($.setOf("event", "reminder"), switch$)) {
    return EVENT_UNSAVED;
  }
  return ($.t(expanded_new_event(rows)) ? EVENT_UNSAVED : null);
}
export function expanded_new_event(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let opened, ids, title, $t1, $t2;
  opened = (() => { const $r = []; for (const r of $.iter(rows)) { if (!($.in_(r.get("layer"), _LAYERS) || $.t(r.get("dialog")))) continue; $r.push(r); } return $r; })();
  ids = (() => { const $r = $.setOf(); for (const r of $.iter(opened)) { $r.add($.str(($.t($t1 = r.get("id")) ? $t1 : ""))); } return $r; })();
  title = $.any((function* ($first) { for (const r of $.iter($first)) { yield ($.eq(r.get("id"), "title-field") || ($.eq(r.get("role"), "AXTextField") && $.eq(r.get("placeholder"), "New Event"))); } })($.iter(opened)));
  return ($.t($t2 = title) ? $.in_("allday-checkbox", ids) : $t2);
}
RULES = $.tup(timer_mismatch, search_results_not_pane, reminder_undated, reminder_wrong_day, reminder_wrong_time, reminder_untitled, event_title_length, event_unsaved);
_THIS_PAGE = re.compile("\\bthis\\s+(video|page|tab|site|website)\\b", re.IGNORECASE);
_VIDEO_PATH = re.compile("^/(?:shorts|embed|live)/([\\w-]{6,})");
PAGE_LEFT = "the browser left the page the task started on";
_LEAVES_PAGE = re.compile("\\b(?:link|links|open|opens|go\\s+to|visit|follow|navigate|channel|next|another|other)\\b", re.IGNORECASE);
export function this_page(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let m, $t1, $t2;
  m = _THIS_PAGE.search(($.t($t1 = task) ? $t1 : ""));
  if ((!$.t(m) || $.t(_LEAVES_PAGE.search(($.t($t2 = task) ? $t2 : ""))))) {
    return null;
  }
  return $m.replace($m.casefold(m.group(1)), "website", "site");
}
export function page_url(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let v, _address_value;
  _address_value = $.module("freefall.brain.table_proof")._address_value;
  return $.next((function* ($first) { for (const el of $.iter($first)) { if (!$.t((v = _address_value(el)))) continue; yield v; } })($.iter(rows)), null);
}
export function page_identity(url, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url, kind] = $.bindKw(arguments, ["url", "kind"]);
  let parts, host, query, m, $t1, $t2, $t3;
  if ((!$.t(url) || $.in_(" ", $m.strip(url)))) {
    return null;
  }
  try {
    parts = parse.urlsplit(($.in_("://", url) ? $m.strip(url) : $.add("https://", $m.strip(url))));
    host = $m.casefold(($.t($t1 = parts.hostname) ? $t1 : ""));
    query = parse.parse_qs(parts.query);
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ValueError)) {
      return null;
    } else {
      throw $e2;
    }
  }
  host = $m.removeprefix($m.removeprefix(host, "www."), "m.");
  if (!$.in_(".", host)) {
    return null;
  }
  if (!$.eq(kind, "video")) {
    return host;
  }
  if ($.in_(host, $.tup("youtube.com", "music.youtube.com", "youtu.be"))) {
    if (($.eq(host, "youtu.be") && $.ge($.len($m.strip(parts.path, "/")), 6))) {
      return $.add("video:", $m.strip(parts.path, "/"));
    }
    if (($.eq($m.rstrip(parts.path, "/"), "/watch") && $.t(query.get("v")))) {
      return $.add("video:", $.getitem($.getitem(query, "v"), 0));
    }
    if ($.t((m = _VIDEO_PATH.match(parts.path)))) {
      return $.add("video:", m.group(1));
    }
  }
  return $.add(host, ($.t($t3 = $m.rstrip(parts.path, "/")) ? $t3 : "/"));
}
export function page_left(task, start_url, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, start_url, rows] = $.bindKw(arguments, ["task", "start_url", "rows"]);
  let kind, start, now;
  kind = this_page(task);
  if ((kind == null)) {
    return null;
  }
  start = page_identity(start_url, kind);
  now = page_identity(page_url(rows), kind);
  if (((start == null) || (now == null) || $.eq(start, now))) {
    return null;
  }
  return ($.fmt(PAGE_LEFT) + " (" + $.fmt(start_url) + ")");
}
export function judged(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
  task = ($.t($t1 = task) ? $t1 : "");
  return $.bool(($.t($t8 = asked_duration(task)) ? $t8 : ($.t($t7 = this_page(task)) ? $t7 : ($.t($t6 = pane_asked(task)) ? $t6 : ($.t($t3 = ($.t($t5 = _REMINDER_TASK.search(task)) ? ($.t($t4 = _WHEN.search(task)) ? $t4 : asked_day(task)) : $t5)) ? $t3 : ($.t($t2 = _EVENT_TASK.search(task)) ? $t2 : _WHEN.search(task)))))));
}
export function against_task(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let why;
  return $.next((function* ($first) { for (const rule of $.iter($first)) { if (!$.t((why = rule(task, rows)))) continue; yield why; } })($.iter(RULES)), null);
}
export function rows_after_input(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let els, frame, table, seq0;
  [els, frame] = $.unpack($.tup(brain.elements, brain.ring.newest()), 2);
  if (((els == null) || (frame == null))) {
    return null;
  }
  table = els.for_frame(frame.width, frame.height);
  if (((table == null) || !$.isinstance($.getattr(table, "elements", null), $.dict))) {
    return null;
  }
  seq0 = brain._seq_at_mutation;
  if (((seq0 != null) && $.le(table.frame_seq, seq0))) {
    return null;
  }
  return $.list(table.elements.values());
}
export function new_event_popover(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let switch$, $t1, $t2, $t3;
  switch$ = (() => { const $r = $.setOf(); for (const r of $.iter(rows)) { if (!$.eq(r.get("role"), "AXRadioButton")) continue; $r.add($m.casefold($m.strip($.str(($.t($t2 = r.get("label")) ? $t2 : ($.t($t1 = r.get("title")) ? $t1 : "")))))); } return $r; })();
  return ($.t($t3 = $.le($.setOf("event", "reminder"), switch$)) ? $t3 : expanded_new_event(rows));
}
EVENT_CLOSED_UNSAVED = "the new event's popover was closed by a key before the event was saved, so it may be gone";
EVENT_CLOSED_FEEDBACK = "You wrote done, but {why}. Look for the event in the calendar view; if it is not there, add it again, and save it by clicking an empty part of the calendar. Then check it before you write done.";
export function unconfirmed(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let rows, task, why, $t1, $t2, $t3;
  if (($.t(brain.cfg.dry_run) || !$.t(judged(($.t($t1 = brain.task) ? $t1 : ""))))) {
    return null;
  }
  if ($.t($.getattr(brain, "_event_closed_by_key", false))) {
    brain._log("done_state", $.kw({ ok: false, why: EVENT_CLOSED_UNSAVED }));
    return EVENT_CLOSED_UNSAVED;
  }
  rows = rows_after_input(brain);
  if ((rows == null)) {
    brain._log("done_state", $.kw({ ok: null, why: "no table read after the last input" }));
    return null;
  }
  task = ($.t($t2 = brain.task) ? $t2 : "");
  why = ($.t($t3 = against_task(task, rows)) ? $t3 : page_left(task, $.getattr(brain, "_start_url", null), rows));
  brain._log("done_state", $.kw({ ok: (why == null), ...$.obj(($.t(why) ? $.dictOf(["why", why]) : $.dictOf())) }));
  brain._refused_why = why;
  return why;
}
FEEDBACK = "You wrote done, but the app does not show it: {why}. Set the duration in the timer's own hours, minutes and seconds controls (not its name or label field), start it, and check the time it shows before you write done.";
PANE_FEEDBACK = "You wrote done, but the app does not show it: {why}. Click the pane itself (its row in the sidebar, or its search result) and check its heading before you write done.";
REMINDER_FEEDBACK = "You wrote done, but the app does not show it: {why}. Set the day and time in the reminder's own date and time fields (its details), not in its title, and check them before you write done.";
REMINDER_TITLE_FEEDBACK = "You wrote done, but the app does not show it: {why}. Check the reminder's title and fix it in its own field if it is not the task's, then check it before you write done.";
EVENT_FEEDBACK = "You wrote done, but the new item is not saved yet: its popover is still open. Click an empty part of the calendar, away from the popover and any event, to save it (Return in its title does not always close it), then check it in the calendar view before you write done.";
EVENT_TITLE_FEEDBACK = "You wrote done, but the app does not show it: {why}; Calendar's Quick Event kept those words in the title. Put only the title in the event's title field (open the event if it is closed, select all in the title field, type the title), then click an empty part of the calendar to save it, and say in done the times the event shows. Check the event in the calendar view before you write done.";
QUICK_EVENT_FEEDBACK = "You wrote done, but the new event is not created yet: its text is still in the Quick Event field. Press Return in that field to create it, then check it in the calendar view before you write done.";
PAGE_FEEDBACK = "You wrote done, but the browser is no longer on the page the task is about: it started on {start}. Go back to that page and check the task there; if it is already done, write done.";
export function feedback(why) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why] = $.bindKw(arguments, ["why"]);
  if ($m.startswith(why, "the window lists search results")) {
    return $m.format(PANE_FEEDBACK, $.kw({ why }));
  }
  if ($m.startswith(why, $.tup("no reminder has a date", "the reminder shows another day", "the reminder shows another time"))) {
    return $m.format(REMINDER_FEEDBACK, $.kw({ why }));
  }
  if (($m.startswith(why, "no reminder for ") && $m.endswith(why, " in its title"))) {
    return $m.format(REMINDER_TITLE_FEEDBACK, $.kw({ why }));
  }
  if ($.eq(why, EVENT_UNSAVED)) {
    return EVENT_FEEDBACK;
  }
  if ($.eq(why, QUICK_EVENT_UNSENT)) {
    return QUICK_EVENT_FEEDBACK;
  }
  if ($m.startswith(why, PAGE_LEFT)) {
    return $m.format(PAGE_FEEDBACK, $.kw({ start: $m.strip($.slice(why, $.len(PAGE_LEFT)), " ()") }));
  }
  if ($.eq(why, EVENT_CLOSED_UNSAVED)) {
    return $m.format(EVENT_CLOSED_FEEDBACK, $.kw({ why }));
  }
  if ($m.startswith(why, "the event's title still holds")) {
    return $m.format(EVENT_TITLE_FEEDBACK, $.kw({ why }));
  }
  return $m.format(FEEDBACK, $.kw({ why }));
}
export const $set = (name, value) => {
  switch (name) {
    case "asked_duration": asked_duration = value; break;
    case "times_left": times_left = value; break;
    case "typed_time": typed_time = value; break;
    case "_say": _say = value; break;
    case "timer_mismatch": timer_mismatch = value; break;
    case "_flat": _flat = value; break;
    case "pane_asked": pane_asked = value; break;
    case "search_results_not_pane": search_results_not_pane = value; break;
    case "reminder_undated": reminder_undated = value; break;
    case "asked_day": asked_day = value; break;
    case "_day_of": _day_of = value; break;
    case "shown_days": shown_days = value; break;
    case "reminder_wrong_day": reminder_wrong_day = value; break;
    case "_hm": _hm = value; break;
    case "asked_time": asked_time = value; break;
    case "shown_times": shown_times = value; break;
    case "reminder_wrong_time": reminder_wrong_time = value; break;
    case "_fold": _fold = value; break;
    case "_content": _content = value; break;
    case "reminder_words": reminder_words = value; break;
    case "_titled": _titled = value; break;
    case "reminder_untitled": reminder_untitled = value; break;
    case "event_title_length": event_title_length = value; break;
    case "event_unsaved": event_unsaved = value; break;
    case "expanded_new_event": expanded_new_event = value; break;
    case "this_page": this_page = value; break;
    case "page_url": page_url = value; break;
    case "page_identity": page_identity = value; break;
    case "page_left": page_left = value; break;
    case "judged": judged = value; break;
    case "against_task": against_task = value; break;
    case "rows_after_input": rows_after_input = value; break;
    case "new_event_popover": new_event_popover = value; break;
    case "unconfirmed": unconfirmed = value; break;
    case "feedback": feedback = value; break;
    case "SENT_BACK": SENT_BACK = value; break;
    case "_TIMER_TASK": _TIMER_TASK = value; break;
    case "_NUMBER_WORDS": _NUMBER_WORDS = value; break;
    case "_UNIT_S": _UNIT_S = value; break;
    case "_DURATION": _DURATION = value; break;
    case "_HALF_HOUR": _HALF_HOUR = value; break;
    case "_TIME_LEFT": _TIME_LEFT = value; break;
    case "TEXT_KEYS": TEXT_KEYS = value; break;
    case "TYPED_ROLES": TYPED_ROLES = value; break;
    case "TYPED_TIME_ONLY": TYPED_TIME_ONLY = value; break;
    case "_OPEN_PANE": _OPEN_PANE = value; break;
    case "_HYPHENS": _HYPHENS = value; break;
    case "_REMINDER_TASK": _REMINDER_TASK = value; break;
    case "_WHEN": _WHEN = value; break;
    case "_NONE_SCHEDULED": _NONE_SCHEDULED = value; break;
    case "_DAYS": _DAYS = value; break;
    case "_RELATIVE_DAY": _RELATIVE_DAY = value; break;
    case "_ON_WEEKDAY": _ON_WEEKDAY = value; break;
    case "_SHOWN_DAY": _SHOWN_DAY = value; break;
    case "_REMINDER_ROW": _REMINDER_ROW = value; break;
    case "_ASKED_TIME": _ASKED_TIME = value; break;
    case "_SHOWN_TIME": _SHOWN_TIME = value; break;
    case "_REMINDER_WHAT": _REMINDER_WHAT = value; break;
    case "_WORD": _WORD = value; break;
    case "_FILLER": _FILLER = value; break;
    case "_SAME_WORD": _SAME_WORD = value; break;
    case "_EVENT_TASK": _EVENT_TASK = value; break;
    case "_LAYERS": _LAYERS = value; break;
    case "EVENT_UNSAVED": EVENT_UNSAVED = value; break;
    case "QUICK_EVENT_UNSENT": QUICK_EVENT_UNSENT = value; break;
    case "EVENT_LENGTH": EVENT_LENGTH = value; break;
    case "EVENT_TITLE_LENGTH": EVENT_TITLE_LENGTH = value; break;
    case "_TITLE_FIELD_IDS": _TITLE_FIELD_IDS = value; break;
    case "RULES": RULES = value; break;
    case "_THIS_PAGE": _THIS_PAGE = value; break;
    case "_VIDEO_PATH": _VIDEO_PATH = value; break;
    case "PAGE_LEFT": PAGE_LEFT = value; break;
    case "_LEAVES_PAGE": _LEAVES_PAGE = value; break;
    case "EVENT_CLOSED_UNSAVED": EVENT_CLOSED_UNSAVED = value; break;
    case "EVENT_CLOSED_FEEDBACK": EVENT_CLOSED_FEEDBACK = value; break;
    case "FEEDBACK": FEEDBACK = value; break;
    case "PANE_FEEDBACK": PANE_FEEDBACK = value; break;
    case "REMINDER_FEEDBACK": REMINDER_FEEDBACK = value; break;
    case "REMINDER_TITLE_FEEDBACK": REMINDER_TITLE_FEEDBACK = value; break;
    case "EVENT_FEEDBACK": EVENT_FEEDBACK = value; break;
    case "EVENT_TITLE_FEEDBACK": EVENT_TITLE_FEEDBACK = value; break;
    case "QUICK_EVENT_FEEDBACK": QUICK_EVENT_FEEDBACK = value; break;
    case "PAGE_FEEDBACK": PAGE_FEEDBACK = value; break;
    default: throw new $.AttributeError(name);
  }
};
