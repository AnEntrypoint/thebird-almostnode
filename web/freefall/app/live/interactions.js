import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as ssl from "../../py/ssl.js";
import * as time from "../../py/time.js";
import * as certifi from "../../py/certifi.js";
import { BytesIO } from "../../py/io.js";
import { asyncio as asyncio$2, exceptions } from "../../py/websockets.js";
import { ws_proxy } from "../config.js";
import { ProviderError } from "../providers/base.js";
import { redact } from "../redact.js";
import { LiveEvent, Usage, resample_pcm16 } from "./base.js";
import { Image } from "../../py/pil.js";
export const __name__ = "freefall.live.interactions";
export let DEFAULT_MODEL, DEFAULT_BASE_URL, IN_RATE, OUT_RATE, KEEPALIVE_S, MAX_EDGE, TEXT_TURN_MODELS, GeminiInteractionsBackend;
DEFAULT_MODEL = "gemini-live-duplex-1";
DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
IN_RATE = 16000;
OUT_RATE = 24000;
KEEPALIVE_S = 0.1;
MAX_EDGE = 1280;
TEXT_TURN_MODELS = $.tup("gemini-live-1");
export function ws_url(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  let base, scheme, rest, host, _, path, version, $t1;
  base = $m.rstrip(($.t($t1 = base_url) ? $t1 : DEFAULT_BASE_URL), "/");
  if (($m.startswith(base, $.tup("ws://", "wss://")) && $m.endswith(base, "/interactions/live"))) {
    return base;
  }
  [scheme, rest] = $.unpack(($.in_("://", base) ? $m.split(base, "://", 1) : $.tup("https", base)), 2);
  [host, _, path] = $.unpack($m.partition(rest, "/"), 3);
  version = $.next((function* ($first) { for (const p of $.iter($first)) { if (!$m.startswith(p, "v")) continue; yield p; } })($.iter($m.split(path, "/"))), "v1beta");
  return ($.fmt(($.in_(scheme, $.tup("http", "ws")) ? "ws" : "wss")) + "://" + $.fmt(host) + "/" + $.fmt(version) + "/interactions/live");
}
export function create_event(...$args) {
  let [model, system, tools, thinking, voice] = $.params($args, ["model", "system", "tools"], false, ["thinking", "voice"], false);
  let gen, ev;
  gen = $.dictOf(["audio_config", $.dictOf(["input_stream", ("audio/pcm;rate=" + $.fmt(IN_RATE))])]);
  if ($.t(thinking)) {
    $.setitem(gen, "thinking_level", thinking);
  }
  if ($.t(voice)) {
    $.setitem(gen, "speech_config", [$.dictOf(["voice", voice])]);
  }
  ev = $.dictOf(["event_type", "interaction.create"], ["model", model], ["store", false], ["generation_config", gen]);
  if ($.t(system)) {
    $.setitem(ev, "system_instruction", system);
  }
  if ($.t(tools)) {
    $.setitem(ev, "tools", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["type", "function"], ["name", t.name], ["description", t.description], ["parameters", t.parameters])); } return $r; })());
  }
  return ev;
}
const $default1_max_edge = MAX_EDGE;
export function fit_frame(frame, max_edge) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, max_edge] = $.bindKw(arguments, ["frame", "max_edge"]);
  if (max_edge === undefined) max_edge = $default1_max_edge;
  let im, buf, $t1, $t2, $t3;
  if ($.le($.max(frame.width, frame.height), max_edge)) {
    return frame.jpeg;
  }
  $t1 = Image.open(BytesIO(frame.jpeg));
  im = $.enter($t1);
  $t2 = true;
  try {
    im = im.convert("RGB");
    im.thumbnail($.tup(max_edge, max_edge));
    buf = BytesIO();
    im.save(buf, "JPEG", $.kw({ quality: 80 }));
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  return buf.getvalue();
}
export function usage_from(u) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [u] = $.bindKw(arguments, ["u"]);
  let out, $t1, $t2, $t3, $t4;
  out = Usage();
  out.in_text = $.int(($.t($t2 = u.get("input_tokens")) ? $t2 : ($.t($t1 = u.get("total_input_tokens")) ? $t1 : 0)));
  out.out_text = $.int(($.t($t4 = u.get("output_tokens")) ? $t4 : ($.t($t3 = u.get("total_output_tokens")) ? $t3 : 0)));
  return out;
}
const $default2_model = DEFAULT_MODEL;
const $default3_base_url = DEFAULT_BASE_URL;
const $default4_clock = time.monotonic;
const $default5_connector = asyncio$2.connect;
GeminiInteractionsBackend = $.cls(class GeminiInteractionsBackend extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url, thinking, voice, clock, connector] = $.params($args, ["model"], false, ["api_key", "base_url", "thinking", "voice", "clock", "connector"], false);
    if (model === undefined) model = $default2_model;
    if (base_url === undefined) base_url = $default3_base_url;
    if (thinking === undefined) thinking = "low";
    if (voice === undefined) voice = null;
    if (clock === undefined) clock = $default4_clock;
    if (connector === undefined) connector = $default5_connector;
    const self = this;
    if (!$.t(api_key)) {
      throw ProviderError("no Gemini API key (set GEMINI_API_KEY)");
    }
    self.model = $m.removeprefix(model, "models/");
    self.name = ("gemini-duplex:" + $.fmt(self.model));
    self._key = api_key;
    self.url = ws_url(base_url);
    self.thinking = thinking;
    self.voice = voice;
    self._clock = clock;
    self._connect = connector;
    self._cm = null;
    self._ws = null;
    self._lock = asyncio.Lock();
    self._keepalive = null;
    self._last_audio = -1000000000.0;
    self._closed = false;
    self._system = "";
    self._tools = $.tup();
    self.interaction_id = null;
    self.reconnects = 0;
    self.frames_sent = 0;
    self.dropped_text = 0;
    self.last_send_at = null;
    self._pending = [];
    self._usage_seen = Usage();
    self._said = $.dictOf();
  }
  get text_turns() {
    const self = this;
    return $m.startswith(self.model, TEXT_TURN_MODELS);
  }
  get full_duplex() {
    const self = this;
    return !$.t(self.text_turns);
  }
  get idle_s() {
    const self = this;
    return 0.0;
  }
  *_open() {
    const self = this;
    let ctx;
    ctx = ($m.startswith($.attr(self, "url"), "wss://") ? ssl.create_default_context($.kw({ cafile: certifi.where() })) : null);
    self._cm = self._connect($.attr(self, "url"), $.kw({ ssl: ctx, additional_headers: $.dictOf(["x-goog-api-key", self._key]), max_size: $.lshift(16, 20), proxy: ws_proxy($.attr(self, "url")) }));
    self._ws = (yield* self._cm.__aenter__());
  }
  *connect(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
    let $t1;
    [self._system, self._tools] = $.unpack($.tup(system, $.tuple(tools)), 2);
    self._closed = false;
    yield* self._open();
    try {
      yield* self._send(create_event(self.model, system, tools, $.kw({ thinking: self.thinking, voice: self.voice })));
      yield* self._await_created();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.BaseException)) {
        yield* self.close();
        throw $e;
      } else {
        throw $e1;
      }
    }
    self._keepalive = asyncio.create_task(self._keep_alive());
  }
  *_await_created(timeout) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timeout] = $.bindKw(arguments, ["timeout"]);
    if (timeout === undefined) timeout = 30.0;
    const self = this;
    let raw, exc, ev, kind, $t1, $t2, $t3, $t4, $t5;
    $t1 = asyncio.timeout(timeout);
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      while (true) {
        try {
          raw = (yield* self._ws.recv());
        } catch ($e4) {
          const $e = $.exc($e4);
          if ($.isinstance($e, exceptions.ConnectionClosed)) {
            exc = $e;
            throw $.thrown(self._closed_error(exc), null);
          } else {
            throw $e4;
          }
        }
        for (ev of $.iter(self._decode(raw))) {
          kind = ev.get("event_type");
          if ($.eq(kind, "error")) {
            throw ProviderError(("Gemini Live setup error: " + $.fmt(self._error_text(ev))));
          }
          if ($.in_(kind, $.tup("interaction.created", "interaction.connected"))) {
            self.interaction_id = ($.t($t5 = ev.get("interaction_id")) ? $t5 : self.interaction_id);
            return null;
          }
          $m.append(self._pending, ev);
        }
      }
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
  }
  *_reconnect() {
    const self = this;
    let old, $t1, $t2;
    if ((!$.t(self.interaction_id) || $.t(self._closed))) {
      return false;
    }
    [old, self._cm, self._ws] = $.unpack($.tup(self._cm, null, null), 3);
    if ((old != null)) {
      try {
        yield* old.__aexit__(null, null, null);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
    try {
      yield* self._open();
      yield* self._send($.dictOf(["event_type", "interaction.connect"], ["id", self.interaction_id]));
      yield* self._await_created();
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e2;
      }
    }
    self.reconnects = self.reconnects + 1;
    return true;
  }
  _closed_error(exc) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
    const self = this;
    let close, code, reason, $t1, $t2;
    close = ($.t($t1 = exc.rcvd) ? $t1 : exc.sent);
    code = ((close != null) ? close.code : 1006);
    reason = ((close != null) ? redact($m.strip(($.t($t2 = close.reason) ? $t2 : "")), $.tup(self._key)) : "");
    return ProviderError(("Gemini Live WebSocket closed (code=" + $.fmt(code) + $.fmt(($.t(reason) ? $.add(", reason=", reason) : "")) + ")"));
  }
  _error_text(ev) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev] = $.bindKw(arguments, ["ev"]);
    const self = this;
    let err, text, $t1, $t2, $t3;
    err = ($.t($t1 = ev.get("error")) ? $t1 : $.dictOf());
    text = $.add($.str(($.t($t2 = err.get("code")) ? $t2 : "")), ($.t(err.get("message")) ? $.add(": ", $.str(err.get("message"))) : ""));
    return $.slice(redact(($.t($t3 = $m.strip(text, ": ")) ? $t3 : "error"), $.tup(self._key)), null, 300);
  }
  static _decode(raw) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw] = $.bindKw(arguments, ["raw"]);
    let data, events;
    if ($.isinstance(raw, $.tup($.bytes, $.bytearray))) {
      raw = $m.decode(raw, "utf-8");
    }
    data = json.loads(raw);
    events = (($.isinstance(data, $.dict) && $.isinstance(data.get("events"), $.list)) ? data.get("events") : [data]);
    return (() => { const $r = []; for (const e of $.iter(events)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
  }
  *_send(payload) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [payload] = $.bindKw(arguments, ["payload"]);
    const self = this;
    let _, $t1, $t2, $t3;
    if ((self._ws == null)) {
      if ($.t(self._closed)) {
        throw ProviderError("Gemini Live WebSocket is not connected");
      }
      for (_ of $.iter($.range(50))) {
        yield* asyncio.sleep(0.1);
        if (((self._ws != null) || $.t(self._closed))) {
          break;
        }
      }
      if ((self._ws == null)) {
        throw ProviderError("Gemini Live WebSocket is not connected");
      }
    }
    $t1 = self._lock;
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      yield* self._ws.send(json.dumps(payload, $.kw({ separators: $.tup(",", ":") })));
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
    self.last_send_at = self._clock();
  }
  *_keep_alive() {
    const self = this;
    let silence, $t1;
    silence = $m.decode(base64.b64encode($.bytes(($.int($.mul(IN_RATE, KEEPALIVE_S)) * 2))));
    while (!$.t(self._closed)) {
      yield* asyncio.sleep(KEEPALIVE_S);
      if (($.ge($.sub(self._clock(), self._last_audio), KEEPALIVE_S) && (self._ws != null))) {
        try {
          yield* self._send($.dictOf(["event_type", "input.audio.append"], ["data", silence]));
        } catch ($e1) {
          const $e = $.exc($e1);
          if ($.isinstance($e, $.Exception)) {
          } else {
            throw $e1;
          }
        }
      }
    }
  }
  *send_audio(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let data;
    if (!$.t(pcm)) {
      return null;
    }
    self._last_audio = self._clock();
    data = $m.decode(base64.b64encode(resample_pcm16(pcm, rate, IN_RATE)));
    yield* self._send($.dictOf(["event_type", "input.audio.append"], ["data", data]));
  }
  *send_frame(frame, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, note] = $.bindKw(arguments, ["frame", "note"]);
    if (note === undefined) note = "";
    const self = this;
    let jpeg;
    jpeg = fit_frame(frame);
    yield* self._send($.dictOf(["event_type", "input.video.append"], ["mime_type", "image/jpeg"], ["stream_id", "screen"], ["data", $m.decode(base64.b64encode(jpeg))]));
    self.frames_sent = self.frames_sent + 1;
    return true;
  }
  *send_text(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    if (!$.t(text)) {
      return null;
    }
    if (!$.t(self.text_turns)) {
      self.dropped_text = self.dropped_text + 1;
      return null;
    }
    yield* self._send($.dictOf(["event_type", "input"], ["content", [$.dictOf(["type", "text"], ["text", text])]]));
  }
  *send_tool_result(call_id, name, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [call_id, name, result] = $.bindKw(arguments, ["call_id", "name", "result"]);
    const self = this;
    let ev;
    ev = $.dictOf(["event_type", "function_result"], ["call_id", call_id], ["name", name], ["result", result]);
    if ((result.get("ok") === false)) {
      $.setitem(ev, "is_error", true);
    }
    yield* self._send(ev);
  }
  events() {
    return $aio.agen((function* () {
      const self = this;
      let sources, batch, ws, raw, exc, ev, out, $t1;
      sources = $.dictOf();
      while (true) {
        if ($.t(self._pending)) {
          [batch, self._pending] = $.unpack($.tup(self._pending, []), 2);
        } else {
          ws = self._ws;
          if ((ws == null)) {
            yield $aio.item(LiveEvent("closed"));
            return null;
          }
          try {
            raw = (yield* ws.recv());
          } catch ($e1) {
            const $e = $.exc($e1);
            if ($.isinstance($e, exceptions.ConnectionClosed)) {
              exc = $e;
              if ((!$.t(self._closed) && $.t((yield* self._reconnect())))) {
                continue;
              }
              if (!$.t(self._closed)) {
                yield $aio.item(LiveEvent("error", $.kw({ text: $.str(self._closed_error(exc)) })));
              }
              yield $aio.item(LiveEvent("closed"));
              return null;
            } else {
              throw $e1;
            }
          }
          batch = self._decode(raw);
        }
        for (ev of $.iter(batch)) {
          for (out of $.iter(self._map(ev, sources))) {
            yield $aio.item(out);
            if ($.eq(out.kind, "closed")) {
              return null;
            }
          }
        }
      }
    }).call(this));
  }
  _map(ev, sources) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev, sources] = $.bindKw(arguments, ["ev", "sources"]);
    const self = this;
    let kind, data, args, step, tid, src, text, said, final, u, out, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
    kind = ev.get("event_type", "");
    if ($.eq(kind, "output.audio.append")) {
      data = ev.get("data");
      return ($.t(data) ? [LiveEvent("audio_out", $.kw({ audio: base64.b64decode(data) }))] : []);
    }
    if ($.eq(kind, "function_call")) {
      args = ev.get("arguments");
      if ($.isinstance(args, $.str)) {
        try {
          args = json.loads(args);
        } catch ($e1) {
          const $e = $.exc($e1);
          if ($.isinstance($e, $.ValueError)) {
            args = $.dictOf(["_raw", args]);
          } else {
            throw $e1;
          }
        }
      }
      return [LiveEvent("tool_call", $.kw({ call_id: $.str(($.t($t3 = ev.get("call_id")) ? $t3 : ($.t($t2 = ev.get("id")) ? $t2 : ""))), name: ev.get("name", ""), args: ($.t($t4 = args) ? $t4 : $.dictOf()) }))];
    }
    if ($.eq(kind, "step.start")) {
      step = ($.t($t5 = ev.get("step")) ? $t5 : $.dictOf());
      if ($.eq(step.get("type"), "function_call")) {
        return [LiveEvent("tool_call", $.kw({ call_id: $.str(step.get("id", "")), name: step.get("name", ""), args: ($.t($t6 = step.get("arguments")) ? $t6 : $.dictOf()) }))];
      }
      return [];
    }
    if ($.eq(kind, "output.transcript.start")) {
      [tid, src] = $.unpack($.tup($.str(ev.get("transcript_id", "")), ev.get("source", "")), 2);
      $.setitem(sources, tid, src);
      return ($.eq(src, "user") ? [LiveEvent("activity", $.kw({ active: true }))] : []);
    }
    if ($.eq(kind, "output.transcript.delta")) {
      if ($.eq(ev.get("transcription_type"), "interim")) {
        return [];
      }
      tid = $.str(ev.get("transcript_id", ""));
      src = ($.t($t7 = ev.get("source")) ? $t7 : sources.get(tid, ""));
      text = ($.t($t8 = ev.get("text")) ? $t8 : "");
      if (!$.t(text)) {
        return [];
      }
      if ($.eq(src, "user")) {
        $.setitem(self._said, tid, $.add(self._said.get(tid, ""), text));
        return [LiveEvent("transcript_in", $.kw({ text }))];
      }
      return [LiveEvent("transcript_out", $.kw({ text }))];
    }
    if ($.eq(kind, "output.transcript.stop")) {
      tid = $.str(ev.get("transcript_id", ""));
      src = $m.pop(sources, tid, ev.get("source", ""));
      if ($.eq(src, "user")) {
        said = $m.pop(self._said, tid, "");
        final = ($.t(said) ? [LiveEvent("transcript_in", $.kw({ text: said, final: true }))] : []);
        return [...$.spread(final), LiveEvent("activity", $.kw({ active: false }))];
      }
      return [LiveEvent("turn_complete")];
    }
    if ($.eq(kind, "output.interrupted")) {
      return [LiveEvent("interrupted")];
    }
    if ($.in_(kind, $.tup("interaction.status_update", "interaction.completed"))) {
      u = ev.get("usage");
      out = ($.isinstance(u, $.dict) ? [LiveEvent("usage", $.kw({ usage: self._delta(usage_from(u)) }))] : []);
      if ($.eq(kind, "interaction.completed")) {
        $m.append(out, LiveEvent("closed"));
      }
      return out;
    }
    if ($.in_(kind, $.tup("interaction.cancelled", "interaction.canceled"))) {
      return [LiveEvent("closed")];
    }
    if ($.eq(kind, "error")) {
      return [LiveEvent("error", $.kw({ text: self._error_text(ev) }))];
    }
    return [];
  }
  _delta(total) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [total] = $.bindKw(arguments, ["total"]);
    const self = this;
    let d, k, v;
    d = Usage();
    for (k of $.iter(total.__dataclass_fields__)) {
      v = $.max(0, $.sub($.getattr(total, k), $.getattr(self._usage_seen, k)));
      $.setattr(d, k, v);
    }
    self._usage_seen = total;
    return d;
  }
  *close() {
    const self = this;
    let cm, $t1, $t2, $t3, $t4, $t5;
    self._closed = true;
    if ((self._keepalive != null)) {
      self._keepalive.cancel();
      yield* asyncio.gather(self._keepalive, $.kw({ return_exceptions: true }));
      self._keepalive = null;
    }
    if ((self._ws != null)) {
      try {
        $t1 = asyncio.timeout(2);
        yield* $t1.__aenter__();
        $t2 = true;
        try {
          yield* self._ws.send(json.dumps($.dictOf(["event_type", "interaction.complete"])));
        } catch ($e3) {
          $t2 = false;
          if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
        } finally {
          if ($t2) yield* $t1.__aexit__(null, null, null);
        }
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e4;
        }
      }
    }
    [cm, self._cm, self._ws] = $.unpack($.tup(self._cm, null, null), 3);
    if ((cm != null)) {
      try {
        yield* cm.__aexit__(null, null, null);
      } catch ($e5) {
        const $e = $.exc($e5);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e5;
        }
      }
    }
  }
});
$.classattr(GeminiInteractionsBackend, "max_fps", 1.0);
$.classattr(GeminiInteractionsBackend, "audio_rate", IN_RATE);
$.classattr(GeminiInteractionsBackend, "prefers_crops", false);
$.staticmethod(GeminiInteractionsBackend, "_decode");
GeminiInteractionsBackend.__module__ = "freefall.live.interactions";
GeminiInteractionsBackend.__params__ = ["model", "api_key", "base_url", "thinking", "voice", "clock", "connector"];
export function create(...$args) {
  let [model, config, kw] = $.params($args, ["model", "config"], false, [], true);
  let $t1, $t2;
  $m.pop(kw, "silence_ms", null);
  $m.pop(kw, "speak", null);
  return GeminiInteractionsBackend(($.t($t1 = model) ? $t1 : DEFAULT_MODEL), $.kw({ api_key: config.api_key("gemini"), base_url: ($.t($t2 = config.base_url("gemini")) ? $t2 : DEFAULT_BASE_URL), ...$.obj(kw) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "ws_url": ws_url = value; break;
    case "create_event": create_event = value; break;
    case "fit_frame": fit_frame = value; break;
    case "usage_from": usage_from = value; break;
    case "create": create = value; break;
    case "DEFAULT_MODEL": DEFAULT_MODEL = value; break;
    case "DEFAULT_BASE_URL": DEFAULT_BASE_URL = value; break;
    case "IN_RATE": IN_RATE = value; break;
    case "OUT_RATE": OUT_RATE = value; break;
    case "KEEPALIVE_S": KEEPALIVE_S = value; break;
    case "MAX_EDGE": MAX_EDGE = value; break;
    case "TEXT_TURN_MODELS": TEXT_TURN_MODELS = value; break;
    case "GeminiInteractionsBackend": GeminiInteractionsBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
