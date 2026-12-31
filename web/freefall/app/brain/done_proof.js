import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import * as table_proof from "./table_proof.js";
import { Counter } from "../../py/collections.js";
import { SHOW_VERBS, element_names } from "../commands.js";
import { Question } from "../decide/base.js";
import { AD_MARK } from "../named_press.js";
import { has_line_break } from "../safety/gate.js";
export const __name__ = "freefall.brain.done_proof";
export let SECOND_FRAME_S, WRITTEN_DONE_FRAME_S, NOT_SENT_CLAIM, COMPOSE_OPENERS, STALE_TABLE_S, FRESH_FRAME_S, PART_PREFIX, TOGGLE_ROLES, FIELD_ROLES, LINK_ROLES, RETURN_KEYS, POINTER_VERBS, _ALNUM, _GLUE_WORDS, KEY_NAMES, POSITIONS, SWITCH_WORDS, SWITCH_VERBS, IN_APP_WORDS, SWITCH_PHRASES, _NUMBER_WORDS, _NUMBER, _TASK_NUMBER, _TASK_QUANTITY, _SHOWN_COUNT, _GOAL_ON, _GOAL_OFF, _ON_VALUES, _OFF_VALUES, _WORD, _NAME_STOP, _AD_NEAR, AD_PLAYING, NOT_STARTED, PLAY_STATE_REASONS, _PRESS_PLAYER_TASK, _SEND_TASK, _DRAFT_NOUN, _SAVE_TASK, _SAVE_NAMES, _COMMIT_NAMES, SEND_KEYS, _GOTO_TASK, _ADDRESS_CHORDS, _NAME_TASK, _NAME_FIELD_ROLES, _WORD_TYPED, _EITHER_OR, STATE_WORDS, CHOICE_ROLES, _ANSWER_WORD, _COPY_INTO, _SPACES, COMPARED_CHARS, _NEW_DOCUMENT_TASK, _ZOOM_BUTTON, _WINDOW_STEP, TEXT_IN_OLDER_DOCUMENT, _SECTION_TASK, FIND_KEYS, _FIND_STEP_KEYS, FIND_INERT_VERBS, FIND_BAR_SECTION, _MENU_OPENERS, MENU_OPEN, _NEW_NOTE_NAMED, NOTE_TITLE_WRONG, _PAUSE_TASK, _RESUME_TASK, PAUSE_KEYS, _PAUSE_NAMES, NOT_PAUSED, _HEADLINE_TASK, _OPENS_STORY, _QUOTED, _ADDRESS_VALUE, _TITLE_SUFFIX, HEADLINE_IS_PAGE_NAME, _TOGGLE_TASK, _BACK_TASK, _PAGE_ROLES, _NAV_TASK, _SEARCH_ENGINE_TASK, _RESULTS_PAGE, _NUM, _SUM, _PRODUCT, _CALC_TASK, _DISPLAY_ROLES;
SECOND_FRAME_S = 1.0;
WRITTEN_DONE_FRAME_S = 1.5;
NOT_SENT_CLAIM = re.compile("\\b(?:not|never|wasn'?t|isn'?t|didn'?t|did\\s+not|failed\\s+to)\\s+(?:been\\s+|g[eo]t\\s+|go\\s+)?sen[dt]\\b|\\b(?:didn'?t|did\\s+not|couldn'?t|could\\s+not|can'?t|cannot)\\s+(?:confirm|see|find|verify)\\s+(?:a\\s+|any\\s+|the\\s+|that\\s+)?(?:send|sent)\\b|\\b(?:had|has|have|with)\\s+no\\s+effect\\b|\\bdid\\s+nothing\\b|\\bnothing\\s+happened\\b", re.I);
COMPOSE_OPENERS = $.tup("reply", "reply all", "forward");
export function sent_evidence(lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, rows_after] = $.bindKw(arguments, ["lines", "rows_after"]);
  let last, el, at, undo, $t1;
  last = $.next((function* ($first) { for (const r of $.iter($first)) { if (!$.t(r.ok)) continue; yield r; } })($.iter($.reversed(lines))), null);
  el = $.getattr(last, "element", null);
  if (((last == null) || !$.t(last.asked) || !$.eq(last.verb, "el_press") || !$.isinstance(el, $.dict))) {
    return null;
  }
  if ((!$.eq($m.casefold($m.strip(_name(el))), "send") || !$.isinstance(el.get("x"), $.or_($.int, $.float)))) {
    return null;
  }
  at = function at(r) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
    let x, y;
    [x, y] = $.unpack($.tup(r.get("x"), r.get("y")), 2);
    return ($.isinstance(x, $.or_($.int, $.float)) && $.isinstance(y, $.or_($.int, $.float)) && $.le($.abs($.sub(x, $.getitem(el, "x"))), 4) && $.le($.abs($.sub(y, el.get("y", 0))), 4));
  };
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t1 = $.eq($m.casefold($m.strip(_name(r))), "send")) ? at(r) : $t1); } })($.iter(rows_after)))) {
    return null;
  }
  undo = $.any((function* ($first) { for (const r of $.iter($first)) { yield $.eq($m.casefold($m.strip(_name(r))), "undo send"); } })($.iter(rows_after)));
  return $.add("Send was pressed and its compose window is gone from the screen", ($.t(undo) ? ", and Undo Send shows" : ""));
}
STALE_TABLE_S = 2.0;
FRESH_FRAME_S = 1.0;
PART_PREFIX = "step_done_part_";
TOGGLE_ROLES = $.frozenset($.setOf("AXCheckBox", "AXSwitch", "AXToggle", "checkbox", "switch", "toggle"));
FIELD_ROLES = $.frozenset($.setOf("AXTextField", "AXSearchField", "AXComboBox", "field", "combobox", "searchfield"));
LINK_ROLES = $.frozenset($.setOf("AXLink", "link"));
RETURN_KEYS = $.frozenset($.setOf("return", "enter"));
POINTER_VERBS = $.frozenset($.setOf("click", "double", "drag", "scroll", "hold"));
_ALNUM = re.compile("\\w", re.UNICODE);
_GLUE_WORDS = $.tup("and", "then");
export function _strip_glue(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let end, w, start, $t1;
  end = $.len(text);
  while ($.t(end)) {
    if (($m.isspace($.getitem(text, $.sub(end, 1))) || $.in_($.getitem(text, $.sub(end, 1)), ",;."))) {
      end -= 1;
      continue;
    }
    $t1 = false;
    for (w of $.iter(_GLUE_WORDS)) {
      start = $.sub(end, $.len(w));
      if (($.ge(start, 0) && $.eq($m.lower($.slice(text, start, end)), w) && ($.eq(start, 0) || !$m.isalnum($.getitem(text, $.sub(start, 1)))))) {
        end = start;
        $t1 = true;
        break;
      }
    }
    if (!$t1) {
      break;
    }
  }
  return $.slice(text, null, end);
}
KEY_NAMES = $.frozenset($m.split("return enter tab escape esc space delete backspace cmd command ctrl control alt option shift fn key keys"));
POSITIONS = $.frozenset($m.split("first second third fourth fifth sixth seventh eighth ninth tenth last next previous top bottom"));
export function _key(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let x, y, w, h, cell;
  [x, y, w, h] = $.unpack((function* ($first) { for (const k of $.iter($first)) { yield el.get(k); } })($.iter($.tup("x", "y", "w", "h"))), 4);
  cell = ($.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.or_($.int, $.float)); } })($.iter($.tup(x, y, w, h)))) ? $.tup($.round($.truediv($.add(x, $.truediv(w, 2)), 16)), $.round($.truediv($.add(y, $.truediv(h, 2)), 16))) : null);
  return $.tup(el.get("role"), ...$.spread((function* ($first) { for (const k of $.iter($first)) { yield el.get(k); } })($.iter($.tup("title", "label", "id")))), cell);
}
export function _glued(text, value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, value] = $.bindKw(arguments, ["text", "value"]);
  let i, before, after;
  [text, value] = $.unpack($.tup($m.strip(text), $m.strip(value)), 2);
  if ((!$.t(text) || !$.t(value) || $.eq($m.casefold(text), $m.casefold(value)) || !$.in_(text, value))) {
    return false;
  }
  i = $m.find(value, text);
  while ($.ge(i, 0)) {
    before = ($.gt(i, 0) ? $.getitem(value, $.sub(i, 1)) : "");
    after = ($.lt($.add(i, $.len(text)), $.len(value)) ? $.getitem(value, $.add(i, $.len(text))) : "");
    if ((!($.t(before) && $.t(_ALNUM.match(before))) && !($.t(after) && $.t(_ALNUM.match(after))))) {
      return false;
    }
    i = $m.find(value, text, $.add(i, 1));
  }
  return true;
}
export function _only_opens(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let opened, r, words;
  opened = $.setOf_();
  for (r of $.iter(lines)) {
    if ($.eq(r.verb, "open")) {
      opened.update(table_proof.words(r.text));
    }
  }
  words = (() => { const $r = []; for (const w of $.iter(table_proof.words(task))) { if (!(!$.in_(w, table_proof.SKIP) && !$.in_(w, table_proof.STEP_VERBS))) continue; $r.push(w); } return $r; })();
  return ($.bool(words) && $.all((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, opened); } })($.iter(words))));
}
SWITCH_WORDS = $.frozenset($m.split("switch switching command cmd tab bring front forward back app application apps switcher keyboard shortcut using"));
SWITCH_VERBS = $.frozenset($m.split("switch go open use launch show"));
IN_APP_WORDS = $.frozenset($m.split("tab tabs back page pages window windows"));
SWITCH_PHRASES = re.compile("\\b(?:command|cmd)\\s*[-+]?\\s*tab\\b|\\bback\\s+to\\b|\\bto\\s+the\\s+front\\b", re.I);
export function app_switch_task(task, apps) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, apps] = $.bindKw(arguments, ["task", "apps"]);
  let names, words;
  names = (() => { const $r = $.setOf(); for (const a of $.iter(apps)) { if (!$.isinstance(a, $.str)) continue; for (const w of $.iter(table_proof.words(a))) { $r.add(w); } } return $r; })();
  if ($.any((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, IN_APP_WORDS); } })($.iter(table_proof.words(SWITCH_PHRASES.sub(" ", task)))))) {
    return false;
  }
  if ($.any((function* ($first) { for (const w of $.iter($first)) { yield ($.in_(w, table_proof.STEP_VERBS) && !$.in_(w, SWITCH_VERBS)); } })($.iter(table_proof.words(task))))) {
    return false;
  }
  words = (() => { const $r = []; for (const w of $.iter(table_proof.words(task))) { if (!(!$.in_(w, table_proof.SKIP) && !$.in_(w, table_proof.STEP_VERBS) && !$.in_(w, SWITCH_WORDS))) continue; $r.push(w); } return $r; })();
  return ($.bool(words) && $.bool(names) && $.all((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, names); } })($.iter(words))));
}
export function unnamed(r) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
  if ($.in_(r.verb, POINTER_VERBS)) {
    return true;
  }
  if (($.eq(r.verb, "press") && $.gt($.len($.attr(r, "keys")), 1))) {
    return true;
  }
  return ($.eq(r.verb, "el_press") && (r.element != null) && !$.t(element_names(r.element)));
}
export function covered(lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
  let out, r, name;
  out = $.setOf_();
  for (r of $.iter(lines)) {
    out.update(table_proof.words(r.text));
    out.update((function* ($first) { for (const k of $.iter($first)) { yield $m.casefold(k); } })($.iter($.attr(r, "keys"))));
    if ((r.element != null)) {
      for (name of $.iter(element_names(r.element))) {
        out.update(table_proof.words(name));
      }
    }
  }
  return out;
}
export function split_parts(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let tokens, lower, flat, cuts, i, w, named, parts, a, b, text;
  tokens = $.list(re.finditer("\\S+", task));
  lower = (() => { const $r = []; for (const m of $.iter(tokens)) { $r.push($.slice(table_proof.words(m.group()), null, 1)); } return $r; })();
  flat = (() => { const $r = []; for (const w of $.iter(lower)) { $r.push(($.t(w) ? $.getitem(w, 0) : "")); } return $r; })();
  cuts = [];
  for ([i, w] of $.iter($.enumerate(flat))) {
    named = (($.gt(i, 0) && $.in_($.getitem(flat, $.sub(i, 1)), table_proof.ARTICLES)) || ($.lt($.add(i, 1), $.len(flat)) && $.in_($.getitem(flat, $.add(i, 1)), table_proof.KINDS)));
    if (($.in_(w, table_proof.STEP_VERBS) && !$.t(named) && !($.t(cuts) && $.eq($.getitem(cuts, -1), $.sub(i, 1))))) {
      $m.append(cuts, i);
    }
  }
  if ($.lt($.len(cuts), 2)) {
    return [];
  }
  parts = [];
  for ([a, b] of $.iter($.zip(cuts, [...$.spread($.slice(cuts, 1)), $.len(tokens)]))) {
    text = ($.gt(b, a) ? $.slice(task, $.getitem(tokens, a).start(), $.getitem(tokens, $.sub(b, 1)).end()) : "");
    text = $m.strip(_strip_glue(text));
    if (($.t(text) && $.t(_shows_something(text)))) {
      $m.append(parts, text);
    }
  }
  return ($.gt($.len(parts), 1) ? parts : []);
}
export function _shows_something(part) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [part] = $.bindKw(arguments, ["part"]);
  return $.any((function* ($first) { for (const w of $.iter($first)) { yield (!$.in_(w, table_proof.SKIP) && !$.in_(w, KEY_NAMES)); } })($.iter($.slice(table_proof.words(part), 1))));
}
export function part_questions(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  return (() => { const $r = []; for (const [i, part] of $.iter($.enumerate(split_parts(task), 1))) { $r.push(Question($.kw({ name: ($.fmt(PART_PREFIX) + $.fmt(i)), kind: "predicate", instructions: ("Looking at the latest screenshot, is this one part of the task in the text complete? Part: " + $.fmt(part)) }))); } return $r; })();
}
export function lowest(answers) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [answers] = $.bindKw(arguments, ["answers"]);
  if ((!$.t(answers) || ($.getitem(answers, 0).probability == null))) {
    return null;
  }
  return $.min((function* ($first) { for (const a of $.iter($first)) { yield ((a.probability != null) ? a.probability : 0.0); } })($.iter(answers)));
}
_NUMBER_WORDS = $.dictOf(["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10], ["eleven", 11], ["twelve", 12]);
_NUMBER = $.add($.add("(\\d{1,3}|", $m.join("|", _NUMBER_WORDS)), ")");
_TASK_NUMBER = re.compile($.add($.add("\\b", _NUMBER), "\\b"), re.IGNORECASE);
_TASK_QUANTITY = re.compile($.add($.add("\\b(?:add|buy|order|put|get|quantity|qty)\\s+(?:of\\s+|to\\s+)?", _NUMBER), "\\b(?!\\s*(?:%|:|minutes?|hours?|days?|px|pt))"), re.IGNORECASE);
_SHOWN_COUNT = re.compile("(?<!word )(?<!row )(?<!character )\\b(count|quantity|qty)\\s*[:=]\\s*(\\d[\\d,]*)(?![\\d.])", re.IGNORECASE);
export function _counts(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let out, row, v, m;
  out = $.dictOf();
  for (row of $.iter(rows)) {
    for (v of $.iter(row.values())) {
      if ($.isinstance(v, $.str)) {
        for (m of $.iter(_SHOWN_COUNT.finditer(v))) {
          out.setdefault($m.casefold(m.group(1)), $.tup($.int($m.replace(m.group(2), ",", "")), m.group(0)));
        }
      }
    }
  }
  return out;
}
export function count_mismatch(task, rows, before) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows, before] = $.bindKw(arguments, ["task", "rows", "before"]);
  if (before === undefined) before = null;
  let named, want, start, label, now, text, was;
  named = (() => { const $r = $.setOf(); for (const m of $.iter(_TASK_NUMBER.findall(task))) { $r.add(($m.isdigit(m) ? $.int(m) : $.getitem(_NUMBER_WORDS, $m.casefold(m)))); } return $r; })();
  if (((before == null) || !$.eq($.len(named), 1) || !$.t(_TASK_QUANTITY.search(task)))) {
    return null;
  }
  want = $m.pop(named);
  start = (() => { const $r = $.dictOf(); for (const [k, [n, _]] of $.iter(_counts(before).items())) { $r.set(k, n); } return $r; })();
  for ([label, [now, text]] of $.iter(_counts(rows).items())) {
    was = start.get(label, 0);
    if ((!$.eq(now, was) && !$.eq(now, $.add(was, want)))) {
      return ("the screen shows " + $.fmt(text, "", "r") + ", not the " + $.fmt(want) + " the task asks for");
    }
  }
  return null;
}
_GOAL_ON = re.compile("\\b(?:turn|switch|toggle)\\s+on\\b|\\b(?:enable|activate)\\b", re.IGNORECASE);
_GOAL_OFF = re.compile("\\b(?:turn|switch|toggle)\\s+off\\b|\\b(?:disable|deactivate|uncheck)\\b", re.IGNORECASE);
_ON_VALUES = $.frozenset($.setOf("1", "on", "true", "checked", "yes"));
_OFF_VALUES = $.frozenset($.setOf("0", "off", "false", "unchecked", "no"));
_WORD = re.compile("[a-z0-9]{3,}");
_NAME_STOP = $.frozenset($.setOf("the", "and", "for", "with", "when", "show", "use", "turn", "switch"));
export function toggle_against_goal(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let on, off, task_words, best, row, name, words, shared, value, $t1, $t2, $t3, $t4;
  [on, off] = $.unpack($.tup($.bool(_GOAL_ON.search(task)), $.bool(_GOAL_OFF.search(task))), 2);
  if ($.eq(on, off)) {
    return null;
  }
  task_words = $.setOf_(_WORD.findall($m.casefold(task)));
  best = null;
  for (row of $.iter(rows)) {
    if (!$.in_(row.get("role"), TOGGLE_ROLES)) {
      continue;
    }
    name = $m.join(" ", (function* ($first) { for (const k of $.iter($first)) { yield $.str(($.t($t1 = row.get(k)) ? $t1 : "")); } })($.iter($.tup("title", "label", "name"))));
    words = $.sub($.setOf_(_WORD.findall($m.casefold(name))), _NAME_STOP);
    shared = $.len($.and_(words, task_words));
    if (($.ge(shared, 2) && $.gt($.mul(shared, 2), $.len(words)) && ((best == null) || $.gt(shared, $.getitem(best, 0))))) {
      best = $.tup(shared, row);
    }
  }
  if ((best == null)) {
    return null;
  }
  value = $m.casefold($m.strip($.str(($.t($t2 = $.getitem(best, 1).get("value")) ? $t2 : ""))));
  if ((($.t(on) && $.in_(value, _OFF_VALUES)) || ($.t(off) && $.in_(value, _ON_VALUES)))) {
    name = ($.t($t4 = $.getitem(best, 1).get("title")) ? $t4 : ($.t($t3 = $.getitem(best, 1).get("label")) ? $t3 : "the switch"));
    return ("\"" + $.fmt(name) + "\" reads " + $.fmt(($.t(on) ? "off" : "on")) + ", and the task turns it " + $.fmt(($.t(on) ? "on" : "off")));
  }
  return null;
}
export function media_against_goal(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  if ((!$.t(table_proof.PAUSE_TASK.search(task)) || $.t(table_proof.UNPAUSE_TASK.search(task)))) {
    return null;
  }
  if ($.any((function* ($first) { for (const row of $.iter($first)) { yield $.eq(table_proof.player_state(row), "pause"); } })($.iter(rows)))) {
    return "the player's button still says Pause: it is playing";
  }
  return null;
}
_AD_NEAR = 120;
export function ad_playing(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let buttons, b, bx, by, el, x, y, text, $t1, $t2, $t3;
  if ((!$.t(table_proof.UNPAUSE_TASK.search(task)) || $.t(table_proof.PAUSE_TASK.search(task)))) {
    return null;
  }
  if ($.t(_PRESS_PLAYER_TASK.search(task))) {
    return null;
  }
  buttons = (() => { const $r = []; for (const el of $.iter(rows)) { if (!(table_proof.player_state(el) != null)) continue; $r.push(el); } return $r; })();
  for (b of $.iter(buttons)) {
    [bx, by] = $.unpack($.tup(b.get("x"), b.get("y")), 2);
    if ((!$.isinstance(bx, $.or_($.int, $.float)) || !$.isinstance(by, $.or_($.int, $.float)))) {
      continue;
    }
    for (el of $.iter(rows)) {
      [x, y] = $.unpack($.tup(el.get("x"), el.get("y")), 2);
      text = $.str(($.t($t3 = el.get("value")) ? $t3 : ($.t($t2 = el.get("title")) ? $t2 : ($.t($t1 = el.get("label")) ? $t1 : ""))));
      if (($.isinstance(x, $.or_($.int, $.float)) && $.isinstance(y, $.or_($.int, $.float)) && $.le($.abs($.sub(x, bx)), _AD_NEAR) && $.le($.abs($.sub(y, by)), _AD_NEAR) && $.t(AD_MARK.match(text)))) {
        return AD_PLAYING;
      }
    }
  }
  return null;
}
AD_PLAYING = "an ad is playing in the player (a sponsored mark next to its button), not the video";
NOT_STARTED = "the player's button still says Play: it is not playing";
PLAY_STATE_REASONS = $.frozenset($.setOf(AD_PLAYING, NOT_STARTED));
export function play_state(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let $t1;
  return ($.t($t1 = ad_playing(task, rows)) ? $t1 : player_not_started(task, rows));
}
_PRESS_PLAYER_TASK = re.compile("\\b(?:press|click|hit|tap|push)\\s+(?:the\\s+|on\\s+)?[\\\"'“]?(?:play|pause)\\b", re.I);
export function player_not_started(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let states;
  if ((!$.t(table_proof.UNPAUSE_TASK.search(task)) || $.t(table_proof.PAUSE_TASK.search(task)))) {
    return null;
  }
  if ($.t(_PRESS_PLAYER_TASK.search(task))) {
    return null;
  }
  states = (() => { const $r = $.setOf(); for (const el of $.iter(rows)) { $r.add(table_proof.player_state(el)); } return $r; })();
  if (($.in_("play", states) && !$.in_("pause", states))) {
    return NOT_STARTED;
  }
  return null;
}
export function player_toggle(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let pause_goal, play_goal, presses, first, near, same, was_playing, playing, before, now, $t1, $t2;
  pause_goal = ($.t($t1 = table_proof.PAUSE_TASK.search(task)) ? !$.t(table_proof.UNPAUSE_TASK.search(task)) : $t1);
  play_goal = ($.t($t2 = table_proof.UNPAUSE_TASK.search(task)) ? !$.t(table_proof.PAUSE_TASK.search(task)) : $t2);
  if ((!($.t(pause_goal) || $.t(play_goal)) || $.t(_PRESS_PLAYER_TASK.search(task)))) {
    return null;
  }
  presses = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.t(r.ok) && $.eq(r.verb, "el_press") && (table_proof.player_state(r.element) != null))) continue; $r.push(r); } return $r; })();
  if (!$.t(presses)) {
    return null;
  }
  first = $.getitem(presses, 0).element;
  near = function near(el) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
    return ($.all((function* ($first) { for (const k of $.iter($first)) { yield ($.isinstance(el.get(k), $.or_($.int, $.float)) && $.isinstance(first.get(k), $.or_($.int, $.float)) && $.le($.abs($.sub($.getitem(el, k), $.getitem(first, k))), table_proof._NEAR)); } })($.iter($.tup("x", "y")))) && $.eq(el.get("role"), first.get("role")));
  };
  same = (() => { const $r = []; for (const r of $.iter(presses)) { if (!$.t(near(r.element))) continue; $r.push(r); } return $r; })();
  if (!$.eq($.len(same), $.len(presses))) {
    return null;
  }
  was_playing = $.eq(table_proof.player_state(first), "pause");
  playing = !$.eq(was_playing, $.eq($.mod($.len(same), 2, $.percent), 1));
  if ((($.t(pause_goal) && $.t(playing)) || ($.t(play_goal) && !$.t(playing)))) {
    before = ($.t(was_playing) ? "playing" : "paused");
    now = ($.t(playing) ? "playing" : "paused");
    return ("the play/pause button was pressed " + $.fmt($.len(same)) + " time(s) on a video that was " + $.fmt(before) + ": it is " + $.fmt(now));
  }
  return null;
}
export function contradicts(...$args) {
  let [task, lines, after, spoke, question, acting_turn] = $.params($args, ["task", "lines", "after"], false, ["spoke", "question", "acting_turn"], false);
  if (after === undefined) after = null;
  if (spoke === undefined) spoke = false;
  if (question === undefined) question = false;
  if (acting_turn === undefined) acting_turn = null;
  let ok, acting, front, earlier, why, presses, rows, r, el, same, v, first, before, have, verb, own, named, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
  if (($.t(question) && !$.t(spoke))) {
    return "the task asks a question and no answer was said";
  }
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  acting = ((acting_turn != null) ? (() => { const $r = []; for (const r of $.iter(ok)) { if (!$.eq(r.turn, acting_turn)) continue; $r.push(r); } return $r; })() : []);
  front = ((after != null) ? $.getattr(after, "app", null) : null);
  if (($.t(acting) && $.all((function* ($first) { for (const r of $.iter($first)) { yield $.eq(r.verb, "open"); } })($.iter(acting))) && !$.t(_only_opens(task, ok)) && !($.isinstance(front, $.str) && $.any((function* ($first) { for (const r of $.iter($first)) { yield $.eq(table_proof.words(front), table_proof.words(r.text)); } })($.iter(acting))) && $.t(app_switch_task(task, [front]))))) {
    return "the last turn only opened an app";
  }
  earlier = (() => { const $r = $.setOf(); for (const r of $.iter(ok)) { if (!(!$.eq(r.turn, acting_turn) && $.in_(r.verb, $.tup("type", "el_type")))) continue; $r.add($m.casefold($m.strip(r.text))); } return $r; })();
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t2 = $.in_(r.verb, $.tup("type", "el_type"))) ? ($.t($t1 = $m.strip(r.text)) ? $.in_($m.casefold($m.strip(r.text)), earlier) : $t1) : $t2); } })($.iter(acting)))) {
    return "the last turn typed again what an earlier turn typed: the first try did not land";
  }
  if (((after != null) && ((why = find_bar_section(task, ok, $.list(after.elements.values()))) != null))) {
    return why;
  }
  if (((why = address_not_submitted(task, ok)) != null)) {
    return why;
  }
  if (((why = name_not_committed(task, ok)) != null)) {
    return why;
  }
  presses = Counter((function* ($first) { for (const r of $.iter($first)) { if (!($.eq(r.verb, "el_press") && (r.element != null) && $.in_(r.element.get("role"), TOGGLE_ROLES))) continue; yield _key(r.element); } })($.iter(ok)));
  if ($.any((function* ($first) { for (const n of $.iter($first)) { yield ($.ge(n, 2) && $.eq($.mod(n, 2, $.percent), 0)); } })($.iter(presses.values())))) {
    return "a switch was pressed an even number of times: it may be back where it started";
  }
  if ((after != null)) {
    rows = $.list($.getattr(after, "elements", $.dictOf()).values());
    for (r of $.iter(ok)) {
      el = r.element;
      if ((!$.eq(r.verb, "el_type") || (el == null) || !$.in_(el.get("role"), FIELD_ROLES) || !$.t($m.strip(r.text)))) {
        continue;
      }
      same = (() => { const $r = []; for (const row of $.iter(rows)) { if (!$.eq(_key(row), _key(el))) continue; $r.push(row); } return $r; })();
      if (($.t(same) && $.all((function* ($first) { for (const row of $.iter($first)) { yield ($.t($t3 = $.isinstance((v = row.get("value")), $.str)) ? _glued(r.text, v) : $t3); } })($.iter(same))))) {
        return "a field holds the typed text glued to what was there";
      }
    }
    first = $.next((function* ($first) { for (const r of $.iter($first)) { if (!$.t($.getattr(r, "table", null))) continue; yield r.table; } })($.iter($.sorted(lines, $.kw({ key: ((r) => r.turn) })))), null);
    before = ((first != null) ? $.list(first.elements.values()) : null);
    why = ($.t($t8 = count_mismatch(task, rows, before)) ? $t8 : ($.t($t7 = toggle_against_goal(task, rows)) ? $t7 : ($.t($t6 = media_against_goal(task, rows)) ? $t6 : ($.t($t5 = ad_playing(task, rows)) ? $t5 : ($.t($t4 = address_unchanged(task, rows, before)) ? $t4 : off_results_page(task, rows))))));
    if ((why != null)) {
      return why;
    }
  }
  if (((why = player_toggle(task, ok)) != null)) {
    return why;
  }
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield unnamed(r); } })($.iter(ok)))) {
    return null;
  }
  have = covered(ok);
  for ([verb, own] of $.iter($.getitem(table_proof.steps(table_proof.words(task)), 1))) {
    named = $.sub($.setOf_(own), POSITIONS);
    if (($.t(named) && !$.t($.and_(named, have)))) {
      return ("the step \"" + $.fmt(verb) + "\" names nothing this run acted on");
    }
  }
  return null;
}
export function second_frame_reason(lines, acting_turn) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, acting_turn] = $.bindKw(arguments, ["lines", "acting_turn"]);
  let acting, last;
  acting = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.eq(r.turn, acting_turn) && $.t(r.ok))) continue; $r.push(r); } return $r; })();
  if (!$.t(acting)) {
    return null;
  }
  last = $.getitem(acting, -1);
  if (($.eq(last.verb, "press") && $.le($.setOf_($.attr(last, "keys")), RETURN_KEYS))) {
    return "the last turn ended on Return";
  }
  if (($.in_(last.verb, $.tup("type", "el_type")) && $.t(has_line_break(last.text)))) {
    return "the last turn ended on Return";
  }
  if ($.eq(last.verb, "open")) {
    return "the last turn ended on an open";
  }
  if (($.eq(last.verb, "el_press") && (last.element != null) && $.in_(last.element.get("role"), LINK_ROLES))) {
    return "the last turn ended on a link";
  }
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield unnamed(r); } })($.iter(acting)))) {
    return "the last turn acted by pointer or shortcut";
  }
  return null;
}
_SEND_TASK = re.compile("\\b(?:search|send|submit|post|reply|comment|message|chat|ask|look\\s+up|google|go\\s+to|visit|navigate\\s+to)\\b|\\b[\\w-]+(?:\\.[\\w-]+)+(?::\\d+)?/", re.I);
_DRAFT_NOUN = re.compile("\\bdrafts?\\b(?:\\s+(?:a|an|the|my|your|this|that))?\\s+(?:reply|message|post|comment)\\b", re.I);
_SAVE_TASK = re.compile("\\bsave\\b", re.I);
_SAVE_NAMES = re.compile("\\bsave\\b", re.I);
_COMMIT_NAMES = re.compile("^\\s*(?:save|ok|done|apply|add|create|confirm|continue|insert|replace)\\s*$", re.I);
SEND_KEYS = $.frozenset($.setOf("return", "enter"));
export function _name(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1, $t2, $t3, $t4;
  return $.str(($.t($t3 = ($.t($t4 = el) ? $t4 : $.dictOf()).get("title")) ? $t3 : ($.t($t1 = ($.t($t2 = el) ? $t2 : $.dictOf()).get("label")) ? $t1 : "")));
}
export function unsent_text(task, lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows_after] = $.bindKw(arguments, ["task", "lines", "rows_after"]);
  let ok, typed, i, r, later, text, same, name, $t1, $t2;
  if (!$.t(_SEND_TASK.search(_DRAFT_NOUN.sub(" ", task)))) {
    return null;
  }
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  typed = (() => { const $r = []; for (const [i, r] of $.iter($.enumerate(ok))) { if (!($.eq(r.verb, "el_type") && (r.element != null) && $.t($m.strip(r.text)))) continue; $r.push(i); } return $r; })();
  if (!$.t(typed)) {
    return null;
  }
  i = $.getitem(typed, -1);
  r = $.getitem(ok, i);
  if ($.t(has_line_break(r.text))) {
    return null;
  }
  for (later of $.iter($.slice(ok, $.add(i, 1)))) {
    if (($.eq(later.verb, "el_press") || $.in_(later.verb, POINTER_VERBS))) {
      return null;
    }
    if (($.eq(later.verb, "press") && $.t($.and_($.setOf_($.attr(later, "keys")), SEND_KEYS)))) {
      return null;
    }
  }
  text = $m.casefold($m.strip(r.text));
  same = (() => { const $r = []; for (const el of $.iter(rows_after)) { if (!$.eq(_key(el), _key(r.element))) continue; $r.push(el); } return $r; })();
  if (($.t(same) && $.any((function* ($first) { for (const el of $.iter($first)) { yield $.in_(text, $m.casefold($.str(($.t($t1 = el.get("value")) ? $t1 : "")))); } })($.iter(same))))) {
    name = ($.t($t2 = _name(r.element)) ? $t2 : "the field");
    return ("the text typed into \"" + $.fmt(name) + "\" is still in its box: it was not sent");
  }
  return null;
}
_GOTO_TASK = re.compile("\\b(?:go\\s+to|visit|navigate\\s+to|open)\\b.*?(?:https?://|\\b[\\w-]+(?:\\.[\\w-]+)+(?::\\d+)?(?:/|\\b))", re.I);
export function address_not_submitted(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let ok, typed, i, later;
  if (!$.t(_GOTO_TASK.search(task))) {
    return null;
  }
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  typed = (() => { const $r = []; for (const [i, r] of $.iter($.enumerate(ok))) { if (!($.in_(r.verb, $.tup("type", "el_type")) && $.t($m.strip(r.text)))) continue; $r.push(i); } return $r; })();
  if (!$.t(typed)) {
    return null;
  }
  i = $.getitem(typed, -1);
  if (($.t(has_line_break($.getitem(ok, i).text)) || !$.t(_is_address_typing(ok, i)))) {
    return null;
  }
  for (later of $.iter($.slice(ok, $.add(i, 1)))) {
    if (($.in_(later.verb, $.tup("el_press", "open")) || $.in_(later.verb, POINTER_VERBS))) {
      return null;
    }
    if (($.eq(later.verb, "press") && $.t($.and_($.setOf_($.attr(later, "keys")), SEND_KEYS)))) {
      return null;
    }
  }
  return "the address was typed and Return was never pressed: the page was not asked for";
}
_ADDRESS_CHORDS = $.tup($.setOf("cmd", "l"), $.setOf("ctrl", "l"), $.setOf("control", "l"), $.setOf("command", "l"), $.setOf("alt", "d"), $.setOf("f6"));
export function _is_address_typing(ok, i) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ok, i] = $.bindKw(arguments, ["ok", "i"]);
  let r, name, earlier;
  r = $.getitem(ok, i);
  if ($.eq(r.verb, "el_type")) {
    name = $m.casefold(_name(r.element));
    return $.any((function* ($first) { for (const k of $.iter($first)) { yield $.in_(k, name); } })($.iter($.tup("address", "smart search", "url", "location"))));
  }
  for (earlier of $.iter($.reversed($.slice(ok, null, i)))) {
    if (($.eq(earlier.verb, "press") && $.in_((() => { const $r = $.setOf(); for (const k of $.iter($.attr(earlier, "keys"))) { $r.add($m.casefold(k)); } return $r; })(), _ADDRESS_CHORDS))) {
      return true;
    }
    if (($.in_(earlier.verb, $.tup("el_press", "el_focus", "open")) || $.in_(earlier.verb, POINTER_VERBS))) {
      return false;
    }
  }
  return false;
}
_NAME_TASK = re.compile("\\bnew\\s+folder\\b|\\brename[ds]?\\b|\\b(?:folder|file)\\s+(?:called|named)\\b", re.I);
_NAME_FIELD_ROLES = $.or_(FIELD_ROLES, $.setOf("AXTextArea", "textfield", "textarea"));
export function name_not_committed(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let ok, typed, i, r, later;
  if (!$.t(_NAME_TASK.search(task))) {
    return null;
  }
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  typed = (() => { const $r = []; for (const [i, r] of $.iter($.enumerate(ok))) { if (!($.in_(r.verb, $.tup("type", "el_type")) && $.t($m.strip(r.text)))) continue; $r.push(i); } return $r; })();
  if (!$.t(typed)) {
    return null;
  }
  i = $.getitem(typed, -1);
  r = $.getitem(ok, i);
  if (($.eq(r.verb, "el_type") && ((r.element == null) || !$.in_(r.element.get("role"), _NAME_FIELD_ROLES)))) {
    return null;
  }
  if ($.t(has_line_break(r.text))) {
    return null;
  }
  for (later of $.iter($.slice(ok, $.add(i, 1)))) {
    if (($.in_(later.verb, $.tup("el_press", "open")) || $.in_(later.verb, POINTER_VERBS))) {
      return null;
    }
    if (($.eq(later.verb, "press") && $.t($.and_($.setOf_($.attr(later, "keys")), $.or_(SEND_KEYS, $.setOf("tab", "escape")))))) {
      return null;
    }
  }
  return "the name was typed and Return was never pressed: it is still being edited";
}
export function unsaved(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let r;
  if (!$.t(_SAVE_TASK.search(task))) {
    return null;
  }
  for (r of $.iter(lines)) {
    if (!$.t(r.ok)) {
      continue;
    }
    if (($.eq(r.verb, "press") && $.in_("s", $.attr(r, "keys")) && $.t($.and_($.setOf_($.attr(r, "keys")), $.setOf("cmd", "ctrl", "command", "control"))))) {
      return null;
    }
    if (($.eq(r.verb, "el_press") && $.t(_SAVE_NAMES.search(_name(r.element))))) {
      return null;
    }
    if ($.in_(r.verb, POINTER_VERBS)) {
      return null;
    }
  }
  return "the task asks to save and no line of this run saved";
}
export function unpressed_commit(lines, rows_after, rows_before, task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, rows_after, rows_before, task] = $.bindKw(arguments, ["lines", "rows_after", "rows_before", "task"]);
  if (task === undefined) task = "";
  let before, pressed, el, name, key, $t1;
  if ((rows_before == null)) {
    return null;
  }
  before = (() => { const $r = $.setOf(); for (const el of $.iter(rows_before)) { $r.add($.tup(el.get("role"), $m.casefold($m.strip(_name(el))))); } return $r; })();
  pressed = (() => { const $r = $.setOf(); for (const r of $.iter(lines)) { if (!($.t(r.ok) && $.eq(r.verb, "el_press"))) continue; $r.add($m.casefold($m.strip(_name(r.element)))); } return $r; })();
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t1 = r.ok) ? $.in_(r.verb, POINTER_VERBS) : $t1); } })($.iter($.slice(lines, -1))))) {
    return null;
  }
  for (el of $.iter(rows_after)) {
    name = _name(el);
    if (($.in_(el.get("role"), $.tup("AXButton", "button")) && $.t(_COMMIT_NAMES.match(name)))) {
      if (($.t(_SAVE_NAMES.search(name)) && !$.t(_SAVE_TASK.search(task)))) {
        continue;
      }
      key = $.tup(el.get("role"), $m.casefold($m.strip(name)));
      if ((!$.in_(key, before) && !$.in_($.getitem(key, 1), pressed) && !$.t(el.get("disabled")))) {
        return ("a \"" + $.fmt($m.strip(name)) + "\" button came up and was not pressed");
      }
    }
  }
  return null;
}
_WORD_TYPED = re.compile("[^\\W\\d_][\\w'-]*");
export function autocorrect_pending(lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, rows_after] = $.bindKw(arguments, ["lines", "rows_after"]);
  let typed, words, word, closes, el, x, y, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
  typed = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.t(r.ok) && $.in_(r.verb, $.tup("type", "el_type")) && $.t($m.strip(r.text)))) continue; $r.push(r); } return $r; })();
  if (!$.t(typed)) {
    return null;
  }
  words = _WORD_TYPED.findall($.getitem(typed, -1).text);
  if (!$.t(words)) {
    return null;
  }
  word = $m.casefold($.getitem(words, -1));
  closes = (() => { const $r = []; for (const el of $.iter(rows_after)) { if (!($.eq(el.get("role"), "AXButton") && $.eq($m.casefold($.str(($.t($t2 = el.get("label")) ? $t2 : ($.t($t1 = el.get("title")) ? $t1 : "")))), "close") && $.le(($.t($t3 = el.get("w")) ? $t3 : 99), 16) && $.le(($.t($t4 = el.get("h")) ? $t4 : 99), 16))) continue; $r.push(el); } return $r; })();
  for (el of $.iter(rows_after)) {
    if ((!$.eq(el.get("role"), "AXStaticText") || (el.get("enabled") !== false))) {
      continue;
    }
    if (!$.eq($m.casefold($m.strip($.str(($.t($t6 = el.get("value")) ? $t6 : ($.t($t5 = el.get("title")) ? $t5 : ""))))), word)) {
      continue;
    }
    [x, y] = $.unpack($.tup(el.get("x"), el.get("y")), 2);
    if ((!$.isinstance(x, $.tup($.int, $.float)) || !$.isinstance(y, $.tup($.int, $.float)))) {
      continue;
    }
    if ($.any((function* ($first) { for (const c of $.iter($first)) { yield ($.isinstance(c.get("x"), $.tup($.int, $.float)) && $.isinstance(c.get("y"), $.tup($.int, $.float)) && ($.le(0, ($t7 = $.sub($.getitem(c, "x"), x))) && $.le($t7, 80)) && $.le($.abs($.sub($.getitem(c, "y"), y)), 20)); } })($.iter(closes)))) {
      return "the word typed last is still under the system's autocorrection suggestion, so the app has not taken it: press the small close button just right of the word (press #N on it) to keep the word as typed, then check";
    }
  }
  return null;
}
_EITHER_OR = re.compile("\\b([^\\W\\d_][\\w-]*)\\s+or\\s+([^\\W\\d_][\\w-]*)\\b", re.IGNORECASE);
STATE_WORDS = $.frozenset($.setOf("on", "off", "yes", "no", "not", "true", "false", "enabled", "disabled", "open", "closed", "checked", "unchecked", "both", "neither", "either", "none", "more", "less"));
CHOICE_ROLES = $.frozenset($.setOf("AXRadioButton", "AXCheckBox", "AXButton", "AXCell", "AXRow", "AXTab", "AXMenuItem"));
_ANSWER_WORD = re.compile("[^\\W_][\\w-]*");
export function _answer_words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.setOf_(_ANSWER_WORD.findall($m.casefold(text)));
}
export function _row_words(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1;
  return _answer_words($m.join(" ", (function* ($first) { for (const k of $.iter($first)) { yield $.str(($.t($t1 = el.get(k)) ? $t1 : "")); } })($.iter($.tup("title", "label", "value", "help")))));
}
export function answer_unbacked(task, answer, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, answer, rows_after] = $.bindKw(arguments, ["task", "answer", "rows_after"]);
  let m, options, said, named, pick, other, shown, state;
  if ((!$m.endswith($m.rstrip(task), "?") || !$.t($m.strip(answer)))) {
    return null;
  }
  m = _EITHER_OR.search(task);
  if ((m == null)) {
    return null;
  }
  options = $.tup($m.casefold(m.group(1)), $m.casefold(m.group(2)));
  if (($.eq($.getitem(options, 0), $.getitem(options, 1)) || $.t($.and_($.setOf_(options), STATE_WORDS)))) {
    return null;
  }
  said = _answer_words(answer);
  named = (() => { const $r = []; for (const o of $.iter(options)) { if (!$.in_(o, said)) continue; $r.push(o); } return $r; })();
  if (!$.eq($.len(named), 1)) {
    return null;
  }
  pick = $.getitem(named, 0);
  other = ($.eq(pick, $.getitem(options, 0)) ? $.getitem(options, 1) : $.getitem(options, 0));
  shown = (() => { const $r = []; for (const el of $.iter(rows_after)) { if (!$.in_(pick, _row_words(el))) continue; $r.push(el); } return $r; })();
  if (!$.t(shown)) {
    return ("the answer says \"" + $.fmt(pick) + "\", and nothing on screen shows \"" + $.fmt(pick) + "\": open the place that shows it and read it there");
  }
  state = function state(word) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
    let values;
    values = (() => { const $r = $.setOf(); for (const el of $.iter(rows_after)) { if (!($.in_(el.get("role"), CHOICE_ROLES) && $.eq(_answer_words(_name(el)), $.setOf(word)) && $.in_($.str(el.get("value")), $.tup("0", "1")))) continue; $r.add($.str(el.get("value"))); } return $r; })();
    return ($.eq($.len(values), 1) ? $m.pop(values) : null);
  };
  if (($.eq(state(pick), "0") && $.eq(state(other), "1"))) {
    return ("the answer says \"" + $.fmt(pick) + "\", but \"" + $.fmt(pick) + "\" reads unselected on screen and \"" + $.fmt(other) + "\" selected");
  }
  return null;
}
_COPY_INTO = re.compile("\\bcopy\\b.+?\\b(?:into|to|in|onto)\\b", $.or_(re.IGNORECASE, re.DOTALL));
_SPACES = re.compile("\\s+");
COMPARED_CHARS = 60;
export function _flat(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let $t1;
  return $m.casefold($m.strip(_SPACES.sub(" ", $.str(($.t($t1 = text) ? $t1 : "")))));
}
export function _copy_description(copied) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [copied] = $.bindKw(arguments, ["copied"]);
  let length;
  length = $.len($m.strip(_SPACES.sub(" ", copied)));
  return ("the copied " + $.fmt(length) + " characters");
}
export function _row_texts(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return (() => { const $r = []; for (const t of $.iter((function* ($first) { for (const k of $.iter($first)) { yield _flat(el.get(k)); } })($.iter($.tup("title", "label", "value"))))) { if (!$.t(t)) continue; $r.push(t); } return $r; })();
}
_NEW_DOCUMENT_TASK = re.compile("\\bnew\\s+(?:[\\w-]+\\s+){0,2}(?:document|file)\\b", re.I);
_ZOOM_BUTTON = "this button also has an action to zoom the window";
_WINDOW_STEP = 14;
TEXT_IN_OLDER_DOCUMENT = "the text is in another document than the new one in front, which is still empty: put it in the new document, then check it there before you write done";
export function _xy(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let x, y;
  [x, y] = $.unpack($.tup(el.get("x"), el.get("y")), 2);
  return (($.isinstance(x, $.tup($.int, $.float)) && $.isinstance(y, $.tup($.int, $.float))) ? $.tup(x, y) : null);
}
export function document_windows(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let zooms, p, titles, views, offsets, dx, dy, $t1, $t2, $t3, $t4;
  zooms = (() => { const $r = []; for (const r of $.iter(rows)) { if (!($.eq(r.get("role"), "AXButton") && $.eq($m.casefold($m.strip($.str(($.t($t2 = r.get("label")) ? $t2 : ($.t($t1 = r.get("title")) ? $t1 : ""))))), _ZOOM_BUTTON) && ((p = _xy(r)) != null))) continue; $r.push(p); } return $r; })();
  titles = (() => { const $r = []; for (const r of $.iter(rows)) { if (!($.eq(r.get("role"), "AXStaticText") && (r.get("enabled") !== false) && $.t(re.search("\\w", $.str(($.t($t4 = r.get("value")) ? $t4 : ($.t($t3 = r.get("title")) ? $t3 : ""))))) && ((p = _xy(r)) != null) && $.any((function* ($first) { for (const [zx, zy] of $.iter($first)) { yield ($.le($.abs($.sub($.getitem(p, 1), zy)), 3) && $.gt($.getitem(p, 0), zx)); } })($.iter(zooms))))) continue; $r.push(r); } return $r; })();
  views = (() => { const $r = []; for (const r of $.iter(rows)) { if (!($.eq(r.get("role"), "AXTextArea") && (_xy(r) != null))) continue; $r.push(r); } return $r; })();
  if (($.lt($.len(views), 2) || !$.eq($.len(views), $.len(titles)))) {
    return null;
  }
  offsets = (() => { const $r = []; for (const [v, t] of $.iter($.zip(views, titles))) { $r.push($.tup($.sub($.getitem(_xy(v), 0), $.getitem(_xy(t), 0)), $.sub($.getitem(_xy(v), 1), $.getitem(_xy(t), 1)))); } return $r; })();
  [dx, dy] = $.unpack($.getitem(offsets, 0), 2);
  if ($.any((function* ($first) { for (const [ox, oy] of $.iter($first)) { yield ($.gt($.abs($.sub(ox, dx)), _WINDOW_STEP) || $.gt($.abs($.sub(oy, dy)), _WINDOW_STEP)); } })($.iter(offsets)))) {
    return null;
  }
  return $.sorted($.zip(views, titles), $.kw({ key: ((vt) => $.getitem(_xy($.getitem(vt, 1)), 1)) }));
}
export function text_in_older_document(task, lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows_after] = $.bindKw(arguments, ["task", "lines", "rows_after"]);
  let docs, newest, $t1, $t2, $t3, $t4, $t5;
  if ((!$.t(_NEW_DOCUMENT_TASK.search(($.t($t1 = task) ? $t1 : ""))) || (rows_after == null))) {
    return null;
  }
  if (!$.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t3 = r.ok) ? ($.t($t2 = $.eq(r.verb, "press")) ? $.eq((() => { const $r = $.setOf(); for (const k of $.iter($.attr(r, "keys"))) { $r.add($m.casefold(k)); } return $r; })(), $.setOf("cmd", "n")) : $t2) : $t3); } })($.iter(lines)))) {
    return null;
  }
  docs = document_windows(rows_after);
  if ((docs == null)) {
    return null;
  }
  newest = $.getitem($.getitem(docs, -1), 0);
  if ($.t($m.strip($.str(($.t($t4 = newest.get("value")) ? $t4 : ""))))) {
    return null;
  }
  if ($.any((function* ($first) { for (const [v, _] of $.iter($first)) { yield $m.strip($.str(($.t($t5 = v.get("value")) ? $t5 : ""))); } })($.iter($.slice(docs, null, -1))))) {
    return TEXT_IN_OLDER_DOCUMENT;
  }
  return null;
}
export function copy_not_pasted(task, lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows_after] = $.bindKw(arguments, ["task", "lines", "rows_after"]);
  let copies, r, copied, source, texts, start;
  if (!$.t(_COPY_INTO.search(task))) {
    return null;
  }
  copies = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.t(r.ok) && $.t($.getattr(r, "copied", "")))) continue; $r.push(r); } return $r; })();
  if (!$.t(copies)) {
    return null;
  }
  r = $.getitem(copies, -1);
  copied = _flat(r.copied);
  if (!$.t(copied)) {
    return null;
  }
  source = $.getattr(r.table, "elements", null);
  texts = ($.isinstance(source, $.dict) ? (() => { const $r = []; for (const el of $.iter(source.values())) { if (!$.isinstance(el, $.dict)) continue; for (const t of $.iter(_row_texts(el))) { $r.push(t); } } return $r; })() : []);
  if ((!$.in_(copied, texts) && $.any((function* ($first) { for (const t of $.iter($first)) { yield $m.startswith(t, $.add(copied, " ")); } })($.iter(texts))))) {
    return ("the copy is only the start of a longer line on the screen it came from (" + $.fmt(_copy_description(r.copied)) + "): select all of it and copy again");
  }
  start = $.slice(copied, null, COMPARED_CHARS);
  if (((rows_after != null) && !$.any((function* ($first) { for (const el of $.iter($first)) { for (const t of $.iter(_row_texts(el))) { yield $.in_(start, t); } } })($.iter(rows_after))))) {
    return ("no field after the paste holds " + $.fmt(_copy_description(r.copied)) + ": paste it where the task asks");
  }
  return null;
}
_SECTION_TASK = re.compile("\\b(?:jump|go|scroll|skip|move)\\s+(?:down\\s+|straight\\s+)?to\\s+(?:the\\s+)?(?:part|section|bit|paragraph|heading|chapter)\\b", re.I);
FIND_KEYS = $.tup($.frozenset($.setOf("cmd", "f")), $.frozenset($.setOf("ctrl", "f")), $.frozenset($.setOf("control", "f")));
_FIND_STEP_KEYS = $.or_(RETURN_KEYS, $.setOf("shift", "cmd", "ctrl", "control", "g"));
FIND_INERT_VERBS = $.frozenset($.setOf("wait", "inspect"));
FIND_BAR_SECTION = "the page was searched with the Find bar, and a find match is not the section: press the section's entry in the page's contents, or its heading link, so the page opens at that section";
export function find_bar_section(task, lines, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows] = $.bindKw(arguments, ["task", "lines", "rows"]);
  let ok, finds, after, last_turn, addresses, v, find, table, els;
  if ((!$.isinstance(task, $.str) || !$.t(_SECTION_TASK.search(task)))) {
    return null;
  }
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  finds = (() => { const $r = []; for (const [i, r] of $.iter($.enumerate(ok))) { if (!($.eq(r.verb, "press") && $.in_($.frozenset($.attr(r, "keys")), FIND_KEYS))) continue; $r.push(i); } return $r; })();
  if (!$.t(finds)) {
    return null;
  }
  after = $.slice(ok, $.add($.getitem(finds, -1), 1));
  if ((!$.t(after) || $.any((function* ($first) { for (const r of $.iter($first)) { yield !$.in_(r.verb, $.tup("type", "el_type", "press")); } })($.iter(after))))) {
    return null;
  }
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.eq(r.verb, "press") && !$.le($.setOf_($.attr(r, "keys")), _FIND_STEP_KEYS)); } })($.iter(after)))) {
    return null;
  }
  last_turn = $.max((function* ($first) { for (const r of $.iter($first)) { yield r.turn; } })($.iter(ok)));
  if (!$.any((function* ($first) { for (const r of $.iter($first)) { yield $.eq(r.turn, last_turn); } })($.iter(after)))) {
    return null;
  }
  addresses = (() => { const $r = []; for (const el of $.iter(rows)) { if (!((v = table_proof._address_value(el)) != null)) continue; $r.push(v); } return $r; })();
  if (!$.t(addresses)) {
    find = $.getitem(ok, $.getitem(finds, -1));
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.eq(r.turn, find.turn) && !$.in_(r.verb, FIND_INERT_VERBS)); } })($.iter($.slice(ok, null, $.getitem(finds, -1)))))) {
      return null;
    }
    table = $.getattr(find, "table", null);
    els = ((table != null) ? table.elements.values() : $.tup());
    addresses = (() => { const $r = []; for (const el of $.iter(els)) { if (!((v = table_proof._address_value(el)) != null)) continue; $r.push(v); } return $r; })();
  }
  if ((!$.t(addresses) || $.any((function* ($first) { for (const v of $.iter($first)) { yield $.in_("#", v); } })($.iter(addresses))))) {
    return null;
  }
  return FIND_BAR_SECTION;
}
_MENU_OPENERS = $.tup("AXMenuBarItem", "AXMenuButton", "AXPopUpButton");
MENU_OPEN = "an app menu is still open: close it, then check the result on screen before you write done";
export function menu_open(lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, rows_after] = $.bindKw(arguments, ["lines", "rows_after"]);
  let acting, last, element, $t1;
  if (!$.any((function* ($first) { for (const r of $.iter($first)) { yield $.eq(r.get("layer"), "menu"); } })($.iter(($.t($t1 = rows_after) ? $t1 : []))))) {
    return null;
  }
  acting = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.t(r.ok) && !$.in_(r.verb, SHOW_VERBS))) continue; $r.push(r); } return $r; })();
  last = ($.t(acting) ? $.getitem(acting, -1) : null);
  if ((last == null)) {
    return MENU_OPEN;
  }
  if ($.eq($.getattr(last, "menu", ""), "opened")) {
    return null;
  }
  element = $.getattr(last, "element", null);
  if (($.eq(last.verb, "el_press") && $.isinstance(element, $.dict))) {
    if ($.in_(element.get("role"), _MENU_OPENERS)) {
      return null;
    }
    if (($.eq(element.get("role"), "AXMenuItem") || $.eq(element.get("layer"), "menu"))) {
      return null;
    }
  }
  return MENU_OPEN;
}
_NEW_NOTE_NAMED = re.compile("\\b(?:new\\s+note|(?:make|create|write|start)\\s+(?:a\\s+)?(?:new\\s+)?note)\\s+(?:called|named|titled)\\s+[\\\"'“‘]?(?P<name>[^\\n\\\"'”’,.;:]+?)[\\\"'”’]?(?=\\s+(?:that|with|which|saying|containing|and)\\b|[\\n\\\"'”’,.;:]|$)", re.I);
NOTE_TITLE_WRONG = "the note's title is not the name the task gives: put that name alone on the first line, then a line break, then the rest";
export function _inside(el, box) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, box] = $.bindKw(arguments, ["el", "box"]);
  let x, y, bx, by, $t1, $t2;
  [x, y, bx, by] = $.unpack($.tup(el.get("x"), el.get("y"), box.get("x"), box.get("y")), 4);
  if (!$.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.tup($.int, $.float)); } })($.iter($.tup(x, y, bx, by))))) {
    return false;
  }
  return (($.le(bx, x) && $.le(x, $.add(bx, ($.t($t1 = box.get("w")) ? $t1 : 0)))) && ($.le(by, y) && $.le(y, $.add(by, ($.t($t2 = box.get("h")) ? $t2 : 0)))));
}
export function note_list_titles(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let cells, titles, cell, texts, $t1;
  if (!$.any((function* ($first) { for (const el of $.iter($first)) { yield ($.eq(el.get("role"), "AXButton") && $.eq(_name(el), "New Note")); } })($.iter(rows)))) {
    return null;
  }
  cells = $.sorted((function* ($first) { for (const el of $.iter($first)) { if (!($.eq(el.get("role"), "AXCell") && $.eq(el.get("id"), "ICMNoteListCell"))) continue; yield el; } })($.iter(rows)), $.kw({ key: ((el) => { let $t1, $t2; return $.tup(($.t($t1 = el.get("y")) ? $t1 : 0), ($.t($t2 = el.get("x")) ? $t2 : 0)); }) }));
  titles = [];
  for (cell of $.iter(cells)) {
    texts = $.sorted((function* ($first) { for (const el of $.iter($first)) { if (!($.eq(el.get("role"), "AXStaticText") && $.t(el.get("value")) && $.t(_inside(el, cell)))) continue; yield el; } })($.iter(rows)), $.kw({ key: ((el) => { let $t1, $t2; return $.tup(($.t($t1 = el.get("y")) ? $t1 : 0), ($.t($t2 = el.get("x")) ? $t2 : 0)); }) }));
    if ($.t(texts)) {
      $m.append(titles, $.str($.getitem($.getitem(texts, 0), "value")));
    }
  }
  return ($.t($t1 = titles) ? $t1 : null);
}
export function note_title_wrong(task, lines, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows_after] = $.bindKw(arguments, ["task", "lines", "rows_after"]);
  let m, want, titles, notes, t, typed, last, $t1;
  m = _NEW_NOTE_NAMED.search(($.t($t1 = task) ? $t1 : ""));
  if (!$.t(m)) {
    return null;
  }
  want = $m.casefold($m.join(" ", $m.split(m.group("name"))));
  titles = ((rows_after != null) ? note_list_titles(rows_after) : null);
  if ((titles == null)) {
    notes = (() => { const $r = []; for (const r of $.iter(lines)) { if (!((r.table != null) && ((t = note_list_titles(_rows(r.table))) != null))) continue; $r.push($.tup(r, t)); } return $r; })();
    typed = (() => { const $r = []; for (const [r, _] of $.iter(notes)) { if (!($.t(r.ok) && $.t(_edits_text(r)))) continue; $r.push(r.turn); } return $r; })();
    last = $.next((function* ($first) { for (const [r, t] of $.iter($first)) { yield $.tup(r, t); } })($.iter($.reversed(notes))), null);
    if (((last == null) || ($.t(typed) && $.le($.getitem(last, 0).turn, $.max(typed))))) {
      return null;
    }
    titles = $.getitem(last, 1);
  }
  return ($.any((function* ($first) { for (const t of $.iter($first)) { yield _title_is(t, want); } })($.iter(titles))) ? null : NOTE_TITLE_WRONG);
}
export function _rows(table) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
  return $.list($.getattr(table, "elements", $.dictOf()).values());
}
export function _edits_text(r) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
  let keys, $t1;
  if ($.in_(r.verb, $.tup("type", "el_type"))) {
    return true;
  }
  keys = (() => { const $r = $.setOf(); for (const k of $.iter(($.t($t1 = $.getattr(r, "keys", $.tup())) ? $t1 : $.tup()))) { $r.add($m.casefold($.str(k))); } return $r; })();
  return ($.eq(r.verb, "press") && $.in_("v", keys) && $.bool($.and_(keys, $.setOf("cmd", "ctrl", "command", "control"))));
}
export function _title_is(title, want) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [title, want] = $.bindKw(arguments, ["title", "want"]);
  let shown, cut, start;
  shown = $m.casefold($m.join(" ", $m.split(title)));
  if ($.eq(shown, want)) {
    return true;
  }
  for (cut of $.iter($.tup("…", "..."))) {
    if (($m.endswith(shown, cut) && $.t((start = $m.rstrip($.slice(shown, null, $.neg($.len(cut)))))))) {
      return $m.startswith(want, start);
    }
  }
  return false;
}
_PAUSE_TASK = re.compile("\\bpause\\b", re.I);
_RESUME_TASK = re.compile("\\b(?:un-?pause|resume)\\b", re.I);
PAUSE_KEYS = $.frozenset($.setOf("k", "space", "playpause"));
_PAUSE_NAMES = re.compile("pause|play", re.I);
NOT_PAUSED = "the task asks to pause and no line of this run pressed pause (the player's Pause button, k or Space on the player)";
export function pause_never_pressed(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let r, $t1, $t2;
  if ((!$.t(_PAUSE_TASK.search(($.t($t1 = task) ? $t1 : ""))) || $.t(_RESUME_TASK.search(($.t($t2 = task) ? $t2 : ""))))) {
    return null;
  }
  for (r of $.iter(lines)) {
    if (!$.t(r.ok)) {
      continue;
    }
    if ($.in_(r.verb, $.tup("click", "double", "drag", "hold"))) {
      return null;
    }
    if (($.eq(r.verb, "press") && $.t($.and_((() => { const $r = $.setOf(); for (const k of $.iter($.attr(r, "keys"))) { $r.add($m.casefold($.str(k))); } return $r; })(), PAUSE_KEYS)))) {
      return null;
    }
    if (($.eq(r.verb, "el_press") && $.t(_PAUSE_NAMES.search(_name(r.element))))) {
      return null;
    }
  }
  return NOT_PAUSED;
}
_HEADLINE_TASK = re.compile("\\b(?:headlines?|top\\s+stor(?:y|ies)|first\\s+(?:item|story|article|post|entry))\\b", re.I);
_OPENS_STORY = re.compile("\\b(?:open|click|tap|go\\s+to|visit|follow|read)\\b", re.I);
_QUOTED = re.compile("[\\\"“”‘’']([^\\\"“”‘’'\\n]{1,160})[\\\"“”‘’']");
_ADDRESS_VALUE = re.compile("^(?:[a-z][\\w+.-]*://)?[\\w.-]+(?::\\d+)?(/[^\\s?#]*)?(?:[?#]\\S*)?$", re.I);
_TITLE_SUFFIX = re.compile("\\s+[-–—|·:]\\s+");
HEADLINE_IS_PAGE_NAME = "the headline it names is the page's own name, not a headline: name the first headline under it";
export function _norm(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $m.casefold($m.join(" ", $m.split($.str(text))));
}
export function page_names(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let names, el, value, m, last, stem, title, $t1, $t2;
  names = $.setOf_();
  for (el of $.iter(rows)) {
    value = $.str(($.t($t1 = el.get("value")) ? $t1 : ""));
    if (($.in_(el.get("role"), $.tup("AXTextField", "AXComboBox", "AXSearchField")) && $.t((m = _ADDRESS_VALUE.match(value))))) {
      last = $.getitem($m.rsplit($m.rstrip(($.t($t2 = m.group(1)) ? $t2 : ""), "/"), "/", 1), -1);
      stem = ($.in_(".", last) ? $.getitem($m.rsplit(last, ".", 1), 0) : last);
      if ($.t(stem)) {
        names.add(_norm($m.replace($m.replace(stem, "-", " "), "_", " ")));
      }
    }
    if (($.eq(el.get("role"), "AXRadioButton") && $.eq($.str(el.get("value")), "1"))) {
      title = _name(el);
      if ($.t(title)) {
        names.add(_norm(title));
        names.add(_norm($.getitem($m.split(_TITLE_SUFFIX, title, 1), 0)));
      }
    }
  }
  names.discard("");
  return names;
}
export function headline_is_page_name(task, said, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, said, rows] = $.bindKw(arguments, ["task", "said", "rows"]);
  let quotes, names, hit, others, $t1, $t2, $t3, $t4, $t5;
  if ((!$.t(_HEADLINE_TASK.search(($.t($t1 = task) ? $t1 : ""))) || $.t(_OPENS_STORY.search(($.t($t2 = task) ? $t2 : ""))))) {
    return null;
  }
  quotes = $.sub((() => { const $r = $.setOf(); for (const q of $.iter(_QUOTED.findall(($.t($t3 = said) ? $t3 : "")))) { $r.add(_norm(q)); } return $r; })(), $.setOf(""));
  names = ($.t(quotes) ? page_names(rows) : $.setOf_());
  hit = $.and_(quotes, names);
  if (!$.t(hit)) {
    return null;
  }
  others = (() => { const $r = []; for (const el of $.iter(rows)) { if (!($.eq(el.get("role"), "AXStaticText") && !$.in_(_norm(($.t($t5 = el.get("value")) ? $t5 : ($.t($t4 = el.get("title")) ? $t4 : ""))), $.tup("", ...$.spread(hit))))) continue; $r.push(el); } return $r; })();
  return ($.t(others) ? HEADLINE_IS_PAGE_NAME : null);
}
export function written_done_check(...$args) {
  let [task, lines, rows_after, rows_before, answer, early] = $.params($args, ["task", "lines", "rows_after", "rows_before", "answer"], false, ["early"], false);
  if (answer === undefined) answer = "";
  if (early === undefined) early = false;
  let ok, rows, why, $t1;
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  rows = ($.t($t1 = rows_after) ? $t1 : []);
  if (((rows_after != null) && ((why = answer_unbacked(task, answer, rows)) != null))) {
    return why;
  }
  if (!$.any((function* ($first) { for (const r of $.iter($first)) { yield !$.in_(r.verb, SHOW_VERBS); } })($.iter(ok)))) {
    return null;
  }
  for (why of $.iter($.tup(((rows_after != null) ? unsent_text(task, lines, rows) : null), unsaved(task, lines), address_not_submitted(task, lines), name_not_committed(task, lines), ((rows_after != null) ? autocorrect_pending(lines, rows) : null), copy_not_pasted(task, lines, rows_after), menu_open(lines, rows_after), text_in_older_document(task, lines, rows_after), note_title_wrong(task, lines, rows_after), pause_never_pressed(task, lines), even_chord(task, lines), ((rows_after != null) ? same_page(task, rows_after, rows_before) : null), ((rows_after != null) ? address_unchanged(task, rows_after, rows_before) : null), ((rows_after != null) ? off_results_page(task, rows) : null), ((rows_after != null) ? ad_playing(task, rows) : null), ((rows_after != null) ? player_not_started(task, rows) : null), ((rows_after != null) ? count_mismatch(task, rows, rows_before) : null), ((rows_after != null) ? toggle_against_goal(task, rows) : null), ((rows_after != null) ? media_against_goal(task, rows) : null), player_toggle(task, ok), (((rows_after != null) && !$.t(early)) ? unpressed_commit(lines, rows, rows_before, task) : null), ((rows_after != null) ? find_bar_section(task, lines, rows) : null)))) {
    if ((why != null)) {
      return why;
    }
  }
  return null;
}
_TOGGLE_TASK = re.compile("\\b(?:show|hide|toggle|turn\\s+on|turn\\s+off|enable|disable)\\b", re.I);
export function even_chord(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let chords, keys, n, $t1;
  if (!$.t(_TOGGLE_TASK.search(task))) {
    return null;
  }
  chords = Counter((function* ($first) { for (const r of $.iter($first)) { if (!($.t(r.ok) && $.eq(r.verb, "press") && $.gt($.len($.attr(r, "keys")), 1))) continue; yield $.tuple($.attr(r, "keys")); } })($.iter(lines)));
  if ($.eq($.len(chords), 1)) {
    $t1 = $.unpack(chords.items(), 1);
    [keys, n] = $.unpack($t1[0], 2);
    if (($.ge(n, 2) && $.eq($.mod(n, 2, $.percent), 0))) {
      return ($.fmt($m.join("+", keys)) + " was pressed " + $.fmt(n) + " times: it may be back where it started");
    }
  }
  return null;
}
_BACK_TASK = re.compile("\\bgo\\s+back\\b|\\bprevious\\s+page\\b|\\bback\\s+to\\s+the\\s+(?:last|previous)\\b", re.I);
_PAGE_ROLES = $.frozenset($.setOf("AXWebArea", "webarea"));
export function _page(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let out, el, role, name, $t1;
  out = [];
  for (el of $.iter(rows)) {
    role = el.get("role");
    name = $m.casefold(_name(el));
    if (($.in_(role, FIELD_ROLES) && ($.in_("address", name) || $.in_("smart search", name)))) {
      $m.append(out, $.str(($.t($t1 = el.get("value")) ? $t1 : "")));
    } else if ($.in_(role, _PAGE_ROLES)) {
      $m.append(out, _name(el));
    }
  }
  return $.tuple((function* ($first) { for (const v of $.iter($first)) { if (!$.t(v)) continue; yield v; } })($.iter(out)));
}
export function same_page(task, rows_after, rows_before) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows_after, rows_before] = $.bindKw(arguments, ["task", "rows_after", "rows_before"]);
  let before, after;
  if ((!$.t(_BACK_TASK.search(task)) || (rows_before == null))) {
    return null;
  }
  [before, after] = $.unpack($.tup(_page(rows_before), _page(rows_after)), 2);
  if (($.t(before) && $.eq(before, after))) {
    return "the page is the same one the run started on: it did not go back";
  }
  return null;
}
_NAV_TASK = re.compile("\\b(?:open|go\\s+to|visit|navigate\\s+to|show\\s+me|take\\s+me\\s+to|bring\\s+up)\\b.*\\b(?:page|article|release|site|website|link|url|repo|wiki|post|profile|thread|issue)s?\\b|\\b(?:go\\s+to|visit|navigate\\s+to|open)\\s+(?:https?://)?[\\w-]+(?:\\.[\\w-]+)+", re.I);
export function _address(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let $t1;
  return $.tuple((function* ($first) { for (const el of $.iter($first)) { if (!($.in_(el.get("role"), FIELD_ROLES) && ($.in_("address", $m.casefold(_name(el))) || $.in_("smart search", $m.casefold(_name(el)))) && $.t(el.get("value")))) continue; yield $.str(($.t($t1 = el.get("value")) ? $t1 : "")); } })($.iter(rows)));
}
_SEARCH_ENGINE_TASK = re.compile("\\bsearch\\s+(?:on\\s+)?(google|bing|duckduckgo|youtube|wikipedia)\\b", re.I);
_RESULTS_PAGE = $.dictOf(["google", re.compile("google\\.[a-z.]+/search\\?", re.I)], ["bing", re.compile("bing\\.com/search\\?", re.I)], ["duckduckgo", re.compile("duckduckgo\\.com/\\?(?:.*&)?q=", re.I)], ["youtube", re.compile("youtube\\.com/results\\?", re.I)], ["wikipedia", re.compile("wikipedia\\.org/(?:w/index\\.php\\?search=|wiki/)", re.I)]);
export function off_results_page(task, rows_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows_after] = $.bindKw(arguments, ["task", "rows_after"]);
  let m, engine, addresses;
  m = _SEARCH_ENGINE_TASK.search(task);
  if (((m == null) || $.t(table_proof._JOINER.search(task)))) {
    return null;
  }
  engine = $m.casefold(m.group(1));
  addresses = _address(rows_after);
  if ((!$.t(addresses) || $.any((function* ($first) { for (const a of $.iter($first)) { yield $.getitem(_RESULTS_PAGE, engine).search(a); } })($.iter(addresses))))) {
    return null;
  }
  return ("the browser shows " + $.fmt($.slice($.getitem(addresses, 0), null, 80)) + ", not the " + $.fmt($m.title(engine)) + " results page the task searched");
}
export function address_unchanged(task, rows_after, rows_before) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows_after, rows_before] = $.bindKw(arguments, ["task", "rows_after", "rows_before"]);
  let before, after;
  if ((!$.t(_NAV_TASK.search(task)) || (rows_before == null))) {
    return null;
  }
  [before, after] = $.unpack($.tup(_address(rows_before), _address(rows_after)), 2);
  if (($.t(before) && $.eq(before, after))) {
    return ("the address is still " + $.fmt($.slice($.getitem(after, 0), null, 80)) + ", where the run started: no other page was opened");
  }
  return null;
}
_NUM = "(\\d+(?:[.,]\\d+)?)";
_SUM = re.compile(("\\b(?:add|plus|sum\\s+of)\\s+" + $.fmt(_NUM) + "\\s+(?:and|\\+|plus|to)\\s+" + $.fmt(_NUM) + "|" + $.fmt(_NUM) + "\\s*\\+\\s*" + $.fmt(_NUM)), re.I);
_PRODUCT = re.compile(($.fmt(_NUM) + "\\s*(?:times|fois|mal|por|x|\\*|×)\\s*" + $.fmt(_NUM) + "|\\bmultiply\\s+" + $.fmt(_NUM) + "\\s+(?:and|by)\\s+" + $.fmt(_NUM)), re.I);
_CALC_TASK = re.compile("\\bcalcul|\\brechner|\\bcalculadora", re.I);
_DISPLAY_ROLES = $.frozenset($.setOf("AXStaticText", "statictext"));
export function _numbers(m) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
  return (() => { const $r = []; for (const g of $.iter(m.groups())) { if (!(g != null)) continue; $r.push($.float($m.replace(g, ",", "."))); } return $r; })();
}
export function arithmetic_mismatch(task, rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, rows] = $.bindKw(arguments, ["task", "rows"]);
  let sums, products, a, b, want, shown, el, v, $t1, $t2, $t3;
  if (!$.t(_CALC_TASK.search(task))) {
    return null;
  }
  [sums, products] = $.unpack($.tup($.list(_SUM.finditer(task)), $.list(_PRODUCT.finditer(task))), 2);
  if (!$.eq(($.len(sums) + $.len(products)), 1)) {
    return null;
  }
  [a, b] = $.unpack(_numbers($.getitem(($.t($t1 = sums) ? $t1 : products), 0)), 2);
  want = ($.t(sums) ? $.add(a, b) : $.mul(a, b));
  shown = [];
  for (el of $.iter(rows)) {
    if ($.in_(el.get("role"), _DISPLAY_ROLES)) {
      v = $m.replace($m.replace($m.replace($.str(($.t($t3 = el.get("value")) ? $t3 : ($.t($t2 = el.get("title")) ? $t2 : ""))), "\u202f", ""), " ", ""), ",", ".");
      if ($.t(re.fullmatch("-?\\d+(?:\\.\\d+)?", v))) {
        $m.append(shown, $.float(v));
      }
    }
  }
  if ((!$.t(shown) || $.any((function* ($first) { for (const n of $.iter($first)) { yield $.lt($.abs($.sub(n, want)), 1e-09); } })($.iter(shown))))) {
    return null;
  }
  return ("Calculator shows " + $.fmt($.getitem(shown, -1), "g") + ", not " + $.fmt(want, "g"));
}
export const $set = (name, value) => {
  switch (name) {
    case "sent_evidence": sent_evidence = value; break;
    case "_strip_glue": _strip_glue = value; break;
    case "_key": _key = value; break;
    case "_glued": _glued = value; break;
    case "_only_opens": _only_opens = value; break;
    case "app_switch_task": app_switch_task = value; break;
    case "unnamed": unnamed = value; break;
    case "covered": covered = value; break;
    case "split_parts": split_parts = value; break;
    case "_shows_something": _shows_something = value; break;
    case "part_questions": part_questions = value; break;
    case "lowest": lowest = value; break;
    case "_counts": _counts = value; break;
    case "count_mismatch": count_mismatch = value; break;
    case "toggle_against_goal": toggle_against_goal = value; break;
    case "media_against_goal": media_against_goal = value; break;
    case "ad_playing": ad_playing = value; break;
    case "play_state": play_state = value; break;
    case "player_not_started": player_not_started = value; break;
    case "player_toggle": player_toggle = value; break;
    case "contradicts": contradicts = value; break;
    case "second_frame_reason": second_frame_reason = value; break;
    case "_name": _name = value; break;
    case "unsent_text": unsent_text = value; break;
    case "address_not_submitted": address_not_submitted = value; break;
    case "_is_address_typing": _is_address_typing = value; break;
    case "name_not_committed": name_not_committed = value; break;
    case "unsaved": unsaved = value; break;
    case "unpressed_commit": unpressed_commit = value; break;
    case "autocorrect_pending": autocorrect_pending = value; break;
    case "_answer_words": _answer_words = value; break;
    case "_row_words": _row_words = value; break;
    case "answer_unbacked": answer_unbacked = value; break;
    case "_flat": _flat = value; break;
    case "_copy_description": _copy_description = value; break;
    case "_row_texts": _row_texts = value; break;
    case "_xy": _xy = value; break;
    case "document_windows": document_windows = value; break;
    case "text_in_older_document": text_in_older_document = value; break;
    case "copy_not_pasted": copy_not_pasted = value; break;
    case "find_bar_section": find_bar_section = value; break;
    case "menu_open": menu_open = value; break;
    case "_inside": _inside = value; break;
    case "note_list_titles": note_list_titles = value; break;
    case "note_title_wrong": note_title_wrong = value; break;
    case "_rows": _rows = value; break;
    case "_edits_text": _edits_text = value; break;
    case "_title_is": _title_is = value; break;
    case "pause_never_pressed": pause_never_pressed = value; break;
    case "_norm": _norm = value; break;
    case "page_names": page_names = value; break;
    case "headline_is_page_name": headline_is_page_name = value; break;
    case "written_done_check": written_done_check = value; break;
    case "even_chord": even_chord = value; break;
    case "_page": _page = value; break;
    case "same_page": same_page = value; break;
    case "_address": _address = value; break;
    case "off_results_page": off_results_page = value; break;
    case "address_unchanged": address_unchanged = value; break;
    case "_numbers": _numbers = value; break;
    case "arithmetic_mismatch": arithmetic_mismatch = value; break;
    case "SECOND_FRAME_S": SECOND_FRAME_S = value; break;
    case "WRITTEN_DONE_FRAME_S": WRITTEN_DONE_FRAME_S = value; break;
    case "NOT_SENT_CLAIM": NOT_SENT_CLAIM = value; break;
    case "COMPOSE_OPENERS": COMPOSE_OPENERS = value; break;
    case "STALE_TABLE_S": STALE_TABLE_S = value; break;
    case "FRESH_FRAME_S": FRESH_FRAME_S = value; break;
    case "PART_PREFIX": PART_PREFIX = value; break;
    case "TOGGLE_ROLES": TOGGLE_ROLES = value; break;
    case "FIELD_ROLES": FIELD_ROLES = value; break;
    case "LINK_ROLES": LINK_ROLES = value; break;
    case "RETURN_KEYS": RETURN_KEYS = value; break;
    case "POINTER_VERBS": POINTER_VERBS = value; break;
    case "_ALNUM": _ALNUM = value; break;
    case "_GLUE_WORDS": _GLUE_WORDS = value; break;
    case "KEY_NAMES": KEY_NAMES = value; break;
    case "POSITIONS": POSITIONS = value; break;
    case "SWITCH_WORDS": SWITCH_WORDS = value; break;
    case "SWITCH_VERBS": SWITCH_VERBS = value; break;
    case "IN_APP_WORDS": IN_APP_WORDS = value; break;
    case "SWITCH_PHRASES": SWITCH_PHRASES = value; break;
    case "_NUMBER_WORDS": _NUMBER_WORDS = value; break;
    case "_NUMBER": _NUMBER = value; break;
    case "_TASK_NUMBER": _TASK_NUMBER = value; break;
    case "_TASK_QUANTITY": _TASK_QUANTITY = value; break;
    case "_SHOWN_COUNT": _SHOWN_COUNT = value; break;
    case "_GOAL_ON": _GOAL_ON = value; break;
    case "_GOAL_OFF": _GOAL_OFF = value; break;
    case "_ON_VALUES": _ON_VALUES = value; break;
    case "_OFF_VALUES": _OFF_VALUES = value; break;
    case "_WORD": _WORD = value; break;
    case "_NAME_STOP": _NAME_STOP = value; break;
    case "_AD_NEAR": _AD_NEAR = value; break;
    case "AD_PLAYING": AD_PLAYING = value; break;
    case "NOT_STARTED": NOT_STARTED = value; break;
    case "PLAY_STATE_REASONS": PLAY_STATE_REASONS = value; break;
    case "_PRESS_PLAYER_TASK": _PRESS_PLAYER_TASK = value; break;
    case "_SEND_TASK": _SEND_TASK = value; break;
    case "_DRAFT_NOUN": _DRAFT_NOUN = value; break;
    case "_SAVE_TASK": _SAVE_TASK = value; break;
    case "_SAVE_NAMES": _SAVE_NAMES = value; break;
    case "_COMMIT_NAMES": _COMMIT_NAMES = value; break;
    case "SEND_KEYS": SEND_KEYS = value; break;
    case "_GOTO_TASK": _GOTO_TASK = value; break;
    case "_ADDRESS_CHORDS": _ADDRESS_CHORDS = value; break;
    case "_NAME_TASK": _NAME_TASK = value; break;
    case "_NAME_FIELD_ROLES": _NAME_FIELD_ROLES = value; break;
    case "_WORD_TYPED": _WORD_TYPED = value; break;
    case "_EITHER_OR": _EITHER_OR = value; break;
    case "STATE_WORDS": STATE_WORDS = value; break;
    case "CHOICE_ROLES": CHOICE_ROLES = value; break;
    case "_ANSWER_WORD": _ANSWER_WORD = value; break;
    case "_COPY_INTO": _COPY_INTO = value; break;
    case "_SPACES": _SPACES = value; break;
    case "COMPARED_CHARS": COMPARED_CHARS = value; break;
    case "_NEW_DOCUMENT_TASK": _NEW_DOCUMENT_TASK = value; break;
    case "_ZOOM_BUTTON": _ZOOM_BUTTON = value; break;
    case "_WINDOW_STEP": _WINDOW_STEP = value; break;
    case "TEXT_IN_OLDER_DOCUMENT": TEXT_IN_OLDER_DOCUMENT = value; break;
    case "_SECTION_TASK": _SECTION_TASK = value; break;
    case "FIND_KEYS": FIND_KEYS = value; break;
    case "_FIND_STEP_KEYS": _FIND_STEP_KEYS = value; break;
    case "FIND_INERT_VERBS": FIND_INERT_VERBS = value; break;
    case "FIND_BAR_SECTION": FIND_BAR_SECTION = value; break;
    case "_MENU_OPENERS": _MENU_OPENERS = value; break;
    case "MENU_OPEN": MENU_OPEN = value; break;
    case "_NEW_NOTE_NAMED": _NEW_NOTE_NAMED = value; break;
    case "NOTE_TITLE_WRONG": NOTE_TITLE_WRONG = value; break;
    case "_PAUSE_TASK": _PAUSE_TASK = value; break;
    case "_RESUME_TASK": _RESUME_TASK = value; break;
    case "PAUSE_KEYS": PAUSE_KEYS = value; break;
    case "_PAUSE_NAMES": _PAUSE_NAMES = value; break;
    case "NOT_PAUSED": NOT_PAUSED = value; break;
    case "_HEADLINE_TASK": _HEADLINE_TASK = value; break;
    case "_OPENS_STORY": _OPENS_STORY = value; break;
    case "_QUOTED": _QUOTED = value; break;
    case "_ADDRESS_VALUE": _ADDRESS_VALUE = value; break;
    case "_TITLE_SUFFIX": _TITLE_SUFFIX = value; break;
    case "HEADLINE_IS_PAGE_NAME": HEADLINE_IS_PAGE_NAME = value; break;
    case "_TOGGLE_TASK": _TOGGLE_TASK = value; break;
    case "_BACK_TASK": _BACK_TASK = value; break;
    case "_PAGE_ROLES": _PAGE_ROLES = value; break;
    case "_NAV_TASK": _NAV_TASK = value; break;
    case "_SEARCH_ENGINE_TASK": _SEARCH_ENGINE_TASK = value; break;
    case "_RESULTS_PAGE": _RESULTS_PAGE = value; break;
    case "_NUM": _NUM = value; break;
    case "_SUM": _SUM = value; break;
    case "_PRODUCT": _PRODUCT = value; break;
    case "_CALC_TASK": _CALC_TASK = value; break;
    case "_DISPLAY_ROLES": _DISPLAY_ROLES = value; break;
    default: throw new $.AttributeError(name);
  }
};
