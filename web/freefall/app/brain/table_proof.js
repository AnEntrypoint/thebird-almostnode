import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as os from "../../py/os.js";
import * as re from "../../py/re.js";
import { Counter } from "../../py/collections.js";
import { element_names } from "../commands.js";
import { LAYERS } from "../elements.js";
import { parse } from "../../py/urllib.js";
export const __name__ = "freefall.brain.table_proof";
export let PROOF_P, SHADOW, PROVABLE_VERBS, COMMIT_KEYS, TEXT_ROLES, LOADING, LINK_ROLES, NAME_KEYS, ROW_KEYS, SKIP, STEP_VERBS, ARTICLES, KINDS, RISKY, _WORD, Ran, Record, PAUSE_TASK, UNPAUSE_TASK, _PLAYER_BUTTON, _BUTTON_ROLES, _NEAR, _JOINER, _PAUSE_STEP_VERBS, _SEARCH_TASK, _QUERY_KEYS, _ADDRESS_ROLES, _AND_MORE, _ENGINE_HOSTS;
PROOF_P = 0.95;
SHADOW = $.eq($m.lower($m.strip(os.environ.get("FREEFALL_TABLE_PROOF", ""))), "shadow");
PROVABLE_VERBS = $.setOf("el_press", "el_type", "el_focus", "type", "press");
COMMIT_KEYS = $.setOf("return", "enter");
TEXT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField", "field", "combobox", "document", "password", "password text", "terminal");
LOADING = re.compile("\\b(loading|thinking|working|generating|searching|please wait|stop generating|in progress|chargement|cargando|carregando|caricamento|wird geladen)\\b", re.I);
LINK_ROLES = $.setOf("AXLink", "link");
NAME_KEYS = $.tup("title", "label", "placeholder", "id");
ROW_KEYS = $.tup("role", "title", "label", "placeholder", "id", "value");
SKIP = $.frozenset($m.split("\n    a an the and or then also now please just into in on onto of for to from with by at it its this that\n    these those my me i you your our there here up down\n    type typed typing enter entered write press pressed hit click clicked tap choose chose pick select selected\n    open opened go show find search searched look use make set put fill change\n    button buttons field fields box menu item items link tab tabs option options list window page bar\n    text label entry result results\n    "));
STEP_VERBS = $.frozenset($m.split("\n    type enter write press hit click tap choose pick select open go search find look show set turn switch\n    toggle check uncheck fill add create rename move change make put use sort filter scroll zoom play pause\n    mark star pin save copy paste drag expand collapse view visit navigate start stop run launch\n    "));
ARTICLES = $.frozenset($m.split("a an the this that these those my your our its"));
KINDS = $.frozenset($m.split("button buttons field fields box menu item items link tab tabs bar list window page"));
RISKY = $.frozenset($m.split("\n    send sent sends reply forward email mail message post publish share tweet submit\n    delete deleted remove erase trash empty clear wipe discard uninstall reset format\n    pay paid payment buy bought purchase order checkout transfer donate subscribe unsubscribe\n    sign login log password passcode credential credentials card account install\n    accept approve allow confirm agree grant quit shutdown restart close cancel\n    envoyer envoie envoyez supprimer supprime payer acheter commander partager publier répondre transférer\n    enviar envía envie eliminar elimina borrar borra pagar paga comprar compra pedir compartir publicar responder\n    apagar excluir exclua responda\n    inviare invia inviate eliminare cancellare cancella pagare compra comprare ordinare condividere pubblicare\n    rispondere\n    senden sende sendet löschen lösche bezahlen bezahle zahlen kaufen kaufe bestellen bestelle teilen\n    veröffentlichen antworten\n    "));
_WORD = re.compile("\\w+", re.UNICODE);
export function words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return ($.isinstance(text, $.str) ? _WORD.findall($m.casefold(text)) : []);
}
Ran = $.cls(class Ran extends $.PyObject {
});
$.dataclass(Ran, [["turn"], ["verb"], ["ok"], ["asked"], ["element", null], ["text", ""], ["keys", $.tup()], ["table", null], ["copied", ""], ["menu", ""]], {});
Ran.__module__ = "freefall.brain.table_proof";
Record = $.cls(class Record extends $.PyObject {
  same_task(task) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
    const self = this;
    return (!$.t(self.changed) && ((self.task == null) || $.eq(self.task, task)));
  }
  note(turn, cmd, verdict, error, table, task, observed) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [turn, cmd, verdict, error, table, task, observed] = $.bindKw(arguments, ["turn", "cmd", "verdict", "error", "table", "task", "observed"]);
    if (task === undefined) task = "";
    if (observed === undefined) observed = null;
    const self = this;
    let a, el, m, $t1;
    if (($.t($.attr(self, "lines")) && $.lt(turn, $.getitem($.attr(self, "lines"), -1).turn))) {
      $m.clear($.attr(self, "lines"));
      [self.task, self.changed] = $.unpack($.tup(null, false), 2);
    }
    if (((self.task != null) && !$.eq(task, self.task))) {
      self.changed = true;
    }
    self.task = task;
    a = ($.isinstance($.getattr(cmd, "args", null), $.dict) ? cmd.args : $.dictOf());
    el = a.get("element");
    $m.append($.attr(self, "lines"), Ran($.kw({ turn, verb: cmd.verb, ok: (error == null), asked: $.bool(($.t($t1 = $.getattr(verdict, "confirmed", false)) ? $t1 : $.getattr(verdict, "force", false))), element: ($.isinstance(el, $.dict) ? el : null), text: ($.isinstance(a.get("text"), $.str) ? $.getitem(a, "text") : ""), keys: $.tuple((function* ($first) { for (const k of $.iter($first)) { if (!$.isinstance(k, $.str)) continue; yield k; } })($.iter(a.get("keys", $.tup())))), table, menu: (($.isinstance(observed, $.dict) && $.isinstance((m = observed.get("menu")), $.str)) ? m : "") })));
  }
});
$.dataclass(Record, [["lines", null, () => $.call($.list)], ["task", null], ["changed", false], ["decider_failed", false]], {});
Record.__module__ = "freefall.brain.table_proof";
export function all_ran(confirmed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [confirmed] = $.bindKw(arguments, ["confirmed"]);
  return $.all((function* ($first) { for (const c of $.iter($first)) { yield $m.startswith($.getitem($m.rsplit(c, " (", 1), -1), "ok"); } })($.iter(confirmed)));
}
export function mark(brain, proved) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain, proved] = $.bindKw(arguments, ["brain", "proved"]);
  $.setitem($.attrs(brain), "_table_proved", proved);
}
export function decided_by(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  return ($.t($.attrs(brain).get("_table_proved")) ? "table_proof" : "step_done");
}
export function record_for(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let rec, $t1;
  rec = $.attrs(brain).get("_table_proof");
  if ((rec == null)) {
    $t1 = Record();
    rec = $t1;
    $.setitem($.attrs(brain), "_table_proof", $t1);
  }
  return rec;
}
export function new_run(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  $.setitem($.attrs(brain), "_table_proof", Record());
}
export function decision_failed(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  record_for(brain).decider_failed = true;
}
export function _sig(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return $.tuple((function* ($first) { for (const k of $.iter($first)) { yield el.get(k); } })($.iter(ROW_KEYS)));
}
export function _name_sig(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return $.tup(el.get("role"), ...$.spread((function* ($first) { for (const k of $.iter($first)) { yield el.get(k); } })($.iter(NAME_KEYS))));
}
export function _row_words(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let out, k;
  out = $.setOf_();
  for (k of $.iter($.tup("title", "label", "placeholder", "value"))) {
    out.update(words(el.get(k)));
  }
  return out;
}
export function _phrase_in(name_words, task_words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name_words, task_words] = $.bindKw(arguments, ["name_words", "task_words"]);
  let n;
  n = $.len(name_words);
  return ($.gt(n, 0) && $.any((function* ($first) { for (const i of $.iter($first)) { yield $.eq($.slice(task_words, i, $.add(i, n)), name_words); } })($.iter($.range($.add($.sub($.len(task_words), n), 1))))));
}
export function _full(t, width, height) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t, width, height] = $.bindKw(arguments, ["t", "width", "height"]);
  let $t1, $t2;
  return ($.t($t2 = (t != null)) ? ($.t($t1 = !$.t(t.truncated)) ? t.fits(width, height) : $t1) : $t2);
}
export function steps(tw) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tw] = $.bindKw(arguments, ["tw"]);
  let head, out, i, w, named;
  head = [];
  out = [];
  for ([i, w] of $.iter($.enumerate(tw))) {
    named = (($.gt(i, 0) && $.in_($.getitem(tw, $.sub(i, 1)), ARTICLES)) || ($.lt($.add(i, 1), $.len(tw)) && $.in_($.getitem(tw, $.add(i, 1)), KINDS)));
    if (($.in_(w, STEP_VERBS) && !$.t(named))) {
      $m.append(out, $.tup(w, []));
    } else if ((!$.in_(w, SKIP) || ($.in_(w, STEP_VERBS) && $.t(named)))) {
      $m.append(($.t(out) ? $.getitem($.getitem(out, -1), 1) : head), w);
    }
  }
  return $.tup(head, out);
}
export function submits_typing(lines, acting_turn) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, acting_turn] = $.bindKw(arguments, ["lines", "acting_turn"]);
  let typed, r;
  typed = false;
  for (r of $.iter(lines)) {
    if ($.in_(r.verb, $.tup("el_type", "type"))) {
      typed = true;
    } else if ($.in_(r.verb, $.tup("el_press", "press"))) {
      if (($.t(typed) && $.eq(r.turn, acting_turn))) {
        return true;
      }
      if (($.eq(r.verb, "el_press") || $.le($.setOf_($.attr(r, "keys")), COMMIT_KEYS))) {
        typed = false;
      }
    }
  }
  return false;
}
export function risky_task(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let MILD, risky, $t1, $t2;
  MILD = $.module("freefall.decide.local").MILD;
  risky = $.module("freefall.decide.local").risky;
  return ($.t($t2 = $.bool($.and_(RISKY, $.setOf_(words(task))))) ? $t2 : ($.t($t1 = risky(task)) ? $t1 : $.bool(MILD.search(task))));
}
PAUSE_TASK = re.compile("\\bpause\\b", re.IGNORECASE);
UNPAUSE_TASK = re.compile("\\b(?:play|resume|unpause)\\b", re.IGNORECASE);
_PLAYER_BUTTON = re.compile("^\\s*(pause|play)\\b(?:\\s*\\([^)]*\\)|\\s+keyboard shortcut\\b.*)?\\s*$", re.IGNORECASE);
_BUTTON_ROLES = $.frozenset($.setOf("AXButton", "button"));
_NEAR = 12;
export function player_state(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let m, $t1, $t2;
  if (((el == null) || !$.in_(el.get("role"), _BUTTON_ROLES))) {
    return null;
  }
  m = _PLAYER_BUTTON.match($.str(($.t($t2 = el.get("title")) ? $t2 : ($.t($t1 = el.get("label")) ? $t1 : ""))));
  return ($.t(m) ? $m.casefold(m.group(1)) : null);
}
_JOINER = re.compile("[,;]|\\b(?:and|then|also|after|afterwards|before|plus|et|puis|ensuite|apr[eè]s|y|luego|despu[eé]s|und|dann|danach|e|poi|depois)\\b", re.IGNORECASE);
_PAUSE_STEP_VERBS = $.frozenset($.setOf("pause", "press", "click", "hit", "tap"));
export function pause_is_whole_task(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let own;
  if ((!$.t(PAUSE_TASK.search(task)) || $.t(UNPAUSE_TASK.search(task)) || $.t(risky_task(task)))) {
    return false;
  }
  if (($.t(_JOINER.search(task)) || $.any((function* ($first) { for (const r of $.iter($first)) { yield r.asked; } })($.iter(lines))))) {
    return false;
  }
  own = $.getitem(steps(words(task)), 1);
  return ($.bool(own) && $.all((function* ($first) { for (const [verb, _] of $.iter($first)) { yield $.in_(verb, _PAUSE_STEP_VERBS); } })($.iter(own))));
}
export function pause_proved(task, lines, rows_after, turn) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows_after, turn] = $.bindKw(arguments, ["task", "lines", "rows_after", "turn"]);
  if (turn === undefined) turn = null;
  let player, last, x, y;
  if (!$.t(pause_is_whole_task(task, lines))) {
    return false;
  }
  player = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.t(r.ok) && $.eq(r.verb, "el_press") && (player_state(r.element) != null))) continue; $r.push(r); } return $r; })();
  if ((!$.t(player) || !$.eq(player_state($.getitem(player, -1).element), "pause"))) {
    return false;
  }
  last = $.getitem(player, -1);
  if (((turn != null) && !$.eq(last.turn, turn))) {
    return false;
  }
  if ($.any((function* ($first) { for (const el of $.iter($first)) { yield $.eq(player_state(el), "pause"); } })($.iter(rows_after)))) {
    return false;
  }
  [x, y] = $.unpack($.tup(last.element.get("x"), last.element.get("y")), 2);
  if ((!$.isinstance(x, $.or_($.int, $.float)) || !$.isinstance(y, $.or_($.int, $.float)))) {
    return false;
  }
  return $.any((function* ($first) { for (const el of $.iter($first)) { yield ($.eq(player_state(el), "play") && $.isinstance(el.get("x"), $.or_($.int, $.float)) && $.isinstance(el.get("y"), $.or_($.int, $.float)) && $.le($.abs($.sub($.getitem(el, "x"), x)), _NEAR) && $.le($.abs($.sub($.getitem(el, "y"), y)), _NEAR)); } })($.iter(rows_after)));
}
export function prove(...$args) {
  let [task, lines, turn, after, frame, clean, same_task, decider_ok] = $.params($args, ["task", "lines", "turn", "after", "frame"], false, ["clean", "same_task", "decider_ok"], false);
  if (clean === undefined) clean = true;
  if (same_task === undefined) same_task = true;
  if (decider_ok === undefined) decider_ok = true;
  let tw, content, acting, r, last, before, rows_after, rows_before, el, names_after, kept, acted, acted_sigs, same, name, covered, verb, own, old, shown, s, missing, $t1, $t2;
  tw = words(task);
  content = (() => { const $r = []; for (const w of $.iter($.dict.fromkeys(tw))) { if (!!$.in_(w, SKIP)) continue; $r.push(w); } return $r; })();
  if (!$.t(content)) {
    return "the task has no word a table can show";
  }
  if ($.t(risky_task(task))) {
    return "the task sends, deletes, pays or signs in";
  }
  if (!$.t(clean)) {
    return "a line of this task was refused, denied or skipped";
  }
  if (!$.t(same_task)) {
    return "the task text changed during the run";
  }
  if (!$.t(decider_ok)) {
    return "the decision model failed in this run";
  }
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield r.asked; } })($.iter(lines)))) {
    return "a line of this task was asked about";
  }
  if (((frame != null) && $.t(_full(after, frame.width, frame.height)) && $.ge(after.frame_seq, frame.seq) && $.t(pause_proved(task, lines, $.list(after.elements.values()), $.sub(turn, 1))))) {
    return null;
  }
  acting = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.eq(r.turn, $.sub(turn, 1))) continue; $r.push(r); } return $r; })();
  if (!$.t(acting)) {
    return "no line ran in the last turn";
  }
  if ($.any((function* ($first) { for (const r of $.iter($first)) { yield r.asked; } })($.iter(lines)))) {
    return "a line of this task was asked about";
  }
  if (!$.all((function* ($first) { for (const r of $.iter($first)) { yield r.ok; } })($.iter(acting)))) {
    return "a line of the last turn failed";
  }
  for (r of $.iter(acting)) {
    if ((!$.in_(r.verb, PROVABLE_VERBS) || ($.eq(r.verb, "press") && !$.le($.setOf_($.attr(r, "keys")), COMMIT_KEYS)))) {
      return ("the last turn ran a " + $.fmt(r.verb) + " line");
    }
    if (($.in_(r.verb, $.tup("el_press", "el_type", "el_focus")) && (r.element == null))) {
      return "an element line without its row";
    }
  }
  last = $.getitem(acting, -1);
  if ($.eq(last.verb, "press")) {
    return ($.t(_search_shown(task, lines, after, frame)) ? null : "the last line was Return: the page may still load");
  }
  if (!$.eq(last.verb, "el_press")) {
    return "the last turn ended on typing";
  }
  if (((last.element != null) && $.in_(last.element.get("role"), LINK_ROLES))) {
    if ($.t(_search_shown(task, lines, after, frame))) {
      return null;
    }
    return "the last line pressed a link: the page may still load";
  }
  before = $.getitem(acting, 0).table;
  if (((frame == null) || !$.t(_full(after, frame.width, frame.height)))) {
    return "no full table for the judged frame";
  }
  if ($.lt(after.frame_seq, frame.seq)) {
    return "the table is older than the frame";
  }
  if ((!$.t(_full(before, after.width, after.height)) || $.any((function* ($first) { for (const r of $.iter($first)) { yield (r.table !== before); } })($.iter(acting))))) {
    return "no full table for the last turn";
  }
  if (($.eq(after.table, before.table) && $.eq(after.frame_seq, before.frame_seq))) {
    return "the table was not read again after the last turn";
  }
  rows_after = $.list(after.elements.values());
  rows_before = $.list(before.elements.values());
  for (el of $.iter(rows_after)) {
    if (($.in_(el.get("layer"), LAYERS) || $.t(el.get("dialog")))) {
      return "a menu, sheet or dialog is open";
    }
    if ($.any((function* ($first) { for (const k of $.iter($first)) { yield LOADING.search($.str(($.t($t1 = el.get(k)) ? $t1 : ""))); } })($.iter($.tup("title", "label", "value", "help"))))) {
      return "a row says the app is still loading or working";
    }
  }
  names_after = Counter((function* ($first) { for (const el of $.iter($first)) { yield _name_sig(el); } })($.iter(rows_after)));
  kept = $.sum((function* ($first) { for (const el of $.iter($first)) { if (!$.gt($.getitem(names_after, _name_sig(el)), 0)) continue; yield 1; } })($.iter(rows_before)));
  if ($.lt($.mul(kept, 2), $.len(rows_before))) {
    return "the window's controls changed";
  }
  acted = (() => { const $r = []; for (const r of $.iter(lines)) { if (!(r.element != null)) continue; $r.push(r); } return $r; })();
  acted_sigs = (() => { const $r = $.setOf(); for (const r of $.iter(acted)) { $r.add(_name_sig(r.element)); } return $r; })();
  for (r of $.iter(lines)) {
    if (($.eq(r.verb, "el_type") && (r.element != null) && $.t($m.strip(r.text)))) {
      same = (() => { const $r = []; for (const el of $.iter(rows_after)) { if (!$.eq(_name_sig(el), _name_sig(r.element))) continue; $r.push(el); } return $r; })();
      if (($.t(same) && !$.any((function* ($first) { for (const el of $.iter($first)) { yield $.in_($m.casefold($m.strip(r.text)), $m.casefold($.str(($.t($t2 = el.get("value")) ? $t2 : "")))); } })($.iter(same))))) {
        return "a typed field does not hold the typed text";
      }
    }
  }
  for (el of $.iter($.add(rows_before, rows_after))) {
    for (name of $.iter(element_names(el))) {
      if (($.t(_phrase_in(words(name), tw)) && !$.in_(_name_sig(el), acted_sigs))) {
        return ("the task names a control this task did not use (" + $.fmt($.len(words(name))) + " words)");
      }
    }
  }
  covered = $.setOf_();
  for (r of $.iter(lines)) {
    covered.update(words(r.text));
    covered.update((function* ($first) { for (const k of $.iter($first)) { yield $m.casefold(k); } })($.iter($.attr(r, "keys"))));
    if ((r.element != null)) {
      for (name of $.iter(element_names(r.element))) {
        covered.update(words(name));
      }
    }
  }
  for ([verb, own] of $.iter($.getitem(steps(tw), 1))) {
    if (!$.t(own)) {
      return ("the step \"" + $.fmt(verb) + "\" names nothing to check");
    }
    if (!$.le($.setOf_(own), covered)) {
      return ("the step \"" + $.fmt(verb) + "\" names something this task did not act on");
    }
  }
  old = Counter((function* ($first) { for (const el of $.iter($first)) { yield _sig(el); } })($.iter(rows_before)));
  shown = $.setOf_();
  for (el of $.iter(rows_after)) {
    s = _sig(el);
    if ($.gt($.getitem(old, s), 0)) {
      $.setitem(old, s, $.getitem(old, s) - 1);
      continue;
    }
    if (($.in_(el.get("role"), TEXT_ROLES) || $.in_(_name_sig(el), acted_sigs))) {
      continue;
    }
    shown = $.ior(shown, _row_words(el));
  }
  missing = (() => { const $r = []; for (const w of $.iter(content)) { if (!(!$.in_(w, covered) && !$.in_(w, shown))) continue; $r.push(w); } return $r; })();
  if ($.t(missing)) {
    return ($.fmt($.len(missing)) + " task word(s) not on screen");
  }
  if (!$.t($.and_(shown, $.setOf_(content)))) {
    return "no new or changed row shows the task's words";
  }
  if ($.t(submits_typing(lines, $.sub(turn, 1)))) {
    return "a press after typing may load a page";
  }
  return null;
}
export function* race(decide, table, check, log) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [decide, table, check, log] = $.bindKw(arguments, ["decide", "table", "check", "log"]);
  let decision, proof, first, why, exc, answers, p, t, $t1, $t2, $t3;
  if ((table == null)) {
    return $.tup(false, (yield* decide()));
  }
  decision = asyncio.ensure_future(decide());
  proof = asyncio.ensure_future(table());
  try {
    yield* asyncio.wait($.setOf(decision, proof), $.kw({ return_when: asyncio.FIRST_COMPLETED }));
    first = ($.t($t1 = proof.done()) ? !$.t(decision.done()) : $t1);
    if (!$.t(proof.done())) {
      proof.cancel();
      yield* asyncio.gather(proof, $.kw({ return_exceptions: true }));
      why = "the decision answered first";
    } else if ((proof.exception() != null)) {
      why = "the table could not be read";
    } else {
      try {
        why = check(proof.result());
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, $.Exception)) {
          exc = $e;
          why = ("the proof failed: " + $.fmt($.type(exc).__name__));
        } else {
          throw $e2;
        }
      }
    }
    if (((why == null) && $.t(first) && !$.t(SHADOW))) {
      decision.cancel();
      yield* asyncio.gather(decision, $.kw({ return_exceptions: true }));
      log($.kw({ proved: true, shadow: false }));
      return $.tup(true, null);
    }
    answers = (yield* decision);
    p = ($.t(answers) ? $.getitem(answers, 0).probability : null);
    log($.kw({ proved: (why == null), shadow: SHADOW, reason: why, decision_p: p }));
    return $.tup(false, answers);
  } catch ($e3) {
    const $e = $.exc($e3);
    if ($.isinstance($e, $.BaseException)) {
      for (t of $.iter($.tup(decision, proof))) {
        t.cancel();
      }
      throw $e;
    } else {
      throw $e3;
    }
  }
}
_SEARCH_TASK = re.compile("^\\s*(?:please\\s+)?(?P<verb>search|look\\s+up|google)\\b(?:\\s+(?:on\\s+)?(?P<site>(?:this|the)\\s+(?:site|page|web\\s*site))|\\s+(?:on\\s+)?(?P<engine>google|bing|duckduckgo)|\\s+(?:on\\s+)?the\\s+web)?\\s+(?:for\\s+)?(?P<q>.+?)\\s*[.!]?\\s*$", re.I);
_QUERY_KEYS = $.tup("q", "query", "search", "search_query", "s", "p", "k", "text", "term", "keyword", "keywords", "wd");
_ADDRESS_ROLES = $.frozenset($.setOf("AXTextField", "AXComboBox", "textfield", "combobox"));
_AND_MORE = re.compile("\\b(?:and|then)\\b", re.I);
_ENGINE_HOSTS = $.dictOf(["google", "google."], ["bing", "bing.com"], ["duckduckgo", "duckduckgo.com"]);
export function _address_value(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let names, value, $t1;
  if ((!$.isinstance(el, $.dict) || !$.in_(el.get("role"), _ADDRESS_ROLES))) {
    return null;
  }
  names = $m.casefold($m.join(" ", (function* ($first) { for (const k of $.iter($first)) { yield $.str(($.t($t1 = el.get(k)) ? $t1 : "")); } })($.iter($.tup("id", "label", "title", "placeholder")))));
  if ((!$.in_("address", names) && !$.in_("smart search field", names))) {
    return null;
  }
  value = el.get("value");
  if ((!$.isinstance(value, $.str) || !$.t($m.strip(value)) || $.in_(" ", $m.strip(value)))) {
    return null;
  }
  return $m.strip(value);
}
export function _split(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let parts, params, host, $t1, $t2;
  try {
    parts = parse.urlsplit(($.in_("://", value) ? value : $.add("http://", value)));
    params = parse.parse_qs(parts.query);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return $.tup("", null);
    } else {
      throw $e1;
    }
  }
  host = $m.casefold(($.t($t2 = parts.hostname) ? $t2 : ""));
  return $.tup(host, $.next((function* ($first) { for (const k of $.iter($first)) { if (!$.t(params.get(k))) continue; yield $.getitem($.getitem(params, k), 0); } })($.iter(_QUERY_KEYS)), null));
}
export function search_proved(task, lines, rows_after, rows_before) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, rows_after, rows_before] = $.bindKw(arguments, ["task", "lines", "rows_after", "rows_before"]);
  let m, asked, ok, typed, last, submitted, before, v, start_host, el, value, host, query, engine, $t1, $t2, $t3, $t4, $t5;
  m = _SEARCH_TASK.match(($.t($t1 = task) ? $t1 : ""));
  if (((m == null) || $.t(_AND_MORE.search(m.group("q"))))) {
    return false;
  }
  asked = (() => { const $r = []; for (const w of $.iter(words(m.group("q")))) { if (!!$.in_(w, SKIP)) continue; $r.push(w); } return $r; })();
  if (!$.t(asked)) {
    return false;
  }
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  typed = (() => { const $r = []; for (const [i, r] of $.iter($.enumerate(ok))) { if (!($.in_(r.verb, $.tup("type", "el_type")) && $.t($m.strip(r.text)))) continue; $r.push(i); } return $r; })();
  if (!$.t(typed)) {
    return false;
  }
  last = $.getitem(ok, $.getitem(typed, -1));
  if (!$.all((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, $.setOf_(words(last.text))); } })($.iter(asked)))) {
    return false;
  }
  submitted = ($.in_("\n", last.text) || $.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t3 = $.in_(r.verb, $.tup("el_press", "click", "double"))) ? $t3 : ($.t($t2 = $.eq(r.verb, "press")) ? $.and_($.setOf("return", "enter"), $.setOf_($.attr(r, "keys"))) : $t2)); } })($.iter($.slice(ok, $.add($.getitem(typed, -1), 1))))));
  if (!$.t(submitted)) {
    return false;
  }
  before = (() => { const $r = []; for (const el of $.iter(($.t($t4 = rows_before) ? $t4 : []))) { if (!((v = _address_value(el)) != null)) continue; $r.push(v); } return $r; })();
  if (($.t(m.group("site")) && !$.t(before))) {
    return false;
  }
  start_host = ($.t(before) ? $.getitem(_split($.getitem(before, 0)), 0) : "");
  for (el of $.iter(rows_after)) {
    value = _address_value(el);
    if (((value == null) || $.in_(value, before))) {
      continue;
    }
    [host, query] = $.unpack(_split(value), 2);
    if (((query == null) || !$.all((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, $.setOf_(words(query))); } })($.iter(asked))))) {
      continue;
    }
    if (($.t(m.group("site")) && !$.eq(host, start_host))) {
      continue;
    }
    engine = $m.casefold(($.t($t5 = m.group("engine")) ? $t5 : ($.eq($m.casefold(m.group("verb")), "google") ? m.group("verb") : "")));
    if (($.t(engine) && !$.in_($.getitem(_ENGINE_HOSTS, engine), host))) {
      continue;
    }
    return true;
  }
  return false;
}
export function _search_shown(task, lines, after, frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines, after, frame] = $.bindKw(arguments, ["task", "lines", "after", "frame"]);
  let start, before;
  if (((frame == null) || !$.t(_full(after, frame.width, frame.height)) || $.lt(after.frame_seq, frame.seq))) {
    return false;
  }
  start = $.next((function* ($first) { for (const r of $.iter($first)) { if (!(r.table != null)) continue; yield r.table; } })($.iter($.sorted(lines, $.kw({ key: ((r) => r.turn) })))), null);
  before = ((start != null) ? $.list(start.elements.values()) : null);
  return search_proved(task, lines, $.list(after.elements.values()), before);
}
export const $set = (name, value) => {
  switch (name) {
    case "words": words = value; break;
    case "all_ran": all_ran = value; break;
    case "mark": mark = value; break;
    case "decided_by": decided_by = value; break;
    case "record_for": record_for = value; break;
    case "new_run": new_run = value; break;
    case "decision_failed": decision_failed = value; break;
    case "_sig": _sig = value; break;
    case "_name_sig": _name_sig = value; break;
    case "_row_words": _row_words = value; break;
    case "_phrase_in": _phrase_in = value; break;
    case "_full": _full = value; break;
    case "steps": steps = value; break;
    case "submits_typing": submits_typing = value; break;
    case "risky_task": risky_task = value; break;
    case "player_state": player_state = value; break;
    case "pause_is_whole_task": pause_is_whole_task = value; break;
    case "pause_proved": pause_proved = value; break;
    case "prove": prove = value; break;
    case "race": race = value; break;
    case "_address_value": _address_value = value; break;
    case "_split": _split = value; break;
    case "search_proved": search_proved = value; break;
    case "_search_shown": _search_shown = value; break;
    case "PROOF_P": PROOF_P = value; break;
    case "SHADOW": SHADOW = value; break;
    case "PROVABLE_VERBS": PROVABLE_VERBS = value; break;
    case "COMMIT_KEYS": COMMIT_KEYS = value; break;
    case "TEXT_ROLES": TEXT_ROLES = value; break;
    case "LOADING": LOADING = value; break;
    case "LINK_ROLES": LINK_ROLES = value; break;
    case "NAME_KEYS": NAME_KEYS = value; break;
    case "ROW_KEYS": ROW_KEYS = value; break;
    case "SKIP": SKIP = value; break;
    case "STEP_VERBS": STEP_VERBS = value; break;
    case "ARTICLES": ARTICLES = value; break;
    case "KINDS": KINDS = value; break;
    case "RISKY": RISKY = value; break;
    case "_WORD": _WORD = value; break;
    case "Ran": Ran = value; break;
    case "Record": Record = value; break;
    case "PAUSE_TASK": PAUSE_TASK = value; break;
    case "UNPAUSE_TASK": UNPAUSE_TASK = value; break;
    case "_PLAYER_BUTTON": _PLAYER_BUTTON = value; break;
    case "_BUTTON_ROLES": _BUTTON_ROLES = value; break;
    case "_NEAR": _NEAR = value; break;
    case "_JOINER": _JOINER = value; break;
    case "_PAUSE_STEP_VERBS": _PAUSE_STEP_VERBS = value; break;
    case "_SEARCH_TASK": _SEARCH_TASK = value; break;
    case "_QUERY_KEYS": _QUERY_KEYS = value; break;
    case "_ADDRESS_ROLES": _ADDRESS_ROLES = value; break;
    case "_AND_MORE": _AND_MORE = value; break;
    case "_ENGINE_HOSTS": _ENGINE_HOSTS = value; break;
    default: throw new $.AttributeError(name);
  }
};
