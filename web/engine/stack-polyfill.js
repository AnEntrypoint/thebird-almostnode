export function installStackPolyfill() {
  if (typeof Error.captureStackTrace === "function") return;
  if (Error.stackTraceLimit === void 0) {
    Error.stackTraceLimit = 10;
  }
  function parseStack(stack) {
    if (!stack) return [];
    const frames = [];
    const lines = stack.split("\n");
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("Error") || line.startsWith("TypeError")) continue;
      let fn2 = "", file = "", lineNo = 0, colNo = 0;
      const safariMatch = line.match(/^(.*)@(.*?):(\d+):(\d+)$/);
      if (safariMatch) {
        fn2 = safariMatch[1] || "";
        file = safariMatch[2];
        lineNo = parseInt(safariMatch[3], 10);
        colNo = parseInt(safariMatch[4], 10);
        frames.push({ fn: fn2, file, line: lineNo, col: colNo });
        continue;
      }
      const chromeMatch = line.match(/^at\s+(?:(.+?)\s+\()?(.*?):(\d+):(\d+)\)?$/);
      if (chromeMatch) {
        fn2 = chromeMatch[1] || "";
        file = chromeMatch[2];
        lineNo = parseInt(chromeMatch[3], 10);
        colNo = parseInt(chromeMatch[4], 10);
        frames.push({ fn: fn2, file, line: lineNo, col: colNo });
        continue;
      }
    }
    return frames;
  }
  function createCallSite(frame) {
    return {
      getFileName: () => frame.file || null,
      getLineNumber: () => frame.line || null,
      getColumnNumber: () => frame.col || null,
      getFunctionName: () => frame.fn || null,
      getMethodName: () => frame.fn || null,
      getTypeName: () => null,
      getThis: () => void 0,
      getFunction: () => void 0,
      getEvalOrigin: () => void 0,
      isNative: () => false,
      isConstructor: () => false,
      isToplevel: () => !frame.fn,
      isEval: () => false,
      toString: () => frame.fn ? `${frame.fn} (${frame.file}:${frame.line}:${frame.col})` : `${frame.file}:${frame.line}:${frame.col}`
    };
  }
  function buildCallSites(stack, constructorOpt) {
    const frames = parseStack(stack);
    let startIdx = 0;
    if (constructorOpt && constructorOpt.name) {
      for (let i = 0; i < frames.length; i++) {
        if (frames[i].fn === constructorOpt.name) {
          startIdx = i + 1;
          break;
        }
      }
    }
    return frames.slice(startIdx).map(createCallSite);
  }
  const stackSymbol =  Symbol("rawStack");
  Object.defineProperty(Error.prototype, "stack", {
    get() {
      const rawStack = this[stackSymbol];
      if (rawStack !== void 0 && typeof Error.prepareStackTrace === "function") {
        const callSites = buildCallSites(rawStack);
        try {
          return Error.prepareStackTrace(this, callSites);
        } catch {
          return rawStack;
        }
      }
      return rawStack;
    },
    set(value) {
      this[stackSymbol] = value;
    },
    configurable: true,
    enumerable: false
  });
  Error.captureStackTrace = function(target, constructorOpt) {
    const savedPrepare = Error.prepareStackTrace;
    Error.prepareStackTrace = void 0;
    const err = new Error();
    const rawStack = err.stack || "";
    Error.prepareStackTrace = savedPrepare;
    if (typeof savedPrepare === "function") {
      const callSites = buildCallSites(rawStack, constructorOpt);
      try {
        target.stack = savedPrepare(target, callSites);
      } catch (e) {
        console.warn("[almostnode] Error.prepareStackTrace threw:", e);
        target.stack = rawStack;
      }
    } else {
      target.stack = rawStack;
    }
  };
}
