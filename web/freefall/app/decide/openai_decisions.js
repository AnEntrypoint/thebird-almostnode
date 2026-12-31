import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as os from "../../py/os.js";
import * as httpx from "../../py/httpx.js";
import { perf_counter } from "../../py/time.js";
import { client } from "../providers/_http.js";
import { image_part } from "../providers/openai_responses.js";
import { MalformedDecision, http_refusal } from "./base.js";
import { answers, levels, validate } from "./structured.js";
export const __name__ = "freefall.decide.openai_decisions";
export let OpenAIDecisions;
export function question(q) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [q] = $.bindKw(arguments, ["q"]);
  let item;
  item = $.dictOf(["name", q.name], ["type", q.kind], ["instructions", q.instructions]);
  if ($.eq(q.kind, "choice")) {
    $.setitem(item, "choices", (() => { const $r = []; for (const option of $.iter(q.options)) { $r.push($.dictOf(["value", option])); } return $r; })());
  } else if ($.eq(q.kind, "score")) {
    $.setitem(item, "levels", (() => { const $r = []; for (const [i, label] of $.iter($.enumerate(levels(q)))) { $r.push($.dictOf(["label", $.str(i)], ["description", label])); } return $r; })());
  }
  return item;
}
OpenAIDecisions = $.cls(class OpenAIDecisions extends $.PyObject {
  __init__(...$args) {
    let [api_key, base_url] = $.params($args, [], false, ["api_key", "base_url"], false);
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = "https://api.openai.com/v1";
    const self = this;
    self.api_key = api_key;
    self.base_url = $m.rstrip(base_url, "/");
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let start, parts, body, key, response, reply, $t1, $t2;
    if (!$.t(questions)) {
      return [];
    }
    validate(questions);
    start = perf_counter();
    parts = ($.t(text) ? [$.dictOf(["type", "input_text"], ["text", text])] : []);
    if ((state != null)) {
      $m.append(parts, $.dictOf(["type", "input_json"], ["data", state]));
    }
    $m.extend(parts, (function* ($first) { for (const frame of $.iter($first)) { yield image_part(frame); } })($.iter(images)));
    body = $.dictOf(["model", "gpt-6-luna"], ["input", [$.dictOf(["role", "user"], ["content", parts])]], ["questions", (() => { const $r = []; for (const q of $.iter(questions)) { $r.push(question(q)); } return $r; })()]);
    key = ($.t($t1 = $.attr(self, "api_key")) ? $t1 : $.getitem(os.environ, "OPENAI_API_KEY"));
    response = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/decisions"), $.kw({ json: body, headers: $.dictOf(["Authorization", ("Bearer " + $.fmt(key))]), timeout: httpx.Timeout(30.0, $.kw({ connect: 10.0 })) })));
    if ($.ge(response.status_code, 400)) {
      throw http_refusal("OpenAI Decisions", response);
    }
    try {
      reply = response.json();
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.RecursionError)) {
        throw $.thrown(MalformedDecision("Decisions reply is not JSON"), null);
      } else {
        throw $e2;
      }
    }
    if ((!$.isinstance(reply, $.dict) || !$.in_("answers", reply))) {
      throw MalformedDecision("Decisions reply is not an answers object");
    }
    return answers(questions, $.getitem(reply, "answers"), self.name, start);
  }
});
$.classattr(OpenAIDecisions, "name", "openai:gpt-6-luna");
OpenAIDecisions.__module__ = "freefall.decide.openai_decisions";
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1;
  if (($.t(model) && !$.eq(model, "gpt-6-luna"))) {
    throw $.ValueError("Decisions requires gpt-6-luna");
  }
  return OpenAIDecisions($.kw({ api_key: config.api_key("openai"), base_url: ($.t($t1 = config.base_url("openai")) ? $t1 : "https://api.openai.com/v1") }));
}
export const $set = (name, value) => {
  switch (name) {
    case "question": question = value; break;
    case "create": create = value; break;
    case "OpenAIDecisions": OpenAIDecisions = value; break;
    default: throw new $.AttributeError(name);
  }
};
