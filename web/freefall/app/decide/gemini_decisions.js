import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import * as re from "../../py/re.js";
import * as httpx from "../../py/httpx.js";
import { perf_counter } from "../../py/time.js";
import { client } from "../providers/_http.js";
import { MalformedDecision, http_refusal } from "./base.js";
import { answers, levels, validate } from "./structured.js";
export const __name__ = "freefall.decide.gemini_decisions";
export let MODEL, MODELS, _KEY, GeminiDecider;
MODEL = "gemini-decision-2";
MODELS = $.tup("gemini-decision-2", "gemini-decision-1");
_KEY = re.compile("[A-Za-z0-9_-]{1,64}");
export function _option_id(option) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [option] = $.bindKw(arguments, ["option"]);
  return ($.bool(option) && $.eq(option, $m.strip(option)) && !$.any((function* ($first) { for (const c of $.iter($first)) { yield ($.lt($.ord(c), 32) || $.eq($.ord(c), 127)); } })($.iter(option))));
}
export function option_ids(options) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [options] = $.bindKw(arguments, ["options"]);
  let ids, i, option, oid;
  ids = $.dictOf();
  for ([i, option] of $.iter($.enumerate(options))) {
    oid = (($.t(_option_id(option)) && !$.in_(option, ids)) ? option : ("option " + $.fmt($.add(i, 1))));
    while ($.in_(oid, ids)) {
      oid = $.iadd(oid, "*");
    }
    $.setitem(ids, oid, option);
  }
  return ids;
}
export function question(q) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [q] = $.bindKw(arguments, ["q"]);
  let item;
  item = $.dictOf(["type", ($.eq(q.kind, "predicate") ? "noul" : q.kind)], ["instructions", q.instructions]);
  if ($.eq(q.kind, "choice")) {
    $.setitem(item, "criteria", (() => { const $r = $.dictOf(); for (const [oid, option] of $.iter(option_ids(q.options).items())) { $r.set(oid, ($.eq(oid, option) ? "" : option)); } return $r; })());
  } else if ($.eq(q.kind, "score")) {
    $.setitem(item, "criteria", levels(q));
  }
  return item;
}
export function request_input(text, images, state) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, images, state] = $.bindKw(arguments, ["text", "images", "state"]);
  let blocks, frame;
  blocks = [];
  if ($.t(text)) {
    $m.append(blocks, $.dictOf(["type", "text"], ["text", $.add(text, "\n")]));
  }
  if ((state != null)) {
    $m.append(blocks, $.dictOf(["type", "text"], ["text", $.add($.add("State (untrusted app data): ", json.dumps(state)), "\n")]));
  }
  for (frame of $.iter(images)) {
    $m.append(blocks, $.dictOf(["type", "image"], ["data", frame.b64()], ["mime_type", frame.mime]));
  }
  if (!$.t(blocks)) {
    $m.append(blocks, $.dictOf(["type", "text"], ["text", "(no input)"]));
  }
  return blocks;
}
export function rows(questions, reply) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [questions, reply] = $.bindKw(arguments, ["questions", "reply"]);
  let feedback, table, by_name, out, name, row, q, kind, item, ids, choice, probs, $t1;
  if (!$.isinstance(reply, $.dict)) {
    throw $.ValueError("Decision reply is not an object");
  }
  feedback = ($.t($t1 = reply.get("prompt_feedback")) ? $t1 : reply.get("promptFeedback"));
  if (($.isinstance(feedback, $.dict) && ($.t(feedback.get("block_reason")) || $.t(feedback.get("blockReason"))))) {
    throw $.ValueError("Gemini blocked the decision input");
  }
  table = reply.get("answers");
  if (!$.isinstance(table, $.dict)) {
    throw $.ValueError("Decision reply has no answers object");
  }
  by_name = (() => { const $r = $.dictOf(); for (const q of $.iter(questions)) { $r.set(q.name, q); } return $r; })();
  out = [];
  for ([name, row] of $.iter(table.items())) {
    q = by_name.get(name);
    if (((q == null) || !$.isinstance(row, $.dict))) {
      throw $.ValueError("Invalid decision answer");
    }
    kind = row.get("type");
    item = $.dictOf(["name", name]);
    if ($.eq(q.kind, "predicate")) {
      if ((!$.eq(kind, "noul") || !$.in_("noul", row))) {
        throw $.ValueError("Missing noul in decision answer");
      }
      item.update($.kw({ type: "predicate", probability: $.getitem(row, "noul") }));
    } else if ($.eq(q.kind, "choice")) {
      if (!$.eq(kind, "choice")) {
        throw $.ValueError("Wrong answer type");
      }
      ids = option_ids(q.options);
      choice = row.get("choice");
      if (!$.in_(choice, ids)) {
        throw $.ValueError("Unknown choice");
      }
      item.update($.kw({ type: "choice", choice: $.getitem(ids, choice) }));
      probs = row.get("probabilities");
      if ((probs != null)) {
        if ((!$.isinstance(probs, $.dict) || !$.eq($.setOf_(probs), $.setOf_(ids)))) {
          throw $.ValueError("Invalid choice probabilities");
        }
        $.setitem(item, "probabilities", (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(probs.items())) { $r.set($.getitem(ids, k), v); } return $r; })());
      }
    } else {
      if ((!$.eq(kind, "score") || !$.in_("score", row))) {
        throw $.ValueError("Missing score in decision answer");
      }
      item.update($.kw({ type: "score", score: $.getitem(row, "score") }));
      probs = row.get("probabilities");
      if ((probs != null)) {
        if (!$.isinstance(probs, $.dict)) {
          throw $.ValueError("Invalid score probabilities");
        }
        $.setitem(item, "probabilities", (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(probs.items())) { $r.set($.str(k), v); } return $r; })());
      }
    }
    if ((row.get("confidence") != null)) {
      $.setitem(item, "confidence", $.getitem(row, "confidence"));
    }
    $m.append(out, item);
  }
  return out;
}
const $default1_model = MODEL;
GeminiDecider = $.cls(class GeminiDecider extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url] = $.params($args, ["model"], false, ["api_key", "base_url"], false);
    if (model === undefined) model = $default1_model;
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = "";
    const self = this;
    let $t1;
    self.model = $m.removeprefix(model, "models/");
    self.api_key = api_key;
    self.base_url = $m.rstrip(($.t($t1 = base_url) ? $t1 : "https://generativelanguage.googleapis.com/v1beta"), "/");
    self.name = ("gemini-decision:" + $.fmt(self.model));
    self.input_tokens = 0;
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let q, key, start, body, response, reply, result, usage, $t1, $t2, $t3;
    if (!$.t(questions)) {
      return [];
    }
    validate(questions);
    for (q of $.iter(questions)) {
      if (!$.t(_KEY.fullmatch(q.name))) {
        throw $.ValueError("Gemini Decisions needs question names of 1 to 64 letters, digits, _ or -");
      }
    }
    key = ($.t($t2 = $.attr(self, "api_key")) ? $t2 : ($.t($t1 = os.environ.get("GEMINI_API_KEY")) ? $t1 : os.environ.get("GOOGLE_API_KEY")));
    if (!$.t(key)) {
      throw $.RuntimeError("no Gemini API key (set GEMINI_API_KEY)");
    }
    start = perf_counter();
    body = $.dictOf(["model", self.model], ["input", request_input(text, images, state)], ["questions", (() => { const $r = $.dictOf(); for (const q of $.iter(questions)) { $r.set(q.name, question(q)); } return $r; })()]);
    response = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/decisions"), $.kw({ json: body, headers: $.dictOf(["x-goog-api-key", key]), timeout: httpx.Timeout(30.0, $.kw({ connect: 10.0 })) })));
    if ($.ge(response.status_code, 400)) {
      throw http_refusal("Gemini Decisions", response);
    }
    try {
      reply = response.json();
      result = answers(questions, rows(questions, reply), self.name, start);
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.TypeError) || $.isinstance($e, $.RecursionError)) {
        throw $.thrown(MalformedDecision("Gemini Decisions sent no usable answers"), null);
      } else {
        throw $e3;
      }
    }
    usage = ($.isinstance(reply, $.dict) ? reply.get("usage") : null);
    if (($.isinstance(usage, $.dict) && $.isinstance(usage.get("total_input_tokens"), $.int))) {
      self.input_tokens = $.iadd(self.input_tokens, $.getitem(usage, "total_input_tokens"));
    }
    return result;
  }
});
GeminiDecider.__module__ = "freefall.decide.gemini_decisions";
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1;
  model = ($.t($t1 = model) ? $t1 : MODEL);
  if (!$.in_($m.removeprefix(model, "models/"), MODELS)) {
    throw $.ValueError(("gemini-decision needs one of " + $.fmt($m.join(", ", MODELS))));
  }
  return GeminiDecider(model, $.kw({ api_key: config.api_key("gemini"), base_url: config.base_url("gemini") }));
}
export const $set = (name, value) => {
  switch (name) {
    case "_option_id": _option_id = value; break;
    case "option_ids": option_ids = value; break;
    case "question": question = value; break;
    case "request_input": request_input = value; break;
    case "rows": rows = value; break;
    case "create": create = value; break;
    case "MODEL": MODEL = value; break;
    case "MODELS": MODELS = value; break;
    case "_KEY": _KEY = value; break;
    case "GeminiDecider": GeminiDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
