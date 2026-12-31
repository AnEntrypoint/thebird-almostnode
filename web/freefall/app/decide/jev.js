import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import * as httpx from "../../py/httpx.js";
import { perf_counter } from "../../py/time.js";
import { uuid4 } from "../../py/uuid.js";
import { client } from "../providers/_http.js";
import { MalformedDecision, http_refusal } from "./base.js";
import { answers, levels, validate } from "./structured.js";
export const __name__ = "freefall.decide.jev";
export let DECIDE_TIMEOUT, JevDecider;
DECIDE_TIMEOUT = httpx.Timeout(30.0);
export function systemone_questions(questions) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [questions] = $.bindKw(arguments, ["questions"]);
  let items, q, item;
  items = $.dictOf();
  for (q of $.iter(questions)) {
    item = $.dictOf(["instructions", q.instructions], ["type", q.kind]);
    if ($.eq(q.kind, "predicate")) {
      $.setitem(item, "type", "noul");
    } else if ($.eq(q.kind, "choice")) {
      $.setitem(item, "criteria", (() => { const $r = $.dictOf(); for (const option of $.iter(q.options)) { $r.set(option, option); } return $r; })());
    } else {
      $.setitem(item, "criteria", levels(q));
    }
    $.setitem(items, q.name, item);
  }
  return items;
}
export function systemone_answers(questions, reply, backend, start) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [questions, reply, backend, start] = $.bindKw(arguments, ["questions", "reply", "backend", "start"]);
  let table, rows, name, row;
  table = ($.isinstance(reply, $.dict) ? reply.get("answers") : null);
  if (!$.isinstance(table, $.dict)) {
    throw MalformedDecision("System One reply has no answers object");
  }
  rows = [];
  for ([name, row] of $.iter(table.items())) {
    if (!$.isinstance(row, $.dict)) {
      throw MalformedDecision("Invalid decision answer");
    }
    if ($.eq(row.get("type"), "noul")) {
      if (!$.in_("noul", row)) {
        throw MalformedDecision("Missing noul in decision answer");
      }
      row = $.dictOf(["type", "predicate"], ["probability", $.getitem(row, "noul")]);
    }
    $m.append(rows, $.dict(row, $.kw({ name })));
  }
  return answers(questions, rows, backend, start);
}
JevDecider = $.cls(class JevDecider extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url, openrouter] = $.params($args, ["model"], false, ["api_key", "base_url", "openrouter"], false);
    if (model === undefined) model = "jev-latest";
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = "https://api.typesafe.ai/v1";
    if (openrouter === undefined) openrouter = false;
    const self = this;
    self.model = model;
    self.api_key = api_key;
    self.base_url = $m.rstrip(base_url, "/");
    self.openrouter = openrouter;
    self.name = ($.t(openrouter) ? ("openrouter:" + $.fmt(model)) : ("typesafe:" + $.fmt(model)));
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let key, start, evidence, body, path, assets, headers, response, label, reply, $t1, $t2, $t3;
    if (!$.t(questions)) {
      return [];
    }
    validate(questions);
    key = ($.t($t1 = $.attr(self, "api_key")) ? $t1 : $.getitem(os.environ, ($.t(self.openrouter) ? "OPENROUTER_API_KEY" : "TYPESAFE_API_KEY")));
    start = perf_counter();
    evidence = $.dictOf(["text", text], ["context", ($.t($t2 = state) ? $t2 : $.dictOf())]);
    body = $.dictOf(["model", self.model], ["state", evidence], ["questions", systemone_questions(questions)]);
    path = "systemone";
    if ($.t(self.openrouter)) {
      path = "decisions";
      $.setitem(body, "state", $.add([json.dumps(evidence)], (() => { const $r = []; for (const f of $.iter(images)) { $r.push($.dictOf(["type", "image_url"], ["image_url", $.dictOf(["url", $.add("data:image/jpeg;base64,", $m.decode(base64.b64encode(f.jpeg), "ascii"))])])); } return $r; })()));
    } else if ($.t(images)) {
      assets = (() => { const $r = $.dictOf(); for (const f of $.iter(images)) { $r.set($.str(uuid4()), $.dictOf(["type", "image"], ["format", "jpg"], ["data_base64", $m.decode(base64.b64encode(f.jpeg), "ascii")])); } return $r; })();
      $.setitem(evidence, "frames", $.list(assets));
      $.setitem(body, "assets", assets);
    }
    headers = $.dictOf(["Authorization", ("Bearer " + $.fmt(key))]);
    if (($.t(images) && !$.t(self.openrouter))) {
      $.setitem(headers, "TypeSafe-Danger-Zone-Images", "true");
    }
    response = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/" + $.fmt(path)), $.kw({ json: body, headers, timeout: DECIDE_TIMEOUT })));
    label = ($.t(self.openrouter) ? "OpenRouter Decisions" : "System One");
    if ($.ge(response.status_code, 400)) {
      throw http_refusal(label, response);
    }
    try {
      reply = response.json();
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.RecursionError)) {
        throw $.thrown(MalformedDecision("System One reply is not JSON"), null);
      } else {
        throw $e3;
      }
    }
    return systemone_answers(questions, reply, self.name, start);
  }
});
JevDecider.__module__ = "freefall.decide.jev";
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1, $t2, $t3;
  if (($.t(model) && $m.startswith(model, "openrouter:"))) {
    return JevDecider($.getitem($m.split(model, ":", 1), 1), $.kw({ api_key: config.api_key("openrouter"), base_url: ($.t($t1 = config.base_url("openrouter")) ? $t1 : "https://openrouter.ai/api/v1"), openrouter: true }));
  }
  return JevDecider(($.t($t2 = model) ? $t2 : "jev-latest"), $.kw({ api_key: config.api_key("typesafe"), base_url: ($.t($t3 = config.base_url("typesafe")) ? $t3 : "https://api.typesafe.ai/v1") }));
}
export const $set = (name, value) => {
  switch (name) {
    case "systemone_questions": systemone_questions = value; break;
    case "systemone_answers": systemone_answers = value; break;
    case "create": create = value; break;
    case "DECIDE_TIMEOUT": DECIDE_TIMEOUT = value; break;
    case "JevDecider": JevDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
