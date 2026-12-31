import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as functools from "../../py/functools.js";
import * as re from "../../py/re.js";
import * as subprocess from "../../py/subprocess.js";
import * as sys from "../../py/sys.js";
import * as time from "../../py/time.js";
import * as ctypes from "../../py/ctypes.js";
import { SimpleNamespace } from "../../py/types.js";
import { Protocol } from "../../py/typing.js";
import { wintypes } from "../../py/ctypes.js";
export const __name__ = "freefall.act.focus";
export let LSAPPINFO, OPEN, ACTIVATE_IGNORING_OTHER_APPS, REFOCUS_TIMEOUT_S, REFOCUS_POLL_S, _PID, _BUNDLE, _NAME, FrontApp, TRANSIENT_KINDS, WINDOWS_TRANSIENT_EXES, MAC_TRANSIENT_BUNDLES, FREEFALL_BUNDLE, MacFrontApp, _win32, GW_OWNER, SW_RESTORE, PROCESS_QUERY_LIMITED_INFORMATION, GWL_STYLE, GWL_EXSTYLE, WS_POPUP, WS_CAPTION, WS_EX_TOOLWINDOW, GUI_INMENUMODE, GUI_POPUPMENUMODE, MENU_CLASS, GA_ROOT, SHELL_CLASSES, DIALOG_CLASS, WINDOWS_FRAME_HOSTS, CORE_WINDOW_CLASS, WindowsFrontApp, WINDOW_READERS;
LSAPPINFO = "/usr/bin/lsappinfo";
OPEN = "/usr/bin/open";
ACTIVATE_IGNORING_OTHER_APPS = $.lshift(1, 1);
REFOCUS_TIMEOUT_S = 1.0;
REFOCUS_POLL_S = 0.05;
_PID = re.compile("\"pid\"\\s*=\\s*(\\d+)");
_BUNDLE = re.compile("\"CFBundleIdentifier\"\\s*=\\s*\"([A-Za-z0-9][A-Za-z0-9.\\-]*)\"");
_NAME = re.compile("\"LSDisplayName\"\\s*=\\s*\"(.*)\"\\s*$", re.M);
FrontApp = $.cls(class FrontApp extends $.PyObject {
  front_pid() {
    const self = this;
  }
  activate(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
  }
  open_app(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
  }
  bundle_id(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
  }
  app_name(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
  }
});
FrontApp.__module__ = "freefall.act.focus";
TRANSIENT_KINDS = $.tup("search", "menu", "popup");
WINDOWS_TRANSIENT_EXES = $.dictOf(["searchhost.exe", "search"], ["searchapp.exe", "search"], ["searchui.exe", "search"], ["startmenuexperiencehost.exe", "search"], ["shellexperiencehost.exe", "popup"]);
MAC_TRANSIENT_BUNDLES = $.dictOf(["com.apple.spotlight", "search"], ["com.apple.controlcenter", "menu"], ["com.apple.notificationcenterui", "popup"]);
FREEFALL_BUNDLE = "ai.freefall.app";
MacFrontApp = $.cls(class MacFrontApp extends $.PyObject {
  _run(...$args) {
    let [args] = $.params($args, [], true, [], false);
    const self = this;
    return $m.strip(subprocess.run([LSAPPINFO, ...$.spread(args)], $.kw({ capture_output: true, text: true, timeout: 2, check: false })).stdout);
  }
  front_pid() {
    const self = this;
    let asn, m, $t1;
    try {
      asn = self._run("front");
      if (!$.t(asn)) {
        return null;
      }
      m = _PID.search(self._run("info", "-only", "pid", asn));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return ($.t(m) ? $.int(m.group(1)) : null);
  }
  activate(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let app, NSRunningApplication, $t1, $t2;
    try {
      NSRunningApplication = $.getattr($.installed("AppKit"), "NSRunningApplication");
      app = NSRunningApplication.runningApplicationWithProcessIdentifier_(pid);
      return $.bool(($.t($t1 = (app != null)) ? app.activateWithOptions_(ACTIVATE_IGNORING_OTHER_APPS) : $t1));
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e2;
      }
    }
  }
  bundle_id(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let m, $t1;
    try {
      m = _BUNDLE.search(self._run("info", "-only", "bundleid", ("#" + $.fmt(pid))));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return ($.t(m) ? m.group(1) : null);
  }
  app_name(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let m, name, $t1, $t2;
    try {
      m = _NAME.search(self._run("info", "-only", "name", ("#" + $.fmt(pid))));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    if (!$.t(m)) {
      return null;
    }
    name = $m.strip($.slice($m.join("", (function* ($first) { for (const ch of $.iter($first)) { if (!$m.isprintable(ch)) continue; yield ch; } })($.iter(m.group(1)))), null, 60));
    return ($.t($t2 = name) ? $t2 : null);
  }
  transient_front() {
    const self = this;
    let pid, bundle;
    pid = self.front_pid();
    bundle = ((pid != null) ? self.bundle_id(pid) : null);
    return ($.t(bundle) ? MAC_TRANSIENT_BUNDLES.get($m.lower(bundle)) : null);
  }
  _windows(win) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win] = $.bindKw(arguments, ["win"]);
    if (win === undefined) win = 0;
    const self = this;
    let option, Q, $t1, $t2, $t3;
    try {
      Q = $.installed("Quartz");
      if ($.t(win)) {
        return $.list(($.t($t1 = Q.CGWindowListCopyWindowInfo(Q.kCGWindowListOptionIncludingWindow, win)) ? $t1 : []));
      }
      option = $.or_(Q.kCGWindowListOptionOnScreenOnly, Q.kCGWindowListExcludeDesktopElements);
      return $.list(($.t($t2 = Q.CGWindowListCopyWindowInfo(option, 0)) ? $t2 : []));
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.Exception)) {
        return [];
      } else {
        throw $e3;
      }
    }
  }
  static _row(w) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [w] = $.bindKw(arguments, ["w"]);
    let $t1, $t2;
    try {
      return $.tup($.int($.getitem(w, "kCGWindowNumber")), $.int($.getitem(w, "kCGWindowOwnerPID")), $.int(w.get("kCGWindowLayer", 0)), $.float(w.get("kCGWindowAlpha", 1.0)), $.dict(($.t($t1 = w.get("kCGWindowBounds")) ? $t1 : $.dictOf())));
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e2;
      }
    }
  }
  static _display_rects() {
    let err, ids, _, out, d, r, Q, $t1, $t2;
    try {
      Q = $.installed("Quartz");
      [err, ids, _] = $.unpack(Q.CGGetActiveDisplayList(16, null, null), 3);
      if ($.t(err)) {
        return $.setOf_();
      }
      out = $.setOf_();
      for (d of $.iter(($.t($t1 = ids) ? $t1 : []))) {
        r = Q.CGDisplayBounds(d);
        out.add($.tup($.float(r.origin.x), $.float(r.origin.y), $.float(r.size.width), $.float(r.size.height)));
      }
      return out;
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return $.setOf_();
      } else {
        throw $e2;
      }
    }
  }
  window_at(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    let displays, w, row, num, pid, layer, alpha, b, bx, by, bw, bh, bundle, $t1;
    displays = null;
    for (w of $.iter(self._windows())) {
      row = self._row(w);
      if ((row == null)) {
        continue;
      }
      [num, pid, layer, alpha, b] = $.unpack(row, 5);
      if ($.le(alpha, 0)) {
        continue;
      }
      [bx, by] = $.unpack($.tup($.float(b.get("X", 0)), $.float(b.get("Y", 0))), 2);
      [bw, bh] = $.unpack($.tup($.float(b.get("Width", 0)), $.float(b.get("Height", 0))), 2);
      if (!(($.le(bx, x) && $.lt(x, $.add(bx, bw))) && ($.le(by, y) && $.lt(y, $.add(by, bh))))) {
        continue;
      }
      if (!$.eq(layer, 0)) {
        if ($.eq($m.lower(($.t($t1 = self.bundle_id(pid)) ? $t1 : "")), FREEFALL_BUNDLE)) {
          displays = ((displays == null) ? self._display_rects() : displays);
          if ($.in_($.tup(bx, by, bw, bh), displays)) {
            continue;
          }
        }
        return null;
      }
      bundle = self.bundle_id(pid);
      if (((bundle != null) && $.in_($m.lower(bundle), MAC_TRANSIENT_BUNDLES))) {
        return null;
      }
      return $.tup(num, pid);
    }
    return null;
  }
  front_window() {
    const self = this;
    let pid, w, row;
    pid = self.front_pid();
    if ((pid == null)) {
      return null;
    }
    for (w of $.iter(self._windows())) {
      row = self._row(w);
      if (((row != null) && $.eq($.getitem(row, 1), pid) && $.eq($.getitem(row, 2), 0) && $.gt($.getitem(row, 3), 0))) {
        return $.tup($.getitem(row, 0), pid);
      }
    }
    return null;
  }
  window_alive(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let rows, row;
    rows = ($.t(win) ? self._windows(win) : []);
    return $.any((function* ($first) { for (const w of $.iter($first)) { yield (((row = self._row(w)) != null) && $.eq($.getitem(row, 0), win) && $.eq($.getitem(row, 1), pid)); } })($.iter(rows)));
  }
  activate_window(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let $t1;
    return ($.t($t1 = self.window_alive(win, pid)) ? self.activate(pid) : $t1);
  }
  window_title(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let w, row, $t1, $t2;
    for (w of $.iter(($.t(win) ? self._windows(win) : []))) {
      row = self._row(w);
      if (((row != null) && $.eq($.getitem(row, 0), win) && $.eq($.getitem(row, 1), pid))) {
        try {
          return $.str(($.t($t1 = w.get("kCGWindowName")) ? $t1 : ""));
        } catch ($e2) {
          const $e = $.exc($e2);
          if ($.isinstance($e, $.Exception)) {
            return "";
          } else {
            throw $e2;
          }
        }
      }
    }
    return null;
  }
  open_app(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let bundle, done, $t1;
    bundle = self.bundle_id(pid);
    if ((bundle == null)) {
      return false;
    }
    try {
      done = subprocess.run([OPEN, "-b", bundle], $.kw({ capture_output: true, text: true, timeout: 5, check: false }));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
    return $.eq(done.returncode, 0);
  }
});
$.staticmethod(MacFrontApp, "_row");
$.staticmethod(MacFrontApp, "_display_rects");
MacFrontApp.__module__ = "freefall.act.focus";
_win32 = functools.cache(function _win32() {
  let user32, kernel32, enum_proc, GUITHREADINFO;
  user32 = ctypes.WinDLL("user32", $.kw({ use_last_error: true }));
  kernel32 = ctypes.WinDLL("kernel32", $.kw({ use_last_error: true }));
  enum_proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM);
  user32.GetForegroundWindow.restype = wintypes.HWND;
  user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)];
  user32.GetWindowThreadProcessId.restype = wintypes.DWORD;
  user32.EnumWindows.argtypes = [enum_proc, wintypes.LPARAM];
  user32.IsWindowVisible.argtypes = [wintypes.HWND];
  user32.GetWindow.argtypes = [wintypes.HWND, wintypes.UINT];
  user32.GetWindow.restype = wintypes.HWND;
  user32.IsIconic.argtypes = [wintypes.HWND];
  user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int];
  user32.SetForegroundWindow.argtypes = [wintypes.HWND];
  user32.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL];
  kernel32.GetCurrentThreadId.restype = wintypes.DWORD;
  kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD];
  kernel32.OpenProcess.restype = wintypes.HANDLE;
  kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)];
  kernel32.CloseHandle.argtypes = [wintypes.HANDLE];
  GUITHREADINFO = $.cls(class GUITHREADINFO extends ctypes.Structure {
  });
  $.classattr(GUITHREADINFO, "_fields_", [$.tup("cbSize", wintypes.DWORD), $.tup("flags", wintypes.DWORD), $.tup("hwndActive", wintypes.HWND), $.tup("hwndFocus", wintypes.HWND), $.tup("hwndCapture", wintypes.HWND), $.tup("hwndMenuOwner", wintypes.HWND), $.tup("hwndMoveSize", wintypes.HWND), $.tup("hwndCaret", wintypes.HWND), $.tup("rcCaret", wintypes.RECT)]);
  GUITHREADINFO.__module__ = "freefall.act.focus";
  user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int];
  user32.GetClassNameW.restype = ctypes.c_int;
  user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int];
  user32.GetWindowLongW.restype = wintypes.LONG;
  user32.GetGUIThreadInfo.argtypes = [wintypes.DWORD, ctypes.POINTER(GUITHREADINFO)];
  user32.GetGUIThreadInfo.restype = wintypes.BOOL;
  user32.WindowFromPoint.argtypes = [wintypes.POINT];
  user32.WindowFromPoint.restype = wintypes.HWND;
  user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT];
  user32.GetAncestor.restype = wintypes.HWND;
  user32.IsWindow.argtypes = [wintypes.HWND];
  user32.IsWindow.restype = wintypes.BOOL;
  user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int];
  user32.GetWindowTextW.restype = ctypes.c_int;
  user32.FindWindowExW.argtypes = [wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR];
  user32.FindWindowExW.restype = wintypes.HWND;
  return SimpleNamespace($.kw({ ctypes, wintypes, user32, kernel32, enum_proc, GUITHREADINFO }));
});
GW_OWNER = 4;
SW_RESTORE = 9;
PROCESS_QUERY_LIMITED_INFORMATION = 4096;
GWL_STYLE = -16;
GWL_EXSTYLE = -20;
WS_POPUP = 2147483648;
WS_CAPTION = 12582912;
WS_EX_TOOLWINDOW = 128;
GUI_INMENUMODE = 4;
GUI_POPUPMENUMODE = 16;
MENU_CLASS = "#32768";
GA_ROOT = 2;
SHELL_CLASSES = $.frozenset($.setOf("Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Progman", "WorkerW"));
DIALOG_CLASS = "#32770";
WINDOWS_FRAME_HOSTS = $.frozenset($.setOf("applicationframehost.exe"));
CORE_WINDOW_CLASS = "Windows.UI.Core.CoreWindow";
WindowsFrontApp = $.cls(class WindowsFrontApp extends $.PyObject {
  _pid_of(hwnd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hwnd] = $.bindKw(arguments, ["hwnd"]);
    const self = this;
    let w, pid, $t1;
    w = _win32();
    pid = w.wintypes.DWORD();
    w.user32.GetWindowThreadProcessId(hwnd, w.ctypes.byref(pid));
    return ($.t($t1 = pid.value) ? $t1 : null);
  }
  front_pid() {
    const self = this;
    let hwnd, $t1;
    try {
      hwnd = _win32().user32.GetForegroundWindow();
      return ($.t(hwnd) ? self._pid_of(hwnd) : null);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
  }
  _window(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let w, found, visit;
    w = _win32();
    found = [];
    visit = function visit(hwnd, _) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hwnd, _] = $.bindKw(arguments, ["hwnd", "_"]);
      if (($.t(w.user32.IsWindowVisible(hwnd)) && !$.t(w.user32.GetWindow(hwnd, GW_OWNER)) && $.eq(self._pid_of(hwnd), pid))) {
        $m.append(found, hwnd);
        return false;
      }
      return true;
    };
    w.user32.EnumWindows(w.enum_proc(visit), 0);
    return ($.t(found) ? $.getitem(found, 0) : null);
  }
  activate(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let w, hwnd, me, front, theirs, attached, $t1;
    try {
      w = _win32();
      hwnd = ($.gt(pid, 0) ? self._window(pid) : null);
      if ((hwnd == null)) {
        return false;
      }
      if ($.t(w.user32.IsIconic(hwnd))) {
        w.user32.ShowWindow(hwnd, SW_RESTORE);
      }
      me = w.kernel32.GetCurrentThreadId();
      front = w.user32.GetForegroundWindow();
      theirs = ($.t(front) ? w.user32.GetWindowThreadProcessId(front, null) : 0);
      attached = ($.bool(theirs) && !$.eq(theirs, me) && $.bool(w.user32.AttachThreadInput(me, theirs, true)));
      try {
        return $.bool(w.user32.SetForegroundWindow(hwnd));
      } finally {
        if ($.t(attached)) {
          w.user32.AttachThreadInput(me, theirs, false);
        }
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  open_app(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    return false;
  }
  bundle_id(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let w, handle, size, buf, $t1, $t2;
    try {
      w = _win32();
      handle = w.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (!$.t(handle)) {
        return null;
      }
      try {
        size = w.wintypes.DWORD(32768);
        buf = w.ctypes.create_unicode_buffer(size.value);
        if (!$.t(w.kernel32.QueryFullProcessImageNameW(handle, 0, buf, w.ctypes.byref(size)))) {
          return null;
        }
      } finally {
        w.kernel32.CloseHandle(handle);
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return ($.t($t2 = $m.lower($.getitem($m.rsplit(buf.value, "\\", 1), -1))) ? $t2 : null);
  }
  app_name(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    return null;
  }
  transient_front() {
    const self = this;
    let w, hwnd, thread, info, buf, pid, kind, style, ex, owned, $t1, $t2;
    try {
      w = _win32();
      hwnd = w.user32.GetForegroundWindow();
      if (!$.t(hwnd)) {
        return null;
      }
      thread = w.user32.GetWindowThreadProcessId(hwnd, null);
      info = w.GUITHREADINFO($.kw({ cbSize: w.ctypes.sizeof(w.GUITHREADINFO) }));
      if (($.t(thread) && $.t(w.user32.GetGUIThreadInfo(thread, w.ctypes.byref(info))))) {
        if ($.t($.and_(info.flags, $.or_(GUI_INMENUMODE, GUI_POPUPMENUMODE)))) {
          return "menu";
        }
      }
      buf = w.ctypes.create_unicode_buffer(256);
      if (($.t(w.user32.GetClassNameW(hwnd, buf, 256)) && $.eq(buf.value, MENU_CLASS))) {
        return "menu";
      }
      pid = self._pid_of(hwnd);
      kind = ($.t(pid) ? WINDOWS_TRANSIENT_EXES.get(($.t($t1 = self.bundle_id(pid)) ? $t1 : "")) : null);
      if ((kind != null)) {
        return kind;
      }
      style = $.and_(w.user32.GetWindowLongW(hwnd, GWL_STYLE), 4294967295);
      ex = $.and_(w.user32.GetWindowLongW(hwnd, GWL_EXSTYLE), 4294967295);
      owned = ($.bool(w.user32.GetWindow(hwnd, GW_OWNER)) || $.bool($.and_(ex, WS_EX_TOOLWINDOW)));
      if (($.t($.and_(style, WS_POPUP)) && !$.t($.and_(style, WS_CAPTION)) && $.t(owned))) {
        return "popup";
      }
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e2;
      }
    }
    return null;
  }
  _app_window(hwnd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hwnd] = $.bindKw(arguments, ["hwnd"]);
    const self = this;
    let w, buf, style, ex, owned, pid, $t1;
    w = _win32();
    buf = w.ctypes.create_unicode_buffer(256);
    if ((!$.t(w.user32.GetClassNameW(hwnd, buf, 256)) || $.in_(buf.value, SHELL_CLASSES) || $.eq(buf.value, MENU_CLASS))) {
      return false;
    }
    style = $.and_(w.user32.GetWindowLongW(hwnd, GWL_STYLE), 4294967295);
    ex = $.and_(w.user32.GetWindowLongW(hwnd, GWL_EXSTYLE), 4294967295);
    owned = ($.bool(w.user32.GetWindow(hwnd, GW_OWNER)) || $.bool($.and_(ex, WS_EX_TOOLWINDOW)));
    if (($.t($.and_(style, WS_POPUP)) && !$.t($.and_(style, WS_CAPTION)) && $.t(owned))) {
      return false;
    }
    pid = self._pid_of(hwnd);
    return ((pid != null) && !$.in_(($.t($t1 = self.bundle_id(pid)) ? $t1 : ""), WINDOWS_TRANSIENT_EXES));
  }
  window_at(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    let w, hwnd, root, pid, $t1;
    try {
      w = _win32();
      hwnd = w.user32.WindowFromPoint(w.wintypes.POINT($.int($.round(x)), $.int($.round(y))));
      root = ($.t(hwnd) ? w.user32.GetAncestor(hwnd, GA_ROOT) : null);
      if ((!$.t(root) || !$.t(self._app_window(root)))) {
        return null;
      }
      pid = self._pid_of(root);
      return ($.t(pid) ? $.tup($.int(root), pid) : null);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
  }
  shell_at(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    let w, hwnd, root, buf, $t1;
    try {
      w = _win32();
      hwnd = w.user32.WindowFromPoint(w.wintypes.POINT($.int($.round(x)), $.int($.round(y))));
      root = ($.t(hwnd) ? w.user32.GetAncestor(hwnd, GA_ROOT) : null);
      if (!$.t(root)) {
        return false;
      }
      buf = w.ctypes.create_unicode_buffer(256);
      return ($.bool(w.user32.GetClassNameW(root, buf, 256)) && $.in_(buf.value, SHELL_CLASSES));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  run_box_front() {
    const self = this;
    let w, hwnd, buf, pid, $t1;
    try {
      w = _win32();
      hwnd = w.user32.GetForegroundWindow();
      if (!$.t(hwnd)) {
        return false;
      }
      buf = w.ctypes.create_unicode_buffer(256);
      if ((!$.t(w.user32.GetClassNameW(hwnd, buf, 256)) || !$.eq(buf.value, DIALOG_CLASS))) {
        return false;
      }
      pid = self._pid_of(hwnd);
      return ((pid != null) && $.eq(self.bundle_id(pid), "explorer.exe"));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  front_window() {
    const self = this;
    let hwnd, pid, $t1;
    try {
      hwnd = _win32().user32.GetForegroundWindow();
      pid = ($.t(hwnd) ? self._pid_of(hwnd) : null);
      return ($.t(pid) ? $.tup($.int(hwnd), pid) : null);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
  }
  window_alive(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let w, $t1;
    try {
      w = _win32();
      return ($.bool(w.user32.IsWindow(win)) && $.bool(w.user32.IsWindowVisible(win)) && $.eq(self._pid_of(win), pid));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  activate_window(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let w, me, front, theirs, attached, $t1;
    try {
      w = _win32();
      if (!$.t(self.window_alive(win, pid))) {
        return false;
      }
      if ($.t(w.user32.IsIconic(win))) {
        w.user32.ShowWindow(win, SW_RESTORE);
      }
      me = w.kernel32.GetCurrentThreadId();
      front = w.user32.GetForegroundWindow();
      theirs = ($.t(front) ? w.user32.GetWindowThreadProcessId(front, null) : 0);
      attached = ($.bool(theirs) && !$.eq(theirs, me) && $.bool(w.user32.AttachThreadInput(me, theirs, true)));
      try {
        return $.bool(w.user32.SetForegroundWindow(win));
      } finally {
        if ($.t(attached)) {
          w.user32.AttachThreadInput(me, theirs, false);
        }
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  hosted_pid(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let child, hosted, $t1, $t2;
    try {
      if (!$.in_(($.t($t1 = self.bundle_id(pid)) ? $t1 : ""), WINDOWS_FRAME_HOSTS)) {
        return null;
      }
      child = _win32().user32.FindWindowExW(win, null, CORE_WINDOW_CLASS, null);
      hosted = ($.t(child) ? self._pid_of(child) : null);
      return (($.t(hosted) && !$.eq(hosted, pid)) ? hosted : null);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e2;
      }
    }
  }
  window_title(win, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [win, pid] = $.bindKw(arguments, ["win", "pid"]);
    const self = this;
    let w, buf, $t1;
    try {
      w = _win32();
      if (!$.t(self.window_alive(win, pid))) {
        return null;
      }
      buf = w.ctypes.create_unicode_buffer(256);
      w.user32.GetWindowTextW(win, buf, 256);
      return buf.value;
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
  }
});
WindowsFrontApp.__module__ = "freefall.act.focus";
WINDOW_READERS = $.tup("window_at", "front_window", "window_alive", "activate_window", "window_title");
export function window_readers(front) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [front] = $.bindKw(arguments, ["front"]);
  return ((front != null) && $.all((function* ($first) { for (const name of $.iter($first)) { yield $.callable($.getattr(front, name, null)); } })($.iter(WINDOW_READERS))));
}
const $default1_timeout_s = REFOCUS_TIMEOUT_S;
const $default2_poll_s = REFOCUS_POLL_S;
const $default3_sleep = time.sleep;
export function bring_window_to_front(front, win, timeout_s, poll_s, sleep) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [front, win, timeout_s, poll_s, sleep] = $.bindKw(arguments, ["front", "win", "timeout_s", "poll_s", "sleep"]);
  if (timeout_s === undefined) timeout_s = $default1_timeout_s;
  if (poll_s === undefined) poll_s = $default2_poll_s;
  if (sleep === undefined) sleep = $default3_sleep;
  let read_back;
  if ($.eq(front.front_window(), win)) {
    return "already";
  }
  if (!$.t(front.window_alive(...$.spread(win)))) {
    return null;
  }
  read_back = function read_back() {
    let _;
    for (_ of $.iter($.range($.max(1, $.round($.truediv(timeout_s, poll_s)))))) {
      sleep(poll_s);
      if ($.eq(front.front_window(), win)) {
        return true;
      }
    }
    return false;
  };
  if (($.t(front.activate_window(...$.spread(win))) && $.t(read_back()))) {
    return "activate";
  }
  if (($.t(front.open_app($.getitem(win, 1))) && $.t(read_back()))) {
    return "open";
  }
  return null;
}
const $default4_timeout_s = REFOCUS_TIMEOUT_S;
const $default5_poll_s = REFOCUS_POLL_S;
const $default6_sleep = time.sleep;
export function bring_to_front(front, pid, timeout_s, poll_s, sleep) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [front, pid, timeout_s, poll_s, sleep] = $.bindKw(arguments, ["front", "pid", "timeout_s", "poll_s", "sleep"]);
  if (timeout_s === undefined) timeout_s = $default4_timeout_s;
  if (poll_s === undefined) poll_s = $default5_poll_s;
  if (sleep === undefined) sleep = $default6_sleep;
  let read_back;
  if ($.eq(front.front_pid(), pid)) {
    return "already";
  }
  read_back = function read_back() {
    let _;
    for (_ of $.iter($.range($.max(1, $.round($.truediv(timeout_s, poll_s)))))) {
      sleep(poll_s);
      if ($.eq(front.front_pid(), pid)) {
        return true;
      }
    }
    return false;
  };
  if (($.t(front.activate(pid)) && $.t(read_back()))) {
    return "activate";
  }
  if (($.t(front.open_app(pid)) && $.t(read_back()))) {
    return "open";
  }
  return null;
}
export function make_front_app() {
  if ($.eq(sys.platform, "darwin")) {
    return MacFrontApp();
  }
  return ($.eq(sys.platform, "win32") ? WindowsFrontApp() : null);
}
export const $set = (name, value) => {
  switch (name) {
    case "window_readers": window_readers = value; break;
    case "bring_window_to_front": bring_window_to_front = value; break;
    case "bring_to_front": bring_to_front = value; break;
    case "make_front_app": make_front_app = value; break;
    case "LSAPPINFO": LSAPPINFO = value; break;
    case "OPEN": OPEN = value; break;
    case "ACTIVATE_IGNORING_OTHER_APPS": ACTIVATE_IGNORING_OTHER_APPS = value; break;
    case "REFOCUS_TIMEOUT_S": REFOCUS_TIMEOUT_S = value; break;
    case "REFOCUS_POLL_S": REFOCUS_POLL_S = value; break;
    case "_PID": _PID = value; break;
    case "_BUNDLE": _BUNDLE = value; break;
    case "_NAME": _NAME = value; break;
    case "FrontApp": FrontApp = value; break;
    case "TRANSIENT_KINDS": TRANSIENT_KINDS = value; break;
    case "WINDOWS_TRANSIENT_EXES": WINDOWS_TRANSIENT_EXES = value; break;
    case "MAC_TRANSIENT_BUNDLES": MAC_TRANSIENT_BUNDLES = value; break;
    case "FREEFALL_BUNDLE": FREEFALL_BUNDLE = value; break;
    case "MacFrontApp": MacFrontApp = value; break;
    case "_win32": _win32 = value; break;
    case "GW_OWNER": GW_OWNER = value; break;
    case "SW_RESTORE": SW_RESTORE = value; break;
    case "PROCESS_QUERY_LIMITED_INFORMATION": PROCESS_QUERY_LIMITED_INFORMATION = value; break;
    case "GWL_STYLE": GWL_STYLE = value; break;
    case "GWL_EXSTYLE": GWL_EXSTYLE = value; break;
    case "WS_POPUP": WS_POPUP = value; break;
    case "WS_CAPTION": WS_CAPTION = value; break;
    case "WS_EX_TOOLWINDOW": WS_EX_TOOLWINDOW = value; break;
    case "GUI_INMENUMODE": GUI_INMENUMODE = value; break;
    case "GUI_POPUPMENUMODE": GUI_POPUPMENUMODE = value; break;
    case "MENU_CLASS": MENU_CLASS = value; break;
    case "GA_ROOT": GA_ROOT = value; break;
    case "SHELL_CLASSES": SHELL_CLASSES = value; break;
    case "DIALOG_CLASS": DIALOG_CLASS = value; break;
    case "WINDOWS_FRAME_HOSTS": WINDOWS_FRAME_HOSTS = value; break;
    case "CORE_WINDOW_CLASS": CORE_WINDOW_CLASS = value; break;
    case "WindowsFrontApp": WindowsFrontApp = value; break;
    case "WINDOW_READERS": WINDOW_READERS = value; break;
    default: throw new $.AttributeError(name);
  }
};
