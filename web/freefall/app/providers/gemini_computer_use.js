import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as math from "../../py/math.js";
import * as sys from "../../py/sys.js";
import { Mapping } from "../../py/typing.js";
import { normalize_key } from "../act/keys.js";
import { MAX_TYPE_CHARS, MAX_WAIT_MS } from "../commands.js";
import { sse_json } from "./_http.js";
import { ProviderError, StreamTiming } from "./base.js";
import { _drop_thinking_for_retry, default_thinking, gemini_frame_image, is_thinking_rejection, output_budget, stream_error_text } from "./gemini.js";
export const __name__ = "freefall.providers.gemini_computer_use";
export let DEFAULT_MODEL, DEFAULT_BASE_URL, DEFAULT_ENVIRONMENT, GRID_SIZE, DEFAULT_SCROLL_MAGNITUDE, _GEMINI_KEY_ALIASES, GeminiComputerUseProvider;
DEFAULT_MODEL = "gemini-3.5-flash-lite";
DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
DEFAULT_ENVIRONMENT = "ENVIRONMENT_DESKTOP";
GRID_SIZE = 1000;
DEFAULT_SCROLL_MAGNITUDE = 300;
_GEMINI_KEY_ALIASES = $.dictOf(["control_l", "control"], ["control_r", "rightcontrol"], ["ctrl_l", "control"], ["ctrl_r", "rightcontrol"], ["shift_l", "shift"], ["shift_r", "rightshift"], ["alt_l", "option"], ["alt_r", "rightoption"], ["option_l", "option"], ["option_r", "rightoption"], ["super_l", "cmd"], ["super_r", "rightcmd"], ["meta_l", "cmd"], ["meta_r", "rightcmd"], ["command_l", "cmd"], ["command_r", "rightcmd"], ["caps_lock", "capslock"], ["arrow_left", "left"], ["arrow_right", "right"], ["arrow_up", "up"], ["arrow_down", "down"], ["kp_enter", "return"], ["linefeed", "return"], ["prior", "pageup"], ["next", "pagedown"], ["bracketleft", "["], ["bracketright", "]"], ["apostrophe", "'"], ["grave", "`"], ["audio_raise_volume", "volumeup"], ["audio_lower_volume", "volumedown"], ["audio_mute", "mute"]);
export function _normalize_newlines(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $m.replace($m.replace(text, "\r\n", "\n"), "\r", "\n");
}
export function quote_arg(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let escaped;
  escaped = $m.replace($m.replace($m.replace($m.replace(_normalize_newlines(text), "\\", "\\\\"), "\"", "\\\""), "\n", "\\n"), "\t", "\\t");
  return ("\"" + $.fmt(escaped) + "\"");
}
export function format_say(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let cleaned, $t1;
  cleaned = $m.join(" ", $m.split($m.strip(text)));
  return ("say " + $.fmt(quote_arg(($.t($t1 = cleaned) ? $t1 : "action noted"))));
}
export function denormalize_coord(value, size) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, size] = $.bindKw(arguments, ["value", "size"]);
  let clamped, px;
  if ($.le(size, 0)) {
    throw $.ValueError(("screenshot dimension must be positive, got " + $.fmt(size)));
  }
  if (($.isinstance(value, $.bool) || !$.isinstance(value, $.tup($.int, $.float)) || !$.t(math.isfinite(value)))) {
    throw $.ValueError(("invalid coordinate: " + $.fmt(value, "", "r")));
  }
  clamped = $.max(0.0, $.min($.float($.sub(GRID_SIZE, 1)), $.float(value)));
  px = $.int($.mul($.truediv(clamped, $.float(GRID_SIZE)), size));
  return $.max(0, $.min($.sub(size, 1), px));
}
export function denormalize_point(x, y, width, height) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y, width, height] = $.bindKw(arguments, ["x", "y", "width", "height"]);
  return $.tup(denormalize_coord(x, width), denormalize_coord(y, height));
}
export function denormalize_magnitude(magnitude, axis_size) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [magnitude, axis_size] = $.bindKw(arguments, ["magnitude", "axis_size"]);
  let clamped;
  if ($.le(axis_size, 0)) {
    throw $.ValueError(("axis dimension must be positive, got " + $.fmt(axis_size)));
  }
  if (($.isinstance(magnitude, $.bool) || !$.isinstance(magnitude, $.tup($.int, $.float)) || !$.t(math.isfinite(magnitude)))) {
    throw $.ValueError(("invalid scroll magnitude: " + $.fmt(magnitude, "", "r")));
  }
  clamped = $.max(0.0, $.min($.float(GRID_SIZE), $.abs($.float(magnitude))));
  return $.max(1, $.int($.round($.mul($.truediv(clamped, $.float(GRID_SIZE)), axis_size))));
}
export function normalize_gemini_key(raw) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw] = $.bindKw(arguments, ["raw"]);
  let token, key;
  if (!$.isinstance(raw, $.str)) {
    return null;
  }
  if ($.eq(raw, " ")) {
    return "space";
  }
  token = $m.lower($m.strip(raw));
  if (!$.t(token)) {
    return null;
  }
  if ($.eq(token, "delete")) {
    return "forwarddelete";
  }
  token = _GEMINI_KEY_ALIASES.get(token, token);
  key = normalize_key(token);
  return (($.eq(sys.platform, "win32") && $.eq(key, "delete")) ? "backspace" : key);
}
export function _extract_xy(args, width, height, x_key, y_key) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [args, width, height, x_key, y_key] = $.bindKw(arguments, ["args", "width", "height", "x_key", "y_key"]);
  if (x_key === undefined) x_key = "x";
  if (y_key === undefined) y_key = "y";
  let $t1;
  if ((!$.in_(x_key, args) || !$.in_(y_key, args))) {
    return null;
  }
  try {
    return denormalize_point($.getitem(args, x_key), $.getitem(args, y_key), width, height);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return null;
    } else {
      throw $e1;
    }
  }
}
export function _unsupported_say(name, args, detail) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name, args, detail] = $.bindKw(arguments, ["name", "args", "detail"]);
  if (detail === undefined) detail = "";
  let bits, intent;
  bits = [("Unsupported Gemini action " + $.fmt(name))];
  if ($.t(detail)) {
    $m.append(bits, detail);
  }
  intent = args.get("intent");
  if (($.isinstance(intent, $.str) && $.t($m.strip(intent)))) {
    $m.append(bits, ("intent: " + $.fmt($m.strip(intent))));
  }
  return format_say($m.join("; ", bits));
}
export function action_to_lines(...$args) {
  let [name, args, width, height, require_confirmation_blocks] = $.params($args, ["name", "args"], false, ["width", "height", "require_confirmation_blocks"], false);
  if (require_confirmation_blocks === undefined) require_confirmation_blocks = true;
  let action, data, safety, decision, explanation, msg, pt, start, end, direction, raw_mag, dx, dy, exc, lines, text, idx, raw_key, norm, raw_keys, parts, normalized, p, raw_sec, ms, button, detail_parts, $t1, $t2, $t3, $t4;
  action = $m.lower($m.strip(($.t($t1 = name) ? $t1 : "")));
  data = ($.isinstance(args, Mapping) ? args : $.dictOf());
  safety = data.get("safety_decision");
  if ($.isinstance(safety, Mapping)) {
    decision = $m.lower($m.strip($.str(safety.get("decision", ""))));
    explanation = $m.strip($.str(($.t($t2 = safety.get("explanation")) ? $t2 : "")));
    if ($.eq(decision, "blocked")) {
      msg = ($.t(explanation) ? ("Blocked action " + $.fmt(action) + ": " + $.fmt(explanation)) : ("Blocked action " + $.fmt(action)));
      return [format_say(msg)];
    }
    if (($.eq(decision, "require_confirmation") && $.t(require_confirmation_blocks))) {
      msg = ($.t(explanation) ? ("Confirmation required for " + $.fmt(action) + ": " + $.fmt(explanation)) : ("Confirmation required for " + $.fmt(action)));
      return [format_say(msg)];
    }
  }
  if ($.in_(action, $.setOf("click", "click_at"))) {
    pt = _extract_xy(data, width, height);
    if ((pt == null)) {
      return [_unsupported_say(action, data, "missing or invalid x/y")];
    }
    return [("click " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)))];
  }
  if ($.eq(action, "double_click")) {
    pt = _extract_xy(data, width, height);
    if ((pt == null)) {
      return [_unsupported_say(action, data, "missing or invalid x/y")];
    }
    return [("double " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)))];
  }
  if ($.eq(action, "triple_click")) {
    pt = _extract_xy(data, width, height);
    if ((pt == null)) {
      return [_unsupported_say(action, data, "missing or invalid x/y")];
    }
    return [("click " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)) + " left x3")];
  }
  if ($.eq(action, "right_click")) {
    pt = _extract_xy(data, width, height);
    if ((pt == null)) {
      return [_unsupported_say(action, data, "missing or invalid x/y")];
    }
    return [("click " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)) + " right")];
  }
  if ($.eq(action, "middle_click")) {
    pt = _extract_xy(data, width, height);
    if ((pt == null)) {
      return [_unsupported_say(action, data, "missing or invalid x/y")];
    }
    return [("click " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)) + " middle")];
  }
  if ($.in_(action, $.setOf("move", "hover_at"))) {
    pt = _extract_xy(data, width, height);
    if ((pt == null)) {
      return [_unsupported_say(action, data, "missing or invalid x/y")];
    }
    return [("move " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)))];
  }
  if ($.eq(action, "drag_and_drop")) {
    start = _extract_xy(data, width, height, "start_x", "start_y");
    if ((start == null)) {
      start = _extract_xy(data, width, height, "x", "y");
    }
    end = _extract_xy(data, width, height, "end_x", "end_y");
    if ((end == null)) {
      end = _extract_xy(data, width, height, "destination_x", "destination_y");
    }
    if (((start == null) || (end == null))) {
      return [_unsupported_say(action, data, "missing or invalid drag coordinates")];
    }
    return [("drag " + $.fmt($.getitem(start, 0)) + " " + $.fmt($.getitem(start, 1)) + " " + $.fmt($.getitem(end, 0)) + " " + $.fmt($.getitem(end, 1)))];
  }
  if ($.in_(action, $.setOf("scroll", "scroll_at", "scroll_document"))) {
    if (($.eq(action, "scroll_document") && !$.in_("x", data) && !$.in_("y", data))) {
      pt = denormalize_point(500, 500, width, height);
    } else {
      pt = _extract_xy(data, width, height);
      if ((pt == null)) {
        pt = denormalize_point(500, 500, width, height);
      }
    }
    direction = $m.lower($m.strip($.str(data.get("direction", "down"))));
    raw_mag = data.get("magnitude_in_pixels", data.get("magnitude", DEFAULT_SCROLL_MAGNITUDE));
    try {
      if ($.eq(direction, "down")) {
        [dx, dy] = $.unpack($.tup(0, denormalize_magnitude(raw_mag, height)), 2);
      } else if ($.eq(direction, "up")) {
        [dx, dy] = $.unpack($.tup(0, $.neg(denormalize_magnitude(raw_mag, height))), 2);
      } else if ($.eq(direction, "right")) {
        [dx, dy] = $.unpack($.tup(denormalize_magnitude(raw_mag, width), 0), 2);
      } else if ($.eq(direction, "left")) {
        [dx, dy] = $.unpack($.tup($.neg(denormalize_magnitude(raw_mag, width)), 0), 2);
      } else {
        return [_unsupported_say(action, data, ("unknown scroll direction " + $.fmt(direction, "", "r")))];
      }
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.ValueError)) {
        exc = $e;
        return [_unsupported_say(action, data, $.str(exc))];
      } else {
        throw $e3;
      }
    }
    return [("scroll " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1)) + " " + $.fmt(dx) + " " + $.fmt(dy))];
  }
  if ($.in_(action, $.setOf("type", "type_text_at"))) {
    lines = [];
    if (($.in_("x", data) && $.in_("y", data))) {
      pt = _extract_xy(data, width, height);
      if ((pt == null)) {
        return [_unsupported_say(action, data, "invalid x/y for type")];
      }
      $m.append(lines, ("click " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1))));
    }
    if ($.t(data.get("clear_before_typing"))) {
      $m.append(lines, ($.eq(sys.platform, "win32") ? "press ctrl+a" : "press cmd+a"));
      $m.append(lines, "press delete");
    }
    text = data.get("text");
    if (($.isinstance(text, $.str) && $.t(text))) {
      text = _normalize_newlines(text);
      for (idx of $.iter($.range(0, $.len(text), MAX_TYPE_CHARS))) {
        $m.append(lines, ("type " + $.fmt(quote_arg($.slice(text, idx, $.add(idx, MAX_TYPE_CHARS))))));
      }
    }
    if ($.t(data.get("press_enter"))) {
      $m.append(lines, "press return");
    }
    if (!$.t(lines)) {
      return [_unsupported_say(action, data, "empty type text")];
    }
    return lines;
  }
  if ($.eq(action, "press_key")) {
    raw_key = data.get("key");
    norm = ($.isinstance(raw_key, $.str) ? normalize_gemini_key(raw_key) : null);
    if ((norm == null)) {
      return [_unsupported_say(action, data, ("unknown key " + $.fmt(raw_key, "", "r")))];
    }
    return [("press " + $.fmt(norm))];
  }
  if ($.in_(action, $.setOf("hotkey", "key_combination"))) {
    raw_keys = data.get("keys");
    if ($.isinstance(raw_keys, $.str)) {
      parts = (() => { const $r = []; for (const p of $.iter($m.split(raw_keys, "+"))) { if (!$.t(p)) continue; $r.push(p); } return $r; })();
    } else if ($.isinstance(raw_keys, $.list)) {
      parts = (() => { const $r = []; for (const p of $.iter(raw_keys)) { $r.push($.str(p)); } return $r; })();
    } else {
      parts = [];
    }
    if (!$.t(parts)) {
      return [_unsupported_say(action, data, "missing keys")];
    }
    normalized = [];
    for (p of $.iter(parts)) {
      norm = normalize_gemini_key(p);
      if ((norm == null)) {
        return [_unsupported_say(action, data, ("unknown key " + $.fmt(p, "", "r") + " in " + $.fmt(raw_keys, "", "r")))];
      }
      $m.append(normalized, norm);
    }
    return [("press " + $.fmt($m.join("+", normalized)))];
  }
  if ($.eq(action, "key_down")) {
    raw_key = data.get("key");
    norm = ($.isinstance(raw_key, $.str) ? normalize_gemini_key(raw_key) : null);
    if ((norm == null)) {
      return [_unsupported_say(action, data, ("unknown key " + $.fmt(raw_key, "", "r")))];
    }
    return [("hold " + $.fmt(norm))];
  }
  if ($.eq(action, "key_up")) {
    raw_key = data.get("key");
    norm = ($.isinstance(raw_key, $.str) ? normalize_gemini_key(raw_key) : null);
    if ((norm == null)) {
      return [_unsupported_say(action, data, ("unknown key " + $.fmt(raw_key, "", "r")))];
    }
    return [("release " + $.fmt(norm))];
  }
  if ($.in_(action, $.setOf("wait", "wait_5_seconds"))) {
    raw_sec = ($.eq(action, "wait_5_seconds") ? 5 : data.get("seconds", 1));
    if (($.isinstance(raw_sec, $.bool) || !$.isinstance(raw_sec, $.tup($.int, $.float)) || !$.t(math.isfinite(raw_sec)))) {
      return [_unsupported_say(action, data, ("invalid seconds " + $.fmt(raw_sec, "", "r")))];
    }
    ms = $.max(0, $.min(MAX_WAIT_MS, $.int($.round(($.float(raw_sec) * 1000.0)))));
    return [("wait " + $.fmt(ms))];
  }
  if ($.in_(action, $.setOf("mouse_down", "mouse_up"))) {
    button = $m.lower($m.strip($.str(data.get("button", "left"))));
    if (!$.in_(button, $.setOf("left", "right", "middle"))) {
      button = "left";
    }
    lines = [];
    if (($.in_("x", data) || $.in_("y", data))) {
      pt = _extract_xy(data, width, height);
      if ((pt == null)) {
        return [_unsupported_say(action, data, "invalid x/y")];
      }
      $m.append(lines, ("move " + $.fmt($.getitem(pt, 0)) + " " + $.fmt($.getitem(pt, 1))));
    }
    $m.append(lines, ($.eq(action, "mouse_down") ? ("hold mouse " + $.fmt(button)) : "release mouse"));
    return lines;
  }
  detail_parts = [];
  if ($.eq(action, "long_press")) {
    pt = _extract_xy(data, width, height);
    if ((pt != null)) {
      $m.append(detail_parts, ("at (" + $.fmt($.getitem(pt, 0)) + ", " + $.fmt($.getitem(pt, 1)) + ")"));
    }
  } else if (($.eq(action, "navigate") && $.isinstance(data.get("url"), $.str))) {
    $m.append(detail_parts, ("url=" + $.fmt($.getitem(data, "url"))));
  } else if (($.eq(action, "open_app") && $.isinstance(data.get("app_name"), $.str))) {
    $m.append(detail_parts, ("app=" + $.fmt($.getitem(data, "app_name"))));
  }
  return [_unsupported_say(($.t($t4 = action) ? $t4 : "unknown"), data, $m.join(", ", detail_parts))];
}
const $default1_environment = DEFAULT_ENVIRONMENT;
export function build_payload(...$args) {
  let [messages, images, tools, max_tokens, environment, excluded_predefined_functions, enable_prompt_injection_detection, thinking_level, model] = $.params($args, ["messages", "images"], false, ["tools", "max_tokens", "environment", "excluded_predefined_functions", "enable_prompt_injection_detection", "thinking_level", "model"], false);
  if (tools === undefined) tools = $.tup();
  if (max_tokens === undefined) max_tokens = 800;
  if (environment === undefined) environment = $default1_environment;
  if (excluded_predefined_functions === undefined) excluded_predefined_functions = $.tup();
  if (enable_prompt_injection_detection === undefined) enable_prompt_injection_detection = null;
  if (thinking_level === undefined) thinking_level = null;
  if (model === undefined) model = "";
  let system_parts, contents, m, role, image_parts, f, mime, data, cu_cfg, request_tools, decls, level, gen_cfg, payload;
  system_parts = (() => { const $r = []; for (const m of $.iter(messages)) { if (!($.eq(m.role, "system") && $.t(m.content))) continue; $r.push(m.content); } return $r; })();
  contents = [];
  for (m of $.iter(messages)) {
    if ($.eq(m.role, "system")) {
      continue;
    }
    role = ($.eq(m.role, "assistant") ? "model" : "user");
    $m.append(contents, $.dictOf(["role", role], ["parts", [$.dictOf(["text", m.content])]]));
  }
  if ($.t(images)) {
    if ((!$.t(contents) || !$.eq($.getitem($.getitem(contents, -1), "role"), "user"))) {
      $m.append(contents, $.dictOf(["role", "user"], ["parts", []]));
    }
    image_parts = [];
    for (f of $.iter(images)) {
      [mime, data] = $.unpack(gemini_frame_image(f, model), 2);
      $m.append(image_parts, $.dictOf(["inlineData", $.dictOf(["mimeType", mime], ["data", data])]));
    }
    $.setitem($.getitem(contents, -1), "parts", $.add(image_parts, $.getitem($.getitem(contents, -1), "parts")));
  }
  if (!$.t(contents)) {
    $m.append(contents, $.dictOf(["role", "user"], ["parts", [$.dictOf(["text", "Inspect the screen and choose the next action."])]]));
  }
  cu_cfg = $.dictOf(["environment", environment]);
  if ($.t(excluded_predefined_functions)) {
    $.setitem(cu_cfg, "excludedPredefinedFunctions", $.list(excluded_predefined_functions));
  }
  if ((enable_prompt_injection_detection != null)) {
    $.setitem(cu_cfg, "enablePromptInjectionDetection", $.bool(enable_prompt_injection_detection));
  }
  request_tools = [$.dictOf(["computerUse", cu_cfg])];
  if ($.t(tools)) {
    decls = (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["name", t.name], ["description", t.description], ...$.pairs(($.t(t.parameters) ? $.dictOf(["parameters", t.parameters]) : $.dictOf())))); } return $r; })();
    $m.append(request_tools, $.dictOf(["functionDeclarations", decls]));
  }
  level = ($.t(thinking_level) ? $.dictOf(["thinkingLevel", thinking_level]) : null);
  gen_cfg = $.dictOf(["maxOutputTokens", output_budget(max_tokens, level)]);
  if ($.t(thinking_level)) {
    $.setitem(gen_cfg, "thinkingConfig", $.dictOf(["thinkingLevel", thinking_level]));
  }
  payload = $.dictOf(["contents", contents], ["tools", request_tools], ["generationConfig", gen_cfg]);
  if ($.t(system_parts)) {
    $.setitem(payload, "systemInstruction", $.dictOf(["parts", [$.dictOf(["text", $m.join("\n\n", system_parts)])]]));
  }
  return payload;
}
const $default2_model = DEFAULT_MODEL;
const $default3_base_url = DEFAULT_BASE_URL;
const $default4_environment = DEFAULT_ENVIRONMENT;
GeminiComputerUseProvider = $.cls(class GeminiComputerUseProvider extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url, environment, default_width, default_height, excluded_predefined_functions, enable_prompt_injection_detection, thinking_level, require_confirmation_blocks] = $.params($args, ["model", "api_key", "base_url"], false, ["environment", "default_width", "default_height", "excluded_predefined_functions", "enable_prompt_injection_detection", "thinking_level", "require_confirmation_blocks"], false);
    if (model === undefined) model = $default2_model;
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = $default3_base_url;
    if (environment === undefined) environment = $default4_environment;
    if (default_width === undefined) default_width = 1280;
    if (default_height === undefined) default_height = 800;
    if (excluded_predefined_functions === undefined) excluded_predefined_functions = $.tup();
    if (enable_prompt_injection_detection === undefined) enable_prompt_injection_detection = null;
    if (thinking_level === undefined) thinking_level = "auto";
    if (require_confirmation_blocks === undefined) require_confirmation_blocks = true;
    const self = this;
    let default$, $t1, $t2;
    self.model = $m.removeprefix(($.t($t1 = model) ? $t1 : DEFAULT_MODEL), "models/");
    self.name = ("gemini-computer-use:" + $.fmt(self.model));
    self._key = api_key;
    self.base_url = $m.rstrip(($.t($t2 = base_url) ? $t2 : DEFAULT_BASE_URL), "/");
    self.environment = environment;
    self.default_width = default_width;
    self.default_height = default_height;
    self.excluded_predefined_functions = $.tuple(excluded_predefined_functions);
    self.enable_prompt_injection_detection = enable_prompt_injection_detection;
    if ($.eq(thinking_level, "auto")) {
      default$ = default_thinking(self.model);
      self.thinking_level = ($.t(default$) ? default$.get("thinkingLevel") : null);
    } else {
      self.thinking_level = thinking_level;
    }
    self.require_confirmation_blocks = require_confirmation_blocks;
    self.timing = StreamTiming();
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    return $aio.agen((function* () {
      const self = this;
      let width, height, url, headers, payload, retried, text_buffer, yielded, flush_text_buffer, event, usage, cand, parts, part, fc, pending, lines, line, text, exc, $t1, $t2, $t3, $t4;
      if (!$.t(self._key)) {
        throw ProviderError("no Gemini API key (set GEMINI_API_KEY)");
      }
      width = ($.t(images) ? $.getitem(images, -1).width : self.default_width);
      height = ($.t(images) ? $.getitem(images, -1).height : self.default_height);
      url = ($.fmt($.attr(self, "base_url")) + "/models/" + $.fmt(self.model) + ":streamGenerateContent?alt=sse");
      headers = $.dictOf(["x-goog-api-key", self._key], ["content-type", "application/json"]);
      self.timing = StreamTiming();
      payload = build_payload(messages, images, $.kw({ tools, max_tokens, environment: self.environment, excluded_predefined_functions: self.excluded_predefined_functions, enable_prompt_injection_detection: self.enable_prompt_injection_detection, thinking_level: self.thinking_level, model: self.model }));
      retried = false;
      while (true) {
        text_buffer = [];
        yielded = false;
        flush_text_buffer = (($default5_buf) => function flush_text_buffer(buf) {
          if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [buf] = $.bindKw(arguments, ["buf"]);
          if (buf === undefined) buf = $default5_buf;
          let combined;
          if (!$.t(buf)) {
            return null;
          }
          combined = $m.strip($m.join("", buf));
          $m.clear(buf);
          if (!$.t(combined)) {
            return null;
          }
          return $.add(format_say(combined), "\n");
        })(text_buffer);
        try {
          $t1 = $aio.aiter(sse_json(url, $.kw({ headers, payload, timing: self.timing, base_url: $.attr(self, "base_url"), model_spec: self.name })));
          while (true) {
            $t2 = yield* $aio.anext($t1);
            if ($t2.done) break;
            event = $t2.value;
            if ($.in_("error", event)) {
              throw ProviderError(("Gemini Computer Use error: " + $.fmt(stream_error_text($.getitem(event, "error")))));
            }
            usage = event.get("usageMetadata");
            if ($.isinstance(usage, Mapping)) {
              if ((usage.get("promptTokenCount") != null)) {
                self.timing.input_tokens = usage.get("promptTokenCount");
              }
              if ((usage.get("candidatesTokenCount") != null)) {
                self.timing.output_tokens = usage.get("candidatesTokenCount");
              }
            }
            for (cand of $.iter(event.get("candidates", $.tup()))) {
              parts = cand.get("content", $.dictOf()).get("parts", $.tup());
              for (part of $.iter(parts)) {
                if ($.t(part.get("thought"))) {
                  continue;
                }
                fc = ($.t($t3 = part.get("functionCall")) ? $t3 : part.get("function_call"));
                if ($.isinstance(fc, Mapping)) {
                  pending = flush_text_buffer();
                  if ((pending != null)) {
                    self.timing.mark_token();
                    yielded = true;
                    yield $aio.item(pending);
                  }
                  lines = action_to_lines($.str(fc.get("name", "")), fc.get("args"), $.kw({ width, height, require_confirmation_blocks: self.require_confirmation_blocks }));
                  for (line of $.iter(lines)) {
                    self.timing.mark_token();
                    yielded = true;
                    yield $aio.item($.add(line, "\n"));
                  }
                  continue;
                }
                text = part.get("text");
                if (($.isinstance(text, $.str) && $.t(text))) {
                  $m.append(text_buffer, text);
                  if ($.in_("\n", text)) {
                    pending = flush_text_buffer();
                    if ((pending != null)) {
                      self.timing.mark_token();
                      yielded = true;
                      yield $aio.item(pending);
                    }
                  }
                }
              }
            }
          }
        } catch ($e4) {
          const $e = $.exc($e4);
          if ($.isinstance($e, ProviderError)) {
            exc = $e;
            if ((!$.t(yielded) && !$.t(retried) && $.t(is_thinking_rejection(exc)) && $.t(_drop_thinking_for_retry(payload, exc)))) {
              retried = true;
              self.timing = StreamTiming();
              continue;
            }
            throw $e;
          } else {
            throw $e4;
          }
        }
        pending = flush_text_buffer();
        if ((pending != null)) {
          self.timing.mark_token();
          yielded = true;
          yield $aio.item(pending);
        }
        if (($.t(retried) && $.t(yielded))) {
          self.thinking_level = null;
        }
        self.timing.mark_done();
        return null;
      }
    }).call(this));
  }
});
$.classattr(GeminiComputerUseProvider, "supports_images", true);
$.classattr(GeminiComputerUseProvider, "supports_audio_in", false);
$.classattr(GeminiComputerUseProvider, "coordinate_space", "pixels");
GeminiComputerUseProvider.__module__ = "freefall.providers.gemini_computer_use";
GeminiComputerUseProvider.__params__ = ["model", "api_key", "base_url", "environment", "default_width", "default_height", "excluded_predefined_functions", "enable_prompt_injection_detection", "thinking_level", "require_confirmation_blocks"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1, $t2;
  return GeminiComputerUseProvider($.kw({ model: ($.t($t1 = model) ? $t1 : DEFAULT_MODEL), api_key: config.api_key("gemini"), base_url: ($.t($t2 = config.base_url("gemini")) ? $t2 : DEFAULT_BASE_URL) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "_normalize_newlines": _normalize_newlines = value; break;
    case "quote_arg": quote_arg = value; break;
    case "format_say": format_say = value; break;
    case "denormalize_coord": denormalize_coord = value; break;
    case "denormalize_point": denormalize_point = value; break;
    case "denormalize_magnitude": denormalize_magnitude = value; break;
    case "normalize_gemini_key": normalize_gemini_key = value; break;
    case "_extract_xy": _extract_xy = value; break;
    case "_unsupported_say": _unsupported_say = value; break;
    case "action_to_lines": action_to_lines = value; break;
    case "build_payload": build_payload = value; break;
    case "create": create = value; break;
    case "DEFAULT_MODEL": DEFAULT_MODEL = value; break;
    case "DEFAULT_BASE_URL": DEFAULT_BASE_URL = value; break;
    case "DEFAULT_ENVIRONMENT": DEFAULT_ENVIRONMENT = value; break;
    case "GRID_SIZE": GRID_SIZE = value; break;
    case "DEFAULT_SCROLL_MAGNITUDE": DEFAULT_SCROLL_MAGNITUDE = value; break;
    case "_GEMINI_KEY_ALIASES": _GEMINI_KEY_ALIASES = value; break;
    case "GeminiComputerUseProvider": GeminiComputerUseProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
