import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as ssl from "../../py/ssl.js";
import * as time from "../../py/time.js";
import * as certifi from "../../py/certifi.js";
import { Mapping } from "../../py/typing.js";
import { parse } from "../../py/urllib.js";
import { asyncio as asyncio$2, exceptions } from "../../py/websockets.js";
import { ws_proxy } from "../config.js";
import { redact } from "../redact.js";
import { Message } from "../types.js";
import { ProviderError, StreamTiming } from "./base.js";
export const __name__ = "freefall.providers.gemini_live";
export let DEFAULT_MODEL, DEFAULT_BASE_URL, DEFAULT_PROMPT, DEFAULT_AUDIO_SAMPLE_RATE, MAX_VIDEO_FPS, RESUMPTION_HANDLE_TTL_S, DEFAULT_RECV_TIMEOUT_S, LiveSessionConfig, LiveSessionState, GeminiLiveSession, GeminiLiveProvider;
DEFAULT_MODEL = "gemini-4-live";
DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
DEFAULT_PROMPT = "Describe what is on screen and suggest the next step.";
DEFAULT_AUDIO_SAMPLE_RATE = 16000;
MAX_VIDEO_FPS = 1.0;
RESUMPTION_HANDLE_TTL_S = ((2 * 60) * 60);
DEFAULT_RECV_TIMEOUT_S = 60.0;
const $default1_base_url = DEFAULT_BASE_URL;
export function build_ws_url(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  if (base_url === undefined) base_url = $default1_base_url;
  let parsed, scheme, host, segments, version, $t1, $t2;
  parsed = parse.urlparse(($.t($t1 = base_url) ? $t1 : DEFAULT_BASE_URL));
  if (($.in_(parsed.scheme, $.setOf("ws", "wss")) && $.in_("BidiGenerateContent", parsed.path))) {
    return base_url;
  }
  scheme = ($.in_(parsed.scheme, $.setOf("http", "ws")) ? "ws" : "wss");
  host = ($.t($t2 = parsed.netloc) ? $t2 : "generativelanguage.googleapis.com");
  segments = (() => { const $r = []; for (const s of $.iter($m.split(parsed.path, "/"))) { if (!$.t(s)) continue; $r.push(s); } return $r; })();
  version = (($.t(segments) && $m.startswith($.getitem(segments, 0), "v")) ? $.getitem(segments, 0) : "v1beta");
  return ($.fmt(scheme) + "://" + $.fmt(host) + "/ws/google.ai.generativelanguage." + $.fmt(version) + ".GenerativeService.BidiGenerateContent");
}
export function _decode_ws_message(raw) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw] = $.bindKw(arguments, ["raw"]);
  let data;
  if ($.isinstance(raw, $.tup($.bytes, $.bytearray))) {
    raw = $m.decode(raw, "utf-8");
  }
  data = json.loads(raw);
  if (!$.isinstance(data, $.dict)) {
    throw ProviderError("Gemini Live sent a non-object WebSocket payload");
  }
  return data;
}
LiveSessionConfig = $.cls(class LiveSessionConfig extends $.PyObject {
  clamped_min_frame_interval() {
    const self = this;
    let fps;
    fps = $.min($.max(self.max_fps, 0.05), MAX_VIDEO_FPS);
    return $.truediv(1.0, fps);
  }
});
$.dataclass(LiveSessionConfig, [["response_modalities", $.tup("AUDIO")], ["output_audio_transcription", true], ["input_audio_transcription", false], ["audio_sample_rate", DEFAULT_AUDIO_SAMPLE_RATE], ["max_fps", MAX_VIDEO_FPS], ["enable_context_compression", true], ["compression_trigger_tokens", null], ["compression_target_tokens", null], ["enable_session_resumption", true], ["activity_handling", "START_OF_ACTIVITY_INTERRUPTS"], ["disable_automatic_vad", false], ["silence_duration_ms", null], ["prefix_padding_ms", null], ["turn_coverage", null], ["media_resolution", null], ["thinking_level", null], ["proactive_video", false], ["max_reconnects", 3], ["recv_timeout_s", DEFAULT_RECV_TIMEOUT_S]], {"floats": ["max_fps", "recv_timeout_s"]});
LiveSessionConfig.__module__ = "freefall.providers.gemini_live";
export function build_setup_message(...$args) {
  let [model, cfg, system_instruction, tools, max_tokens, resumption_handle] = $.params($args, ["model", "cfg"], false, ["system_instruction", "tools", "max_tokens", "resumption_handle"], false);
  if (system_instruction === undefined) system_instruction = "";
  if (tools === undefined) tools = $.tup();
  if (max_tokens === undefined) max_tokens = null;
  if (resumption_handle === undefined) resumption_handle = null;
  let model_resource, gen_cfg, setup, non_blocking, rt_cfg, aad, sliding, comp, resumption, $t1;
  model_resource = ($m.startswith(model, "models/") ? model : ("models/" + $.fmt(model)));
  gen_cfg = $.dictOf(["responseModalities", $.list(cfg.response_modalities)]);
  if (((max_tokens != null) && $.gt(max_tokens, 0))) {
    $.setitem(gen_cfg, "maxOutputTokens", max_tokens);
  }
  if ($.t(cfg.media_resolution)) {
    $.setitem(gen_cfg, "mediaResolution", cfg.media_resolution);
  }
  if ($.t(cfg.thinking_level)) {
    $.setitem(gen_cfg, "thinkingConfig", $.dictOf(["thinkingLevel", cfg.thinking_level]));
  }
  setup = $.dictOf(["model", model_resource], ["generationConfig", gen_cfg]);
  if ($.t(system_instruction)) {
    $.setitem(setup, "systemInstruction", $.dictOf(["parts", [$.dictOf(["text", system_instruction])]]));
  }
  if ($.t(tools)) {
    non_blocking = $.bool(($.t($t1 = cfg.thinking_level) ? $.in_($m.upper($m.strip(cfg.thinking_level)), $.setOf("LOW", "MEDIUM", "HIGH")) : $t1));
    $.setitem(setup, "tools", [$.dictOf(["functionDeclarations", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["name", t.name], ["description", t.description], ...$.pairs(($.t(t.parameters) ? $.dictOf(["parameters", t.parameters]) : $.dictOf())), ...$.pairs(($.t(non_blocking) ? $.dictOf(["behavior", "NON_BLOCKING"]) : $.dictOf())))); } return $r; })()])]);
  }
  if ($.t(cfg.output_audio_transcription)) {
    $.setitem(setup, "outputAudioTranscription", $.dictOf());
  }
  if ($.t(cfg.input_audio_transcription)) {
    $.setitem(setup, "inputAudioTranscription", $.dictOf());
  }
  rt_cfg = $.dictOf(["activityHandling", cfg.activity_handling]);
  aad = $.dictOf();
  if ($.t(cfg.disable_automatic_vad)) {
    $.setitem(aad, "disabled", true);
  }
  if ((cfg.silence_duration_ms != null)) {
    $.setitem(aad, "silenceDurationMs", $.int(cfg.silence_duration_ms));
  }
  if ((cfg.prefix_padding_ms != null)) {
    $.setitem(aad, "prefixPaddingMs", $.int(cfg.prefix_padding_ms));
  }
  if ($.t(aad)) {
    $.setitem(rt_cfg, "automaticActivityDetection", aad);
  }
  if ($.t(cfg.turn_coverage)) {
    $.setitem(rt_cfg, "turnCoverage", cfg.turn_coverage);
  }
  $.setitem(setup, "realtimeInputConfig", rt_cfg);
  if ($.t(cfg.enable_context_compression)) {
    sliding = $.dictOf();
    if ((cfg.compression_target_tokens != null)) {
      $.setitem(sliding, "targetTokens", $.str($.int(cfg.compression_target_tokens)));
    }
    comp = $.dictOf(["slidingWindow", sliding]);
    if ((cfg.compression_trigger_tokens != null)) {
      $.setitem(comp, "triggerTokens", $.str($.int(cfg.compression_trigger_tokens)));
    }
    $.setitem(setup, "contextWindowCompression", comp);
  }
  if ($.t(cfg.enable_session_resumption)) {
    resumption = $.dictOf();
    if ($.t(resumption_handle)) {
      $.setitem(resumption, "handle", resumption_handle);
    }
    $.setitem(setup, "sessionResumption", resumption);
  }
  if ($.t(cfg.proactive_video)) {
    $.setitem(setup, "proactivity", $.dictOf(["proactiveAudio", true], ["proactiveVideo", true]));
  }
  return $.dictOf(["setup", setup]);
}
LiveSessionState = $.cls(class LiveSessionState extends $.PyObject {
  valid_handle(now) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [now] = $.bindKw(arguments, ["now"]);
    if (now === undefined) now = null;
    const self = this;
    let ts;
    if ((!$.t(self.resumption_handle) || (self.resumption_handle_at == null))) {
      return null;
    }
    ts = ((now == null) ? time.monotonic() : now);
    if ($.ge($.sub(ts, self.resumption_handle_at), RESUMPTION_HANDLE_TTL_S)) {
      return null;
    }
    return self.resumption_handle;
  }
});
$.dataclass(LiveSessionState, [["resumption_handle", null], ["resumption_handle_at", null], ["resumable", false], ["go_away_received", false], ["go_away_time_left", null], ["reconnect_count", 0], ["interrupted_count", 0], ["frames_sent", 0], ["frames_dropped_rate_limit", 0], ["audio_bytes_sent", 0], ["cancelled_tool_ids", null, () => $.call($.list)]], {"floats": ["resumption_handle_at"]});
LiveSessionState.__module__ = "freefall.providers.gemini_live";
const $default2_base_url = DEFAULT_BASE_URL;
const $default3_clock = time.monotonic;
GeminiLiveSession = $.cls(class GeminiLiveSession extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url, config, system_instruction, tools, max_tokens, state, on_audio, on_input_transcription, on_interrupt, clock] = $.params($args, [], false, ["model", "api_key", "base_url", "config", "system_instruction", "tools", "max_tokens", "state", "on_audio", "on_input_transcription", "on_interrupt", "clock"], false);
    if (base_url === undefined) base_url = $default2_base_url;
    if (config === undefined) config = null;
    if (system_instruction === undefined) system_instruction = "";
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = null;
    if (state === undefined) state = null;
    if (on_audio === undefined) on_audio = null;
    if (on_input_transcription === undefined) on_input_transcription = null;
    if (on_interrupt === undefined) on_interrupt = null;
    if (clock === undefined) clock = $default3_clock;
    const self = this;
    let $t1, $t2;
    self.model = $m.removeprefix(model, "models/");
    self._key = api_key;
    self.base_url = $m.rstrip(($.t($t1 = base_url) ? $t1 : DEFAULT_BASE_URL), "/");
    self.config = ($.t($t2 = config) ? $t2 : LiveSessionConfig());
    self.system_instruction = system_instruction;
    self.tools = $.tuple(tools);
    self.max_tokens = max_tokens;
    self.state = ((state != null) ? state : LiveSessionState());
    self.on_audio = on_audio;
    self.on_input_transcription = on_input_transcription;
    self.on_interrupt = on_interrupt;
    self._clock = clock;
    self._ws_cm = null;
    self._ws = null;
    self._send_lock = asyncio.Lock();
    self._last_frame_at = null;
    self._cancel_event = asyncio.Event();
    self._closed = false;
    self.last_send_at = null;
  }
  *__aenter__() {
    const self = this;
    yield* self.connect();
    return self;
  }
  *__aexit__(exc_type, exc, tb) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc_type, exc, tb] = $.bindKw(arguments, ["exc_type", "exc", "tb"]);
    const self = this;
    yield* self.close();
  }
  *connect(timing) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing] = $.bindKw(arguments, ["timing"]);
    if (timing === undefined) timing = null;
    const self = this;
    let url, ssl_ctx, setup_msg, $t1;
    self._closed = false;
    url = build_ws_url($.attr(self, "base_url"));
    ssl_ctx = ($m.startswith(url, "wss://") ? ssl.create_default_context($.kw({ cafile: certifi.where() })) : null);
    self._ws_cm = asyncio$2.connect(url, $.kw({ ssl: ssl_ctx, additional_headers: $.dictOf(["x-goog-api-key", self._key]), proxy: ws_proxy(url) }));
    self._ws = (yield* self._ws_cm.__aenter__());
    try {
      if ((timing != null)) {
        timing.mark_headers();
      }
      setup_msg = build_setup_message(self.model, self.config, $.kw({ system_instruction: self.system_instruction, tools: self.tools, max_tokens: self.max_tokens, resumption_handle: self.state.valid_handle(self._clock()) }));
      yield* self._send_json(setup_msg);
      yield* self._await_setup_complete();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.BaseException)) {
        yield* self.close();
        throw $e;
      } else {
        throw $e1;
      }
    }
  }
  _ws_closed_error(exc) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
    const self = this;
    let close, code, reason, detail, $t1, $t2;
    close = ($.t($t1 = exc.rcvd) ? $t1 : exc.sent);
    code = ((close != null) ? close.code : 1006);
    reason = ((close != null) ? redact($m.strip(($.t($t2 = close.reason) ? $t2 : "")), $.tup(self._key)) : "");
    detail = ($.t(reason) ? ("code=" + $.fmt(code) + ", reason=" + $.fmt(reason)) : ("code=" + $.fmt(code)));
    return ProviderError(("Gemini Live WebSocket closed (" + $.fmt(detail) + ")"));
  }
  *_await_setup_complete() {
    const self = this;
    let deadline, remaining, raw, exc, msg, status, $t1, $t2, $t3, $t4, $t5, $t6;
    deadline = $.add(self._clock(), self.config.recv_timeout_s);
    while (true) {
      remaining = $.sub(deadline, self._clock());
      if ($.le(remaining, 0)) {
        throw ProviderError("Gemini Live setup timed out");
      }
      try {
        $t1 = asyncio.timeout(remaining);
        yield* $t1.__aenter__();
        $t2 = true;
        try {
          raw = (yield* self._ws.recv());
        } catch ($e3) {
          $t2 = false;
          if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
        } finally {
          if ($t2) yield* $t1.__aexit__(null, null, null);
        }
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.TimeoutError)) {
          exc = $e;
          throw $.thrown(ProviderError("Gemini Live setup timed out"), exc);
        } else if ($.isinstance($e, exceptions.ConnectionClosed)) {
          exc = $e;
          throw $.thrown(self._ws_closed_error(exc), exc);
        } else {
          throw $e4;
        }
      }
      msg = _decode_ws_message(raw);
      self._handle_control_fields(msg);
      if ($.in_("error", msg)) {
        status = ($.t($t6 = $.getitem(msg, "error").get("status")) ? $t6 : ($.t($t5 = $.getitem(msg, "error").get("code")) ? $t5 : "unknown"));
        throw ProviderError(("Gemini Live setup error: " + $.fmt(redact($.str(status), $.tup(self._key)))));
      }
      if (($.in_("setupComplete", msg) || $.in_("setup_complete", msg))) {
        return null;
      }
    }
  }
  *close() {
    const self = this;
    let cm, $t1;
    self._closed = true;
    cm = self._ws_cm;
    self._ws_cm = null;
    self._ws = null;
    if ((cm != null)) {
      try {
        yield* cm.__aexit__(null, null, null);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
  }
  *reconnect(timing) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing] = $.bindKw(arguments, ["timing"]);
    if (timing === undefined) timing = null;
    const self = this;
    let $t1;
    if (!$.t(self.config.enable_session_resumption)) {
      return false;
    }
    if ($.ge(self.state.reconnect_count, self.config.max_reconnects)) {
      return false;
    }
    if (!$.t(self.state.valid_handle(self._clock()))) {
      return false;
    }
    yield* self.close();
    $t1 = self.state;
    $t1.reconnect_count = $t1.reconnect_count + 1;
    self.state.go_away_received = false;
    yield* self.connect($.kw({ timing }));
    return true;
  }
  *_send_json(payload) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [payload] = $.bindKw(arguments, ["payload"]);
    const self = this;
    let _, $t1, $t2, $t3;
    if (((self._ws == null) && !$.t(self._closed))) {
      for (_ of $.iter($.range(50))) {
        yield* asyncio.sleep(0.1);
        if (((self._ws != null) || $.t(self._closed))) {
          break;
        }
      }
    }
    if ((self._ws == null)) {
      throw ProviderError("Gemini Live WebSocket is not connected");
    }
    $t1 = self._send_lock;
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      yield* self._ws.send(json.dumps(payload));
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
    self.last_send_at = self._clock();
  }
  *send_tool_response(responses) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [responses] = $.bindKw(arguments, ["responses"]);
    const self = this;
    yield* self._send_json($.dictOf(["toolResponse", $.dictOf(["functionResponses", (() => { const $r = []; for (const r of $.iter(responses)) { $r.push($.dict(r)); } return $r; })()])]));
  }
  *recv_message() {
    const self = this;
    let ws, raw, exc, msg, $t1;
    while (true) {
      if (($.t(self.state.go_away_received) && $.t(self.state.valid_handle(self._clock())))) {
        if (!$.t((yield* self._rotate()))) {
          throw ProviderError("Gemini Live WebSocket rotation failed");
        }
      }
      ws = self._ws;
      if ((ws == null)) {
        throw ProviderError("Gemini Live WebSocket is not connected");
      }
      try {
        raw = (yield* ws.recv());
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, exceptions.ConnectionClosed)) {
          exc = $e;
          if ((!$.t(self._closed) && $.t(self.state.valid_handle(self._clock())) && $.t((yield* self._rotate())))) {
            continue;
          }
          throw $.thrown(self._ws_closed_error(exc), exc);
        } else {
          throw $e1;
        }
      }
      msg = _decode_ws_message(raw);
      self._handle_control_fields(msg);
      return msg;
    }
  }
  *_rotate() {
    const self = this;
    let cm, $t1, $t2, $t3;
    cm = self._ws_cm;
    self._ws_cm = null;
    self._ws = null;
    if ((cm != null)) {
      try {
        yield* cm.__aexit__(null, null, null);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
    $t2 = self.state;
    $t2.reconnect_count = $t2.reconnect_count + 1;
    self.state.go_away_received = false;
    try {
      yield* self.connect();
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e3;
      }
    }
    return true;
  }
  *send_audio(...$args) {
    let [pcm_chunk, sample_rate] = $.params($args, ["pcm_chunk"], false, ["sample_rate"], false);
    if (sample_rate === undefined) sample_rate = null;
    const self = this;
    let rate, $t1, $t2;
    if (!$.t(pcm_chunk)) {
      return null;
    }
    rate = ($.t($t1 = sample_rate) ? $t1 : self.config.audio_sample_rate);
    $t2 = self.state;
    $t2.audio_bytes_sent = $.iadd($t2.audio_bytes_sent, $.len(pcm_chunk));
    yield* self._send_json($.dictOf(["realtimeInput", $.dictOf(["audio", $.dictOf(["mimeType", ("audio/pcm;rate=" + $.fmt(rate))], ["data", $m.decode(base64.b64encode(pcm_chunk), "ascii")])])]));
  }
  *send_audio_end() {
    const self = this;
    yield* self._send_json($.dictOf(["realtimeInput", $.dictOf(["audioStreamEnd", true])]));
  }
  *send_frame(...$args) {
    let [frame, wait] = $.params($args, ["frame"], false, ["wait"], false);
    if (wait === undefined) wait = false;
    const self = this;
    let min_interval, now, elapsed, $t1, $t2;
    min_interval = self.config.clamped_min_frame_interval();
    now = self._clock();
    if ((self._last_frame_at != null)) {
      elapsed = $.sub(now, self._last_frame_at);
      if ($.lt(elapsed, min_interval)) {
        if (!$.t(wait)) {
          $t1 = self.state;
          $t1.frames_dropped_rate_limit = $t1.frames_dropped_rate_limit + 1;
          return false;
        }
        yield* asyncio.sleep($.sub(min_interval, elapsed));
        now = self._clock();
      }
    }
    self._last_frame_at = now;
    $t2 = self.state;
    $t2.frames_sent = $t2.frames_sent + 1;
    yield* self._send_json($.dictOf(["realtimeInput", $.dictOf(["video", $.dictOf(["mimeType", frame.mime], ["data", frame.b64()])])]));
    return true;
  }
  *send_text(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    if (!$.t(text)) {
      return null;
    }
    yield* self._send_json($.dictOf(["realtimeInput", $.dictOf(["text", text])]));
  }
  *send_client_content(...$args) {
    let [messages, turn_complete, images] = $.params($args, ["messages"], false, ["turn_complete", "images"], false);
    if (turn_complete === undefined) turn_complete = true;
    if (images === undefined) images = $.tup();
    const self = this;
    let turns, m, role, last, inline, $t1;
    turns = [];
    for (m of $.iter(messages)) {
      if ($.eq(m.role, "system")) {
        continue;
      }
      role = ($.eq(m.role, "assistant") ? "model" : "user");
      $m.append(turns, $.dictOf(["role", role], ["parts", [$.dictOf(["text", m.content])]]));
    }
    if ($.t(images)) {
      last = $.next((function* ($first) { for (const t of $.iter($first)) { if (!$.eq($.getitem(t, "role"), "user")) continue; yield t; } })($.iter($.reversed(turns))), null);
      if ((last == null)) {
        last = $.dictOf(["role", "user"], ["parts", []]);
        $m.append(turns, last);
      }
      inline = (() => { const $r = []; for (const f of $.iter(images)) { $r.push($.dictOf(["inlineData", $.dictOf(["mimeType", f.mime], ["data", f.b64()])])); } return $r; })();
      $.setitem(last, "parts", $.add(inline, $.getitem(last, "parts")));
      $t1 = self.state;
      $t1.frames_sent = $.iadd($t1.frames_sent, $.len(images));
    }
    if ((!$.t(turns) && !$.t(turn_complete))) {
      return null;
    }
    yield* self._send_json($.dictOf(["clientContent", $.dictOf(["turns", turns], ["turnComplete", turn_complete])]));
  }
  *cancel() {
    const self = this;
    let $t1;
    self._cancel_event.set();
    if ((self.on_interrupt != null)) {
      self.on_interrupt();
    }
    if (((self._ws != null) && !$.t(self._closed))) {
      try {
        if ($.t(self.config.disable_automatic_vad)) {
          yield* self._send_json($.dictOf(["realtimeInput", $.dictOf(["activityStart", $.dictOf()])]));
        } else {
          yield* self._send_json($.dictOf(["clientContent", $.dictOf(["turns", []], ["turnComplete", false])]));
        }
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
  }
  reset_cancel() {
    const self = this;
    $m.clear(self._cancel_event);
  }
  _handle_control_fields(msg) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [msg] = $.bindKw(arguments, ["msg"]);
    const self = this;
    let update, handle, go_away, tl, tool_cancel, ids, $t1, $t2, $t3, $t4, $t5;
    update = ($.t($t1 = msg.get("sessionResumptionUpdate")) ? $t1 : msg.get("session_resumption_update"));
    if ($.isinstance(update, Mapping)) {
      self.state.resumable = $.bool(update.get("resumable", false));
      handle = ($.t($t2 = update.get("newHandle")) ? $t2 : update.get("new_handle"));
      if (($.isinstance(handle, $.str) && $.t(handle))) {
        self.state.resumption_handle = handle;
        self.state.resumption_handle_at = self._clock();
      }
    }
    go_away = ($.t($t3 = msg.get("goAway")) ? $t3 : msg.get("go_away"));
    if ($.isinstance(go_away, Mapping)) {
      self.state.go_away_received = true;
      tl = ($.t($t4 = go_away.get("timeLeft")) ? $t4 : go_away.get("time_left"));
      if ((tl != null)) {
        self.state.go_away_time_left = $.str(tl);
      }
    }
    tool_cancel = ($.t($t5 = msg.get("toolCallCancellation")) ? $t5 : msg.get("tool_call_cancellation"));
    if ($.isinstance(tool_cancel, Mapping)) {
      ids = tool_cancel.get("ids");
      if ($.isinstance(ids, $.list)) {
        $m.extend(self.state.cancelled_tool_ids, (function* ($first) { for (const i of $.iter($first)) { yield $.str(i); } })($.iter(ids)));
      }
    }
  }
  receive_turn(...$args) {
    let [timing] = $.params($args, [], false, ["timing"], false);
    if (timing === undefined) timing = null;
    return $aio.agen((function* () {
      const self = this;
      let recv_task, cancel_task, done, pending, task, raw, exc, msg, status, usage, server_content, in_tx, in_text, model_turn, part, inline, b64, text, out_tx, tx_text, turn_complete, interaction_status, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11, $t12, $t13;
      $m.clear(self._cancel_event);
      while (true) {
        if ($.t(self._cancel_event.is_set())) {
          return null;
        }
        try {
          recv_task = asyncio.create_task(self._ws.recv());
          cancel_task = asyncio.create_task(self._cancel_event.wait());
          [done, pending] = $.unpack((yield* asyncio.wait($.setOf(recv_task, cancel_task), $.kw({ timeout: self.config.recv_timeout_s, return_when: asyncio.FIRST_COMPLETED }))), 2);
          for (task of $.iter(pending)) {
            task.cancel();
            try {
              yield* task;
            } catch ($e1) {
              const $e = $.exc($e1);
              if ($.isinstance($e, $.BaseException)) {
              } else {
                throw $e1;
              }
            }
          }
          if (!$.t(done)) {
            throw ProviderError("Gemini Live receive timed out");
          }
          if (($.in_(cancel_task, done) && $.t(self._cancel_event.is_set()))) {
            return null;
          }
          raw = recv_task.result();
        } catch ($e2) {
          const $e = $.exc($e2);
          if ($.isinstance($e, exceptions.ConnectionClosed)) {
            exc = $e;
            if ($.t((yield* self.reconnect($.kw({ timing }))))) {
              continue;
            }
            throw $.thrown(self._ws_closed_error(exc), exc);
          } else {
            throw $e2;
          }
        }
        msg = _decode_ws_message(raw);
        self._handle_control_fields(msg);
        if ($.in_("error", msg)) {
          status = ($.t($t4 = $.getitem(msg, "error").get("status")) ? $t4 : ($.t($t3 = $.getitem(msg, "error").get("code")) ? $t3 : "unknown"));
          throw ProviderError(("Gemini Live error: " + $.fmt(status)));
        }
        usage = ($.t($t5 = msg.get("usageMetadata")) ? $t5 : msg.get("usage_metadata"));
        if (($.isinstance(usage, Mapping) && (timing != null))) {
          if ((usage.get("promptTokenCount") != null)) {
            timing.input_tokens = usage.get("promptTokenCount");
          }
          if ((usage.get("responseTokenCount") != null)) {
            timing.output_tokens = usage.get("responseTokenCount");
          }
        }
        server_content = ($.t($t6 = msg.get("serverContent")) ? $t6 : msg.get("server_content"));
        if (!$.isinstance(server_content, Mapping)) {
          if (($.t(self.state.go_away_received) && $.t(self.state.resumable) && $.t(self.state.valid_handle(self._clock())))) {
            if ($.t((yield* self.reconnect($.kw({ timing }))))) {
              continue;
            }
          }
          continue;
        }
        in_tx = ($.t($t7 = server_content.get("inputTranscription")) ? $t7 : server_content.get("input_transcription"));
        if ($.isinstance(in_tx, Mapping)) {
          in_text = in_tx.get("text");
          if (($.isinstance(in_text, $.str) && $.t(in_text) && (self.on_input_transcription != null))) {
            self.on_input_transcription(in_text);
          }
        }
        if ($.t(server_content.get("interrupted"))) {
          $t8 = self.state;
          $t8.interrupted_count = $t8.interrupted_count + 1;
          if ((self.on_interrupt != null)) {
            self.on_interrupt();
          }
          return null;
        }
        model_turn = ($.t($t9 = server_content.get("modelTurn")) ? $t9 : server_content.get("model_turn"));
        if ($.isinstance(model_turn, Mapping)) {
          for (part of $.iter(model_turn.get("parts", $.tup()))) {
            if ((!$.isinstance(part, Mapping) || $.t(part.get("thought")))) {
              continue;
            }
            inline = ($.t($t10 = part.get("inlineData")) ? $t10 : part.get("inline_data"));
            if (($.isinstance(inline, Mapping) && (self.on_audio != null))) {
              b64 = inline.get("data");
              if (($.isinstance(b64, $.str) && $.t(b64))) {
                self.on_audio(base64.b64decode(b64));
              }
            }
            text = part.get("text");
            if (($.isinstance(text, $.str) && $.t(text))) {
              if ((timing != null)) {
                timing.mark_token();
              }
              yield $aio.item(text);
            }
          }
        }
        out_tx = ($.t($t11 = server_content.get("outputTranscription")) ? $t11 : server_content.get("output_transcription"));
        if ($.isinstance(out_tx, Mapping)) {
          tx_text = out_tx.get("text");
          if (($.isinstance(tx_text, $.str) && $.t(tx_text))) {
            if ((timing != null)) {
              timing.mark_token();
            }
            yield $aio.item(tx_text);
          }
        }
        turn_complete = $.bool(($.t($t12 = server_content.get("turnComplete")) ? $t12 : server_content.get("turn_complete")));
        interaction_status = ($.t($t13 = server_content.get("interactionStatus")) ? $t13 : server_content.get("interaction_status"));
        if (($.t(turn_complete) && !$.eq(interaction_status, "IN_PROGRESS"))) {
          if ((timing != null)) {
            timing.mark_done();
          }
          return null;
        }
      }
    }).call(this));
  }
});
GeminiLiveSession.__module__ = "freefall.providers.gemini_live";
GeminiLiveSession.__params__ = ["model", "api_key", "base_url", "config", "system_instruction", "tools", "max_tokens", "state", "on_audio", "on_input_transcription", "on_interrupt", "clock"];
const $default4_model = DEFAULT_MODEL;
const $default5_base_url = DEFAULT_BASE_URL;
const $default6_clock = time.monotonic;
GeminiLiveProvider = $.cls(class GeminiLiveProvider extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url, config, persist_resumption, on_audio, on_input_transcription, on_interrupt, clock] = $.params($args, ["model", "api_key", "base_url"], false, ["config", "persist_resumption", "on_audio", "on_input_transcription", "on_interrupt", "clock"], false);
    if (model === undefined) model = $default4_model;
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = $default5_base_url;
    if (config === undefined) config = null;
    if (persist_resumption === undefined) persist_resumption = true;
    if (on_audio === undefined) on_audio = null;
    if (on_input_transcription === undefined) on_input_transcription = null;
    if (on_interrupt === undefined) on_interrupt = null;
    if (clock === undefined) clock = $default6_clock;
    const self = this;
    let $t1, $t2, $t3;
    self.model = $m.removeprefix(($.t($t1 = model) ? $t1 : DEFAULT_MODEL), "models/");
    self.name = ("gemini-live:" + $.fmt(self.model));
    self._key = api_key;
    self.base_url = $m.rstrip(($.t($t2 = base_url) ? $t2 : DEFAULT_BASE_URL), "/");
    self.config = ($.t($t3 = config) ? $t3 : LiveSessionConfig());
    self.persist_resumption = persist_resumption;
    self.on_audio = on_audio;
    self.on_input_transcription = on_input_transcription;
    self.on_interrupt = on_interrupt;
    self._clock = clock;
    self.state = LiveSessionState();
    self.timing = StreamTiming();
    self._active_session = null;
  }
  open_session(...$args) {
    let [system_instruction, tools, max_tokens] = $.params($args, [], false, ["system_instruction", "tools", "max_tokens"], false);
    if (system_instruction === undefined) system_instruction = "";
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = null;
    const self = this;
    let session_state;
    if (!$.t(self._key)) {
      throw ProviderError("no Gemini API key (set GEMINI_API_KEY)");
    }
    session_state = ($.t(self.persist_resumption) ? self.state : LiveSessionState());
    return GeminiLiveSession($.kw({ model: self.model, api_key: self._key, base_url: $.attr(self, "base_url"), config: self.config, system_instruction, tools, max_tokens, state: session_state, on_audio: self.on_audio, on_input_transcription: self.on_input_transcription, on_interrupt: self.on_interrupt, clock: self._clock }));
  }
  *cancel() {
    const self = this;
    if ((self._active_session != null)) {
      yield* self._active_session.cancel();
    }
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens, audio, frames, pace_images] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens", "audio", "frames", "pace_images"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    if (audio === undefined) audio = null;
    if (frames === undefined) frames = null;
    if (pace_images === undefined) pace_images = null;
    return $aio.agen((function* () {
      const self = this;
      let system_instruction, non_system, session, frame_task, inline, frame, _pump_frames, sent_audio, chunk, delta, $t1, $t2, $t3, $t4, $t5;
      if (!$.t(self._key)) {
        throw ProviderError("no Gemini API key (set GEMINI_API_KEY)");
      }
      self.timing = StreamTiming();
      system_instruction = $m.join("\n\n", (function* ($first) { for (const m of $.iter($first)) { if (!($.eq(m.role, "system") && $.t(m.content))) continue; yield m.content; } })($.iter(messages)));
      non_system = (() => { const $r = []; for (const m of $.iter(messages)) { if (!!$.eq(m.role, "system")) continue; $r.push(m); } return $r; })();
      session = self.open_session($.kw({ system_instruction, tools, max_tokens }));
      self._active_session = session;
      frame_task = null;
      try {
        yield* session.connect($.kw({ timing: self.timing }));
        inline = ((audio == null) && $.bool(images));
        if ($.t(inline)) {
          if (!$.t(non_system)) {
            non_system = [Message("user", DEFAULT_PROMPT)];
          }
        } else {
          if ((pace_images == null)) {
            pace_images = ((audio == null) && (frames == null));
          }
          for (frame of $.iter(images)) {
            yield* session.send_frame(frame, $.kw({ wait: pace_images }));
          }
        }
        if ((frames != null)) {
          _pump_frames = function* _pump_frames() {
            let frame, $t1, $t2;
            $t1 = $aio.aiter(frames);
            while (true) {
              $t2 = yield* $aio.anext($t1);
              if ($t2.done) break;
              frame = $t2.value;
              yield* session.send_frame(frame, $.kw({ wait: false }));
            }
          };
          frame_task = asyncio.create_task(_pump_frames());
        }
        sent_audio = false;
        if ((audio != null)) {
          if ($.t(non_system)) {
            yield* session.send_client_content(non_system, $.kw({ turn_complete: false }));
          }
          $t1 = $aio.aiter(audio);
          while (true) {
            $t2 = yield* $aio.anext($t1);
            if ($t2.done) break;
            chunk = $t2.value;
            if ($.t(chunk)) {
              sent_audio = true;
              yield* session.send_audio(chunk);
            }
          }
          if ($.t(sent_audio)) {
            yield* session.send_audio_end();
          } else if ($.t(non_system)) {
            yield* session.send_client_content([], $.kw({ turn_complete: true }));
          }
        } else if ($.t(non_system)) {
          yield* session.send_client_content(non_system, $.kw({ turn_complete: true, images: ($.t(inline) ? images : $.tup()) }));
        } else {
          yield* session.send_text(DEFAULT_PROMPT);
        }
        $t3 = $aio.aiter(session.receive_turn($.kw({ timing: self.timing })));
        while (true) {
          $t4 = yield* $aio.anext($t3);
          if ($t4.done) break;
          delta = $t4.value;
          yield $aio.item(delta);
        }
      } finally {
        if ((frame_task != null)) {
          frame_task.cancel();
          try {
            yield* frame_task;
          } catch ($e5) {
            const $e = $.exc($e5);
            if ($.isinstance($e, $.BaseException)) {
            } else {
              throw $e5;
            }
          }
        }
        self._active_session = null;
        yield* $.close(session);
      }
    }).call(this));
  }
});
$.classattr(GeminiLiveProvider, "supports_images", true);
$.classattr(GeminiLiveProvider, "supports_audio_in", true);
$.classattr(GeminiLiveProvider, "coordinate_space", "norm1000");
GeminiLiveProvider.__module__ = "freefall.providers.gemini_live";
GeminiLiveProvider.__params__ = ["model", "api_key", "base_url", "config", "persist_resumption", "on_audio", "on_input_transcription", "on_interrupt", "clock"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1, $t2;
  return GeminiLiveProvider($.kw({ model: ($.t($t1 = model) ? $t1 : DEFAULT_MODEL), api_key: config.api_key("gemini"), base_url: ($.t($t2 = config.base_url("gemini")) ? $t2 : DEFAULT_BASE_URL) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "build_ws_url": build_ws_url = value; break;
    case "_decode_ws_message": _decode_ws_message = value; break;
    case "build_setup_message": build_setup_message = value; break;
    case "create": create = value; break;
    case "DEFAULT_MODEL": DEFAULT_MODEL = value; break;
    case "DEFAULT_BASE_URL": DEFAULT_BASE_URL = value; break;
    case "DEFAULT_PROMPT": DEFAULT_PROMPT = value; break;
    case "DEFAULT_AUDIO_SAMPLE_RATE": DEFAULT_AUDIO_SAMPLE_RATE = value; break;
    case "MAX_VIDEO_FPS": MAX_VIDEO_FPS = value; break;
    case "RESUMPTION_HANDLE_TTL_S": RESUMPTION_HANDLE_TTL_S = value; break;
    case "DEFAULT_RECV_TIMEOUT_S": DEFAULT_RECV_TIMEOUT_S = value; break;
    case "LiveSessionConfig": LiveSessionConfig = value; break;
    case "LiveSessionState": LiveSessionState = value; break;
    case "GeminiLiveSession": GeminiLiveSession = value; break;
    case "GeminiLiveProvider": GeminiLiveProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
