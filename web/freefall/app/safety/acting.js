import * as $ from "../../py/rt.js";
import * as os from "../../py/os.js";
import * as time from "../../py/time.js";
import * as fcntl$import from "../../py/fcntl.js";
import { contextmanager } from "../../py/contextlib.js";
import { Path } from "../../py/pathlib.js";
export const __name__ = "freefall.safety.acting";
export let fcntl, msvcrt, FILE_NAME, MESSAGE, WINDOWS_RETRY_S, WINDOWS_RETRY_STEP_S, AgentActing, LockUnavailable, acting, $t1, $t2;
try {
  fcntl = fcntl$import;
} catch ($e1) {
  const $e = $.exc($e1);
  if ($.isinstance($e, $.ImportError)) {
    fcntl = null;
  } else {
    throw $e1;
  }
}
try {
  throw new $.ModuleNotFoundError("No module named 'msvcrt'");
} catch ($e2) {
  const $e = $.exc($e2);
  if ($.isinstance($e, $.ImportError)) {
    msvcrt = null;
  } else {
    throw $e2;
  }
}
FILE_NAME = "acting.lock";
MESSAGE = "Another Freefall agent is acting on this computer. Stop it first (Esc twice, or Stop in the app), then try again.";
WINDOWS_RETRY_S = 0.2;
WINDOWS_RETRY_STEP_S = 0.01;
const $default1_message = MESSAGE;
AgentActing = $.cls(class AgentActing extends $.ValueError {
  __init__(message) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [message] = $.bindKw(arguments, ["message"]);
    if (message === undefined) message = $default1_message;
    const self = this;
    super.__init__(message);
  }
});
AgentActing.__module__ = "freefall.safety.acting";
LockUnavailable = $.cls(class LockUnavailable extends AgentActing {
  __init__(exc) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
    const self = this;
    let why, $t1;
    why = ($.t($t1 = exc.strerror) ? $t1 : $.type(exc).__name__);
    super.__init__(("Freefall cannot create its acting lock (" + $.fmt(why) + "), so it will not act. Check that your home folder is writable, then try again."));
  }
});
LockUnavailable.__module__ = "freefall.safety.acting";
export function lock_path() {
  return $.truediv($.truediv(Path.home(), ".freefall"), FILE_NAME);
}
export function _try_lock(fd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [fd] = $.bindKw(arguments, ["fd"]);
  let deadline, $t1, $t2;
  if ((fcntl != null)) {
    try {
      fcntl.flock(fd, $.or_(fcntl.LOCK_EX, fcntl.LOCK_NB));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.BlockingIOError)) {
        return false;
      } else {
        throw $e1;
      }
    }
    return true;
  }
  if ((msvcrt != null)) {
    deadline = $.add(time.monotonic(), WINDOWS_RETRY_S);
    while (true) {
      os.lseek(fd, 0, os.SEEK_SET);
      try {
        msvcrt.locking(fd, msvcrt.LK_NBLCK, 1);
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, $.OSError)) {
          if ($.ge(time.monotonic(), deadline)) {
            return false;
          }
          time.sleep(WINDOWS_RETRY_STEP_S);
          continue;
        } else {
          throw $e2;
        }
      }
      return true;
    }
  }
  return true;
}
acting = contextmanager(function* acting() {
  let path, fd, exc, $t1;
  path = lock_path();
  try {
    path.parent.mkdir($.kw({ mode: 448, parents: true, exist_ok: true }));
    fd = os.open(path, $.or_(os.O_CREAT, os.O_RDWR), 384);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.OSError)) {
      exc = $e;
      throw $.thrown(LockUnavailable(exc), null);
    } else {
      throw $e1;
    }
  }
  try {
    if (!$.t(_try_lock(fd))) {
      throw AgentActing();
    }
    try {
      yield null;
    } finally {
      if (((fcntl == null) && (msvcrt != null))) {
        os.lseek(fd, 0, os.SEEK_SET);
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1);
      }
    }
  } finally {
    os.close(fd);
  }
});
export function held() {
  let $t1, $t2, $t3, $t4;
  try {
    $t1 = acting();
    $.enter($t1);
    $t2 = true;
    try {
      return false;
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, AgentActing)) {
      return true;
    } else {
      throw $e4;
    }
  }
}
export const $set = (name, value) => {
  switch (name) {
    case "lock_path": lock_path = value; break;
    case "_try_lock": _try_lock = value; break;
    case "held": held = value; break;
    case "fcntl": fcntl = value; break;
    case "msvcrt": msvcrt = value; break;
    case "FILE_NAME": FILE_NAME = value; break;
    case "MESSAGE": MESSAGE = value; break;
    case "WINDOWS_RETRY_S": WINDOWS_RETRY_S = value; break;
    case "WINDOWS_RETRY_STEP_S": WINDOWS_RETRY_STEP_S = value; break;
    case "AgentActing": AgentActing = value; break;
    case "LockUnavailable": LockUnavailable = value; break;
    case "acting": acting = value; break;
    default: throw new $.AttributeError(name);
  }
};
