import * as $ from "../py/rt.js";
import * as sys from "../py/sys.js";
export const __name__ = "freefall.platforms";
export let PLATFORMS, PLATFORM_NAMES, THIS_COMPUTER;
PLATFORMS = $.tup("macos", "windows", "linux");
PLATFORM_NAMES = $.dictOf(["macos", "macOS"], ["windows", "Windows"], ["linux", "Linux"]);
THIS_COMPUTER = ($.eq(sys.platform, "darwin") ? "this Mac" : "this computer");
export function local_platform() {
  return ($.eq(sys.platform, "win32") ? "windows" : "macos");
}
export function resolve_platform(platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [platform] = $.bindKw(arguments, ["platform"]);
  if ((platform == null)) {
    return local_platform();
  }
  if (!$.in_(platform, PLATFORMS)) {
    throw $.ValueError(("unknown platform " + $.fmt(platform, "", "r")));
  }
  return platform;
}
export const $set = (name, value) => {
  switch (name) {
    case "local_platform": local_platform = value; break;
    case "resolve_platform": resolve_platform = value; break;
    case "PLATFORMS": PLATFORMS = value; break;
    case "PLATFORM_NAMES": PLATFORM_NAMES = value; break;
    case "THIS_COMPUTER": THIS_COMPUTER = value; break;
    default: throw new $.AttributeError(name);
  }
};
