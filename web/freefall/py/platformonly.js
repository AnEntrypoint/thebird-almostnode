import { OSError } from './core.js';

const missing = (name) =>
  new Proxy(function () {}, {
    get: (target, key) => (key === Symbol.toPrimitive || key === 'then' ? undefined : missing(`${name}.${String(key)}`)),
    apply: () => {
      throw new OSError(`${name} is not available on this platform`);
    },
    construct: () => {
      throw new OSError(`${name} is not available on this platform`);
    },
  });

export const CGDisplayBounds = missing('CGDisplayBounds');
export const CGEventSourceCreate = missing('CGEventSourceCreate');
export const CGEventSourceSetLocalEventsSuppressionInterval = missing('CGEventSourceSetLocalEventsSuppressionInterval');
export const CGGetActiveDisplayList = missing('CGGetActiveDisplayList');
export const CGWindowListCopyWindowInfo = missing('CGWindowListCopyWindowInfo');
export const ExpandEnvironmentStrings = missing('ExpandEnvironmentStrings');
export const NSEvent = missing('NSEvent');
export const NSEventTypeKeyDown = 10;
export const NSLocale = missing('NSLocale');
export const NSRunningApplication = missing('NSRunningApplication');
export const OpenKey = missing('OpenKey');
export const QueryValueEx = missing('QueryValueEx');
export const REG_EXPAND_SZ = 2;
export const RawInputStream = missing('RawInputStream');
export const SessionOptions = missing('SessionOptions');
export const TCIFLUSH = 0;
export const getwch = missing('getwch');
export const kCGEventSourceStateHIDSystemState = 1;
export const kCGWindowListExcludeDesktopElements = 16;
export const kCGWindowListOptionIncludingWindow = 8;
export const kCGWindowListOptionOnScreenOnly = 1;
export const kbhit = missing('kbhit');
export const load_model = missing('load_model');
export const tcflush = missing('tcflush');
