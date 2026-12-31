import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as base64 from "../../py/base64.js";
import * as io from "../../py/io.js";
import * as ipaddress from "../../py/ipaddress.js";
import * as math from "../../py/math.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import * as wave from "../../py/wave.js";
import * as httpx from "../../py/httpx.js";
import * as _http from "../providers/_http.js";
import { Protocol } from "../../py/typing.js";
import { split_spec } from "../config.js";
import { THIS_COMPUTER } from "../platforms.js";
import { _safe_error_text } from "../providers/_http.js";
import { default_thinking, is_thinking_rejection, supports_temperature } from "../providers/gemini.js";
import { redact } from "../redact.js";
import { language_name, normalize_language } from "./languages.js";
import { LOCAL_VENDOR, LocalSpeechError, LocalTranscription, is_local } from "./local_speech.js";
export const __name__ = "freefall.audio.stt";
export let LOCAL_RATE, LOCAL_DEFAULT_MODEL, VENDOR_LABELS, MissingSTTKey, STT, KEYLESS_VENDORS, OpenAITranscription, GeminiTranscription, LocalURLError, LocalWhisper, AudioTooLong, DeepSeekTranscription, SpeechOff, OffSTT, FakeSTT;
export function client(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  if (base_url === undefined) base_url = "";
  return _http.client(base_url);
}
LOCAL_RATE = 16000;
LOCAL_DEFAULT_MODEL = "whisper-1";
VENDOR_LABELS = $.dictOf(["openai", "OpenAI"], ["groq", "Groq"], ["deepseek", "DeepSeek"], ["gemini", "Gemini"]);
MissingSTTKey = $.cls(class MissingSTTKey extends $.RuntimeError {
  __init__(name) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
    const self = this;
    let vendor;
    super.__init__(("no API key for STT " + $.fmt(name)));
    vendor = $.getitem(split_spec(name), 0);
    self.vendor_label = VENDOR_LABELS.get(vendor, vendor);
  }
});
MissingSTTKey.__module__ = "freefall.audio.stt";
export function missing_key(stt) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [stt] = $.bindKw(arguments, ["stt"]);
  return ($.getattr(stt, "key_missing", false) === true);
}
STT = $.cls(class STT extends $.PyObject {
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
  }
});
STT.__module__ = "freefall.audio.stt";
export function pcm_to_wav(pcm, rate) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
  let buf, w, $t1, $t2, $t3;
  buf = io.BytesIO();
  $t1 = wave.open(buf, "wb");
  w = $.enter($t1);
  $t2 = true;
  try {
    w.setnchannels(1);
    w.setsampwidth(2);
    w.setframerate(rate);
    w.writeframes(pcm);
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  return buf.getvalue();
}
KEYLESS_VENDORS = $.setOf("openai-compatible");
export function _json_object(resp, label) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [resp, label] = $.bindKw(arguments, ["resp", "label"]);
  let data, $t1;
  try {
    data = resp.json();
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      throw $.thrown($.RuntimeError(($.fmt(label) + " returned invalid JSON")), null);
    } else {
      throw $e1;
    }
  }
  if (!$.isinstance(data, $.dict)) {
    throw $.RuntimeError(($.fmt(label) + " returned unexpected JSON"));
  }
  return data;
}
OpenAITranscription = $.cls(class OpenAITranscription extends $.PyObject {
  __init__(model, api_key, base_url, vendor, language) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, api_key, base_url, vendor, language] = $.bindKw(arguments, ["model", "api_key", "base_url", "vendor", "language"]);
    if (vendor === undefined) vendor = "openai";
    if (language === undefined) language = "";
    const self = this;
    self.model = model;
    self.vendor = vendor;
    self.name = ($.fmt(vendor) + ":" + $.fmt(model));
    self._key = api_key;
    self.base_url = base_url;
    self.language = normalize_language(language);
    self.last_ms = 0.0;
    self.last_request = $.dictOf();
  }
  form() {
    const self = this;
    let data;
    data = $.dictOf(["model", self.model], ["response_format", "json"]);
    if ($.t(self.language)) {
      $.setitem(data, "language", self.language);
    }
    return data;
  }
  get key_missing() {
    const self = this;
    return (!$.t(self._key) && !$.in_(self.vendor, KEYLESS_VENDORS));
  }
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let t0, data, resp, $t1;
    if ($.t(self.key_missing)) {
      throw MissingSTTKey(self.name);
    }
    t0 = time.perf_counter();
    data = self.form();
    self.last_request = data;
    resp = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/audio/transcriptions"), $.kw({ headers: ($.t(self._key) ? $.dictOf(["authorization", ("Bearer " + $.fmt(self._key))]) : $.dictOf()), data, files: $.dictOf(["file", $.tup("audio.wav", pcm_to_wav(pcm, rate), "audio/wav")]), timeout: httpx.Timeout(30.0) })));
    self.last_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    if ($.ge(resp.status_code, 400)) {
      throw $.RuntimeError(("STT HTTP " + $.fmt(resp.status_code) + ": " + $.fmt(_safe_error_text(resp.content, 200))));
    }
    return $m.strip(($.t($t1 = _json_object(resp, "STT").get("text")) ? $t1 : ""));
  }
});
OpenAITranscription.__module__ = "freefall.audio.stt";
GeminiTranscription = $.cls(class GeminiTranscription extends $.PyObject {
  __init__(model, api_key, base_url, language) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, api_key, base_url, language] = $.bindKw(arguments, ["model", "api_key", "base_url", "language"]);
    if (language === undefined) language = "";
    const self = this;
    let $t1;
    self.model = $m.removeprefix(($.t($t1 = model) ? $t1 : "gemini-3.5-flash-lite"), "models/");
    self.name = ("gemini:" + $.fmt(self.model));
    self._key = api_key;
    self.base_url = base_url;
    self.language = normalize_language(language);
    self._thinking = default_thinking(self.model);
    self.last_ms = 0.0;
  }
  get prompt() {
    const self = this;
    if (!$.t(self.language)) {
      return self._PROMPT;
    }
    return $.add(("The speaker uses " + $.fmt(language_name(self.language)) + ". "), self._PROMPT);
  }
  get key_missing() {
    const self = this;
    return !$.t(self._key);
  }
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let audio_b64, gen, thinking, payload, t0, resp, error, candidates, cut, candidate, parts, text, $t1, $t2, $t3, $t4;
    if ($.t(self.key_missing)) {
      throw MissingSTTKey(self.name);
    }
    audio_b64 = $m.decode(base64.b64encode(pcm_to_wav(pcm, rate)), "ascii");
    while (true) {
      gen = $.dictOf(["maxOutputTokens", 1024]);
      if ($.t(supports_temperature(self.model))) {
        $.setitem(gen, "temperature", 0.0);
      }
      thinking = self._thinking;
      if ($.t(thinking)) {
        $.setitem(gen, "thinkingConfig", $.dict(thinking));
      }
      payload = $.dictOf(["contents", [$.dictOf(["role", "user"], ["parts", [$.dictOf(["inline_data", $.dictOf(["mime_type", "audio/wav"], ["data", audio_b64])]), $.dictOf(["text", self.prompt])]])]], ["generationConfig", gen]);
      t0 = time.perf_counter();
      resp = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/models/" + $.fmt(self.model) + ":generateContent"), $.kw({ headers: $.dictOf(["x-goog-api-key", self._key], ["content-type", "application/json"]), json: payload, timeout: httpx.Timeout(30.0) })));
      self.last_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
      if ($.lt(resp.status_code, 400)) {
        break;
      }
      error = $.RuntimeError(("STT HTTP " + $.fmt(resp.status_code) + ": " + $.fmt(_safe_error_text(resp.content, 200))));
      if (($.t(thinking) && $.t(is_thinking_rejection(error)))) {
        self._thinking = null;
        continue;
      }
      throw $.thrown(error);
    }
    candidates = ($.t($t1 = _json_object(resp, "STT").get("candidates")) ? $t1 : []);
    if (!$.isinstance(candidates, $.list)) {
      return "";
    }
    cut = false;
    for (candidate of $.iter(candidates)) {
      if (!$.isinstance(candidate, $.dict)) {
        continue;
      }
      cut = ($.t($t2 = cut) ? $t2 : $.eq(candidate.get("finishReason"), "MAX_TOKENS"));
      parts = ($.t($t3 = ($.t($t4 = candidate.get("content")) ? $t4 : $.dictOf()).get("parts")) ? $t3 : []);
      text = $m.strip($m.join("", (function* ($first) { for (const part of $.iter($first)) { if (!($.isinstance(part, $.dict) && $.isinstance(part.get("text"), $.str) && $.t($.getitem(part, "text")) && !$.t(part.get("thought")))) continue; yield $.getitem(part, "text"); } })($.iter(parts))));
      if ($.t(text)) {
        if ($.eq(candidate.get("finishReason"), "MAX_TOKENS")) {
          throw $.RuntimeError("Gemini cut off the transcription at the output limit");
        }
        return text;
      }
    }
    if ($.t(cut)) {
      throw $.RuntimeError("Gemini cut off the transcription at the output limit");
    }
    return "";
  }
});
$.classattr(GeminiTranscription, "_PROMPT", "Transcribe this audio verbatim. Return only the spoken words, or an empty string if there is no speech.");
GeminiTranscription.__module__ = "freefall.audio.stt";
LocalURLError = $.cls(class LocalURLError extends $.ValueError {
});
LocalURLError.__module__ = "freefall.audio.stt";
export function loopback_url(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let u, exc, ok, $t1, $t2;
  try {
    u = httpx.URL(url);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      exc = $e;
      throw $.thrown(LocalURLError(("bad local speech-to-text URL " + $.fmt(url, "", "r"))), exc);
    } else {
      throw $e1;
    }
  }
  if ((!$.in_(u.scheme, $.setOf("http", "https")) || !$.t(u.host))) {
    throw LocalURLError(("local speech-to-text URL must be http://127.0.0.1:PORT/v1, got " + $.fmt(url, "", "r")));
  }
  try {
    ok = ipaddress.ip_address(u.host).is_loopback;
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ValueError)) {
      ok = false;
    } else {
      throw $e2;
    }
  }
  if (!$.t(ok)) {
    throw LocalURLError(("local speech-to-text must listen on 127.0.0.1 (" + $.fmt(THIS_COMPUTER) + " only), got host " + $.fmt(u.host, "", "r")));
  }
  if ($.t(u.userinfo)) {
    throw LocalURLError("local speech-to-text URL must not carry a user name or password");
  }
  return $m.rstrip($.str(u), "/");
}
export function safe_url(url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [url] = $.bindKw(arguments, ["url"]);
  let u, port, host, $t1;
  try {
    u = httpx.URL(url);
    if (!$.t(u.host)) {
      throw $.ValueError(url);
    }
    port = ($.t(u.port) ? (":" + $.fmt(u.port)) : "");
    host = ($.in_(":", u.host) ? ("[" + $.fmt(u.host) + "]") : u.host);
    return ($.fmt(u.scheme) + "://" + $.fmt(host) + $.fmt(port) + $.fmt($m.rstrip(u.path, "/")));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return "(URL hidden)";
    } else {
      throw $e1;
    }
  }
}
export function _credential_free(match) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
  let url;
  url = match.group(0);
  return ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, url); } })($.iter("@?#"))) ? safe_url(url) : url);
}
export function setting_detail(detail, raw_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [detail, raw_url] = $.bindKw(arguments, ["detail", "raw_url"]);
  if ($.t(raw_url)) {
    detail = $m.replace($m.replace(detail, $.repr(raw_url), $.repr(safe_url(raw_url))), raw_url, safe_url(raw_url));
  }
  detail = re.sub("\\b[A-Za-z][A-Za-z0-9+.\\-]*://[^\\s'\\\"<>]+", _credential_free, detail);
  return redact(detail);
}
LocalWhisper = $.cls(class LocalWhisper extends OpenAITranscription {
  __init__(model, base_url, language, timeout_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, base_url, language, timeout_s] = $.bindKw(arguments, ["model", "base_url", "language", "timeout_s"]);
    if (language === undefined) language = "";
    if (timeout_s === undefined) timeout_s = 60.0;
    const self = this;
    let $t1;
    super.__init__(($.t($t1 = model) ? $t1 : LOCAL_DEFAULT_MODEL), null, loopback_url(base_url), LOCAL_VENDOR, language);
    self.timeout_s = timeout_s;
  }
  get key_missing() {
    const self = this;
    return false;
  }
  _client() {
    const self = this;
    return httpx.AsyncClient($.kw({ trust_env: false, follow_redirects: false, timeout: httpx.Timeout(self.timeout_s, $.kw({ connect: 2.0 })) }));
  }
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let t0, data, wav, url, c, resp, exc, where, resample, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
    resample = $.module("freefall.audio.sources").resample;
    t0 = time.perf_counter();
    data = self.form();
    self.last_request = data;
    wav = pcm_to_wav(resample(pcm, rate, LOCAL_RATE), LOCAL_RATE);
    url = ($.fmt($.attr(self, "base_url")) + "/audio/transcriptions");
    try {
      $t1 = self._client();
      c = (yield* $t1.__aenter__());
      $t2 = true;
      try {
        resp = (yield* c.post(url, $.kw({ data, files: $.dictOf(["file", $.tup("audio.wav", wav, "audio/wav")]) })));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, httpx.TransportError)) {
        exc = $e;
        where = $m.decode(httpx.URL($.attr(self, "base_url")).netloc, "ascii");
        throw $.thrown(LocalSpeechError("No local Whisper server. See Settings.", ("No local Whisper server answers at " + $.fmt(where) + " (" + $.fmt($.type(exc).__name__) + "). Start it as in the README section Voice that stays on your Mac, pick a speech model on this Mac, or turn off Voice stays on this Mac in Settings > Voice.")), exc);
      } else {
        throw $e4;
      }
    }
    self.last_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    if (($.t(resp.is_redirect) || ($.le(300, ($t5 = resp.status_code)) && $.lt($t5, 400)))) {
      throw LocalSpeechError(("Local Whisper redirected (HTTP " + $.fmt(resp.status_code) + ")."), ("Local Whisper redirected (HTTP " + $.fmt(resp.status_code) + "); not followed."));
    }
    if ($.ge(resp.status_code, 400)) {
      throw LocalSpeechError(("Local Whisper error (HTTP " + $.fmt(resp.status_code) + ")."), ("Local Whisper error (HTTP " + $.fmt(resp.status_code) + "). Try again or type."));
    }
    try {
      return $m.strip(($.t($t6 = resp.json().get("text")) ? $t6 : ""));
    } catch ($e7) {
      const $e = $.exc($e7);
      if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.AttributeError)) {
        throw $.thrown(LocalSpeechError("Local Whisper answer unreadable.", "Local Whisper returned an unreadable answer."), null);
      } else {
        throw $e7;
      }
    }
  }
});
LocalWhisper.__module__ = "freefall.audio.stt";
export function* probe_local(base_url, timeout_s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url, timeout_s] = $.bindKw(arguments, ["base_url", "timeout_s"]);
  if (timeout_s === undefined) timeout_s = 1.0;
  let base, exc, shown, origin, c, url, r, $t1, $t2, $t3, $t4, $t5;
  try {
    base = loopback_url(base_url);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, LocalURLError)) {
      exc = $e;
      return ("REFUSED: " + $.fmt(setting_detail($.str(exc), base_url)));
    } else {
      throw $e1;
    }
  }
  shown = safe_url(base);
  origin = $.str(httpx.URL(base).copy_with($.kw({ path: "/", query: null, fragment: null })));
  $t2 = httpx.AsyncClient($.kw({ trust_env: false, follow_redirects: false, timeout: timeout_s }));
  c = (yield* $t2.__aenter__());
  $t3 = true;
  try {
    for (url of $.iter($.tup(($.fmt(base) + "/models"), origin))) {
      try {
        r = (yield* c.get(url));
      } catch ($e5) {
        const $e = $.exc($e5);
        if ($.isinstance($e, httpx.TransportError)) {
          return ("not running (" + $.fmt(shown) + ")");
        } else {
          throw $e5;
        }
      }
      if ($.t(r.is_redirect)) {
        return ("REFUSED: " + $.fmt(safe_url(url)) + " redirects elsewhere");
      }
      if ($.lt(r.status_code, 400)) {
        return ("answers at " + $.fmt(shown));
      }
    }
  } catch ($e4) {
    $t3 = false;
    if (!$.t((yield* $t2.__aexit__($.exc($e4).constructor, $.exc($e4), null)))) throw $e4;
  } finally {
    if ($t3) yield* $t2.__aexit__(null, null, null);
  }
  return ("answers at " + $.fmt(shown) + " (HTTP " + $.fmt(r.status_code) + " on GET; transcription not checked)");
}
AudioTooLong = $.cls(class AudioTooLong extends $.RuntimeError {
  __init__(vendor_label, seconds, limit_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor_label, seconds, limit_s] = $.bindKw(arguments, ["vendor_label", "seconds", "limit_s"]);
    const self = this;
    super.__init__(($.fmt(vendor_label) + " speech-to-text takes at most " + $.fmt(limit_s, ".0f") + " s at a time; this was " + $.fmt(math.ceil(seconds)) + " s, so nothing was sent"));
    [self.vendor_label, self.seconds, self.limit_s] = $.unpack($.tup(vendor_label, seconds, limit_s), 3);
  }
});
AudioTooLong.__module__ = "freefall.audio.stt";
export function pcm_seconds(pcm, rate) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
  return ($.gt(rate, 0) ? $.truediv($.len(pcm), $.mul(2, rate)) : 0.0);
}
DeepSeekTranscription = $.cls(class DeepSeekTranscription extends $.PyObject {
  __init__(api_key, base_url) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [api_key, base_url] = $.bindKw(arguments, ["api_key", "base_url"]);
    const self = this;
    self.name = "deepseek:asr";
    self._key = api_key;
    self.base_url = $m.removesuffix($m.rstrip(base_url, "/"), "/v1");
    self.last_ms = 0.0;
  }
  get key_missing() {
    const self = this;
    return !$.t(self._key);
  }
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let seconds, t0, resp, $t1;
    if ($.t(self.key_missing)) {
      throw MissingSTTKey(self.name);
    }
    if ($.gt((seconds = pcm_seconds(pcm, rate)), self.MAX_SECONDS)) {
      throw AudioTooLong("DeepSeek", seconds, self.MAX_SECONDS);
    }
    t0 = time.perf_counter();
    resp = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/v1/tools/asr"), $.kw({ headers: $.dictOf(["authorization", ("Bearer " + $.fmt(self._key))]), files: $.dictOf(["file", $.tup("audio.wav", pcm_to_wav(pcm, rate), "audio/wav")]), timeout: httpx.Timeout(30.0) })));
    self.last_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    if ($.ge(resp.status_code, 400)) {
      throw $.RuntimeError(("STT HTTP " + $.fmt(resp.status_code) + ": " + $.fmt(_safe_error_text(resp.content, 200))));
    }
    return $m.strip(($.t($t1 = _json_object(resp, "STT").get("text")) ? $t1 : ""));
  }
});
$.classattr(DeepSeekTranscription, "MAX_SECONDS", 120.0);
DeepSeekTranscription.__module__ = "freefall.audio.stt";
SpeechOff = $.cls(class SpeechOff extends $.RuntimeError {
});
SpeechOff.__module__ = "freefall.audio.stt";
OffSTT = $.cls(class OffSTT extends $.PyObject {
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    throw SpeechOff("push to talk is off: pick a speech model on this computer, or set stt");
  }
});
$.classattr(OffSTT, "name", "off");
OffSTT.__module__ = "freefall.audio.stt";
FakeSTT = $.cls(class FakeSTT extends $.PyObject {
  __init__(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    if (text === undefined) text = "";
    const self = this;
    self.text = text;
    self.name = "fake";
    self.calls = 0;
  }
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let words, secs, n;
    self.calls = self.calls + 1;
    words = $m.split(self.text);
    secs = $.truediv($.truediv($.len(pcm), 2), rate);
    n = $.max(1, $.min($.len(words), $.int($.mul(secs, 3))));
    return $m.join(" ", $.slice(words, null, n));
  }
});
FakeSTT.__module__ = "freefall.audio.stt";
export function make_stt(spec, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, config] = $.bindKw(arguments, ["spec", "config"]);
  let vendor, model, language;
  [vendor, model] = $.unpack(split_spec(spec), 2);
  language = $.getattr(config, "stt_language", "");
  if ($.eq(vendor, "fake")) {
    return FakeSTT(model);
  }
  if ($.eq(vendor, "off")) {
    return OffSTT();
  }
  if ($.eq(vendor, LOCAL_VENDOR)) {
    return LocalWhisper(model, config.base_url_unchecked(LOCAL_VENDOR), language);
  }
  if ($.in_(vendor, $.setOf("openai", "groq", "openai-compatible"))) {
    return OpenAITranscription(model, config.api_key(vendor), config.base_url(vendor), vendor, language);
  }
  if ($.eq(vendor, "deepseek")) {
    return DeepSeekTranscription(config.api_key("deepseek"), config.base_url("deepseek"));
  }
  if ($.t(is_local(spec))) {
    return LocalTranscription(spec, normalize_language(language));
  }
  if ($.eq(vendor, "gemini")) {
    return GeminiTranscription(model, config.api_key("gemini"), config.base_url("gemini"), language);
  }
  throw $.ValueError(("unknown STT " + $.fmt(spec, "", "r")));
}
export const $set = (name, value) => {
  switch (name) {
    case "client": client = value; break;
    case "missing_key": missing_key = value; break;
    case "pcm_to_wav": pcm_to_wav = value; break;
    case "_json_object": _json_object = value; break;
    case "loopback_url": loopback_url = value; break;
    case "safe_url": safe_url = value; break;
    case "_credential_free": _credential_free = value; break;
    case "setting_detail": setting_detail = value; break;
    case "probe_local": probe_local = value; break;
    case "pcm_seconds": pcm_seconds = value; break;
    case "make_stt": make_stt = value; break;
    case "LOCAL_RATE": LOCAL_RATE = value; break;
    case "LOCAL_DEFAULT_MODEL": LOCAL_DEFAULT_MODEL = value; break;
    case "VENDOR_LABELS": VENDOR_LABELS = value; break;
    case "MissingSTTKey": MissingSTTKey = value; break;
    case "STT": STT = value; break;
    case "KEYLESS_VENDORS": KEYLESS_VENDORS = value; break;
    case "OpenAITranscription": OpenAITranscription = value; break;
    case "GeminiTranscription": GeminiTranscription = value; break;
    case "LocalURLError": LocalURLError = value; break;
    case "LocalWhisper": LocalWhisper = value; break;
    case "AudioTooLong": AudioTooLong = value; break;
    case "DeepSeekTranscription": DeepSeekTranscription = value; break;
    case "SpeechOff": SpeechOff = value; break;
    case "OffSTT": OffSTT = value; break;
    case "FakeSTT": FakeSTT = value; break;
    default: throw new $.AttributeError(name);
  }
};
