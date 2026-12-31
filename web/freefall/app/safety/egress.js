import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import { parse } from "../../py/urllib.js";
import { _is_loopback, split_spec } from "../config.js";
export const __name__ = "freefall.safety.egress";
export let OFFLINE_DECIDERS, OFFLINE_PROVIDERS, SELF_HOSTED, OFFLINE_STT;
OFFLINE_DECIDERS = $.frozenset($.setOf("local", "heuristic", "none", "fake"));
OFFLINE_PROVIDERS = $.frozenset($.setOf("fake"));
SELF_HOSTED = $.frozenset($.setOf("openai-compatible", "ollama", "lmstudio", "vllm", "nemotron"));
export function _loopback_server(cfg, vendor) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, vendor] = $.bindKw(arguments, ["cfg", "vendor"]);
  let url, $t1;
  try {
    url = cfg.base_url(vendor);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return false;
    } else {
      throw $e1;
    }
  }
  if ((!$.t(url) && $.eq(vendor, "nemotron"))) {
    url = "http://127.0.0.1:8000/v1";
  }
  return _is_loopback(parse.urlsplit(url).hostname);
}
export function is_local(kind, spec, cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, spec, cfg] = $.bindKw(arguments, ["kind", "spec", "cfg"]);
  let vendor, rest, $t1, $t2, $t3;
  if ($.t(_ollama_cloud(spec))) {
    return false;
  }
  [vendor, rest] = $.unpack(split_spec(spec), 2);
  if ($.eq(kind, "decider")) {
    if ($.in_(vendor, OFFLINE_DECIDERS)) {
      return true;
    }
    if ($.eq(vendor, "structured")) {
      return ($.t($t1 = $.bool(rest)) ? is_local("provider", rest, cfg) : $t1);
    }
    return ($.t($t2 = $.in_(vendor, SELF_HOSTED)) ? _loopback_server(cfg, vendor) : $t2);
  }
  if ($.in_(vendor, OFFLINE_PROVIDERS)) {
    return true;
  }
  return ($.t($t3 = $.in_(vendor, SELF_HOSTED)) ? _loopback_server(cfg, vendor) : $t3);
}
OFFLINE_STT = $.frozenset($.setOf("fake", "off"));
export function stt_is_local(spec, cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, cfg] = $.bindKw(arguments, ["spec", "cfg"]);
  let vendor, _, local_speech, LOCAL_VENDOR, $t1;
  local_speech = $.module("freefall.audio.local_speech");
  LOCAL_VENDOR = $.module("freefall.audio.local_speech").LOCAL_VENDOR;
  [vendor, _] = $.unpack(split_spec(spec), 2);
  if (($.in_(vendor, OFFLINE_STT) || $.eq(vendor, LOCAL_VENDOR) || $.t(local_speech.is_local(spec)))) {
    return true;
  }
  return ($.t($t1 = $.eq(vendor, "openai-compatible")) ? _loopback_server(cfg, vendor) : $t1);
}
export function _pointer_is_local(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let pointer_url, $t1;
  pointer_url = $.module("freefall.point").pointer_url;
  if ((!$.t($.attr(cfg, "pointer")) || $.in_($m.lower($m.strip($.attr(cfg, "pointer"))), $.tup("off", "none")))) {
    return true;
  }
  try {
    return _is_loopback(parse.urlsplit(pointer_url($.attr(cfg, "pointer"), cfg)).hostname);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return false;
    } else {
      throw $e1;
    }
  }
}
export function _ollama_cloud(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  return $m.endswith($m.lower($m.strip(spec)), $.tup(":cloud", "-cloud"));
}
export function screen_stays_local(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let planners, deciders, $t1, $t2, $t3, $t4, $t5;
  try {
    planners = (() => { const $r = []; for (const s of $.iter(configured("provider", cfg))) { if (!($.isinstance(s, $.str) && $.t($m.strip(s)))) continue; $r.push(s); } return $r; })();
    deciders = (() => { const $r = []; for (const s of $.iter(configured("decider", cfg))) { if (!($.isinstance(s, $.str) && $.t($m.strip(s)))) continue; $r.push(s); } return $r; })();
    return ($.t($t4 = $.bool(planners)) ? ($.t($t3 = !$.any((function* ($first) { for (const s of $.iter($first)) { yield _ollama_cloud(s); } })($.iter($.tup(...$.spread(planners), ...$.spread(deciders)))))) ? ($.t($t2 = $.all((function* ($first) { for (const s of $.iter($first)) { yield is_local("provider", s, cfg); } })($.iter(planners)))) ? ($.t($t1 = $.all((function* ($first) { for (const s of $.iter($first)) { yield is_local("decider", s, cfg); } })($.iter(deciders)))) ? _pointer_is_local(cfg) : $t1) : $t2) : $t3) : $t4);
  } catch ($e5) {
    const $e = $.exc($e5);
    if ($.isinstance($e, $.Exception)) {
      return false;
    } else {
      throw $e5;
    }
  }
}
export function keep_local(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  if (!$.t(is_local("provider", cfg.provider, cfg))) {
    return [];
  }
  return keep_unnamed_local(cfg, ("your model " + $.fmt(cfg.provider) + " runs on this computer"), "Settings > Voice, or --stt parakeet:v3");
}
export function keep_unnamed_local(cfg, why, voice_hint) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, why, voice_hint] = $.bindKw(arguments, ["cfg", "why", "voice_hint"]);
  if (voice_hint === undefined) voice_hint = "--stt parakeet:v3";
  let notes;
  notes = [];
  if ((!$.in_("decider", cfg.named) && !$.t(is_local("decider", cfg.decider, cfg)))) {
    $m.append(notes, ($.fmt(why) + ", so the safety check uses the offline 'local' checker instead of " + $.fmt(cfg.decider) + " (set decider to choose a hosted one)"));
    cfg.decider = "local";
  }
  if ((!$.in_("stt", cfg.named) && !$.t(stt_is_local(cfg.stt, cfg)))) {
    $m.append(notes, ($.fmt(why) + ", so push to talk does not send your voice to " + $.fmt(cfg.stt) + ": pick a speech model on this computer (" + $.fmt(voice_hint) + "), or set stt to choose a hosted one"));
    cfg.stt = "off";
  }
  return notes;
}
export function _same(spec, allowed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, allowed] = $.bindKw(arguments, ["spec", "allowed"]);
  let vendor, rest, a_vendor, a_rest;
  if ($.eq($m.strip(allowed), "*")) {
    return true;
  }
  if ($.t(_ollama_cloud(spec))) {
    return $.eq(spec, $m.strip(allowed));
  }
  [vendor, rest] = $.unpack(split_spec(spec), 2);
  [a_vendor, a_rest] = $.unpack(split_spec(allowed), 2);
  if ((!$.t(a_vendor) || !$.eq(vendor, a_vendor))) {
    return false;
  }
  return (!$.t(a_rest) || $.eq(rest, a_rest));
}
export function configured(kind, cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, cfg] = $.bindKw(arguments, ["kind", "cfg"]);
  if ($.eq(kind, "decider")) {
    return [cfg.decider, ...$.spread(cfg.allowed_deciders)];
  }
  if ($.eq(kind, "live provider")) {
    return [cfg.live_provider, ...$.spread(cfg.allowed_providers)];
  }
  return [cfg.provider, ...$.spread(cfg.allowed_providers)];
}
export function check(kind, spec, cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, spec, cfg] = $.bindKw(arguments, ["kind", "spec", "cfg"]);
  let allowed, setting;
  if ((!$.isinstance(spec, $.str) || !$.t($m.strip(spec)) || $.gt($.len(spec), 256))) {
    throw $.ValueError(("invalid " + $.fmt(kind)));
  }
  spec = $m.strip(spec);
  allowed = (() => { const $r = []; for (const s of $.iter(configured(kind, cfg))) { if (!($.isinstance(s, $.str) && $.t($m.strip(s)))) continue; $r.push(s); } return $r; })();
  if (($.any((function* ($first) { for (const a of $.iter($first)) { yield _same(spec, a); } })($.iter(allowed))) || $.t(is_local(kind, spec, cfg)))) {
    return spec;
  }
  setting = ($.eq(kind, "decider") ? "allowed_deciders" : "allowed_providers");
  throw $.ValueError(($.fmt(kind) + " " + $.fmt(spec, "", "r") + " is not allowed: a caller can choose only " + $.fmt($m.join(", ", (function* ($first) { for (const a of $.iter($first)) { yield $.repr(a); } })($.iter(allowed)))) + " (add others to " + $.fmt(setting) + " in your config) or one that stays on this computer"));
}
export const $set = (name, value) => {
  switch (name) {
    case "_loopback_server": _loopback_server = value; break;
    case "is_local": is_local = value; break;
    case "stt_is_local": stt_is_local = value; break;
    case "_pointer_is_local": _pointer_is_local = value; break;
    case "_ollama_cloud": _ollama_cloud = value; break;
    case "screen_stays_local": screen_stays_local = value; break;
    case "keep_local": keep_local = value; break;
    case "keep_unnamed_local": keep_unnamed_local = value; break;
    case "_same": _same = value; break;
    case "configured": configured = value; break;
    case "check": check = value; break;
    case "OFFLINE_DECIDERS": OFFLINE_DECIDERS = value; break;
    case "OFFLINE_PROVIDERS": OFFLINE_PROVIDERS = value; break;
    case "SELF_HOSTED": SELF_HOSTED = value; break;
    case "OFFLINE_STT": OFFLINE_STT = value; break;
    default: throw new $.AttributeError(name);
  }
};
