import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as ipaddress from "../py/ipaddress.js";
import * as math from "../py/math.js";
import * as os from "../py/os.js";
import * as sys from "../py/sys.js";
import * as tomllib from "../py/tomllib.js";
import { fields } from "../py/dataclasses.js";
import { Path } from "../py/pathlib.js";
import { parse } from "../py/urllib.js";
export const __name__ = "freefall.config";
export let DEFAULT_KEY_ENVS, DEFAULT_BASE_URLS, GATE_PROFILES, FREEFALL_ENVS, WINDOWS_ENV_KEYS, MAX_CONFIG_BYTES, CWD_CONFIG, CONFIG_PATHS, CWD_CONFIG_ALLOWED, _CWD_CONFIG_REFUSED, _LAN_NETS, DEFAULT_MAX_TURNS, DRIVE_MAX_TURNS, Config, PLATFORM_BOOLS, INTERNAL_FIELDS, CWD_CONFIG_UNTRUSTED, BOOL_TRUE, BOOL_FALSE, REASONING_EFFORTS, ConfigError, ROUTING_VENDORS, WRAPPING_VENDORS;
DEFAULT_KEY_ENVS = $.dictOf(["openai", ["OPENAI_API_KEY"]], ["anthropic", ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY"]], ["gemini", ["GEMINI_API_KEY", "GOOGLE_API_KEY"]], ["openrouter", ["OPENROUTER_API_KEY"]], ["deepseek", ["DEEPSEEK_API_KEY"]], ["vercel", ["AI_GATEWAY_API_KEY"]], ["openai-compatible", ["OPENAI_COMPATIBLE_API_KEY"]], ["ollama", ["OLLAMA_API_KEY"]], ["deepgram", ["DEEPGRAM_API_KEY"]], ["typesafe", ["TYPESAFE_API_KEY"]], ["liquid", ["LIQUID_API_KEY"]], ["dashscope", ["DASHSCOPE_API_KEY"]], ["dexter", ["FREEFALL_DEXTER_KEY"]]);
DEFAULT_BASE_URLS = $.dictOf(["openai", "https://api.openai.com/v1"], ["anthropic", "https://api.anthropic.com/v1"], ["gemini", "https://generativelanguage.googleapis.com/v1beta"], ["openrouter", "https://openrouter.ai/api/v1"], ["deepseek", "https://api.deepseek.com"], ["vercel", "https://ai-gateway.vercel.sh/v1"], ["ollama", "http://localhost:11434/v1"], ["lmstudio", "http://localhost:1234/v1"], ["vllm", "http://localhost:8000/v1"], ["openai-compatible", "http://localhost:8000/v1"], ["whisper-local", "http://127.0.0.1:8178/v1"]);
GATE_PROFILES = $.tup("main", "floor");
export function gate_profile_notice(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let profile;
  profile = $.getattr(cfg, "gate_profile", "main");
  if ($.eq(profile, "main")) {
    return null;
  }
  return ("gate profile: " + $.fmt(profile) + " (asks only for sends, deletes, purchases, payments and credentials)");
}
FREEFALL_ENVS = $.dictOf(["FREEFALL_POINTER", "pointer"], ["FREEFALL_DEXTER_URL", "dexter_url"], ["FREEFALL_POINTER_GUARD_BOX", "pointer_guard_box"], ["FREEFALL_DEXTER_ALLOW_CLEARTEXT", "dexter_allow_cleartext"], ["FREEFALL_GATE_PROFILE", "gate_profile"]);
WINDOWS_ENV_KEYS = $.tup($.tup("HKEY_CURRENT_USER", "Environment"), $.tup("HKEY_LOCAL_MACHINE", "SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment"));
export function windows_env_value(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let winreg;
  if (!$.eq(sys.platform, "win32")) {
    return null;
  }
  winreg = $.installed("winreg");
  return read_windows_env(winreg, name);
}
export function read_windows_env(winreg, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [winreg, name] = $.bindKw(arguments, ["winreg", "name"]);
  let root, path, key, value, kind, $t1, $t2, $t3, $t4;
  for ([root, path] of $.iter(WINDOWS_ENV_KEYS)) {
    try {
      $t1 = winreg.OpenKey($.getattr(winreg, root), path);
      key = $.enter($t1);
      $t2 = true;
      try {
        [value, kind] = $.unpack(winreg.QueryValueEx(key, name), 2);
      } catch ($e3) {
        $t2 = false;
        if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
      } finally {
        if ($t2) $t1.__exit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.OSError)) {
        continue;
      } else {
        throw $e4;
      }
    }
    if (!$.isinstance(value, $.str)) {
      continue;
    }
    if ($.eq(kind, winreg.REG_EXPAND_SZ)) {
      value = winreg.ExpandEnvironmentStrings(value);
    }
    if ($.t($m.strip(value))) {
      return value;
    }
  }
  return null;
}
MAX_CONFIG_BYTES = (1024 * 1024);
CWD_CONFIG = Path("freefall.toml");
CONFIG_PATHS = [$.truediv($.truediv($.truediv(Path.home(), ".config"), "freefall"), "config.toml"), CWD_CONFIG];
CWD_CONFIG_ALLOWED = $.frozenset($.setOf("exclude_bundle_ids", "stt_language", "live_silence_ms", "ring_size", "jpeg_quality"));
_CWD_CONFIG_REFUSED = $.frozenset($.setOf("dry_run", "max_turns", "max_seconds", "max_tokens", "pointer_max_seconds", "pointer_max_presses", "frames_per_turn", "max_edge", "fps", "change_threshold", "heartbeat_s", "app_response_timeout_s", "coordinate_space", "codex_effort", "ollama", "partial_every_s", "voice_hangover", "base_urls", "keys", "key_envs", "decider", "allowed_providers", "allowed_deciders", "risk_check", "risk_threshold", "risk_timeout_s", "risk_fast_path", "confirmations", "gate_profile", "drive_allowed", "pointer", "dexter_url", "dexter_allow_cleartext", "codex_bin", "provider", "stt", "stt_early", "live_provider", "grounder", "data_dir", "runs_dir", "log_sessions", "display", "pointer_guard_box", "app_notes", "reasoning_effort"));
export function _is_loopback(host) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host] = $.bindKw(arguments, ["host"]);
  let name, ip, $t1;
  if (!$.t(host)) {
    return false;
  }
  name = $m.rstrip($m.lower($m.strip(host, "[]")), ".");
  if ($.eq(name, "localhost")) {
    return true;
  }
  try {
    ip = ipaddress.ip_address(name);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return false;
    } else {
      throw $e1;
    }
  }
  if (($.isinstance(ip, ipaddress.IPv6Address) && (ip.ipv4_mapped != null))) {
    ip = ip.ipv4_mapped;
  }
  return ip.is_loopback;
}
_LAN_NETS = $.tuple((function* ($first) { for (const n of $.iter($first)) { yield ipaddress.ip_network(n); } })($.iter($.tup("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "fc00::/7", "fe80::/10"))));
export function host_kind(host) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host] = $.bindKw(arguments, ["host"]);
  let name, ip, label, $t1, $t2;
  if ($.t(_is_loopback(host))) {
    return "loopback";
  }
  name = $m.rstrip($m.lower($m.strip(($.t($t1 = host) ? $t1 : ""), "[]")), ".");
  try {
    ip = ipaddress.ip_address(name);
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ValueError)) {
      label = $m.removesuffix(name, ".local");
      if (($m.endswith(name, ".local") && $.t(label) && $.all((function* ($first) { for (const c of $.iter($first)) { yield ($m.isascii(c) && ($m.isalnum(c) || $.in_(c, "-."))); } })($.iter(label))))) {
        return "lan";
      }
      return "remote";
    } else {
      throw $e2;
    }
  }
  if (($.isinstance(ip, ipaddress.IPv6Address) && (ip.ipv4_mapped != null))) {
    ip = ip.ipv4_mapped;
  }
  return ($.any((function* ($first) { for (const n of $.iter($first)) { yield $.in_(ip, n); } })($.iter(_LAN_NETS))) ? "lan" : "remote");
}
export function ws_proxy(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  return ($.t(_is_loopback(parse.urlsplit(url).hostname)) ? null : true);
}
export function check_base_url(vendor, url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor, url] = $.bindKw(arguments, ["vendor", "url"]);
  let parts, host, _, cleartext_ok, $t1;
  try {
    parts = parse.urlsplit(url);
    host = parts.hostname;
    _ = parts.port;
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      throw $.thrown($.ValueError(("base URL for " + $.fmt(vendor, "", "r") + " is not a valid URL")), null);
    } else {
      throw $e1;
    }
  }
  if (((parts.username != null) || (parts.password != null) || $.in_("@", parts.netloc))) {
    throw $.ValueError(("base URL for " + $.fmt(vendor, "", "r") + " must not contain credentials"));
  }
  if ((!$.in_(parts.scheme, $.tup("http", "https")) || !$.t(host))) {
    throw $.ValueError(("base URL for " + $.fmt(vendor, "", "r") + " must be an http:// or https:// URL"));
  }
  cleartext_ok = $.eq(os.environ.get("FREEFALL_ALLOW_CLEARTEXT_BASE_URL"), "1");
  if (($.eq(parts.scheme, "http") && !$.t(_is_loopback(host)) && !$.t(cleartext_ok))) {
    throw $.ValueError(("base URL for " + $.fmt(vendor, "", "r") + " uses cleartext http:// to " + $.fmt(host, "", "r") + ", which would send keys and screenshots unencrypted; use https://, an SSH tunnel to a local port, or set FREEFALL_ALLOW_CLEARTEXT_BASE_URL=1"));
  }
}
DEFAULT_MAX_TURNS = 6;
DRIVE_MAX_TURNS = 10;
Config = $.cls(class Config extends $.PyObject {
  api_key(vendor) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor] = $.bindKw(arguments, ["vendor"]);
    const self = this;
    let name, value;
    for (name of $.iter(self.key_envs.get(vendor, []))) {
      value = os.environ.get(name);
      if ($.t(value)) {
        return value;
      }
    }
    return null;
  }
  api_key_source(vendor) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor] = $.bindKw(arguments, ["vendor"]);
    const self = this;
    let name;
    for (name of $.iter(self.key_envs.get(vendor, []))) {
      if ($.t(os.environ.get(name))) {
        return name;
      }
    }
    return null;
  }
  reload_windows_key(vendor) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor] = $.bindKw(arguments, ["vendor"]);
    const self = this;
    let name, value;
    if ((self.api_key(vendor) != null)) {
      return null;
    }
    for (name of $.iter(self.key_envs.get(vendor, []))) {
      value = windows_env_value(name);
      if ($.t(value)) {
        $.setitem(os.environ, name, value);
        return name;
      }
    }
    return null;
  }
  base_url(vendor) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor] = $.bindKw(arguments, ["vendor"]);
    const self = this;
    let url;
    url = self.base_url_unchecked(vendor);
    if ($.t(url)) {
      check_base_url(vendor, url);
    }
    return url;
  }
  base_url_unchecked(vendor) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor] = $.bindKw(arguments, ["vendor"]);
    const self = this;
    let env, $t1, $t2;
    env = os.environ.get(("FREEFALL_" + $.fmt($m.replace($m.upper(vendor), "-", "_")) + "_BASE_URL"));
    return $m.rstrip(($.t($t2 = env) ? $t2 : ($.t($t1 = self.base_urls.get(vendor)) ? $t1 : "")), "/");
  }
  ollama_think(model) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
    const self = this;
    let think;
    think = self.ollama.get("think", false);
    if ($.isinstance(think, $.list)) {
      return $.in_(model, think);
    }
    return (think === true);
  }
  set_key_env(vendor, env_name) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor, env_name] = $.bindKw(arguments, ["vendor", "env_name"]);
    const self = this;
    let envs, remember_env;
    remember_env = $.module("freefall.redact").remember_env;
    remember_env(env_name);
    envs = self.key_envs.setdefault(vendor, []);
    if ($.in_(env_name, envs)) {
      $m.remove(envs, env_name);
    }
    $m.insert(envs, 0, env_name);
  }
  turns_for(mode) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [mode] = $.bindKw(arguments, ["mode"]);
    const self = this;
    if ($.gt(self.max_turns, 0)) {
      return self.max_turns;
    }
    return ($.eq(mode, "drive") ? DRIVE_MAX_TURNS : DEFAULT_MAX_TURNS);
  }
  public_dict() {
    const self = this;
    let out;
    out = (() => { const $r = $.dictOf(); for (const f of $.iter(fields(self))) { $r.set(f.name, $.getattr(self, f.name)); } return $r; })();
    $.setitem(out, "named", $.sorted(self.named));
    return out;
  }
});
$.dataclass(Config, [["provider", "openrouter:openai/gpt-6.1-terra"], ["decider", "openai:gpt-6-luna"], ["dry_run", true], ["max_edge", 1280], ["fps", 4.0], ["jpeg_quality", 70], ["change_threshold", 1.5], ["heartbeat_s", 2.0], ["ring_size", 8], ["display", 0], ["exclude_bundle_ids", null, () => $.call($.list)], ["max_turns", 0], ["max_seconds", 120.0], ["max_tokens", 600], ["frames_per_turn", 1], ["app_response_timeout_s", 1.5], ["coordinate_space", "auto"], ["named_press", true], ["read_back", null], ["read_back_stop_on_change", null], ["risk_threshold", 0.6], ["risk_timeout_s", 2.5], ["risk_check", "mutating"], ["risk_fast_path", true], ["confirmations", true], ["gate_profile", "main"], ["allowed_providers", null, () => $.call($.list)], ["allowed_deciders", null, () => $.call($.list)], ["drive_allowed", false], ["pointer", ""], ["dexter_url", ""], ["pointer_max_seconds", 20.0], ["pointer_max_presses", 2], ["pointer_guard_box", ""], ["dexter_allow_cleartext", false], ["stt", "openai:gpt-4o-mini-transcribe"], ["stt_language", ""], ["partial_every_s", 1.0], ["stt_early", "auto"], ["voice_hangover", "adaptive"], ["live_provider", "gemini-live:gemini-live-1"], ["grounder", "gemini-computer-use:gemini-3.5-flash-lite"], ["live_silence_ms", 300], ["codex_bin", ""], ["codex_effort", "low"], ["ollama", null, () => $.call($.dict)], ["reasoning_effort", ""], ["runs_dir", "runs"], ["log_sessions", false], ["data_dir", $.str($.truediv(Path.home(), ".freefall"))], ["app_notes", true], ["key_envs", null, () => $.call((() => (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(DEFAULT_KEY_ENVS.items())) { $r.set(k, $.list(v)); } return $r; })()))], ["base_urls", null, () => $.call((() => $.dict(DEFAULT_BASE_URLS)))], ["named", null, () => $.call($.frozenset), { compare: false, repr: false }], ["kept_local", null, () => $.call($.list), { compare: false, repr: false }], ["provider_note", "", null, { compare: false, repr: false }]], {"floats": ["fps", "change_threshold", "heartbeat_s", "max_seconds", "app_response_timeout_s", "risk_threshold", "risk_timeout_s", "pointer_max_seconds", "partial_every_s"]});
Config.__module__ = "freefall.config";
PLATFORM_BOOLS = $.frozenset($.setOf("read_back", "read_back_stop_on_change"));
export function read_back_flags(cfg, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, platform] = $.bindKw(arguments, ["cfg", "platform"]);
  let mac, on, stop;
  mac = $.eq(platform, "macos");
  on = $.getattr(cfg, "read_back", null);
  stop = $.getattr(cfg, "read_back_stop_on_change", null);
  return $.tup(((on == null) ? mac : $.bool(on)), ((stop == null) ? mac : $.bool(stop)));
}
export function _checked(key, current, value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [key, current, value] = $.bindKw(arguments, ["key", "current", "value"]);
  let expected, ok, $t1;
  if (($.isinstance(current, $.bool) || $.in_(key, PLATFORM_BOOLS))) {
    [expected, ok] = $.unpack($.tup("a boolean", $.isinstance(value, $.bool)), 2);
  } else if ($.isinstance(current, $.int)) {
    [expected, ok] = $.unpack($.tup("an integer", ($.isinstance(value, $.int) && !$.isinstance(value, $.bool))), 2);
  } else if ($.isinstance(current, $.float)) {
    [expected, ok] = $.unpack($.tup("a number", ($.isinstance(value, $.tup($.int, $.float)) && !$.isinstance(value, $.bool))), 2);
    if ($.t(ok)) {
      try {
        value = $.float(value);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.OverflowError)) {
          throw $.thrown($.ValueError(("config " + $.fmt(key, "", "r") + " must be a finite number")), null);
        } else {
          throw $e1;
        }
      }
    }
  } else if ($.isinstance(current, $.str)) {
    [expected, ok] = $.unpack($.tup("a string", $.isinstance(value, $.str)), 2);
  } else if ($.isinstance(current, $.list)) {
    [expected, ok] = $.unpack($.tup("a list of strings", ($.isinstance(value, $.list) && $.all((function* ($first) { for (const item of $.iter($first)) { yield $.isinstance(item, $.str); } })($.iter(value))))), 2);
  } else if ($.isinstance(current, $.dict)) {
    [expected, ok] = $.unpack($.tup("a table", $.isinstance(value, $.dict)), 2);
  } else {
    return value;
  }
  if (!$.t(ok)) {
    throw $.ValueError(("config " + $.fmt(key, "", "r") + " must be " + $.fmt(expected) + ", got " + $.fmt(value, "", "r")));
  }
  return value;
}
export function _checked_ollama(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let think, unknown;
  if (!$.isinstance(value, $.dict)) {
    throw $.ValueError(("config 'ollama' must be a table, got " + $.fmt(value, "", "r")));
  }
  think = value.get("think", false);
  if (!($.isinstance(think, $.bool) || ($.isinstance(think, $.list) && $.all((function* ($first) { for (const m of $.iter($first)) { yield $.isinstance(m, $.str); } })($.iter(think)))))) {
    throw $.ValueError(("config 'ollama.think' must be true, false or a list of model names, got " + $.fmt(think, "", "r")));
  }
  unknown = $.sorted($.sub($.setOf_(value), $.setOf("think")));
  if ($.t(unknown)) {
    throw $.ValueError(("config 'ollama' has unknown keys: " + $.fmt($m.join(", ", unknown))));
  }
  return $.dict(value);
}
export function _shown_setting(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let hidden, text, _KEY_SHAPED, MARK, redact;
  _KEY_SHAPED = $.module("freefall.redact")._KEY_SHAPED;
  MARK = $.module("freefall.redact").MARK;
  redact = $.module("freefall.redact").redact;
  hidden = function hidden(item) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [item] = $.bindKw(arguments, ["item"]);
    return (($.isinstance(item, $.str) && $.t(_KEY_SHAPED.fullmatch($m.strip(item)))) ? MARK : item);
  };
  text = redact($.repr(($.isinstance(value, $.list) ? (() => { const $r = []; for (const item of $.iter(value)) { $r.push(hidden(item)); } return $r; })() : hidden(value))));
  return ($.le($.len(text), 80) ? text : $.add($.slice(text, null, 77), "..."));
}
export function _checked_key_envs(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let vendor, envs, $t1;
  if (!$.isinstance(value, $.dict)) {
    throw ConfigError(("key_envs must be a table of provider = [variable names], not " + $.fmt(_shown_setting(value))));
  }
  for ([vendor, envs] of $.iter(value.items())) {
    if ((!$.isinstance(envs, $.list) || !$.all((function* ($first) { for (const env of $.iter($first)) { yield ($.t($t1 = $.isinstance(env, $.str)) ? $m.strip(env) : $t1); } })($.iter(envs))))) {
      throw ConfigError(("key_envs." + $.fmt(vendor) + " must be a list of environment variable names, not " + $.fmt(_shown_setting(envs))));
    }
  }
  return (() => { const $r = $.dictOf(); for (const [vendor, envs] of $.iter(value.items())) { $r.set(vendor, $.list(envs)); } return $r; })();
}
INTERNAL_FIELDS = $.frozenset($.setOf("named", "kept_local", "provider_note"));
CWD_CONFIG_UNTRUSTED = $.sub($.or_($.or_($.frozenset($.sub((() => { const $r = $.setOf(); for (const f of $.iter(fields(Config))) { $r.add(f.name); } return $r; })(), INTERNAL_FIELDS)), $.setOf("keys")), _CWD_CONFIG_REFUSED), CWD_CONFIG_ALLOWED);
export function _apply(cfg, data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, data] = $.bindKw(arguments, ["cfg", "data"]);
  let names, applied, key, value, vendor, env_name, envs, env, remember_env;
  names = $.sub((() => { const $r = $.setOf(); for (const f of $.iter(fields(cfg))) { $r.add(f.name); } return $r; })(), INTERNAL_FIELDS);
  applied = $.setOf_();
  for ([key, value] of $.iter(data.items())) {
    key = $m.replace(key, "-", "_");
    if (($.in_(key, names) || $.in_(key, $.tup("keys", "ollama")))) {
      applied.add(key);
    }
    if ($.in_(key, $.tup("keys", "base_urls"))) {
      if ((!$.isinstance(value, $.dict) || !$.all((function* ($first) { for (const item of $.iter($first)) { yield $.isinstance(item, $.str); } })($.iter(value.values()))))) {
        throw $.ValueError(("config " + $.fmt(key, "", "r") + " must be a table of strings"));
      }
      if ($.eq(key, "keys")) {
        for ([vendor, env_name] of $.iter(value.items())) {
          cfg.set_key_env(vendor, env_name);
        }
      } else {
        cfg.base_urls.update(value);
      }
    } else if ($.eq(key, "ollama")) {
      cfg.ollama.update(_checked_ollama(value));
    } else if ($.eq(key, "key_envs")) {
      remember_env = $.module("freefall.redact").remember_env;
      cfg.key_envs = _checked_key_envs(value);
      for (envs of $.iter(cfg.key_envs.values())) {
        for (env of $.iter(envs)) {
          remember_env(env);
        }
      }
    } else if ($.in_(key, names)) {
      $.setattr(cfg, key, _checked(key, $.declared($.getattr(cfg, key), cfg, key), value));
    }
  }
  return applied;
}
BOOL_TRUE = $.frozenset($.setOf("1", "true", "yes", "on"));
BOOL_FALSE = $.frozenset($.setOf("0", "false", "no", "off"));
export function _coerce(current, raw, env) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [current, raw, env] = $.bindKw(arguments, ["current", "raw", "env"]);
  if (env === undefined) env = "";
  let norm, name, value, $t1, $t2, $t3, $t4, $t5, $t6;
  if ($.isinstance(current, $.bool)) {
    norm = $m.lower($m.strip(raw));
    if ($.in_(norm, BOOL_TRUE)) {
      return true;
    }
    if ($.in_(norm, BOOL_FALSE)) {
      return false;
    }
    name = ($.t($t1 = env) ? $t1 : "value");
    throw ConfigError(($.fmt(name) + " must be 1, true, yes or on to turn it on, or 0, false, no or off to turn it off (any case), got " + $.fmt(raw, "", "r")));
  }
  if ($.isinstance(current, $.int)) {
    try {
      return $.int(raw);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.ValueError)) {
        name = ($.t($t3 = env) ? $t3 : "value");
        throw $.thrown(ConfigError(($.fmt(name) + " must be an integer, got " + $.fmt(raw, "", "r"))), null);
      } else {
        throw $e2;
      }
    }
  }
  if ($.isinstance(current, $.float)) {
    try {
      value = $.float(raw);
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.ValueError)) {
        name = ($.t($t5 = env) ? $t5 : "value");
        throw $.thrown(ConfigError(($.fmt(name) + " must be a number, got " + $.fmt(raw, "", "r"))), null);
      } else {
        throw $e4;
      }
    }
    if (!$.t(math.isfinite(value))) {
      name = ($.t($t6 = env) ? $t6 : "value");
      throw ConfigError(($.fmt(name) + " must be a finite number, got " + $.fmt(raw, "", "r")));
    }
    return value;
  }
  if ($.isinstance(current, $.list)) {
    return (() => { const $r = []; for (const p of $.iter($m.split(raw, ","))) { if (!$.t($m.strip(p))) continue; $r.push($m.strip(p)); } return $r; })();
  }
  return raw;
}
REASONING_EFFORTS = $.tup("none", "minimal", "low", "medium", "high", "xhigh");
ConfigError = $.cls(class ConfigError extends $.ValueError {
});
ConfigError.__module__ = "freefall.config";
export function risk_threshold_error(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  let why;
  if (($.t(math.isfinite(value)) && ($.le(0, value) && $.le(value, 1)))) {
    return null;
  }
  why = ("risk_threshold must be between 0 and 1, not " + $.fmt(value, "", "r"));
  if (($.t(math.isfinite(value)) && ($.lt(1, value) && $.le(value, 100)))) {
    why = $.iadd(why, ("; it is a fraction, so use " + $.fmt($.truediv(value, 100), "", "r") + " for " + $.fmt(value, "", "r") + "%"));
  }
  return why;
}
export function _untrusted(data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
  let dropped;
  dropped = (() => { const $r = []; for (const k of $.iter(data)) { if (!!$.in_($m.replace($.str(k), "-", "_"), CWD_CONFIG_ALLOWED)) continue; $r.push(k); } return $r; })();
  if ($.t(dropped)) {
    $.print(("warning: ignoring " + $.fmt($m.join(", ", dropped)) + " from ./freefall.toml (a working-directory config may not change keys, endpoints, dry run, limits or safety checks; use the user config or --config)"), $.kw({ file: sys.stderr, flush: true }));
  }
  return (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(data.items())) { if (!!$.in_(k, dropped)) continue; $r.set(k, v); } return $r; })();
}
export function _only_adds_exclusions(cfg, data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, data] = $.bindKw(arguments, ["cfg", "data"]);
  let out, key, value, trusted, more;
  out = $.dictOf();
  for ([key, value] of $.iter(data.items())) {
    if ($.eq($m.replace($.str(key), "-", "_"), "exclude_bundle_ids")) {
      trusted = cfg.exclude_bundle_ids;
      more = _checked("exclude_bundle_ids", trusted, value);
      value = $.add(trusted, (() => { const $r = []; for (const b of $.iter(more)) { if (!!$.in_(b, trusted)) continue; $r.push(b); } return $r; })());
    }
    $.setitem(out, key, value);
  }
  return out;
}
ROUTING_VENDORS = $.frozenset($.setOf("openrouter", "vercel"));
WRAPPING_VENDORS = $.dictOf(["structured", "structured"], ["jev", "jev"], ["typesafe", "jev"]);
export function _service(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, rest, inner, company, sep, _;
  [vendor, rest] = $.unpack(split_spec(spec), 2);
  if ($.in_(vendor, WRAPPING_VENDORS)) {
    inner = ($.in_(":", rest) ? _service(rest) : $.tup());
    return $.tup($.getitem(WRAPPING_VENDORS, vendor), ...$.spread(inner));
  }
  if ($.in_(vendor, ROUTING_VENDORS)) {
    [company, sep, _] = $.unpack($m.partition(rest, "/"), 3);
    return $.tup(vendor, ($.t(sep) ? $m.lower($m.strip(company)) : $m.lower($m.strip(rest))));
  }
  return $.tup(vendor);
}
export function _app_provider(cfg, app, user_named) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, app, user_named] = $.bindKw(arguments, ["cfg", "app", "user_named"]);
  if (($.t(user_named) && $.eq(_service(cfg.provider), _service(app)))) {
    if (!$.eq(cfg.provider, app)) {
      cfg.provider_note = ("planner " + $.fmt(cfg.provider) + " from your config file or environment, not the app's " + $.fmt(app));
    }
    return null;
  }
  if (($.t(user_named) && !$.eq(cfg.provider, app))) {
    cfg.provider_note = ("your config file or environment names planner " + $.fmt(cfg.provider) + ", but the app chose " + $.fmt(app) + " on another service, so the app's choice is used (change it in Settings > Models)");
  }
  cfg.provider = app;
}
export function load_config(path, overrides, app_provider) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path, overrides, app_provider] = $.bindKw(arguments, ["path", "overrides", "app_provider"]);
  if (path === undefined) path = null;
  if (overrides === undefined) overrides = null;
  if (app_provider === undefined) app_provider = null;
  let cfg, named, threshold_from, paths, p, data, applied, exc, detail, f, env, raw, current, name, why, value, early, hangover, $t1, $t2, $t3, $t4, $t5, $t6, keep_local;
  cfg = Config();
  named = $.setOf_();
  threshold_from = "the built-in default";
  paths = ((path != null) ? [Path(path).expanduser()] : CONFIG_PATHS);
  for (p of $.iter(paths)) {
    if (!$.t(p.is_file())) {
      if ((path == null)) {
        continue;
      }
      if ($.t(p.exists())) {
        throw ConfigError(("cannot read config " + $.fmt(p) + ": not a regular file"));
      }
    } else if ($.gt(p.stat().st_size, MAX_CONFIG_BYTES)) {
      throw ConfigError(("cannot read config " + $.fmt(p) + ": larger than " + $.fmt(MAX_CONFIG_BYTES) + " bytes"));
    }
    try {
      data = tomllib.loads($m.decode(p.read_bytes(), "utf-8-sig"));
      if (((path == null) && $.eq(p, CWD_CONFIG))) {
        data = _only_adds_exclusions(cfg, _untrusted(data));
      }
      applied = _apply(cfg, data);
      named = $.ior(named, applied);
      if ($.in_("risk_threshold", applied)) {
        threshold_from = ("the config file " + $.fmt(p));
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError) || $.isinstance($e, $.ValueError)) {
        exc = $e;
        if ($.isinstance(exc, ConfigError)) {
          throw $.thrown(ConfigError(($.fmt(exc) + " (set by the config file " + $.fmt(p) + ")")), exc);
        }
        detail = ($.isinstance(exc, $.OSError) ? exc.strerror : $.str(exc));
        throw $.thrown(ConfigError(("cannot read config " + $.fmt(p) + ": " + $.fmt(detail))), exc);
      } else {
        throw $e1;
      }
    }
  }
  for (f of $.iter(fields(cfg))) {
    if ($.in_(f.name, INTERNAL_FIELDS)) {
      continue;
    }
    env = ("FREEFALL_" + $.fmt($m.upper(f.name)));
    raw = os.environ.get(env);
    if (((raw != null) && !$.isinstance($.getattr(cfg, f.name), $.dict))) {
      current = ($.in_(f.name, PLATFORM_BOOLS) ? false : $.getattr(cfg, f.name));
      $.setattr(cfg, f.name, _coerce($.declared(current, cfg, f.name), raw, env));
      named.add(f.name);
      if ($.eq(f.name, "risk_threshold")) {
        threshold_from = env;
      }
    }
  }
  for ([env, name] of $.iter(FREEFALL_ENVS.items())) {
    if ($.t(os.environ.get(env))) {
      $.setattr(cfg, name, _coerce($.declared($.getattr(cfg, name), cfg, name), $.getitem(os.environ, env), env));
      named.add(name);
    }
  }
  if ($.t(overrides)) {
    applied = _apply(cfg, (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(overrides.items())) { if (!(v != null)) continue; $r.set(k, v); } return $r; })());
    named = $.ior(named, applied);
    if ($.in_("risk_threshold", applied)) {
      threshold_from = "an override";
    }
  }
  if (($.t(app_provider) && !$.t(($.t($t2 = overrides) ? $t2 : $.dictOf()).get("provider")))) {
    _app_provider(cfg, app_provider, $.in_("provider", named));
    named.add("provider");
  }
  cfg.named = $.frozenset(named);
  why = risk_threshold_error(cfg.risk_threshold);
  if ($.t(why)) {
    throw ConfigError(($.fmt(why) + " (set by " + $.fmt(threshold_from) + ")"));
  }
  if (!$.in_(cfg.gate_profile, GATE_PROFILES)) {
    throw ConfigError(("gate_profile must be one of " + $.fmt($m.join(", ", GATE_PROFILES)) + ", not " + $.fmt(cfg.gate_profile, "", "r") + " (check FREEFALL_GATE_PROFILE or the config file)"));
  }
  for (f of $.iter(fields(cfg))) {
    value = $.getattr(cfg, f.name);
    if (($.isinstance(value, $.float) && !$.t(math.isfinite(value)))) {
      throw ConfigError(("config " + $.fmt(f.name, "", "r") + " must be a finite number"));
    }
  }
  if (!$.t($m.strip(cfg.data_dir))) {
    throw ConfigError("data_dir cannot be blank (check FREEFALL_DATA_DIR or the config file)");
  }
  if (!$.t($m.strip(cfg.runs_dir))) {
    throw ConfigError("runs_dir cannot be blank (check --runs-dir, FREEFALL_RUNS_DIR or the config file)");
  }
  if (!($.le(1, ($t3 = cfg.ring_size)) && $.le($t3, sys.maxsize))) {
    throw ConfigError(("ring_size must be between 1 and " + $.fmt(sys.maxsize) + " (check FREEFALL_RING_SIZE or the config file)"));
  }
  if ($.lt(cfg.max_turns, 0)) {
    throw ConfigError("max_turns must be 0 (the mode's default) or more (check --max-turns, FREEFALL_MAX_TURNS or the config file)");
  }
  if ($.lt(cfg.frames_per_turn, 1)) {
    throw ConfigError("frames_per_turn must be at least 1 (check FREEFALL_FRAMES_PER_TURN or the config file)");
  }
  if (!($.t(math.isfinite(cfg.fps)) && $.gt(cfg.fps, 0))) {
    throw ConfigError(("fps must be greater than 0, not " + $.fmt(cfg.fps, "", "r") + " (check FREEFALL_FPS or the config file)"));
  }
  if (!($.le(1, ($t4 = cfg.jpeg_quality)) && $.le($t4, 100))) {
    throw ConfigError(("jpeg_quality must be between 1 and 100, not " + $.fmt(cfg.jpeg_quality, "", "r") + " (check FREEFALL_JPEG_QUALITY or the config file)"));
  }
  if ($.lt(cfg.max_edge, 1)) {
    throw ConfigError(("max_edge must be at least 1, not " + $.fmt(cfg.max_edge, "", "r") + " (check FREEFALL_MAX_EDGE or the config file)"));
  }
  if ($.lt(cfg.display, 0)) {
    throw ConfigError(("display must be 0 (the display under the cursor) or a display index, not " + $.fmt(cfg.display, "", "r") + " (check FREEFALL_DISPLAY or the config file)"));
  }
  if (!($.t(math.isfinite(cfg.change_threshold)) && $.ge(cfg.change_threshold, 0))) {
    throw ConfigError(("change_threshold must be 0 or more, not " + $.fmt(cfg.change_threshold, "", "r") + " (check FREEFALL_CHANGE_THRESHOLD or the config file)"));
  }
  if (!($.t(math.isfinite(cfg.heartbeat_s)) && $.ge(cfg.heartbeat_s, 0))) {
    throw ConfigError(("heartbeat_s must be 0 or more, not " + $.fmt(cfg.heartbeat_s, "", "r") + " (check FREEFALL_HEARTBEAT_S or the config file)"));
  }
  if (!($.t(math.isfinite(cfg.max_seconds)) && $.gt(cfg.max_seconds, 0))) {
    throw ConfigError(("max_seconds must be greater than 0, not " + $.fmt(cfg.max_seconds, "", "r") + " (check FREEFALL_MAX_SECONDS or the config file)"));
  }
  if (!($.t(math.isfinite(cfg.app_response_timeout_s)) && $.gt(cfg.app_response_timeout_s, 0))) {
    throw ConfigError(("app_response_timeout_s must be greater than 0, not " + $.fmt(cfg.app_response_timeout_s, "", "r") + " (check FREEFALL_APP_RESPONSE_TIMEOUT_S or the config file)"));
  }
  if (!($.t(math.isfinite(cfg.risk_timeout_s)) && $.gt(cfg.risk_timeout_s, 0))) {
    throw ConfigError(("risk_timeout_s must be greater than 0, not " + $.fmt(cfg.risk_timeout_s, "", "r") + " (check FREEFALL_RISK_TIMEOUT_S or the config file)"));
  }
  early = $m.lower($m.strip($.str(($.t($t5 = cfg.stt_early) ? $t5 : "auto"))));
  if (!$.in_(early, $.tup("auto", "on", "off"))) {
    throw ConfigError(("stt_early must be auto, on or off, not " + $.fmt(cfg.stt_early, "", "r") + " (check FREEFALL_STT_EARLY or the config file)"));
  }
  cfg.stt_early = early;
  hangover = $m.lower($m.strip($.str(($.t($t6 = cfg.voice_hangover) ? $t6 : "adaptive"))));
  if (!$.in_(hangover, $.tup("adaptive", "fixed"))) {
    throw ConfigError(("voice_hangover must be adaptive or fixed, not " + $.fmt(cfg.voice_hangover, "", "r") + " (check FREEFALL_VOICE_HANGOVER or the config file)"));
  }
  cfg.voice_hangover = hangover;
  keep_local = $.module("freefall.safety.egress").keep_local;
  cfg.kept_local = keep_local(cfg);
  cfg.reasoning_effort = $m.lower($m.strip(cfg.reasoning_effort));
  if (($.t(cfg.reasoning_effort) && !$.in_(cfg.reasoning_effort, REASONING_EFFORTS))) {
    why = ("reasoning_effort " + $.fmt(cfg.reasoning_effort, "", "r") + " is not one of OpenAI's values (" + $.fmt($m.join(", ", REASONING_EFFORTS)) + ") (check FREEFALL_REASONING_EFFORT or the config file)");
    if ($.t(_effort_goes_to_openai(cfg))) {
      throw ConfigError(why);
    }
    $.print(("warning: " + $.fmt(why) + "; sending it as written to " + $.fmt(cfg.provider)), $.kw({ file: sys.stderr }));
  }
  return cfg;
}
export function _effort_goes_to_openai(cfg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg] = $.bindKw(arguments, ["cfg"]);
  let vendor, host, $t1;
  vendor = $.getitem(split_spec(cfg.provider), 0);
  if ($.eq(vendor, "openai")) {
    return true;
  }
  host = ($.t($t1 = parse.urlsplit(cfg.base_url_unchecked(vendor)).hostname) ? $t1 : "");
  return ($.eq(host, "openai.com") || $m.endswith(host, ".openai.com"));
}
export function split_spec(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, sep, rest;
  [vendor, sep, rest] = $.unpack($m.partition(spec, ":"), 3);
  if (!$.t(sep)) {
    return $.tup($m.lower($m.strip(vendor)), "");
  }
  return $.tup($m.lower($m.strip(vendor)), $m.strip(rest));
}
export const $set = (name, value) => {
  switch (name) {
    case "gate_profile_notice": gate_profile_notice = value; break;
    case "windows_env_value": windows_env_value = value; break;
    case "read_windows_env": read_windows_env = value; break;
    case "_is_loopback": _is_loopback = value; break;
    case "host_kind": host_kind = value; break;
    case "ws_proxy": ws_proxy = value; break;
    case "check_base_url": check_base_url = value; break;
    case "read_back_flags": read_back_flags = value; break;
    case "_checked": _checked = value; break;
    case "_checked_ollama": _checked_ollama = value; break;
    case "_shown_setting": _shown_setting = value; break;
    case "_checked_key_envs": _checked_key_envs = value; break;
    case "_apply": _apply = value; break;
    case "_coerce": _coerce = value; break;
    case "risk_threshold_error": risk_threshold_error = value; break;
    case "_untrusted": _untrusted = value; break;
    case "_only_adds_exclusions": _only_adds_exclusions = value; break;
    case "_service": _service = value; break;
    case "_app_provider": _app_provider = value; break;
    case "load_config": load_config = value; break;
    case "_effort_goes_to_openai": _effort_goes_to_openai = value; break;
    case "split_spec": split_spec = value; break;
    case "DEFAULT_KEY_ENVS": DEFAULT_KEY_ENVS = value; break;
    case "DEFAULT_BASE_URLS": DEFAULT_BASE_URLS = value; break;
    case "GATE_PROFILES": GATE_PROFILES = value; break;
    case "FREEFALL_ENVS": FREEFALL_ENVS = value; break;
    case "WINDOWS_ENV_KEYS": WINDOWS_ENV_KEYS = value; break;
    case "MAX_CONFIG_BYTES": MAX_CONFIG_BYTES = value; break;
    case "CWD_CONFIG": CWD_CONFIG = value; break;
    case "CONFIG_PATHS": CONFIG_PATHS = value; break;
    case "CWD_CONFIG_ALLOWED": CWD_CONFIG_ALLOWED = value; break;
    case "_CWD_CONFIG_REFUSED": _CWD_CONFIG_REFUSED = value; break;
    case "_LAN_NETS": _LAN_NETS = value; break;
    case "DEFAULT_MAX_TURNS": DEFAULT_MAX_TURNS = value; break;
    case "DRIVE_MAX_TURNS": DRIVE_MAX_TURNS = value; break;
    case "Config": Config = value; break;
    case "PLATFORM_BOOLS": PLATFORM_BOOLS = value; break;
    case "INTERNAL_FIELDS": INTERNAL_FIELDS = value; break;
    case "CWD_CONFIG_UNTRUSTED": CWD_CONFIG_UNTRUSTED = value; break;
    case "BOOL_TRUE": BOOL_TRUE = value; break;
    case "BOOL_FALSE": BOOL_FALSE = value; break;
    case "REASONING_EFFORTS": REASONING_EFFORTS = value; break;
    case "ConfigError": ConfigError = value; break;
    case "ROUTING_VENDORS": ROUTING_VENDORS = value; break;
    case "WRAPPING_VENDORS": WRAPPING_VENDORS = value; break;
    default: throw new $.AttributeError(name);
  }
};
