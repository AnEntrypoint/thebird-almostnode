const shown = (value) => typeof value === "string" ? `'${value}'` : typeof value === "bigint" ? `${value}n` : value === void 0 || typeof value === "function" || typeof value === "symbol" || Number.isNaN(value) ? String(value) : JSON.stringify(value);
const GENERATED = {
  "===": (actual, expected) => `Expected values to be strictly equal:\n\n${shown(actual)} !== ${shown(expected)}\n`,
  "!==": (actual) => `Expected "actual" to be strictly unequal to: ${shown(actual)}`,
  deepStrictEqual: (actual, expected) => `Expected values to be strictly deep-equal:\n\n${shown(actual)}\n\nshould equal\n\n${shown(expected)}\n`,
  notDeepStrictEqual: (actual) => `Expected "actual" not to be strictly deep-equal to: ${shown(actual)}`,
  deepEqual: (actual, expected) => `Expected values to be loosely deep-equal:\n\n${shown(actual)}\n\nshould loosely deep-equal\n\n${shown(expected)}`,
  notDeepEqual: (actual) => `Expected "actual" not to be loosely deep-equal to: ${shown(actual)}`
};
const generatedMessage = ({ actual, expected, operator = "==" }) => GENERATED[operator]?.(actual, expected) ?? `${shown(actual)} ${operator} ${shown(expected)}`;
class AssertionError extends Error {
  actual;
  expected;
  operator;
  generatedMessage;
  code = "ERR_ASSERTION";
  constructor(options) {
    const message = options.message || generatedMessage(options);
    super(message);
    this.name = "AssertionError";
    this.actual = options.actual;
    this.expected = options.expected;
    this.operator = options.operator || "";
    this.generatedMessage = !options.message;
    if (Error.captureStackTrace && options.stackStartFn) {
      Error.captureStackTrace(this, options.stackStartFn);
    }
  }
}
function isDeepStrictEqual(actual, expected) {
  if (actual === expected) {
    return true;
  }
  if (actual === null || expected === null || actual === void 0 || expected === void 0) {
    return actual === expected;
  }
  if (typeof actual !== typeof expected) {
    return false;
  }
  if (typeof actual === "number" && Number.isNaN(actual) && Number.isNaN(expected)) {
    return true;
  }
  if (actual instanceof Date && expected instanceof Date) {
    return actual.getTime() === expected.getTime();
  }
  if (actual instanceof RegExp && expected instanceof RegExp) {
    return actual.source === expected.source && actual.flags === expected.flags;
  }
  if (Array.isArray(actual) && Array.isArray(expected)) {
    if (actual.length !== expected.length) {
      return false;
    }
    for (let i = 0; i < actual.length; i++) {
      if (!isDeepStrictEqual(actual[i], expected[i])) {
        return false;
      }
    }
    return true;
  }
  if (actual instanceof Uint8Array && expected instanceof Uint8Array) {
    if (actual.length !== expected.length) {
      return false;
    }
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] !== expected[i]) {
        return false;
      }
    }
    return true;
  }
  if (actual instanceof Map && expected instanceof Map) {
    if (actual.size !== expected.size) {
      return false;
    }
    const actualEntries = Array.from(actual.entries());
    for (let i = 0; i < actualEntries.length; i++) {
      const [key, value] = actualEntries[i];
      if (!expected.has(key) || !isDeepStrictEqual(value, expected.get(key))) {
        return false;
      }
    }
    return true;
  }
  if (actual instanceof Set && expected instanceof Set) {
    if (actual.size !== expected.size) {
      return false;
    }
    const actualValues = Array.from(actual.values());
    const expectedValues = Array.from(expected.values());
    for (let i = 0; i < actualValues.length; i++) {
      const value = actualValues[i];
      if (!expected.has(value)) {
        let found = false;
        for (let j = 0; j < expectedValues.length; j++) {
          if (isDeepStrictEqual(value, expectedValues[j])) {
            found = true;
            break;
          }
        }
        if (!found) return false;
      }
    }
    return true;
  }
  if (typeof actual === "object" && typeof expected === "object") {
    const actualKeys = Object.keys(actual);
    const expectedKeys = Object.keys(expected);
    if (actualKeys.length !== expectedKeys.length) {
      return false;
    }
    for (const key of actualKeys) {
      if (!Object.prototype.hasOwnProperty.call(expected, key)) {
        return false;
      }
      if (!isDeepStrictEqual(
        actual[key],
        expected[key]
      )) {
        return false;
      }
    }
    return true;
  }
  return false;
}
function assert(value, message) {
  if (!value) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message: message || "The expression evaluated to a falsy value",
      actual: value,
      expected: true,
      operator: "==",
      stackStartFn: assert
    });
  }
}
assert.ok = function ok(value, message) {
  if (!value) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message: message || "The expression evaluated to a falsy value",
      actual: value,
      expected: true,
      operator: "==",
      stackStartFn: ok
    });
  }
};
assert.strictEqual = function strictEqual(actual, expected, message) {
  if (actual !== expected) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message,
      actual,
      expected,
      operator: "===",
      stackStartFn: strictEqual
    });
  }
};
assert.notStrictEqual = function notStrictEqual(actual, expected, message) {
  if (actual === expected) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message,
      actual,
      expected,
      operator: "!==",
      stackStartFn: notStrictEqual
    });
  }
};
assert.deepStrictEqual = function deepStrictEqual(actual, expected, message) {
  if (!isDeepStrictEqual(actual, expected)) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message,
      actual,
      expected,
      operator: "deepStrictEqual",
      stackStartFn: deepStrictEqual
    });
  }
};
assert.notDeepStrictEqual = function notDeepStrictEqual(actual, expected, message) {
  if (isDeepStrictEqual(actual, expected)) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message,
      actual,
      expected,
      operator: "notDeepStrictEqual",
      stackStartFn: notDeepStrictEqual
    });
  }
};
assert.throws = function throws(fn, errorOrMessage, message) {
  let threw = false;
  let thrownError;
  try {
    fn();
  } catch (err) {
    threw = true;
    thrownError = err;
  }
  if (!threw) {
    throw new AssertionError({
      message: typeof errorOrMessage === "string" ? errorOrMessage : message || "Expected function to throw",
      actual: void 0,
      expected: errorOrMessage,
      operator: "throws",
      stackStartFn: throws
    });
  }
  if (errorOrMessage !== void 0 && typeof errorOrMessage !== "string") {
    if (errorOrMessage instanceof RegExp) {
      const errMessage = thrownError instanceof Error ? thrownError.message : String(thrownError);
      if (!errorOrMessage.test(errMessage)) {
        throw new AssertionError({
          message: message || `The error message did not match the regular expression`,
          actual: thrownError,
          expected: errorOrMessage,
          operator: "throws",
          stackStartFn: throws
        });
      }
    } else if (typeof errorOrMessage === "function") {
      if (!(thrownError instanceof errorOrMessage)) {
        throw new AssertionError({
          message: message || `The error is not an instance of the expected type`,
          actual: thrownError,
          expected: errorOrMessage,
          operator: "throws",
          stackStartFn: throws
        });
      }
    } else if (typeof errorOrMessage === "object") {
      const expected = errorOrMessage;
      const err = thrownError;
      if (expected.message !== void 0) {
        const errMsg = err.message || String(thrownError);
        if (expected.message instanceof RegExp) {
          if (!expected.message.test(errMsg)) {
            throw new AssertionError({
              message: message || `The error message did not match`,
              actual: errMsg,
              expected: expected.message,
              operator: "throws",
              stackStartFn: throws
            });
          }
        } else if (errMsg !== expected.message) {
          throw new AssertionError({
            message: message || `The error message did not match`,
            actual: errMsg,
            expected: expected.message,
            operator: "throws",
            stackStartFn: throws
          });
        }
      }
      if (expected.code !== void 0 && err.code !== expected.code) {
        throw new AssertionError({
          message: message || `The error code did not match`,
          actual: err.code,
          expected: expected.code,
          operator: "throws",
          stackStartFn: throws
        });
      }
    }
  }
};
assert.doesNotThrow = function doesNotThrow(fn, errorOrMessage, message) {
  try {
    fn();
  } catch (err) {
    if (errorOrMessage === void 0 || typeof errorOrMessage === "string") {
      throw new AssertionError({
        message: typeof errorOrMessage === "string" ? errorOrMessage : message || "Expected function not to throw",
        actual: err,
        expected: void 0,
        operator: "doesNotThrow",
        stackStartFn: doesNotThrow
      });
    }
    if (errorOrMessage instanceof RegExp) {
      const errMessage = err instanceof Error ? err.message : String(err);
      if (errorOrMessage.test(errMessage)) {
        throw new AssertionError({
          message: message || "Expected function not to throw matching error",
          actual: err,
          expected: errorOrMessage,
          operator: "doesNotThrow",
          stackStartFn: doesNotThrow
        });
      }
    } else if (typeof errorOrMessage === "function") {
      if (err instanceof errorOrMessage) {
        throw new AssertionError({
          message: message || "Expected function not to throw error of this type",
          actual: err,
          expected: errorOrMessage,
          operator: "doesNotThrow",
          stackStartFn: doesNotThrow
        });
      }
    }
  }
};
assert.rejects = async function rejects(asyncFn, errorOrMessage, message) {
  const promise = typeof asyncFn === "function" ? asyncFn() : asyncFn;
  let rejected = false;
  let rejectionReason;
  try {
    await promise;
  } catch (err) {
    rejected = true;
    rejectionReason = err;
  }
  if (!rejected) {
    throw new AssertionError({
      message: typeof errorOrMessage === "string" ? errorOrMessage : message || "Expected promise to reject",
      actual: void 0,
      expected: errorOrMessage,
      operator: "rejects",
      stackStartFn: rejects
    });
  }
  if (errorOrMessage !== void 0 && typeof errorOrMessage !== "string") {
    if (errorOrMessage instanceof RegExp) {
      const errMessage = rejectionReason instanceof Error ? rejectionReason.message : String(rejectionReason);
      if (!errorOrMessage.test(errMessage)) {
        throw new AssertionError({
          message: message || "The rejection message did not match the regular expression",
          actual: rejectionReason,
          expected: errorOrMessage,
          operator: "rejects",
          stackStartFn: rejects
        });
      }
    } else if (typeof errorOrMessage === "function") {
      if (!(rejectionReason instanceof errorOrMessage)) {
        throw new AssertionError({
          message: message || "The rejection is not an instance of the expected type",
          actual: rejectionReason,
          expected: errorOrMessage,
          operator: "rejects",
          stackStartFn: rejects
        });
      }
    } else if (typeof errorOrMessage === "object") {
      const expected = errorOrMessage;
      const err = rejectionReason;
      if (expected.message !== void 0) {
        const errMsg = err.message || String(rejectionReason);
        if (expected.message instanceof RegExp) {
          if (!expected.message.test(errMsg)) {
            throw new AssertionError({
              message: message || "The rejection message did not match",
              actual: errMsg,
              expected: expected.message,
              operator: "rejects",
              stackStartFn: rejects
            });
          }
        } else if (errMsg !== expected.message) {
          throw new AssertionError({
            message: message || "The rejection message did not match",
            actual: errMsg,
            expected: expected.message,
            operator: "rejects",
            stackStartFn: rejects
          });
        }
      }
      if (expected.code !== void 0 && err.code !== expected.code) {
        throw new AssertionError({
          message: message || "The rejection code did not match",
          actual: err.code,
          expected: expected.code,
          operator: "rejects",
          stackStartFn: rejects
        });
      }
    }
  }
};
assert.doesNotReject = async function doesNotReject(asyncFn, errorOrMessage, message) {
  const promise = typeof asyncFn === "function" ? asyncFn() : asyncFn;
  try {
    await promise;
  } catch (err) {
    if (errorOrMessage === void 0 || typeof errorOrMessage === "string") {
      throw new AssertionError({
        message: typeof errorOrMessage === "string" ? errorOrMessage : message || "Expected promise not to reject",
        actual: err,
        expected: void 0,
        operator: "doesNotReject",
        stackStartFn: doesNotReject
      });
    }
    if (errorOrMessage instanceof RegExp) {
      const errMessage = err instanceof Error ? err.message : String(err);
      if (errorOrMessage.test(errMessage)) {
        throw new AssertionError({
          message: message || "Expected promise not to reject with matching error",
          actual: err,
          expected: errorOrMessage,
          operator: "doesNotReject",
          stackStartFn: doesNotReject
        });
      }
    } else if (typeof errorOrMessage === "function") {
      if (err instanceof errorOrMessage) {
        throw new AssertionError({
          message: message || "Expected promise not to reject with error of this type",
          actual: err,
          expected: errorOrMessage,
          operator: "doesNotReject",
          stackStartFn: doesNotReject
        });
      }
    }
  }
};
assert.fail = function fail(messageOrActual, expected, message, operator) {
  if (arguments.length === 0 || arguments.length === 1) {
    throw new AssertionError({
      message: typeof messageOrActual === "string" ? messageOrActual : "Failed",
      stackStartFn: fail
    });
  }
  throw new AssertionError({
    message,
    actual: messageOrActual,
    expected,
    operator: operator || "fail",
    stackStartFn: fail
  });
};
assert.match = function match(string, regexp, message) {
  if (!regexp.test(string)) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message: message || `The input did not match the regular expression`,
      actual: string,
      expected: regexp,
      operator: "match",
      stackStartFn: match
    });
  }
};
assert.doesNotMatch = function doesNotMatch(string, regexp, message) {
  if (regexp.test(string)) {
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({
      message: message || `The input was expected not to match the regular expression`,
      actual: string,
      expected: regexp,
      operator: "doesNotMatch",
      stackStartFn: doesNotMatch
    });
  }
};
assert.ifError = function ifError(value) {
  if (value !== null && value !== void 0) {
    if (value instanceof Error) {
      throw value;
    }
    throw new AssertionError({
      message: `ifError got unwanted exception: ${value}`,
      actual: value,
      expected: null,
      operator: "ifError",
      stackStartFn: ifError
    });
  }
};
function isLooseDeepEqual(actual, expected) {
  if (actual == expected) {
    return true;
  }
  if (actual === null || expected === null || typeof actual !== "object" || typeof expected !== "object") {
    return Number.isNaN(actual) && Number.isNaN(expected);
  }
  if (actual instanceof Date && expected instanceof Date) {
    return actual.getTime() === expected.getTime();
  }
  if (actual instanceof RegExp && expected instanceof RegExp) {
    return String(actual) === String(expected);
  }
  if (Array.isArray(actual) !== Array.isArray(expected)) {
    return false;
  }
  if (actual instanceof Map && expected instanceof Map) {
    return actual.size === expected.size && [...actual].every(([key, value]) => expected.has(key) && isLooseDeepEqual(value, expected.get(key)));
  }
  if (actual instanceof Set && expected instanceof Set) {
    return actual.size === expected.size && [...actual].every((value) => expected.has(value) || [...expected].some((other) => isLooseDeepEqual(value, other)));
  }
  const actualKeys = Object.keys(actual);
  const expectedKeys = Object.keys(expected);
  return actualKeys.length === expectedKeys.length && actualKeys.every((key) => Object.prototype.hasOwnProperty.call(expected, key) && isLooseDeepEqual(actual[key], expected[key]));
}
function comparison(pass, operator) {
  return function compare(actual, expected, message) {
    if (pass(actual, expected)) {
      return;
    }
    if (message instanceof Error) {
      throw message;
    }
    throw new AssertionError({ message, actual, expected, operator, stackStartFn: compare });
  };
}
assert.equal = comparison((actual, expected) => actual == expected || Number.isNaN(actual) && Number.isNaN(expected), "==");
assert.notEqual = comparison((actual, expected) => !(actual == expected || Number.isNaN(actual) && Number.isNaN(expected)), "!=");
assert.deepEqual = comparison(isLooseDeepEqual, "deepEqual");
assert.notDeepEqual = comparison((actual, expected) => !isLooseDeepEqual(actual, expected), "notDeepEqual");
assert.AssertionError = AssertionError;
function strict(value, message) {
  return assert(value, message);
}
Object.assign(strict, assert, {
  equal: assert.strictEqual,
  notEqual: assert.notStrictEqual,
  deepEqual: assert.deepStrictEqual,
  notDeepEqual: assert.notDeepStrictEqual
});
strict.strict = strict;
assert.strict = strict;
var stdin_default = assert;
export { stdin_default as default };
