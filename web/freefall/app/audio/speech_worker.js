import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import * as socket from "../../py/socket.js";
import * as struct from "../../py/struct.js";
import * as subprocess from "../../py/subprocess.js";
import * as sys from "../../py/sys.js";
import { Path } from "../../py/pathlib.js";
import { Model } from "./local_speech.js";
export const __name__ = "freefall.audio.speech_worker";
export let TIMEOUT_S, KEEP_ENV, MAX_REQUEST, MAX_AUDIO, MAX_TEXT, SpeechWorker, channel;
TIMEOUT_S = 300;
KEEP_ENV = $.tup("HOME", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "LC_MESSAGES", "FREEFALL_SPEECH_LANGUAGE");
MAX_REQUEST = 4096;
MAX_AUDIO = $.lshift(16, 20);
MAX_TEXT = $.lshift(1, 20);
export function _read(sock, size) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sock, size] = $.bindKw(arguments, ["sock", "size"]);
  let data, part;
  data = $.bytearray();
  while ($.lt($.len(data), size)) {
    part = sock.recv($.min(65536, $.sub(size, $.len(data))));
    if (!$.t(part)) {
      throw $.thrown($.EOFError);
    }
    $m.extend(data, part);
  }
  return $.bytes(data);
}
export function _send(sock, data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sock, data] = $.bindKw(arguments, ["sock", "data"]);
  sock.sendall($.add(struct.pack("!I", $.len(data)), data));
}
export function _receive(sock, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sock, limit] = $.bindKw(arguments, ["sock", "limit"]);
  let length;
  [length] = $.unpack(struct.unpack("!I", _read(sock, 4)), 1);
  if ($.gt(length, limit)) {
    throw $.ValueError("Invalid speech worker packet");
  }
  return _read(sock, length);
}
export function interpreter_flags() {
  let flags;
  flags = ($.t(sys.flags.isolated) ? ["-I"] : ["-E", "-s"]);
  if ($.t(sys.dont_write_bytecode)) {
    $m.append(flags, "-B");
  }
  return flags;
}
export function command(spec, fd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, fd] = $.bindKw(arguments, ["spec", "fd"]);
  return [sys.executable, ...$.spread(interpreter_flags()), "-m", $.moduleSpec("freefall.audio.speech_worker").name, spec, $.str(fd)];
}
SpeechWorker = $.cls(class SpeechWorker extends $.PyObject {
  __init__(spec, root) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, root] = $.bindKw(arguments, ["spec", "root"]);
    const self = this;
    let child, env, $t1, $t2, $t3, $t4;
    self.spec = spec;
    self.process = null;
    [self.sock, child] = $.unpack(socket.socketpair(), 2);
    env = (() => { const $r = $.dictOf(); for (const k of $.iter(KEEP_ENV)) { if (!$.in_(k, os.environ)) continue; $r.set(k, $.getitem(os.environ, k)); } return $r; })();
    $.setitem(env, "FREEFALL_MODELS_DIR", $.str(root.resolve()));
    self.sock.settimeout(TIMEOUT_S);
    try {
      $t1 = child;
      $.enter($t1);
      $t2 = true;
      try {
        self.process = subprocess.Popen(command(spec, child.fileno()), $.kw({ cwd: $.getitem(Path("/opt/freefall/freefall/audio/speech_worker.py").resolve().parents, 2), env, pass_fds: $.tup(child.fileno()), stdin: subprocess.DEVNULL, stdout: subprocess.DEVNULL, stderr: subprocess.DEVNULL }));
      } catch ($e3) {
        $t2 = false;
        if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
      } finally {
        if ($t2) $t1.__exit__(null, null, null);
      }
      if (!$.eq(_read(self.sock, 1), $.bytesLit("R"))) {
        throw $.ValueError("Invalid speech worker response");
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.BaseException)) {
        self.close();
        throw $e;
      } else {
        throw $e4;
      }
    }
  }
  close() {
    const self = this;
    let $t1;
    $.close(self.sock);
    if ((self.process != null)) {
      try {
        self.process.wait($.kw({ timeout: 0.4 }));
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, subprocess.TimeoutExpired)) {
          self.process.kill();
          self.process.wait();
        } else {
          throw $e1;
        }
      }
    }
  }
  transcribe(pcm, rate, language_hint) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate, language_hint] = $.bindKw(arguments, ["pcm", "rate", "language_hint"]);
    if (language_hint === undefined) language_hint = "";
    const self = this;
    _send(self.sock, $m.encode(json.dumps([rate, language_hint])));
    _send(self.sock, pcm);
    return $m.decode(_receive(self.sock, MAX_TEXT));
  }
});
SpeechWorker.__module__ = "freefall.audio.speech_worker";
export function serve(sock, model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sock, model] = $.bindKw(arguments, ["sock", "model"]);
  let rate, language, pcm, $t1;
  sock.sendall($.bytesLit("R"));
  while (true) {
    try {
      [rate, language] = $.unpack(json.loads(_receive(sock, MAX_REQUEST)), 2);
      pcm = _receive(sock, MAX_AUDIO);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.EOFError)) {
        return null;
      } else {
        throw $e1;
      }
    }
    _send(sock, $m.encode(model.transcribe(pcm, rate, language)));
  }
}
export const $set = (name, value) => {
  switch (name) {
    case "_read": _read = value; break;
    case "_send": _send = value; break;
    case "_receive": _receive = value; break;
    case "interpreter_flags": interpreter_flags = value; break;
    case "command": command = value; break;
    case "serve": serve = value; break;
    case "TIMEOUT_S": TIMEOUT_S = value; break;
    case "KEEP_ENV": KEEP_ENV = value; break;
    case "MAX_REQUEST": MAX_REQUEST = value; break;
    case "MAX_AUDIO": MAX_AUDIO = value; break;
    case "MAX_TEXT": MAX_TEXT = value; break;
    case "SpeechWorker": SpeechWorker = value; break;
    case "channel": channel = value; break;
    default: throw new $.AttributeError(name);
  }
};
