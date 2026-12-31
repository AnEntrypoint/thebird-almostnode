import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as os from "../py/os.js";
import * as sys from "../py/sys.js";
import { split_spec } from "./config.js";
import { THIS_COMPUTER } from "./platforms.js";
export const __name__ = "freefall.cli";
export let KEY_ENV_FOR, APP_KEYS_ENV, PLANNER_STT;
export function _key_vendor(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, rest, v;
  [vendor, rest] = $.unpack(split_spec(spec), 2);
  if ($.in_(vendor, $.setOf("local", "heuristic", "none", "fake", "off", "nemotron", "ollama", "lmstudio", "vllm", "openai-compatible", "whisper-local", "chatgpt", "codex", "parakeet", "canary", "whisper"))) {
    return null;
  }
  if ($.eq(vendor, "structured")) {
    return _key_vendor(rest);
  }
  if ($.eq(vendor, "split")) {
    return $.next((function* ($first) { for (const half of $.iter($first)) { if (!$.t((v = _key_vendor(half)))) continue; yield v; } })($.iter($m.split(rest, "|"))), null);
  }
  if (($.in_(vendor, $.setOf("jev", "typesafe")) && $m.startswith(rest, "openrouter:"))) {
    return "openrouter";
  }
  return $.dictOf(["openai-decisions", "openai"], ["decisions", "openai"], ["jev", "typesafe"], ["gemini-decision", "gemini"], ["claude", "anthropic"], ["google", "gemini"], ["gemini-live", "gemini"], ["gemini-duplex", "gemini"], ["gemini-computer-use", "gemini"], ["openai-responses", "openai"], ["openai-realtime", "openai"], ["realtime", "openai"], ["qwen", "dashscope"], ["qwen-omni", "dashscope"]).get(vendor, vendor);
}
export function _key_vendors(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, rest, out, half, key_vendor;
  [vendor, rest] = $.unpack(split_spec(spec), 2);
  if ($.eq(vendor, "split")) {
    out = [];
    for (half of $.iter($m.split(rest, "|"))) {
      out = $.iadd(out, (() => { const $r = []; for (const v of $.iter(_key_vendors(half))) { if (!!$.in_(v, out)) continue; $r.push(v); } return $r; })());
    }
    return out;
  }
  key_vendor = _key_vendor(spec);
  return ((key_vendor == null) ? [] : [key_vendor]);
}
export function _vendor_has_key(cfg, spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, spec] = $.bindKw(arguments, ["cfg", "spec"]);
  return $.all((function* ($first) { for (const v of $.iter($first)) { yield (cfg.api_key(v) != null); } })($.iter(_key_vendors(spec))));
}
KEY_ENV_FOR = $.dictOf(["openai", "OPENAI_API_KEY"], ["anthropic", "ANTHROPIC_API_KEY"], ["gemini", "GEMINI_API_KEY"], ["openrouter", "OPENROUTER_API_KEY"], ["deepseek", "DEEPSEEK_API_KEY"], ["vercel", "AI_GATEWAY_API_KEY"]);
APP_KEYS_ENV = "FREEFALL_APP_KEYS";
export function _voice_language_report(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let fallback, requested, selected, warning, choices, advice, spec, problem, local_speech, language_name;
  local_speech = $.module("freefall.audio.local_speech");
  language_name = $.module("freefall.audio.languages").language_name;
  fallback = local_speech.language_fallback(cfg.stt, cfg.stt_language);
  if ((fallback == null)) {
    return null;
  }
  requested = language_name(cfg.stt_language);
  selected = ($.t(fallback) ? ($.fmt(language_name(fallback)) + " (" + $.fmt(fallback) + ")") : "the speech helper's fixed default (exact language unavailable)");
  if (!$.t(requested)) {
    return $.tup(("Auto mode would use " + $.fmt(selected) + ". This model does not detect the language from audio."), null);
  }
  warning = ($.fmt(cfg.stt) + " cannot use " + $.fmt(requested) + " for transcription. It would use " + $.fmt(selected) + " on this device. The planner keeps the " + $.fmt(requested) + " hint.");
  choices = $m.join(", ", $.getitem(local_speech.MODELS, cfg.stt).languages);
  advice = ("Choose a supported --stt-language (" + $.fmt(choices) + "). For automatic detection on this device, ");
  for (spec of $.iter($.tup("whisper:small", "whisper:turbo"))) {
    if (!$.in_(spec, local_speech.MODELS)) {
      continue;
    }
    problem = local_speech.problem(spec);
    if ($.in_(problem, $.tup(local_speech.UNSUPPORTED, local_speech.NO_RUNTIME))) {
      return $.tup(warning, ("Once local speech is available, choose a supported --stt-language (" + $.fmt(choices) + ")."));
    }
    if ((problem == null)) {
      return $.tup(warning, $.add(advice, ("try --stt " + $.fmt(spec) + ".")));
    }
  }
  return $.tup(warning, $.add(advice, "run freefall speech-model install whisper:small, then use --stt whisper:small."));
}
PLANNER_STT = $.dictOf(["deepseek", "deepseek:asr"], ["gemini", "gemini:gemini-3.5-flash-lite"]);
export function serve_notes(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let notes, own_stt, from_app, key_vendor, why, env, note, src, supplied, where, exc, reason, report, description, advice, spoken, $t1, spec_problem, $t2, $t3, language_name, LOCAL_VENDOR, LocalURLError, loopback_url, safe_url, setting_detail, $t4;
  notes = $.list(cfg.kept_local);
  if (!$.t(_vendor_has_key(cfg, cfg.decider))) {
    $m.append(notes, ("safety checker " + $.fmt(cfg.decider) + " has no key, using the offline 'local' checker"));
    cfg.decider = "local";
  }
  own_stt = PLANNER_STT.get(($.t($t1 = _key_vendor(cfg.provider)) ? $t1 : ""));
  if (($.t(own_stt) && !$.t(_vendor_has_key(cfg, cfg.stt)) && $.t(_vendor_has_key(cfg, cfg.provider)))) {
    $m.append(notes, ("speech-to-text " + $.fmt(cfg.stt) + " has no key, using " + $.fmt(own_stt)));
    cfg.stt = own_stt;
  }
  if (!$.t(_vendor_has_key(cfg, cfg.stt))) {
    $m.append(notes, ("speech-to-text " + $.fmt(cfg.stt) + " has no key, so push to talk is off until you pick a speech model on this computer or give it its key"));
    cfg.stt = "off";
  }
  from_app = os.environ.get(APP_KEYS_ENV);
  key_vendor = _key_vendor(cfg.provider);
  spec_problem = $.module("freefall.providers").spec_problem;
  if ($.t((why = spec_problem(cfg.provider)))) {
    $m.append(notes, ($.fmt(why) + ": every request will fail until you name one, then restart this brain"));
  } else if (!$.t(_vendor_has_key(cfg, cfg.provider))) {
    env = KEY_ENV_FOR.get(($.t($t2 = key_vendor) ? $t2 : ""), ("a " + $.fmt(key_vendor) + " key"));
    if ((from_app != null)) {
      $m.append(notes, ("model " + $.fmt(cfg.provider) + " needs " + $.fmt(env) + ", which is not saved in Freefall.app: tasks will fail until you paste it in Settings > Models or pick another model"));
    } else if ($.eq(sys.platform, "win32")) {
      $m.append(notes, ("model " + $.fmt(cfg.provider) + " needs " + $.fmt(env) + ", which is not set. Tasks will fail until you add " + $.fmt(env) + " to your user environment variables and restart both the brain and Freefall, or pick another model."));
    } else {
      note = ("model " + $.fmt(cfg.provider) + " needs " + $.fmt(env) + ", which is not set: tasks will fail until you export " + $.fmt(env) + "=... before starting this brain, or pick another model.");
      if ($.eq(sys.platform, "darwin")) {
        note = $.iadd(note, " Keys saved in Freefall.app reach only the brain the app starts");
      }
      $m.append(notes, note);
    }
  } else if ((key_vendor != null)) {
    src = cfg.api_key_source(key_vendor);
    supplied = $.setOf_($.filter(null, $m.split(($.t($t3 = from_app) ? $t3 : ""), ",")));
    where = ($.in_(src, supplied) ? "from Freefall.app (Keychain)" : "from this environment");
    $m.append(notes, ("model " + $.fmt(cfg.provider) + " uses " + $.fmt(src) + ", " + $.fmt(where)));
  }
  language_name = $.module("freefall.audio.languages").language_name;
  LOCAL_VENDOR = $.module("freefall.audio.local_speech").LOCAL_VENDOR;
  if ($.eq($.getitem(split_spec(cfg.stt), 0), LOCAL_VENDOR)) {
    LocalURLError = $.module("freefall.audio.stt").LocalURLError;
    loopback_url = $.module("freefall.audio.stt").loopback_url;
    safe_url = $.module("freefall.audio.stt").safe_url;
    setting_detail = $.module("freefall.audio.stt").setting_detail;
    try {
      $m.append(notes, ("speech-to-text " + $.fmt(cfg.stt) + " at " + $.fmt(safe_url(loopback_url(cfg.base_url_unchecked(LOCAL_VENDOR)))) + ": audio stays on " + $.fmt(THIS_COMPUTER)));
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, LocalURLError)) {
        exc = $e;
        reason = setting_detail($.str(exc), cfg.base_url_unchecked(LOCAL_VENDOR));
        $m.append(notes, ("speech-to-text " + $.fmt(cfg.stt) + " is refused: " + $.fmt(reason)));
      } else {
        throw $e4;
      }
    }
  }
  if ($.t((report = _voice_language_report(cfg)))) {
    [description, advice] = $.unpack(report, 2);
    $m.append(notes, ($.t(advice) ? ($.fmt(description) + " " + $.fmt(advice)) : ($.fmt(cfg.stt) + " is selected. " + $.fmt(description))));
  } else if ($.t((spoken = language_name(cfg.stt_language)))) {
    $m.append(notes, ("spoken language: " + $.fmt(spoken) + " (" + $.fmt(cfg.stt_language) + ")"));
  }
  return notes;
}
export const $set = (name, value) => {
  switch (name) {
    case "_key_vendor": _key_vendor = value; break;
    case "_key_vendors": _key_vendors = value; break;
    case "_vendor_has_key": _vendor_has_key = value; break;
    case "_voice_language_report": _voice_language_report = value; break;
    case "serve_notes": serve_notes = value; break;
    case "KEY_ENV_FOR": KEY_ENV_FOR = value; break;
    case "APP_KEYS_ENV": APP_KEYS_ENV = value; break;
    case "PLANNER_STT": PLANNER_STT = value; break;
    default: throw new $.AttributeError(name);
  }
};
