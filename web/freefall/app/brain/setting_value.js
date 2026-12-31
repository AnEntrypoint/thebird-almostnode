import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import { TYPE_CHECKING } from "../../py/typing.js";
import { MalformedDecision, Question } from "../decide/base.js";
export const __name__ = "freefall.brain.setting_value";
export let MAX_ROWS, NOT_LISTED, TEXT_ROLES, SENT_BACK, SETTING_TASK, CONTROL_STATE, FEEDBACK, NOT_STATE, ROW_HINT;
MAX_ROWS = 60;
NOT_LISTED = "not listed";
TEXT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXStaticText", "AXSecureTextField");
SENT_BACK = 2;
SETTING_TASK = Question($.kw({ name: "setting_task", kind: "predicate", instructions: "Does the task ask to turn a setting, switch, checkbox or option on or off, to choose a value for one (a mode, a theme, a position, a size), or to make sure one already has a value? No for a question that only asks what a setting is now (for example: is this Mac in dark mode?), no for a task that only opens, finds, shows or reads something, and no for typing, sending, moving or editing content." }));
CONTROL_STATE = Question($.kw({ name: "control_state", kind: "predicate", instructions: "The text gives a task and one control read from the app on screen through accessibility, with its current value. For a switch or checkbox 1 means on and 0 off; for a radio button 1 means selected. Is this control now in the state the task asks for?" }));
export function control_row(count) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [count] = $.bindKw(arguments, ["count"]);
  return Question($.kw({ name: "control_row", kind: "choice", instructions: ("The text lists controls read from the app on screen through accessibility, numbered, each with its current value. Which number is the control whose state the task asks to set? Answer \"" + $.fmt(NOT_LISTED) + "\" when none of them is that control."), options: $.add((() => { const $r = []; for (const i of $.iter($.range(1, $.add(count, 1)))) { $r.push($.str(i)); } return $r; })(), [NOT_LISTED]) }));
}
export function numbered(options) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [options] = $.bindKw(arguments, ["options"]);
  return $m.join("\n", (function* ($first) { for (const [i, row] of $.iter($first)) { yield ($.fmt(i) + ". " + $.fmt(row)); } })($.iter($.enumerate(options, 1))));
}
export function rows(elements) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [elements] = $.bindKw(arguments, ["elements"]);
  let out, el, role, value, name, line, $t1, $t2;
  out = [];
  for (el of $.iter(elements)) {
    [role, value] = $.unpack($.tup($.str(($.t($t1 = el.get("role")) ? $t1 : "")), el.get("value")), 2);
    name = $.next((function* ($first) { for (const k of $.iter($first)) { if (!$.t(el.get(k))) continue; yield $.str($.getitem(el, k)); } })($.iter($.tup("title", "label", "help", "id"))), "");
    if ((!$.t(name) || $.in_(value, $.tup(null, "")) || $.in_(role, TEXT_ROLES))) {
      continue;
    }
    line = ($.fmt(($.t($t2 = $m.lower($m.removeprefix(role, "AX"))) ? $t2 : "control")) + " \"" + $.fmt($.slice(name, null, 80)) + "\" = " + $.fmt($.slice($.str(value), null, 40)));
    if (!$.in_(line, out)) {
      $m.append(out, line);
    }
  }
  return $.slice(out, null, MAX_ROWS);
}
export function* _ask(brain, question, text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain, question, text] = $.bindKw(arguments, ["brain", "question", "text"]);
  let a, DECIDE_TIMEOUT_S, $t1, $t2, $t3;
  DECIDE_TIMEOUT_S = $.module("freefall.brain.loop").DECIDE_TIMEOUT_S;
  $t1 = asyncio.timeout(DECIDE_TIMEOUT_S);
  yield* $t1.__aenter__();
  $t2 = true;
  try {
    [a] = $.unpack((yield* brain.decider.decide([question], $.kw({ text }))), 1);
  } catch ($e3) {
    $t2 = false;
    if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
  } finally {
    if ($t2) yield* $t1.__aexit__(null, null, null);
  }
  return a;
}
export function _app_switch(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let apps, table, done_proof, table_proof, $t1;
  done_proof = $.module("freefall.brain.done_proof");
  table_proof = $.module("freefall.brain.table_proof");
  apps = (() => { const $r = []; for (const r of $.iter($.attr(table_proof.record_for(brain), "lines"))) { if (!($.eq(r.verb, "open") && $.t(r.ok))) continue; $r.push(r.text); } return $r; })();
  table = brain.table;
  if (((table != null) && $.isinstance(table.app, $.str))) {
    $m.append(apps, table.app);
  }
  return done_proof.app_switch_task($.str(($.t($t1 = brain.task) ? $t1 : "")), apps);
}
export function* is_setting_task(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let a, exc, $t1, $t2;
  if (((brain._setting_task == null) && $m.endswith($m.rstrip($.str(($.t($t1 = brain.task) ? $t1 : ""))), "?"))) {
    brain._setting_task = false;
  }
  if (((brain._setting_task == null) && $.t(_app_switch(brain)))) {
    brain._setting_task = false;
    brain._log("setting_check", $.kw({ ok: null, why: "an app-switch task" }));
  }
  if ((brain._setting_task == null)) {
    try {
      a = (yield* _ask(brain, SETTING_TASK, ("Task: " + $.fmt(brain.task))));
      brain._setting_task = ((a.probability != null) && $.gt(a.probability, 0.5));
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        brain._log("setting_check", $.kw({ ok: null, why: ("setting_task failed: " + $.fmt($.type(exc).__name__)) }));
        return false;
      } else {
        throw $e2;
      }
    }
  }
  return brain._setting_task;
}
export function* unconfirmed(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let elements, options, why, task, question, listing, pick, n, row, state, exc, p, ok, $t1, $t2;
  if (((brain.decider == null) || $.t(brain.cfg.dry_run) || !$.t((yield* is_setting_task(brain))))) {
    return null;
  }
  elements = (yield* brain.read_controls());
  if ((elements == null)) {
    brain._log("setting_unread");
    return null;
  }
  options = rows(elements);
  if (!$.t(options)) {
    why = "no control with a readable value is on screen";
    brain._log("setting_check", $.kw({ ok: false, why }));
    return why;
  }
  task = ("Task: " + $.fmt(brain.task));
  try {
    [question, listing] = $.unpack($.tup(control_row($.len(options)), ($.fmt(task) + "\nControls:\n" + $.fmt(numbered(options)))), 2);
    try {
      pick = (yield* _ask(brain, question, listing));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, MalformedDecision)) {
        pick = (yield* _ask(brain, question, listing));
      } else {
        throw $e1;
      }
    }
    n = ($m.isdigit($.str(pick.choice)) ? $.int(pick.choice) : 0);
    row = (($.le(1, n) && $.le(n, $.len(options))) ? $.getitem(options, $.sub(n, 1)) : null);
    if ((row == null)) {
      why = "the control the task names is not on screen";
      brain._log("setting_check", $.kw({ ok: false, why, rows: $.len(options) }));
      return why;
    }
    state = (yield* _ask(brain, CONTROL_STATE, ($.fmt(task) + "\nControl: " + $.fmt(row))));
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.Exception)) {
      exc = $e;
      why = ("the control could not be checked (" + $.fmt($.type(exc).__name__) + ")");
      brain._log("setting_check", $.kw({ ok: false, why }));
      return why;
    } else {
      throw $e2;
    }
  }
  p = state.probability;
  ok = ((p != null) && $.gt(p, 0.5));
  brain._log("setting_check", $.kw({ ok, row, p }));
  return ($.t(ok) ? null : ($.fmt(row) + $.fmt(NOT_STATE)));
}
FEEDBACK = "You wrote done, but the control the task asks to set does not read as done: {why}. Open the control itself, set it, and check its value before you write done.";
NOT_STATE = " is not the state the task asks for";
ROW_HINT = " It is listed: press #{n} {row}, then check it reads as the task asks.";
export function row_hint(why, table) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why, table] = $.bindKw(arguments, ["why", "table"]);
  let row, hits;
  if ((!$m.endswith(why, NOT_STATE) || !$.t(table))) {
    return "";
  }
  row = $.slice(why, null, $.neg($.len(NOT_STATE)));
  hits = (() => { const $r = []; for (const [n, el] of $.iter(table.items())) { if (!($.isinstance(el, $.dict) && $.eq(rows([el]), [row]))) continue; $r.push(n); } return $r; })();
  return ($.eq($.len(hits), 1) ? $m.format(ROW_HINT, $.kw({ n: $.getitem(hits, 0), row })) : "");
}
export const $set = (name, value) => {
  switch (name) {
    case "control_row": control_row = value; break;
    case "numbered": numbered = value; break;
    case "rows": rows = value; break;
    case "_ask": _ask = value; break;
    case "_app_switch": _app_switch = value; break;
    case "is_setting_task": is_setting_task = value; break;
    case "unconfirmed": unconfirmed = value; break;
    case "row_hint": row_hint = value; break;
    case "MAX_ROWS": MAX_ROWS = value; break;
    case "NOT_LISTED": NOT_LISTED = value; break;
    case "TEXT_ROLES": TEXT_ROLES = value; break;
    case "SENT_BACK": SENT_BACK = value; break;
    case "SETTING_TASK": SETTING_TASK = value; break;
    case "CONTROL_STATE": CONTROL_STATE = value; break;
    case "FEEDBACK": FEEDBACK = value; break;
    case "NOT_STATE": NOT_STATE = value; break;
    case "ROW_HINT": ROW_HINT = value; break;
    default: throw new $.AttributeError(name);
  }
};
