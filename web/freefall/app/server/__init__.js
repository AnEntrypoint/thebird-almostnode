import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as functools from "../../py/functools.js";
import * as hashlib from "../../py/hashlib.js";
import * as hmac from "../../py/hmac.js";
import * as ipaddress from "../../py/ipaddress.js";
import * as itertools from "../../py/itertools.js";
import * as json from "../../py/json.js";
import * as logging from "../../py/logging.js";
import * as os from "../../py/os.js";
import * as secrets from "../../py/secrets.js";
import * as struct from "../../py/struct.js";
import * as sys from "../../py/sys.js";
import * as tempfile from "../../py/tempfile.js";
import * as queue from "../tasks/queue.js";
import * as session_mod from "./session.js";
import { HTTPStatus } from "../../py/http.js";
import { Path } from "../../py/pathlib.js";
import { asyncio as asyncio$2, exceptions } from "../../py/websockets.js";
import { ConfigError, _is_loopback, host_kind } from "../config.js";
import { ensure_private_dir } from "../../override/private_dir.js";
import { redact, redact_value } from "../redact.js";
import { Session } from "./session.js";
export const __name__ = "freefall.server";
export let OWNER_TOKEN_ENV, OWNER_APP_ROLE, OWNER_BRAIN_ROLE, _TASK_ID_BLOCK, _TASK_ID_PREFIX_BITS, _PROCESS_TASK_BASE, _HUB_TASK_BLOCKS, Hub, _Control, _ProbeFilter, REMOTE_WS_ENV, ALLOW_REMOTE_FLAG, MCP_TOKEN_ENV, CLOSE_HANDSHAKE_S;
export function socket_path(port) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [port] = $.bindKw(arguments, ["port"]);
  let directory;
  directory = $.truediv(Path.home(), ".freefall");
  ensure_private_dir(directory, "~/.freefall");
  if ($.eq(sys.platform, "win32")) {
    return $.truediv(directory, ("control-" + $.fmt(port) + ".json"));
  }
  return $.truediv(directory, ("control-" + $.fmt(port) + ".sock"));
}
export function control_token_path(sock) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sock] = $.bindKw(arguments, ["sock"]);
  return Path(sock).with_suffix(".token");
}
export function read_control_token(sock) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sock] = $.bindKw(arguments, ["sock"]);
  let token, $t1;
  try {
    token = $m.strip(control_token_path(sock).read_text($.kw({ encoding: "utf-8" })));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError) || $.isinstance($e, $.UnicodeDecodeError)) {
      return null;
    } else {
      throw $e1;
    }
  }
  return (($.ge($.len(token), 32) && $m.isascii(token) && $m.isalnum(token)) ? token : null);
}
export function _write_private(path, text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path, text] = $.bindKw(arguments, ["path", "text"]);
  let fd, name, tmp, fh, $t1, $t2, $t3, $t4;
  [fd, name] = $.unpack(tempfile.mkstemp($.kw({ dir: $.str(path.parent), prefix: $.add(path.name, "."), suffix: ".tmp" })), 2);
  tmp = Path(name);
  try {
    $t1 = os.fdopen(fd, "w", $.kw({ encoding: "utf-8" }));
    fh = $.enter($t1);
    $t2 = true;
    try {
      fh.write(text);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    if (!$.eq(sys.platform, "win32")) {
      os.chmod(tmp, 384);
    }
    os.replace(tmp, path);
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, $.BaseException)) {
      tmp.unlink($.kw({ missing_ok: true }));
      throw $e;
    } else {
      throw $e4;
    }
  }
}
OWNER_TOKEN_ENV = "FREEFALL_OWNER_TOKEN";
OWNER_APP_ROLE = $.bytesLit("freefall owner app\n");
OWNER_BRAIN_ROLE = $.bytesLit("freefall owner brain\n");
export function take_owner_token() {
  let token;
  token = $m.pop(os.environ, OWNER_TOKEN_ENV, null);
  return (($.t(token) && $.ge($.len(token), 32)) ? token : null);
}
export function owner_proof(token, role, nonce) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [token, role, nonce] = $.bindKw(arguments, ["token", "role", "nonce"]);
  return hmac.new($m.encode(token), $.add(role, $m.encode(nonce)), hashlib.sha256).hexdigest();
}
export function _valid_nonce(nonce) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [nonce] = $.bindKw(arguments, ["nonce"]);
  let $t1;
  return ($.isinstance(nonce, $.str) && ($.le(32, ($t1 = $.len(nonce))) && $.le($t1, 128)) && $m.isascii(nonce) && $m.isalnum(nonce));
}
_TASK_ID_BLOCK = 100000;
_TASK_ID_PREFIX_BITS = 35;
_PROCESS_TASK_BASE = $.mul(secrets.randbelow($.lshift(1, _TASK_ID_PREFIX_BITS)), _TASK_ID_BLOCK);
_HUB_TASK_BLOCKS = itertools.count();
export function _task_id_start() {
  return $.add($.add(_PROCESS_TASK_BASE, $.mul($.next(_HUB_TASK_BLOCKS), _TASK_ID_BLOCK)), 1);
}
Hub = $.cls(class Hub extends $.PyObject {
  __init__(cfg, owner_token) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cfg, owner_token] = $.bindKw(arguments, ["cfg", "owner_token"]);
    if (owner_token === undefined) owner_token = null;
    const self = this;
    self.cfg = cfg;
    self.sessions = $.setOf_();
    self._owner_token = owner_token;
    self.task_ids = functools.partial($.next, itertools.count(_task_id_start()));
    self._nonces = $.setOf_();
    self._control_tasks = $.setOf_();
    self.control_token = secrets.token_hex(32);
  }
  get owner_only() {
    const self = this;
    return (self._owner_token != null);
  }
  owner_proof(data) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
    const self = this;
    let nonce, presented, token;
    nonce = $m.pop(data, "owner_nonce", null);
    presented = $m.pop(data, "owner_proof", null);
    $m.pop(data, "owner_token", null);
    token = self._owner_token;
    if (((token == null) || !$.t(_valid_nonce(nonce)) || !$.isinstance(presented, $.str) || $.in_(nonce, self._nonces))) {
      return null;
    }
    if (!$.t(hmac.compare_digest($m.encode(presented), $m.encode(owner_proof(token, OWNER_APP_ROLE, nonce))))) {
      return null;
    }
    self._nonces.add(nonce);
    return owner_proof(token, OWNER_BRAIN_ROLE, nonce);
  }
  is_owner(data) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
    const self = this;
    return (self.owner_proof(data) != null);
  }
  *websocket(ws) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ws] = $.bindKw(arguments, ["ws"]);
    const self = this;
    let s, raw, first, proof, msg, exc, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9;
    if (!$.eq($.attr(ws, "request").path, "/v1/session")) {
      yield* ws.close(1008, "expected /v1/session");
      return null;
    }
    s = Session(self.cfg, ws, $.kw({ task_ids: self.task_ids, defer_task_path: true }));
    try {
      try {
        try {
          $t1 = asyncio.timeout(10);
          yield* $t1.__aenter__();
          $t2 = true;
          try {
            raw = (yield* ws.recv());
          } catch ($e3) {
            $t2 = false;
            if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
          } finally {
            if ($t2) yield* $t1.__aexit__(null, null, null);
          }
          if (!$.isinstance(raw, $.str)) {
            throw $.thrown($.ValueError);
          }
          first = json.loads(raw);
          if (!$.isinstance($.getitem(first, "data"), $.dict)) {
            throw $.thrown($.ValueError);
          }
          if (!$.eq($.getitem(first, "type"), "session.create")) {
            throw $.thrown($.ValueError);
          }
          proof = self.owner_proof($.getitem(first, "data"));
          if (((proof == null) && $.t(self.owner_only))) {
            yield* ws.close(1008, "this brain serves only the app that started it");
            return null;
          }
          s.owner = (proof != null);
          s.owner_proof = proof;
          yield* s.create($.getitem(first, "data"));
        } catch ($e4) {
          const $e = $.exc($e4);
          if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.TypeError) || $.isinstance($e, $.KeyError) || $.isinstance($e, $.IndexError) || $.isinstance($e, $.RecursionError) || $.isinstance($e, $.TimeoutError)) {
            yield* ws.close(1008, "invalid session.create or missing consent");
            return null;
          } else {
            throw $e4;
          }
        }
        self.sessions.add(s);
        $t5 = $aio.aiter(ws);
        while (true) {
          $t6 = yield* $aio.anext($t5);
          if ($t6.done) break;
          msg = $t6.value;
          try {
            yield* s.receive(msg);
          } catch ($e7) {
            const $e = $.exc($e7);
            if ($.isinstance($e, session_mod.DryRunOnly)) {
              exc = $e;
              yield* s.emit("error", $.kw({ code: "dry_run_only", message: $.str(exc) }));
            } else if ($.isinstance($e, session_mod.MissingKey)) {
              exc = $e;
              yield* s.emit("error", $.kw({ code: "missing_key", message: $.str(exc) }));
            } else if ($.isinstance($e, ConfigError)) {
              exc = $e;
              yield* s.emit("error", $.kw({ code: "bad_config", message: redact($.str(exc)) }));
            } else if ($.isinstance($e, queue.AllChecked)) {
              exc = $e;
              yield* s.emit("error", $.kw({ code: "nothing_to_do", message: $.str(exc) }));
            } else if ($.isinstance($e, $.TimeoutError)) {
              exc = $e;
              yield* s.emit("error", $.kw({ code: "timeout", message: ($.t($t8 = redact($.str(exc))) ? $t8 : "Request timed out") }));
            } else if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.TypeError) || $.isinstance($e, $.KeyError) || $.isinstance($e, $.IndexError) || $.isinstance($e, $.AttributeError) || $.isinstance($e, $.RecursionError) || $.isinstance($e, $.OverflowError) || $.isinstance($e, $.SyntaxError) || $.isinstance($e, struct.error) || $.isinstance($e, $.OSError)) {
              yield* s.emit("error", $.kw({ code: "bad_event", message: "Invalid event or busy session" }));
            } else {
              throw $e7;
            }
          }
        }
      } catch ($e9) {
        const $e = $.exc($e9);
        if ($.isinstance($e, exceptions.ConnectionClosed)) {
        } else {
          throw $e9;
        }
      }
    } finally {
      self.sessions.discard(s);
      yield* $.close(s);
    }
  }
  *control(reader, writer) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reader, writer] = $.bindKw(arguments, ["reader", "writer"]);
    const self = this;
    let task, line, req, presented, result, exc, $t1, $t2, $t3, $t4;
    task = asyncio.current_task();
    self._control_tasks.add(task);
    try {
      try {
        $t1 = asyncio.timeout(5);
        yield* $t1.__aenter__();
        $t2 = true;
        try {
          line = (yield* reader.readline());
        } catch ($e3) {
          $t2 = false;
          if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
        } finally {
          if ($t2) yield* $t1.__aexit__(null, null, null);
        }
        req = json.loads(line);
        presented = ($.isinstance(req, $.dict) ? $m.pop(req, "token", null) : null);
        if ((!$.isinstance(presented, $.str) || !$.t(hmac.compare_digest($m.encode(presented), $m.encode(self.control_token))))) {
          throw $.ValueError("unauthorized");
        }
        if (!$.t(self.sessions)) {
          result = $.dictOf(["offline", true]);
        } else if ($.gt($.len(self.sessions), 1)) {
          throw $.ValueError("connect only one app for MCP control");
        } else {
          result = $.dictOf(["value", (yield* $.next($.iterator(self.sessions)).call($.kw({ ...$.obj(req) })))]);
        }
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.ValueError)) {
          exc = $e;
          result = $.dictOf(["error", $.str(exc)]);
        } else if ($.isinstance($e, $.Exception)) {
          result = $.dictOf(["error", "control request failed"]);
        } else {
          throw $e4;
        }
      }
      writer.write($.add($m.encode(json.dumps(redact_value(result))), $.bytesLit("\n")));
      yield* writer.drain();
    } finally {
      self._control_tasks.discard(task);
      $.close(writer);
    }
  }
  *stop_sessions(cap) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cap] = $.bindKw(arguments, ["cap"]);
    if (cap === undefined) cap = 2.0;
    const self = this;
    let sessions, s, stops, t;
    sessions = (() => { const $r = []; for (const s of $.iter($.list(self.sessions))) { if (!$.hasattr(s, "stop")) continue; $r.push(s); } return $r; })();
    for (s of $.iter(sessions)) {
      s.shutting_down = true;
    }
    stops = (() => { const $r = []; for (const s of $.iter(sessions)) { $r.push(asyncio.ensure_future(s.stop(false))); } return $r; })();
    if ($.t(stops)) {
      yield* asyncio.wait(stops, $.kw({ timeout: cap }));
      for (t of $.iter(stops)) {
        if (!$.t(t.done())) {
          t.cancel();
        } else if (!$.t(t.cancelled())) {
          t.exception();
        }
      }
    }
  }
  *cancel_control() {
    const self = this;
    let tasks, t;
    tasks = (() => { const $r = []; for (const t of $.iter(self._control_tasks)) { if (!((t !== asyncio.current_task()) && !$.t(t.done()))) continue; $r.push(t); } return $r; })();
    for (t of $.iter(tasks)) {
      t.cancel();
    }
    if ($.t(tasks)) {
      yield* asyncio.gather(...$.spread(tasks), $.kw({ return_exceptions: true }));
    }
  }
});
Hub.__module__ = "freefall.server";
_Control = $.cls(class _Control extends $.PyObject {
  __init__(...$args) {
    let [server, paths] = $.params($args, ["server"], true, [], false);
    const self = this;
    self.server = server;
    self.paths = paths;
  }
  *__aenter__() {
    const self = this;
    return self;
  }
  *__aexit__(...$args) {
    let [exc] = $.params($args, [], true, [], false);
    const self = this;
    let path;
    for (path of $.iter(self.paths)) {
      path.unlink($.kw({ missing_ok: true }));
    }
    $.close(self.server);
    yield* self.server.wait_closed();
    return false;
  }
});
_Control.__module__ = "freefall.server";
export function* _start_windows_control(hub, path) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hub, path] = $.bindKw(arguments, ["hub", "path"]);
  let server, $t1;
  server = (yield* asyncio.start_server($.attr(hub, "control"), "127.0.0.1", 0, $.kw({ limit: $.lshift(256, 10) })));
  path = Path(path);
  try {
    _write_private(path, json.dumps($.dictOf(["port", $.getitem($.getitem(server.sockets, 0).getsockname(), 1)], ["token", hub.control_token])));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.BaseException)) {
      $.close(server);
      yield* server.wait_closed();
      throw $e;
    } else {
      throw $e1;
    }
  }
  return _Control(server, path);
}
export function* _start_unix_control(hub, path) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hub, path] = $.bindKw(arguments, ["hub", "path"]);
  let token_path, server, $t1, $t2;
  path = Path(path);
  token_path = control_token_path(path);
  _write_private(token_path, $.add(hub.control_token, "\n"));
  try {
    server = (yield* asyncio.start_unix_server($.attr(hub, "control"), path));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.BaseException)) {
      token_path.unlink($.kw({ missing_ok: true }));
      throw $e;
    } else {
      throw $e1;
    }
  }
  try {
    os.chmod(path, 384);
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.BaseException)) {
      token_path.unlink($.kw({ missing_ok: true }));
      $.close(server);
      yield* server.wait_closed();
      throw $e;
    } else {
      throw $e2;
    }
  }
  return _Control(server, token_path);
}
_ProbeFilter = $.cls(class _ProbeFilter extends logging.Filter {
  filter(record) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [record] = $.bindKw(arguments, ["record"]);
    const self = this;
    let exc, probe;
    if ((!$.eq(record.getMessage(), "opening handshake failed") || !$.t(record.exc_info))) {
      return true;
    }
    exc = $.getitem(record.exc_info, 1);
    probe = ($.isinstance(exc, exceptions.InvalidUpgrade) || ($.isinstance(exc, exceptions.InvalidMessage) && $.isinstance(exc.__cause__, $.EOFError)));
    return !$.t(probe);
  }
});
_ProbeFilter.__module__ = "freefall.server";
export function ws_logger() {
  let log;
  log = logging.getLogger("freefall.server.ws");
  if (!$.any((function* ($first) { for (const f of $.iter($first)) { yield $.isinstance(f, _ProbeFilter); } })($.iter(log.filters)))) {
    log.addFilter(_ProbeFilter());
  }
  return log;
}
REMOTE_WS_ENV = "FREEFALL_ALLOW_REMOTE_WS";
ALLOW_REMOTE_FLAG = "--allow-remote";
export function bind_address(host, port) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host, port] = $.bindKw(arguments, ["host", "port"]);
  let shown, $t1;
  host = ($.t($t1 = host) ? $t1 : "0.0.0.0");
  shown = (($.in_(":", host) && !$m.startswith(host, "[")) ? ("[" + $.fmt(host) + "]") : host);
  return ((port != null) ? ($.fmt(shown) + ":" + $.fmt(port)) : shown);
}
export function check_serve_host(host, port, allow_remote) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host, port, allow_remote] = $.bindKw(arguments, ["host", "port", "allow_remote"]);
  if (port === undefined) port = null;
  if (allow_remote === undefined) allow_remote = false;
  let opt_in, where, exc, $t1;
  if ($.t(_is_loopback(host))) {
    return null;
  }
  if ($.t(allow_remote)) {
    opt_in = ALLOW_REMOTE_FLAG;
  } else if ($.eq(os.environ.get(REMOTE_WS_ENV), "1")) {
    opt_in = ($.fmt(REMOTE_WS_ENV) + "=1");
  } else {
    throw $.ValueError(("refusing to listen on " + $.fmt(bind_address(host, port)) + ": only a loopback address (127.0.0.1, ::1, localhost) is allowed by default. Use an SSH tunnel to reach it from another machine, or pass " + $.fmt(ALLOW_REMOTE_FLAG) + " (or set " + $.fmt(REMOTE_WS_ENV) + "=1 in the environment) and set " + $.fmt(MCP_TOKEN_ENV) + " on a network you trust: every client must then send it as Authorization: Bearer <token>"));
  }
  if ($.t(_all_interfaces(host))) {
    where = "every network interface of this machine";
  } else if ($.eq(host_kind(host), "lan")) {
    where = "an address on your local network";
  } else {
    where = "an address other machines can reach";
  }
  try {
    bearer_token();
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      exc = $e;
      throw $.thrown($.ValueError(("refusing to listen on " + $.fmt(bind_address(host, port)) + " with " + $.fmt(opt_in) + ": " + $.fmt(exc) + ". Every client must then send it as Authorization: Bearer <token>")), null);
    } else {
      throw $e1;
    }
  }
  return ($.fmt(opt_in) + ": the brain is listening on " + $.fmt(bind_address(host, port)) + ", " + $.fmt(where) + ". Only connections that send " + $.fmt(MCP_TOKEN_ENV) + " as Authorization: Bearer <token> are let in");
}
MCP_TOKEN_ENV = "FREEFALL_MCP_TOKEN";
const $default1_env = MCP_TOKEN_ENV;
export function bearer_token(env) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [env] = $.bindKw(arguments, ["env"]);
  if (env === undefined) env = $default1_env;
  let token;
  token = os.environ.get(env, "");
  if (($.lt($.len(token), 32) || !$m.isascii(token) || !$m.isprintable(token) || $.in_(" ", token))) {
    throw $.ValueError(("Set " + $.fmt(env) + " to a random token (32+ printable ASCII characters, no spaces)"));
  }
  return token;
}
export function require_bearer(token) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [token] = $.bindKw(arguments, ["token"]);
  let expected, check;
  expected = $m.encode($.add("Bearer ", token));
  check = function check(connection, request) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [connection, request] = $.bindKw(arguments, ["connection", "request"]);
    let values, response;
    values = $.attr(request, "headers").get_all("Authorization");
    if (($.eq($.len(values), 1) && $.t(hmac.compare_digest($m.encode($.getitem(values, 0)), expected)))) {
      return null;
    }
    response = connection.respond(HTTPStatus.UNAUTHORIZED, "Unauthorized\n");
    $.setitem($.attr(response, "headers"), "WWW-Authenticate", "Bearer");
    return response;
  };
  return check;
}
export function _all_interfaces(host) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host] = $.bindKw(arguments, ["host"]);
  let name, $t1, $t2;
  name = $m.strip(($.t($t1 = host) ? $t1 : ""), "[]");
  if (!$.t(name)) {
    return true;
  }
  try {
    return ipaddress.ip_address(name).is_unspecified;
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ValueError)) {
      return false;
    } else {
      throw $e2;
    }
  }
}
CLOSE_HANDSHAKE_S = 1.0;
export function* serve(host, port, cfg, on_listening, allow_remote) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [host, port, cfg, on_listening, allow_remote] = $.bindKw(arguments, ["host", "port", "cfg", "on_listening", "allow_remote"]);
  if (on_listening === undefined) on_listening = null;
  if (allow_remote === undefined) allow_remote = false;
  let auth, hub, path, ws_keepalive, control, $t1, $t2, $t3, $t4, $t5, $t6;
  check_serve_host(host, port, allow_remote);
  auth = ($.t(_is_loopback(host)) ? $.dictOf() : $.dictOf(["process_request", require_bearer(bearer_token())]));
  hub = Hub(cfg, $.kw({ owner_token: take_owner_token() }));
  path = socket_path(port);
  ws_keepalive = ($.t(_is_loopback(host)) ? $.dictOf(["ping_interval", null], ["ping_timeout", null]) : $.dictOf());
  $t1 = asyncio$2.serve($.attr(hub, "websocket"), host, port, $.kw({ max_size: $.lshift(8, 20), origins: [null], logger: ws_logger(), close_timeout: CLOSE_HANDSHAKE_S, ...$.obj(ws_keepalive), ...$.obj(auth) }));
  yield* $t1.__aenter__();
  $t2 = true;
  try {
    if ($.eq(sys.platform, "win32")) {
      control = (yield* _start_windows_control(hub, path));
    } else {
      control = (yield* _start_unix_control(hub, path));
    }
    $t4 = control;
    yield* $t4.__aenter__();
    $t5 = true;
    try {
      try {
        if ((on_listening != null)) {
          on_listening();
        }
        yield* asyncio.Future();
      } finally {
        yield* hub.stop_sessions();
        yield* hub.cancel_control();
      }
    } catch ($e6) {
      $t5 = false;
      if (!$.t((yield* $t4.__aexit__($.exc($e6).constructor, $.exc($e6), null)))) throw $e6;
    } finally {
      if ($t5) yield* $t4.__aexit__(null, null, null);
    }
  } catch ($e3) {
    $t2 = false;
    if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
  } finally {
    if ($t2) yield* $t1.__aexit__(null, null, null);
  }
}
export const $set = (name, value) => {
  switch (name) {
    case "socket_path": socket_path = value; break;
    case "control_token_path": control_token_path = value; break;
    case "read_control_token": read_control_token = value; break;
    case "_write_private": _write_private = value; break;
    case "take_owner_token": take_owner_token = value; break;
    case "owner_proof": owner_proof = value; break;
    case "_valid_nonce": _valid_nonce = value; break;
    case "_task_id_start": _task_id_start = value; break;
    case "_start_windows_control": _start_windows_control = value; break;
    case "_start_unix_control": _start_unix_control = value; break;
    case "ws_logger": ws_logger = value; break;
    case "bind_address": bind_address = value; break;
    case "check_serve_host": check_serve_host = value; break;
    case "bearer_token": bearer_token = value; break;
    case "require_bearer": require_bearer = value; break;
    case "_all_interfaces": _all_interfaces = value; break;
    case "serve": serve = value; break;
    case "OWNER_TOKEN_ENV": OWNER_TOKEN_ENV = value; break;
    case "OWNER_APP_ROLE": OWNER_APP_ROLE = value; break;
    case "OWNER_BRAIN_ROLE": OWNER_BRAIN_ROLE = value; break;
    case "_TASK_ID_BLOCK": _TASK_ID_BLOCK = value; break;
    case "_TASK_ID_PREFIX_BITS": _TASK_ID_PREFIX_BITS = value; break;
    case "_PROCESS_TASK_BASE": _PROCESS_TASK_BASE = value; break;
    case "_HUB_TASK_BLOCKS": _HUB_TASK_BLOCKS = value; break;
    case "Hub": Hub = value; break;
    case "_Control": _Control = value; break;
    case "_ProbeFilter": _ProbeFilter = value; break;
    case "REMOTE_WS_ENV": REMOTE_WS_ENV = value; break;
    case "ALLOW_REMOTE_FLAG": ALLOW_REMOTE_FLAG = value; break;
    case "MCP_TOKEN_ENV": MCP_TOKEN_ENV = value; break;
    case "CLOSE_HANDSHAKE_S": CLOSE_HANDSHAKE_S = value; break;
    default: throw new $.AttributeError(name);
  }
};
