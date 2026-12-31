import * as $ from '../../../web/freefall/py/rt.js';
import * as asyncio from '../../../web/freefall/py/asyncio.js';
import * as re from '../../../web/freefall/py/re.js';
import { repr } from '../../../web/freefall/py/format.js';
import { raises } from './pytest.js';
import * as mockModule from './mock.js';

const check = (passed, message) => {
  if (!passed) throw $.AssertionError(message);
};

class Base extends $.PyObject {
  assertEqual(a, b, msg = null) {
    check($.eq(a, b), msg ?? `${repr(a)} != ${repr(b)}`);
  }
  assertNotEqual(a, b, msg = null) {
    check(!$.eq(a, b), msg ?? `${repr(a)} == ${repr(b)}`);
  }
  assertTrue(value, msg = null) {
    check($.t(value), msg ?? `${repr(value)} is not true`);
  }
  assertFalse(value, msg = null) {
    check(!$.t(value), msg ?? `${repr(value)} is not false`);
  }
  assertIsNone(value, msg = null) {
    check(value === null || value === undefined, msg ?? `${repr(value)} is not None`);
  }
  assertIsNotNone(value, msg = null) {
    check(value !== null && value !== undefined, msg ?? 'unexpectedly None');
  }
  assertIn(item, container, msg = null) {
    check($.in_(item, container), msg ?? `${repr(item)} not found in ${repr(container)}`);
  }
  assertNotIn(item, container, msg = null) {
    check(!$.in_(item, container), msg ?? `${repr(item)} unexpectedly found in ${repr(container)}`);
  }
  assertGreater(a, b, msg = null) {
    check($.gt(a, b), msg ?? `${repr(a)} not greater than ${repr(b)}`);
  }
  assertIsInstance(value, kind, msg = null) {
    check($.isinstance(value, kind), msg ?? `${repr(value)} is not an instance`);
  }
  assertRaises(expected, ...args) {
    return raises(expected, ...args);
  }
  assertRaisesRegex(expected, pattern, ...args) {
    if (args.length) return raises(expected, ...args, $.kw({ match: pattern }));
    return raises(expected, $.kw({ match: pattern }));
  }
  subTest() {
    return { __enter__: () => null, __exit__: () => false };
  }
}

export const TestCase = $.cls(Base);
export const IsolatedAsyncioTestCase = $.cls(class IsolatedAsyncioTestCase extends TestCase {});
export const mock = mockModule;
export { re, asyncio };
