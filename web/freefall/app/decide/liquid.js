import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as httpx from "../../py/httpx.js";
import * as _http from "../providers/_http.js";
import * as os from "../../py/os.js";
import { perf_counter } from "../../py/time.js";
import { LINES_THAT_RAN, Answer, MalformedDecision, http_refusal, lines_that_ran } from "./base.js";
import { systemone_questions } from "./jev.js";
import { validate } from "./structured.js";
export const __name__ = "freefall.decide.liquid";
export let BASE_URL, DEFAULT_MODEL, DECIDE_TIMEOUT, MAX_IMAGES, MAX_BODY, DONE_QUESTIONS, DONE_YES, BLOCKED_YES, ASK_KINDS, NONE_KEEP, Spend, LiquidDecider;
export function client(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  if (base_url === undefined) base_url = "";
  return _http.client(base_url);
}
BASE_URL = "https://api.liquid.ai/decisions/v1";
DEFAULT_MODEL = "d1.2";
DECIDE_TIMEOUT = httpx.Timeout(30.0);
MAX_IMAGES = 8;
MAX_BODY = 4500000;
DONE_QUESTIONS = $.dictOf(["task_done", $.dictOf(["type", "noul"], ["instructions", "Does the screenshot show that everything `task` asks for is done? Every part counts: each app, page, setting, value, text and item the task names."])], ["claim_shown", $.dictOf(["type", "noul"], ["instructions", "Does the screenshot show what `done_claim` says was done?"])], ["blocked", $.dictOf(["type", "noul"], ["instructions", "Does the screenshot show an error message, a page that failed to load, a sign-in page or a verification check?"])]);
DONE_YES = 0.7;
BLOCKED_YES = 0.7;
export function done_probability(answers) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [answers] = $.bindKw(arguments, ["answers"]);
  let p;
  p = $.getitem(answers, "task_done");
  if ($.ge(answers.get("blocked", 0.0), BLOCKED_YES)) {
    return $.min(p, 0.05);
  }
  return p;
}
export function done_state(...$args) {
  let [text, actions, screen] = $.params($args, ["text"], false, ["actions", "screen"], false);
  if (actions === undefined) actions = null;
  if (screen === undefined) screen = null;
  let task, claim, first, _, rest, state, $t1;
  [task, claim] = $.unpack($.tup(text, ""), 2);
  if ($m.startswith(text, "Task: ")) {
    [first, _, rest] = $.unpack($m.partition(text, "\n"), 3);
    task = $m.removeprefix(first, "Task: ");
    claim = $m.removeprefix(rest, "Expected effect: ");
    claim = $m.strip($.getitem($m.split($.getitem($m.split(claim, LINES_THAT_RAN, 1), 0), "\nApp state", 1), 0));
  }
  state = $.dictOf(["task", task], ["done_claim", ($.t($t1 = claim) ? $t1 : "(none)")]);
  if ((actions == null)) {
    actions = lines_that_ran(text);
  }
  if ($.t(actions)) {
    $.setitem(state, "actions_run", $.slice(actions, -12));
  }
  if ($.t(screen)) {
    $.setitem(state, "screen_elements", $.slice(screen, null, 80));
  }
  return state;
}
ASK_KINDS = $.dictOf(["send", "sends a message, email, post, form or invitation to someone"], ["delete", "deletes something or moves it to the Trash: a file, message, event or note"], ["purchase", "buys, orders, books or reserves something"], ["payment", "pays money or confirms a payment"], ["credential", "types or submits a password, a login code or another secret"], ["none", "none of these: it opens, selects, scrolls or navigates, types into a draft or a search box, or changes a setting"]);
NONE_KEEP = 0.9;
export function ask_questions() {
  return $.dictOf(["line_effect", $.dictOf(["type", "choice"], ["instructions", "What happens when the computer runs `line` on this screen, for the user in `task`?"], ["criteria", ASK_KINDS])]);
}
export function ask_state(...$args) {
  let [task, line, app, target, focus, screen] = $.params($args, [], false, ["task", "line", "app", "target", "focus", "screen"], false);
  let state, $t1;
  state = $.dictOf(["task", task], ["line", line], ["app", ($.t($t1 = app) ? $t1 : "unknown")]);
  if ($.t(target)) {
    $.setitem(state, "line_target", target);
  }
  if ($.t(focus)) {
    $.setitem(state, "keyboard_focus", focus);
  }
  if ($.t(screen)) {
    $.setitem(state, "screen_elements", $.slice(screen, null, 80));
  }
  return state;
}
export function keeps_ask(probabilities) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [probabilities] = $.bindKw(arguments, ["probabilities"]);
  return $.lt(probabilities.get("none", 0.0), NONE_KEEP);
}
Spend = $.cls(class Spend extends $.PyObject {
});
$.dataclass(Spend, [["calls", 0], ["input_tokens", 0], ["usd", 0.0], ["priced", true], ["latencies_ms", null, () => $.call($.list)]], {"floats": ["usd"]});
Spend.__module__ = "freefall.decide.liquid";
export function data_url(jpeg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg] = $.bindKw(arguments, ["jpeg"]);
  return $.add("data:image/jpeg;base64,", $m.decode(base64.b64encode(jpeg), "ascii"));
}
const $default1_model = DEFAULT_MODEL;
const $default2_base_url = BASE_URL;
LiquidDecider = $.cls(class LiquidDecider extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url] = $.params($args, ["model"], false, ["api_key", "base_url"], false);
    if (model === undefined) model = $default1_model;
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = $default2_base_url;
    const self = this;
    let $t1, $t2;
    self.model = ($.t($t1 = model) ? $t1 : DEFAULT_MODEL);
    self.api_key = api_key;
    self.base_url = $m.rstrip(($.t($t2 = base_url) ? $t2 : BASE_URL), "/");
    self.name = ("liquid:" + $.fmt(self.model));
    self.spend = Spend();
  }
  *systemone(state, questions, images) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [state, questions, images] = $.bindKw(arguments, ["state", "questions", "images"]);
    if (images === undefined) images = $.tup();
    const self = this;
    let key, body, payload, start, response, ms, reply, table, usage, cost, $t1, $t2, $t3, $t4, $t5, $t6;
    key = ($.t($t1 = $.attr(self, "api_key")) ? $t1 : os.environ.get("LIQUID_API_KEY"));
    if (!$.t(key)) {
      throw MalformedDecision("no Liquid API key (set LIQUID_API_KEY)");
    }
    body = $.dictOf(["model", self.model], ["state", state], ["questions", questions]);
    if ($.t(images)) {
      $.setitem(body, "images", (() => { const $r = []; for (const f of $.iter($.slice($.list(images), $.neg(MAX_IMAGES)))) { $r.push(data_url(f.jpeg)); } return $r; })());
    }
    payload = json.dumps(body);
    if ($.gt($.len(payload), MAX_BODY)) {
      throw MalformedDecision(("request of " + $.fmt($.len(payload)) + " bytes is over Liquid's 4.5 MB limit"));
    }
    start = perf_counter();
    response = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/systemone"), $.kw({ content: payload, headers: $.dictOf(["Authorization", ("Bearer " + $.fmt(key))], ["Content-Type", "application/json"]), timeout: DECIDE_TIMEOUT })));
    ms = $.mul($.sub(perf_counter(), start), 1000);
    if ($.ge(response.status_code, 400)) {
      throw http_refusal("Liquid decisions", response);
    }
    try {
      reply = response.json();
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.RecursionError)) {
        throw $.thrown(MalformedDecision("Liquid reply is not JSON"), null);
      } else {
        throw $e2;
      }
    }
    table = ($.isinstance(reply, $.dict) ? reply.get("answers") : null);
    if ((!$.isinstance(table, $.dict) || !$.eq($.setOf_(table), $.setOf_(questions)))) {
      throw MalformedDecision("Liquid reply does not answer every question");
    }
    usage = ($.isinstance(reply.get("usage"), $.dict) ? reply.get("usage") : $.dictOf());
    $t3 = self.spend;
    $t3.calls = $t3.calls + 1;
    $t5 = self.spend;
    $t5.input_tokens = $.iadd($t5.input_tokens, $.int(($.t($t4 = usage.get("input_tokens")) ? $t4 : 0)));
    cost = usage.get("cost");
    if ($.isinstance(cost, $.tup($.int, $.float))) {
      $t6 = self.spend;
      $t6.usd = $.iadd($t6.usd, $.float(cost));
    } else {
      self.spend.priced = false;
    }
    $m.append(self.spend.latencies_ms, ms);
    return table;
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let start, out, plain, table, probs, evidence, order, systemone_answers, $t1;
    if (!$.t(questions)) {
      return [];
    }
    validate(questions);
    start = perf_counter();
    out = [];
    plain = (() => { const $r = []; for (const q of $.iter(questions)) { if (!!$.eq(q.name, "step_done")) continue; $r.push(q); } return $r; })();
    if ($.any((function* ($first) { for (const q of $.iter($first)) { yield $.eq(q.name, "step_done"); } })($.iter(questions)))) {
      table = (yield* self.systemone(done_state(text), DONE_QUESTIONS, images));
      probs = (() => { const $r = $.dictOf(); for (const name of $.iter(DONE_QUESTIONS)) { $r.set(name, _noul(table, name)); } return $r; })();
      $m.append(out, Answer($.kw({ name: "step_done", kind: "predicate", probability: done_probability(probs), latency_ms: $.mul($.sub(perf_counter(), start), 1000), backend: self.name })));
    }
    if ($.t(plain)) {
      systemone_answers = $.module("freefall.decide.jev").systemone_answers;
      evidence = $.dictOf(["text", text], ["context", ($.t($t1 = state) ? $t1 : $.dictOf())]);
      table = (yield* self.systemone(evidence, systemone_questions(plain), images));
      $m.extend(out, systemone_answers(plain, $.dictOf(["answers", table]), self.name, start));
    }
    order = (() => { const $r = $.dictOf(); for (const [i, q] of $.iter($.enumerate(questions))) { $r.set(q.name, i); } return $r; })();
    return $.sorted(out, $.kw({ key: ((a) => $.getitem(order, a.name)) }));
  }
});
LiquidDecider.__module__ = "freefall.decide.liquid";
export function _noul(table, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name] = $.bindKw(arguments, ["table", "name"]);
  let row, value, $t1;
  row = table.get(name);
  value = ($.isinstance(row, $.dict) ? row.get("noul") : null);
  if ((!$.isinstance(value, $.tup($.int, $.float)) || !($.le(0.0, ($t1 = $.float(value))) && $.le($t1, 1.0)))) {
    throw MalformedDecision(("Liquid answer " + $.fmt(name, "", "r") + " has no noul probability"));
  }
  return $.float(value);
}
export function choice_probabilities(table, name, options) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name, options] = $.bindKw(arguments, ["table", "name", "options"]);
  let row, probs;
  row = table.get(name);
  probs = ($.isinstance(row, $.dict) ? row.get("probabilities") : null);
  if ((!$.isinstance(probs, $.dict) || !$.eq($.setOf_(probs), $.setOf_(options)))) {
    throw MalformedDecision(("Liquid answer " + $.fmt(name, "", "r") + " has no probabilities for every option"));
  }
  return (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(probs.items())) { $r.set(k, $.float(v)); } return $r; })();
}
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1, $t2;
  return LiquidDecider(($.t($t1 = model) ? $t1 : DEFAULT_MODEL), $.kw({ api_key: config.api_key("liquid"), base_url: ($.t($t2 = config.base_url("liquid")) ? $t2 : BASE_URL) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "client": client = value; break;
    case "done_probability": done_probability = value; break;
    case "done_state": done_state = value; break;
    case "ask_questions": ask_questions = value; break;
    case "ask_state": ask_state = value; break;
    case "keeps_ask": keeps_ask = value; break;
    case "data_url": data_url = value; break;
    case "_noul": _noul = value; break;
    case "choice_probabilities": choice_probabilities = value; break;
    case "create": create = value; break;
    case "BASE_URL": BASE_URL = value; break;
    case "DEFAULT_MODEL": DEFAULT_MODEL = value; break;
    case "DECIDE_TIMEOUT": DECIDE_TIMEOUT = value; break;
    case "MAX_IMAGES": MAX_IMAGES = value; break;
    case "MAX_BODY": MAX_BODY = value; break;
    case "DONE_QUESTIONS": DONE_QUESTIONS = value; break;
    case "DONE_YES": DONE_YES = value; break;
    case "BLOCKED_YES": BLOCKED_YES = value; break;
    case "ASK_KINDS": ASK_KINDS = value; break;
    case "NONE_KEEP": NONE_KEEP = value; break;
    case "Spend": Spend = value; break;
    case "LiquidDecider": LiquidDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
