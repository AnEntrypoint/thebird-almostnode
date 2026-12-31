import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as atexit from "../../py/atexit.js";
import * as hashlib from "../../py/hashlib.js";
import * as importlib from "../../py/importlib.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import * as re from "../../py/re.js";
import * as shutil from "../../py/shutil.js";
import * as stat from "../../py/stat.js";
import * as sys from "../../py/sys.js";
import * as tempfile from "../../py/tempfile.js";
import * as threading from "../../py/threading.js";
import * as time from "../../py/time.js";
import * as httpx from "../../py/httpx.js";
import * as onnx_asr from "../../py/platformonly.js";
import { Path } from "../../py/pathlib.js";
import { TYPE_CHECKING } from "../../py/typing.js";
import { SpeechWorker } from "./speech_worker.js";
export const __name__ = "freefall.audio.local_speech";
export let RATE, THREADS, CHUNK, UNSUPPORTED, NO_RUNTIME, LocalSpeechError, LocalModel, MODELS, DEFAULT, LOCAL_VENDOR, SHARING_RETRY_S, Model, _model, _lock, _isolate, WORKER_FAILED, LocalTranscription;
RATE = 16000;
THREADS = 4;
CHUNK = $.lshift(1, 20);
UNSUPPORTED = ("On-device speech needs Python 3.12 or 3.13; Freefall runs on " + $.fmt($.getitem(sys.version_info, 0)) + "." + $.fmt($.getitem(sys.version_info, 1)) + " here. Install Python 3.13, delete the .venv folder in the Freefall folder, then run: make app");
NO_RUNTIME = "On-device speech is not part of this brain (the local-stt extra). Freefall.dmg includes it; for a source install with Python 3.12 or 3.13, run in the Freefall folder: make app";
LocalSpeechError = $.cls(class LocalSpeechError extends $.RuntimeError {
  __init__(message, detail) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [message, detail] = $.bindKw(arguments, ["message", "detail"]);
    if (detail === undefined) detail = null;
    const self = this;
    let $t1;
    super.__init__(message);
    self.detail = ($.t($t1 = detail) ? $t1 : message);
  }
});
LocalSpeechError.__module__ = "freefall.audio.local_speech";
LocalModel = $.cls(class LocalModel extends $.PyObject {
});
$.dataclass(LocalModel, [["folder"], ["repo"], ["revision"], ["files"], ["kind"], ["variant"], ["languages", $.tup()], ["older", $.tup()]], {"frozen": true});
LocalModel.__module__ = "freefall.audio.local_speech";
MODELS = $.dictOf(["parakeet:v3", LocalModel("parakeet-tdt-0.6b-v3-int8", "istupakov/parakeet-tdt-0.6b-v3-onnx", "676e7dfc730a954fba4463b3c03611ab513fa273", $.dictOf(["config.json", $.tup("config.json", 131, "7bca5613d27a6afbd685bc7fed04a216e75370c5e62db1d14dbd97bbdc8b29cd")], ["vocab.txt", $.tup("vocab.txt", 93939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d")], ["decoder_joint-model.int8.onnx", $.tup("decoder_joint-model.int8.onnx", 18202004, "eea7483ee3d1a30375daedc8ed83e3960c91b098812127a0d99d1c8977667a70")], ["encoder-model.int8.onnx", $.tup("encoder-model.int8.onnx", 652183999, "6139d2fa7e1b086097b277c7149725edbab89cc7c7ae64b23c741be4055aff09")]), "nemo-conformer-tdt", "int8", $.kw({ older: $.tup("52f237ef8ceb35228717b31a9f689eec2b5d704b", "30888a17aa193ffcca9f8c9348bc03cee370bcc5") }))], ["canary:180m-flash", LocalModel("canary-180m-flash-mix", "istupakov/canary-180m-flash-onnx", "a5a8427ca53ed2a2f3e7ef61b7bb5fe9c77b50cb", $.dictOf(["config.json", $.tup("config.json", 193, "9aaa81c1b2c812b338e9ad4fbe008ce5e8f0dea54adcf7730b5409af0e494734")], ["vocab.txt", $.tup("vocab.txt", 53555, "2dae6fc7815f9640645e0c765522b278ee0cef49b482d91f6913e334628d3e77")], ["decoder-model.mix.onnx", $.tup("decoder-model.int8.onnx", 85230868, "ee46ef52e0c998483814808e6fac5e7bb004e1356aadd478b237fb15798fc5bd")], ["encoder-model.mix.onnx", $.tup("encoder-model.onnx", 497185209, "26bb3b5d51019dc52ab2896204e39544b1df38612c36a9f653db44380fa37bff")]), "nemo-conformer-aed", "mix", $.tup("en", "de", "es", "fr"))], ["whisper:small", LocalModel("whisper-small-quantized", "onnx-community/whisper-small", "36050c46d777d46dc4b5f43f6d90574fc38f8732", $.dictOf(["config.json", $.tup("config.json", 2227, "457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18")], ["vocab.json", $.tup("vocab.json", 1036584, "50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a")], ["added_tokens.json", $.tup("added_tokens.json", 34604, "9715fd2243b6f06a5858b5e32950d2853f73dd5bc201aafcf76f5082a2d8acd1")], ["encoder_model_quantized.onnx", $.tup("onnx/encoder_model_quantized.onnx", 92326160, "a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92")], ["decoder_model_merged_quantized.onnx", $.tup("onnx/decoder_model_merged_quantized.onnx", 156750845, "ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9")]), "whisper", "quantized")], ["whisper:turbo", LocalModel("whisper-large-v3-turbo-quantized", "onnx-community/whisper-large-v3-turbo", "360ebcde2559d60bb474678be3c1de9ef347d01a", $.dictOf(["config.json", $.tup("config.json", 1332, "35cd83669f75bc2867f3b3a4461850392d5e308cd6ea951c3700539883c28df1")], ["vocab.json", $.tup("vocab.json", 1036558, "e2aa043ef015641d363d8288e7c241c85e36a5c761fb303598e0710233344387")], ["added_tokens.json", $.tup("added_tokens.json", 34648, "3c51f66c4c21f9e126970078f11ae77a78c74aee8df606ee9daba86e467108e0")], ["encoder_model_quantized.onnx", $.tup("onnx/encoder_model_quantized.onnx", 644822195, "d2f853dc3254fdc0079f55dd4433ea716ac98ec5574d3b475f288f2a77cebba9")], ["decoder_model_merged_quantized.onnx", $.tup("onnx/decoder_model_merged_quantized.onnx", 439936716, "61481bd3be3a445d5a4b9070e8f8b2c6cc4fbbbbdc9f0e7ed048a132b8b84e0d")]), "whisper", "quantized")]);
DEFAULT = "parakeet:v3";
export function is_local(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  return $.in_(spec, MODELS);
}
LOCAL_VENDOR = "whisper-local";
export function voice_stays_local(config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [config] = $.bindKw(arguments, ["config"]);
  let split_spec, $t1;
  split_spec = $.module("freefall.config").split_spec;
  return ($.t($t1 = $.eq($.getitem(split_spec(config.stt), 0), LOCAL_VENDOR)) ? $t1 : is_local(config.stt));
}
export function models_root() {
  let root;
  root = os.environ.get("FREEFALL_MODELS_DIR");
  if ($.t(root)) {
    return Path(root).expanduser();
  }
  if ($.eq(sys.platform, "darwin")) {
    return $.truediv(Path.home(), "Library/Application Support/Freefall/models");
  }
  return $.truediv(Path.home(), ".freefall/models");
}
export function model_dir(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  return $.truediv(models_root(), $.getitem(MODELS, spec).folder);
}
export function other_copies() {
  return ($.eq(sys.platform, "darwin") ? [$.truediv(Path.home(), "Library/Application Support/com.pais.handy/models")] : []);
}
export function python_supported() {
  let $t1;
  return ($.le($.tup(3, 12), ($t1 = $.slice(sys.version_info, null, 2))) && $.lt($t1, $.tup(3, 14)));
}
export function runtime_available() {
  let $t1;
  try {
    return $.all((function* ($first) { for (const d of $.iter($first)) { yield importlib.metadata.distribution(d).read_text("INSTALLER"); } })($.iter($.tup("onnx-asr", "onnxruntime", "numpy"))));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, importlib.metadata.PackageNotFoundError)) {
      return false;
    } else {
      throw $e1;
    }
  }
}
export function problem(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let fix;
  fix = ("Download it in Settings > Voice, or run: freefall speech-model install " + $.fmt(spec));
  if (!$.t(python_supported())) {
    return UNSUPPORTED;
  }
  if (!$.t(runtime_available())) {
    return NO_RUNTIME;
  }
  if (!$.t(installed(spec))) {
    return ("The speech model " + $.fmt(spec) + " is not downloaded. " + $.fmt(fix));
  }
  return null;
}
export function downloaded(exclude) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exclude] = $.bindKw(arguments, ["exclude"]);
  if (exclude === undefined) exclude = "";
  let spec;
  for (spec of $.iter(MODELS)) {
    if ((!$.eq(spec, exclude) && (problem(spec) == null))) {
      return spec;
    }
  }
  return null;
}
export function installed(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let folder, name, _, size, info, $t1;
  folder = model_dir(spec);
  for ([name, [_, size, _]] of $.iter($.getitem(MODELS, spec).files.items())) {
    try {
      info = $.truediv(folder, name).stat();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError)) {
        return false;
      } else {
        throw $e1;
      }
    }
    if ((!$.t(stat.S_ISREG(info.st_mode)) || !$.eq(info.st_size, size))) {
      return false;
    }
  }
  return true;
}
export function _verified_file(path, size, sha) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path, size, sha] = $.bindKw(arguments, ["path", "size", "sha"]);
  let f, exc, $t1, $t2, $t3, $t4, $t5;
  try {
    if ((!$.t(path.is_file()) || !$.eq(path.stat().st_size, size))) {
      return false;
    }
    $t1 = path.open("rb");
    f = $.enter($t1);
    $t2 = true;
    try {
      return $.eq(hashlib.file_digest(f, "sha256").hexdigest(), sha);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, $.OSError)) {
      exc = $e;
      throw $.thrown(LocalSpeechError(("Cannot read the speech model: " + $.fmt(($.t($t5 = exc.strerror) ? $t5 : exc)))), exc);
    } else {
      throw $e4;
    }
  }
}
SHARING_RETRY_S = $.tup(0.001, 0.004, 0.016, 0.032, 0.064);
export function _replace_file(src, dst) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [src, dst] = $.bindKw(arguments, ["src", "dst"]);
  let delay, exc, $t1;
  for (delay of $.iter(SHARING_RETRY_S)) {
    try {
      os.replace(src, dst);
      return null;
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.PermissionError)) {
        exc = $e;
        if (!$.in_($.getattr(exc, "winerror", null), $.tup(5, 32))) {
          throw $e;
        }
        time.sleep(delay);
      } else {
        throw $e1;
      }
    }
  }
  os.replace(src, dst);
}
export function ca_problem() {
  let var$, exists, path;
  for ([var$, exists] of $.iter($.tup($.tup("SSL_CERT_FILE", os.path.isfile), $.tup("SSL_CERT_DIR", os.path.isdir)))) {
    path = os.environ.get(var$);
    if ($.t(path)) {
      if ($.t(exists(path))) {
        return null;
      }
      return ($.fmt(var$) + " names " + $.fmt(path) + ", which does not exist. Point " + $.fmt(var$) + " at your CA certificates or unset it, then try again.");
    }
  }
  return null;
}
export function _mb_hint(size) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [size] = $.bindKw(arguments, ["size"]);
  return ($.ge(size, 1000000) ? (" (" + $.fmt($.truediv(size, 1000000), ".1f") + " MB)") : "");
}
export function _check_install_space(folder, model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [folder, model] = $.bindKw(arguments, ["folder", "model"]);
  let free, needed, shortfall, $t1;
  try {
    free = shutil.disk_usage(folder).free;
    needed = $.sum((function* ($first) { for (const [name, [_, size, $dup4]] of $.iter($first)) { if (!!$.t($.truediv(folder, name).exists())) continue; yield size; } })($.iter(model.files.items())));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError)) {
      return null;
    } else {
      throw $e1;
    }
  }
  if ($.lt(free, needed)) {
    shortfall = $.sub(needed, free);
    throw LocalSpeechError(("Not enough disk space for the speech model. Missing files need " + $.fmt(needed) + " bytes" + $.fmt(_mb_hint(needed)) + ", " + $.fmt(free) + " bytes" + $.fmt(_mb_hint(free)) + " are free. Free at least " + $.fmt(shortfall) + " more bytes" + $.fmt(_mb_hint(shortfall)) + " and try again."));
  }
}
const $default1_progress = ((_) => null);
export function install(...$args) {
  let [spec, progress, copies, http] = $.params($args, ["spec", "progress"], false, ["copies", "http"], false);
  if (progress === undefined) progress = $default1_progress;
  if (copies === undefined) copies = null;
  if (http === undefined) http = null;
  let model, folder, exc, total, done, client, connect, name, remote, size, sha, target, save, read, sources, gone, revisions, ok, revision, resp, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10;
  model = $.getitem(MODELS, spec);
  folder = model_dir(spec);
  try {
    folder.mkdir($.kw({ parents: true, exist_ok: true }));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError)) {
      exc = $e;
      throw $.thrown(LocalSpeechError(("Cannot create the speech model folder: " + $.fmt(($.t($t2 = exc.strerror) ? $t2 : exc)))), exc);
    } else {
      throw $e1;
    }
  }
  _check_install_space(folder, model);
  total = $.sum((function* ($first) { for (const [_, size, $dup3] of $.iter($first)) { yield size; } })($.iter(model.files.values())));
  done = 0;
  client = http;
  connect = function connect() {
    let why, exc, $t1;
    if ((client == null)) {
      if ($.t((why = ca_problem()))) {
        throw LocalSpeechError(why);
      }
      try {
        client = httpx.Client($.kw({ follow_redirects: true, timeout: httpx.Timeout(30.0) }));
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.OSError)) {
          exc = $e;
          throw $.thrown(LocalSpeechError(("Cannot load the CA certificates for the download (" + $.fmt($.type(exc).__name__) + "). Check SSL_CERT_FILE and SSL_CERT_DIR, then try again.")), exc);
        } else if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.ImportError) || $.isinstance($e, httpx.InvalidURL)) {
          exc = $e;
          throw $.thrown(LocalSpeechError(("Cannot start the download (" + $.fmt($.type(exc).__name__) + "). Check your proxy settings, then try again.")), exc);
        } else {
          throw $e1;
        }
      }
    }
    return client;
  };
  if ((copies != null)) {
    copies = $.tuple(copies);
  }
  try {
    try {
      for ([name, [remote, size, sha]] of $.iter(model.files.items())) {
        target = $.truediv(folder, name);
        save = (($default2_target, $default3_size, $default4_sha, $default5_done) => function save(chunks, target, size, sha, done) {
          if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [chunks, target, size, sha, done] = $.bindKw(arguments, ["chunks", "target", "size", "sha", "done"]);
          if (target === undefined) target = $default2_target;
          if (size === undefined) size = $default3_size;
          if (sha === undefined) sha = $default4_sha;
          if (done === undefined) done = $default5_done;
          let digest, got, fd, temp_path, part, f, chunk, $t1, $t2, $t3;
          [digest, got] = $.unpack($.tup(hashlib.sha256(), 0), 2);
          [fd, temp_path] = $.unpack(tempfile.mkstemp($.kw({ prefix: ($.fmt(target.name) + "."), suffix: ".part", dir: folder })), 2);
          part = Path(temp_path);
          try {
            $t1 = os.fdopen(fd, "wb");
            f = $.enter($t1);
            $t2 = true;
            try {
              for (chunk of $.iter(chunks)) {
                got = $.iadd(got, $.len(chunk));
                if ($.gt(got, size)) {
                  return false;
                }
                f.write(chunk);
                digest.update(chunk);
                progress($.min(1.0, $.truediv($.add(done, got), total)));
              }
            } catch ($e3) {
              $t2 = false;
              if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
            } finally {
              if ($t2) $t1.__exit__(null, null, null);
            }
            if (!$.eq(digest.hexdigest(), sha)) {
              return false;
            }
            _replace_file(part, target);
            return true;
          } finally {
            part.unlink($.kw({ missing_ok: true }));
          }
        })(target, size, sha, done);
        read = function* read(path) {
          if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path] = $.bindKw(arguments, ["path"]);
          let f, chunk, $t1, $t2, $t3;
          $t1 = path.open("rb");
          f = $.enter($t1);
          $t2 = true;
          try {
            while ($.t((chunk = f.read(CHUNK)))) {
              yield chunk;
            }
          } catch ($e3) {
            $t2 = false;
            if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
          } finally {
            if ($t2) $t1.__exit__(null, null, null);
          }
        };
        if ($.t(_verified_file(target, size, sha))) {
          done = $.iadd(done, size);
          progress($.truediv(done, total));
          continue;
        }
        sources = (function* ($first) { for (const d of $.iter($first)) { yield $.truediv($.truediv(d, model.folder), remote); } })($.iter(((copies == null) ? other_copies() : copies)));
        gone = 0;
        revisions = $.tup(model.revision, ...$.spread(model.older));
        try {
          ok = $.any((function* ($first) { for (const p of $.iter($first)) { yield ($.t($t4 = p.is_file()) ? ($.t($t3 = $.eq(p.stat().st_size, size)) ? save(read(p)) : $t3) : $t4); } })($.iter(sources)));
          for (revision of $.iter(($.t(ok) ? $.tup() : revisions))) {
            $t5 = connect().stream("GET", ("https://huggingface.co/" + $.fmt(model.repo) + "/resolve/" + $.fmt(revision) + "/" + $.fmt(remote)));
            resp = $.enter($t5);
            $t6 = true;
            try {
              if ($.eq(resp.status_code, 404)) {
                gone += 1;
                continue;
              }
              resp.raise_for_status();
              if ($.t((ok = save(resp.iter_bytes(CHUNK))))) {
                break;
              }
            } catch ($e7) {
              $t6 = false;
              if (!$.t($t5.__exit__($.exc($e7).constructor, $.exc($e7), null))) throw $e7;
            } finally {
              if ($t6) $t5.__exit__(null, null, null);
            }
          }
        } catch ($e8) {
          const $e = $.exc($e8);
          if ($.isinstance($e, httpx.HTTPError)) {
            exc = $e;
            throw $.thrown(LocalSpeechError(("Download failed (" + $.fmt($.type(exc).__name__) + "). Check your connection and try again.")), exc);
          } else {
            throw $e8;
          }
        }
        if ((!$.t(ok) && $.eq(gone, $.len(revisions)))) {
          throw LocalSpeechError(("The file " + $.fmt(name) + " of " + $.fmt(spec) + " is no longer where this version of Freefall downloads it from (the model's publisher moved it). Update Freefall, or pick another speech model."));
        }
        if (!$.t(ok)) {
          throw LocalSpeechError(("The downloaded file " + $.fmt(name) + " is not the expected one. Try again."));
        }
        done = $.iadd(done, size);
      }
    } catch ($e9) {
      const $e = $.exc($e9);
      if ($.isinstance($e, $.OSError)) {
        exc = $e;
        throw $.thrown(LocalSpeechError(("Cannot save the speech model: " + $.fmt(($.t($t10 = exc.strerror) ? $t10 : exc)))), exc);
      } else {
        throw $e9;
      }
    }
  } finally {
    if (((http == null) && (client != null))) {
      $.close(client);
    }
  }
  return folder;
}
export function remove(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let folder, exc, $t1, $t2;
  folder = model_dir(spec);
  try {
    shutil.rmtree(folder);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError)) {
      exc = $e;
      if (($.isinstance(exc, $.FileNotFoundError) && !$.t(folder.exists()))) {
        return null;
      }
      throw $.thrown(LocalSpeechError(("Cannot remove the speech model: " + $.fmt(($.t($t2 = exc.strerror) ? $t2 : exc)))), exc);
    } else {
      throw $e1;
    }
  }
}
export function language(supported) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [supported] = $.bindKw(arguments, ["supported"]);
  let wanted, tag, locale_tag, code, NSLocale, $t1, $t2, $t3;
  wanted = [os.environ.get("FREEFALL_SPEECH_LANGUAGE", "")];
  if ($.eq(sys.platform, "darwin")) {
    try {
      NSLocale = $.getattr($.installed("Foundation"), "NSLocale");
      wanted = $.iadd(wanted, $.list(NSLocale.preferredLanguages()));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.ImportError)) {
      } else {
        throw $e1;
      }
    }
  }
  $m.append(wanted, ($.t($t3 = os.environ.get("LC_ALL")) ? $t3 : ($.t($t2 = os.environ.get("LC_MESSAGES")) ? $t2 : os.environ.get("LANG", ""))));
  for (tag of $.iter(wanted)) {
    locale_tag = $.getitem($m.partition($.getitem($m.partition(tag, "."), 0), "@"), 0);
    code = $m.lower($.getitem($m.split($m.replace(locale_tag, "_", "-"), "-"), 0));
    if ($.in_(code, supported)) {
      return code;
    }
  }
  return $.getitem(supported, 0);
}
Model = $.cls(class Model extends $.PyObject {
  __init__(spec) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
    const self = this;
    let m, opts, tokens, np, $t1;
    np = $.installed("numpy");
    m = $.getitem(MODELS, spec);
    opts = onnx_asr.SessionOptions();
    opts.intra_op_num_threads = $.min(THREADS, ($.t($t1 = os.cpu_count()) ? $t1 : 1));
    opts.log_severity_level = 3;
    [self.np, self.spec] = $.unpack($.tup(np, spec), 2);
    self.options = ($.t(m.languages) ? $.dictOf(["language", language(m.languages)]) : $.dictOf());
    self.hint_languages = $.setOf_(m.languages);
    if ($.eq(m.kind, "whisper")) {
      tokens = json.loads($.truediv(model_dir(spec), "added_tokens.json").read_text($.kw({ encoding: "utf-8" })));
      self.hint_languages = (() => { const $r = $.setOf(); for (const t of $.iter(tokens)) { if (!$.t(re.fullmatch("<\\|[a-z]{2,3}\\|>", t))) continue; $r.add($.slice(t, 2, -2)); } return $r; })();
    }
    self.asr = onnx_asr.load_model(m.kind, $.str(model_dir(spec)), $.kw({ quantization: m.variant, sess_options: opts, providers: ["CPUExecutionProvider"] }));
  }
  transcribe(pcm, rate, language_hint) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate, language_hint] = $.bindKw(arguments, ["pcm", "rate", "language_hint"]);
    if (language_hint === undefined) language_hint = "";
    const self = this;
    let np, wave, at, options;
    np = self.np;
    wave = $.truediv(np.frombuffer($.slice(pcm, null, $.mul($.floordiv($.len(pcm), 2), 2)), np.int16).astype(np.float32), 32768);
    if ((!$.eq(rate, RATE) && $.t($.len(wave)))) {
      at = $.truediv($.mul(np.arange($.int($.truediv($.mul($.len(wave), RATE), rate))), rate), RATE);
      wave = np.interp(at, np.arange($.len(wave)), wave).astype(np.float32);
    }
    if ($.lt($.len(wave), $.floordiv(RATE, 10))) {
      return "";
    }
    options = ($.in_(language_hint, self.hint_languages) ? $.dictOf(["language", language_hint]) : self.options);
    return $m.strip($.str(self.asr.recognize(wave, $.kw({ sample_rate: RATE, ...$.obj(options) }))));
  }
});
Model.__module__ = "freefall.audio.local_speech";
_model = null;
_lock = threading.Lock();
_isolate = false;
WORKER_FAILED = "On-device speech stopped. Please repeat.";
export function language_fallback(spec, hint) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, hint] = $.bindKw(arguments, ["spec", "hint"]);
  let model, loaded, normalize_language;
  normalize_language = $.module("freefall.audio.languages").normalize_language;
  model = MODELS.get(spec);
  if (((model == null) || !$.t(model.languages))) {
    return null;
  }
  if ($.in_(normalize_language(hint), model.languages)) {
    return null;
  }
  loaded = _model;
  if (((loaded != null) && $.eq(loaded.spec, spec))) {
    return ($.isinstance(loaded, Model) ? $.getitem(loaded.options, "language") : "");
  }
  return language(model.languages);
}
export function wants_worker() {
  return ($.eq(sys.platform, "darwin") && !$.t($.getattr(sys, "frozen", false)));
}
export function _unload() {
  let old;
  [old, _model] = $.unpack($.tup(_model, null), 2);
  if ($.isinstance(old, SpeechWorker)) {
    $.close(old);
  }
}
export function _load(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let exc, $t1;
  if ($.t(_isolate)) {
    try {
      return SpeechWorker(spec, models_root());
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError) || $.isinstance($e, $.EOFError) || $.isinstance($e, $.ValueError)) {
        exc = $e;
        $.print(("note: speech helper did not start (" + $.fmt($.type(exc).__name__) + "), loading " + $.fmt(spec) + " here"), $.kw({ file: sys.stderr }));
      } else {
        throw $e1;
      }
    }
  }
  return Model(spec);
}
const $default6_rate = RATE;
export function _run(spec, pcm, rate, language_hint) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, pcm, rate, language_hint] = $.bindKw(arguments, ["spec", "pcm", "rate", "language_hint"]);
  if (rate === undefined) rate = $default6_rate;
  if (language_hint === undefined) language_hint = "";
  let why, $t1, $t2, $t3, $t4;
  $t1 = _lock;
  $.enter($t1);
  $t2 = true;
  try {
    if (((_model == null) || !$.eq(_model.spec, spec))) {
      if ($.t((why = problem(spec)))) {
        throw LocalSpeechError(why);
      }
      _unload();
      _model = _load(spec);
    }
    if ((pcm == null)) {
      return "";
    }
    if ($.isinstance(_model, SpeechWorker)) {
      try {
        return _model.transcribe(pcm, rate, language_hint);
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.OSError) || $.isinstance($e, $.EOFError) || $.isinstance($e, $.ValueError)) {
          _unload();
          throw $.thrown(LocalSpeechError(WORKER_FAILED), null);
        } else {
          throw $e4;
        }
      }
    }
    return _model.transcribe(pcm, rate, language_hint);
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function preload(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  if ((problem(spec) == null)) {
    if ((!$.t(_isolate) && $.t(wants_worker()))) {
      _isolate = true;
      atexit.register(_unload);
    }
    threading.Thread($.kw({ target: _run, args: $.tup(spec, null), name: "speech-model", daemon: true })).start();
  }
}
LocalTranscription = $.cls(class LocalTranscription extends $.PyObject {
  __init__(spec, language_hint) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, language_hint] = $.bindKw(arguments, ["spec", "language_hint"]);
    if (language_hint === undefined) language_hint = "";
    const self = this;
    self.name = spec;
    self.language_hint = language_hint;
    self.last_ms = 0.0;
  }
  *warm() {
    const self = this;
    yield* asyncio.to_thread(_run, self.name, null);
  }
  *transcribe(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let t0, text;
    t0 = time.perf_counter();
    text = (yield* asyncio.to_thread(_run, self.name, pcm, rate, self.language_hint));
    self.last_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    return text;
  }
});
LocalTranscription.__module__ = "freefall.audio.local_speech";
export const $set = (name, value) => {
  switch (name) {
    case "is_local": is_local = value; break;
    case "voice_stays_local": voice_stays_local = value; break;
    case "models_root": models_root = value; break;
    case "model_dir": model_dir = value; break;
    case "other_copies": other_copies = value; break;
    case "python_supported": python_supported = value; break;
    case "runtime_available": runtime_available = value; break;
    case "problem": problem = value; break;
    case "downloaded": downloaded = value; break;
    case "installed": installed = value; break;
    case "_verified_file": _verified_file = value; break;
    case "_replace_file": _replace_file = value; break;
    case "ca_problem": ca_problem = value; break;
    case "_mb_hint": _mb_hint = value; break;
    case "_check_install_space": _check_install_space = value; break;
    case "install": install = value; break;
    case "remove": remove = value; break;
    case "language": language = value; break;
    case "language_fallback": language_fallback = value; break;
    case "wants_worker": wants_worker = value; break;
    case "_unload": _unload = value; break;
    case "_load": _load = value; break;
    case "_run": _run = value; break;
    case "preload": preload = value; break;
    case "RATE": RATE = value; break;
    case "THREADS": THREADS = value; break;
    case "CHUNK": CHUNK = value; break;
    case "UNSUPPORTED": UNSUPPORTED = value; break;
    case "NO_RUNTIME": NO_RUNTIME = value; break;
    case "LocalSpeechError": LocalSpeechError = value; break;
    case "LocalModel": LocalModel = value; break;
    case "MODELS": MODELS = value; break;
    case "DEFAULT": DEFAULT = value; break;
    case "LOCAL_VENDOR": LOCAL_VENDOR = value; break;
    case "SHARING_RETRY_S": SHARING_RETRY_S = value; break;
    case "Model": Model = value; break;
    case "_model": _model = value; break;
    case "_lock": _lock = value; break;
    case "_isolate": _isolate = value; break;
    case "WORKER_FAILED": WORKER_FAILED = value; break;
    case "LocalTranscription": LocalTranscription = value; break;
    default: throw new $.AttributeError(name);
  }
};
