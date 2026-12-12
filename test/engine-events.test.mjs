import { test } from 'node:test';
import assert from 'node:assert/strict';
import NodeEvents from 'node:events';
import Own from '../web/engine/shims/events.js';

const scenarios = {
  'on, once, off and counts': (E) => {
    const log = [];
    const e = new E();
    const a = (...x) => log.push(['a', ...x]);
    e.on('x', a);
    e.once('x', (...x) => log.push(['once', ...x]));
    e.prependListener('x', (...x) => log.push(['first', ...x]));
    log.push(e.emit('x', 1, 2), e.emit('x', 3), e.emit('none'));
    e.off('x', a);
    log.push(e.listenerCount('x'), e.eventNames(), e.listeners('x').length, e.rawListeners('x').length);
    return log;
  },
  'newListener and removeListener events': (E) => {
    const log = [];
    const e = new E();
    e.on('newListener', (type, fn) => log.push(['new', String(type), typeof fn]));
    e.on('removeListener', (type) => log.push(['removed', String(type)]));
    const fn = () => {};
    e.on('a', fn);
    e.once('b', fn);
    e.emit('b');
    e.removeListener('a', fn);
    e.on('c', fn);
    e.removeAllListeners();
    log.push(e.eventNames());
    return log;
  },
  'error handling': (E) => {
    const log = [];
    const e = new E();
    for (const value of [new Error('boom'), 'text', undefined, 42]) {
      try {
        e.emit('error', value);
      } catch (error) {
        log.push([error.message, error.code, error instanceof Error]);
      }
    }
    e.on('error', (x) => log.push(['handled', String(x)]));
    log.push(e.emit('error', 'later'));
    return log;
  },
  'this binding and listener unwrapping': (E) => {
    const e = new E();
    const seen = [];
    const fn = function () {
      seen.push(this === e);
    };
    e.once('x', fn);
    seen.push(e.listeners('x')[0] === fn, e.rawListeners('x')[0] === fn, e.listenerCount('x', fn));
    e.emit('x');
    seen.push(e.listenerCount('x'));
    return seen;
  },
  'max listeners': (E) => {
    const e = new E();
    return [e.getMaxListeners(), e.setMaxListeners(3) === e, e.getMaxListeners(), E.defaultMaxListeners, typeof E.EventEmitter, E.EventEmitter === E];
  },
  'remove during emit': (E) => {
    const e = new E();
    const log = [];
    const second = () => log.push('second');
    e.on('x', () => {
      log.push('first');
      e.removeListener('x', second);
    });
    e.on('x', second);
    e.emit('x');
    e.emit('x');
    return log;
  },
  'errorMonitor': (E) => {
    const e = new E();
    const log = [];
    e.on(E.errorMonitor, (x) => log.push(['monitor', x.message]));
    e.on('error', (x) => log.push(['error', x.message]));
    e.emit('error', new Error('m'));
    return log;
  },
};

for (const [name, run] of Object.entries(scenarios)) {
  test(`EventEmitter matches Node: ${name}`, () => {
    assert.deepEqual(run(Own), run(NodeEvents));
  });
}

test('EventEmitter can be called without new and extended as a class', () => {
  const Old = function () {
    Own.call(this);
  };
  Object.setPrototypeOf(Old.prototype, Own.prototype);
  const old = new Old();
  let hit = 0;
  old.on('x', () => hit++);
  old.emit('x');
  class Modern extends Own {}
  const modern = new Modern();
  modern.on('y', () => hit++);
  modern.emit('y');
  assert.equal(hit, 2);
});

test('events.once resolves with the arguments and rejects on error and abort', async () => {
  const e = new Own();
  setTimeout(() => e.emit('ready', 1, 2));
  assert.deepEqual(await Own.once(e, 'ready'), [1, 2]);
  setTimeout(() => e.emit('error', new Error('bad')));
  await assert.rejects(Own.once(e, 'ready'), /bad/);
  const controller = new AbortController();
  const waiting = Own.once(e, 'never', { signal: controller.signal });
  controller.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(e.listenerCount('never'), 0);
});

test('events.on iterates emitted arguments until return', async () => {
  const e = new Own();
  setTimeout(() => {
    e.emit('data', 1);
    e.emit('data', 2);
  });
  const seen = [];
  for await (const [value] of Own.on(e, 'data')) {
    seen.push(value);
    if (seen.length === 2) break;
  }
  assert.deepEqual(seen, [1, 2]);
  assert.equal(e.listenerCount('data'), 0);
});

test('captureRejections routes a rejected async listener to error', async () => {
  const e = new Own({ captureRejections: true });
  const seen = new Promise((resolve) => e.on('error', resolve));
  e.on('x', async () => {
    throw new Error('async boom');
  });
  e.emit('x');
  assert.equal((await seen).message, 'async boom');
});
