import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import * as asyncio from '../web/freefall/py/asyncio.js';
import * as contextlib from '../web/freefall/py/contextlib.js';
import * as threading from '../web/freefall/py/threading.js';
import * as httpx from '../web/freefall/py/httpx.js';
import * as $ from '../web/freefall/py/core.js';

const { kw } = $;
const cur = () => asyncio.current_task();
const D = (o) => new $.Dict(Object.entries(o));

const except = (error, Kind) => {
  const found = $.exc(error);
  if (!(found instanceof Kind)) throw error;
  return found;
};
function* withSync(manager, body) {
  const value = manager.__enter__();
  let ok = true;
  try {
    yield* body(value);
  } catch (error) {
    ok = false;
    if (!$.t(manager.__exit__($.exc(error).constructor, $.exc(error), null))) throw error;
  } finally {
    if (ok) manager.__exit__(null, null, null);
  }
}
function* withAsync(manager, body) {
  const value = yield* manager.__aenter__();
  let ok = true;
  try {
    yield* body(value);
  } catch (error) {
    ok = false;
    if (!$.t(yield* manager.__aexit__($.exc(error).constructor, $.exc(error), null))) throw error;
  } finally {
    if (ok) yield* manager.__aexit__(null, null, null);
  }
}

const keep = [];
const SCENARIOS = {
  *cancel_during_sleep(log) {
    function* worker() {
      try {
        log('sleeping');
        yield* asyncio.sleep(10);
        log('not reached');
      } catch (error) {
        const e = except(error, asyncio.CancelledError);
        log('cancelled', e.args, cur().cancelling());
        throw error;
      } finally {
        log('cleanup');
      }
    }
    const t = asyncio.create_task(worker(), kw({ name: 'w' }));
    yield* asyncio.sleep(0.01);
    log('cancel', t.cancel('stop'), t.cancel(), t.cancelling(), t.done());
    try {
      yield* t;
    } catch (error) {
      log('caller got', except(error, asyncio.CancelledError).args);
    }
    log(t.done(), t.cancelled(), t.cancel(), t.get_name());
  },

  *gather_with_exceptions(log) {
    function* ok(d, v) {
      yield* asyncio.sleep(d);
      log('ok', v);
      return v;
    }
    function* bad(d) {
      yield* asyncio.sleep(d);
      throw $.ValueError('boom');
    }
    const tasks = [asyncio.create_task(ok(0.03, 'late')), asyncio.create_task(bad(0.01))];
    try {
      yield* asyncio.gather(...tasks);
    } catch (error) {
      log('raised', except(error, $.ValueError).args, tasks[0].done());
    }
    yield* asyncio.sleep(0.04);
    log('sibling', tasks[0].done(), tasks[0].result());
    const r = yield* asyncio.gather(ok(0.02, 1), bad(0.01), ok(0, 2), kw({ return_exceptions: true }));
    log('collected', r.map((x) => (x instanceof $.BaseException ? x.constructor.name : x)));
    const g = asyncio.gather(ok(1, 'x'), ok(1, 'y'));
    yield* asyncio.sleep(0.01);
    log('cancel gather', g.cancel(), g.done());
    try {
      yield* g;
    } catch (error) {
      except(error, asyncio.CancelledError);
      log('gather cancelled', g.done(), g.cancelled());
    }
    log('empty', yield* asyncio.gather());
  },

  *wait_with_timeouts(log) {
    function* nap(d) {
      yield* asyncio.sleep(d);
      return d;
    }
    const [a, b, c] = [['a', 0.01], ['b', 0.05], ['c', 1]].map(([name, d]) => asyncio.create_task(nap(d), kw({ name })));
    const names = (set) => [...set].map((t) => t.get_name()).sort();
    const all = () => new $.PySet([a, b, c]);
    let [done, pending] = yield* asyncio.wait(all(), kw({ timeout: 0 }));
    log('zero', names(done), names(pending));
    [done, pending] = yield* asyncio.wait(all(), kw({ return_when: asyncio.FIRST_COMPLETED }));
    log('first', names(done), names(pending));
    [done, pending] = yield* asyncio.wait(all(), kw({ timeout: 0.1 }));
    log('timeout', names(done), names(pending), c.done());
    c.cancel();
    [done, pending] = yield* asyncio.wait(new $.PySet([c]), kw({ timeout: 1 }));
    log('after cancel', names(done), c.cancelled());
    try {
      yield* asyncio.wait(new $.PySet());
    } catch (error) {
      log('empty set', except(error, $.ValueError).args);
    }
    try {
      yield* asyncio.wait_for(asyncio.sleep(1), kw({ timeout: 0.01 }));
    } catch (error) {
      log('wait_for', except(error, asyncio.TimeoutError).__cause__.constructor.name);
    }
    log('wait_for ok', yield* asyncio.wait_for(nap(0.01), kw({ timeout: 1 })));
  },

  *nested_timeouts(log) {
    let outer;
    let inner;
    try {
      yield* withAsync(asyncio.timeout(0.02), function* (scope) {
        outer = scope;
        try {
          yield* withAsync(asyncio.timeout(1), function* (nested) {
            inner = nested;
            yield* asyncio.sleep(2);
          });
        } finally {
          log('inner', inner.expired(), outer.expired(), cur().cancelling());
        }
      });
    } catch (error) {
      except(error, asyncio.TimeoutError);
      log('outer', outer.expired(), inner.expired(), cur().cancelling());
    }
    yield* withAsync(asyncio.timeout(1), function* (scope) {
      outer = scope;
      try {
        yield* withAsync(asyncio.timeout(0.01), function* (nested) {
          inner = nested;
          yield* asyncio.sleep(2);
        });
      } catch (error) {
        except(error, asyncio.TimeoutError);
        log('inner only', inner.expired(), outer.expired(), cur().cancelling());
      }
      yield* asyncio.sleep(0.01);
      log('outer body continues');
    });
    try {
      yield* withAsync(asyncio.timeout(0.01), function* () {
        yield* withAsync(asyncio.timeout(0.01), function* () {
          yield* asyncio.sleep(1);
        });
      });
    } catch (error) {
      except(error, asyncio.TimeoutError);
      log('both at once', cur().cancelling());
    }
    const loop = asyncio.get_running_loop();
    let kept;
    yield* withAsync(asyncio.timeout(null), function* (scope) {
      kept = scope;
      log('when', scope.when(), scope.expired());
      scope.reschedule(loop.time() + 1);
      scope.reschedule(null);
      yield* asyncio.sleep(0.01);
    });
    try {
      kept.reschedule(1);
    } catch (error) {
      log('reschedule after', except(error, $.RuntimeError).args);
    }
    try {
      yield* withAsync(asyncio.timeout(null), function* (scope) {
        kept = scope;
        loop.call_later(0.01, () => scope.reschedule(0));
        yield* asyncio.sleep(1);
      });
    } catch (error) {
      except(error, asyncio.TimeoutError);
      log('rescheduled to now', kept.expired());
    }
    try {
      yield* withAsync(asyncio.timeout_at(loop.time() - 1), function* () {
        log('body runs until first await');
        yield* asyncio.sleep(0);
        log('not reached');
      });
    } catch (error) {
      except(error, asyncio.TimeoutError);
      log('past deadline');
    }
  },

  *timeout_versus_outside_cancel(log) {
    function* worker() {
      let scope;
      try {
        yield* withAsync(asyncio.timeout(0.01), function* (s) {
          scope = s;
          try {
            yield* asyncio.sleep(1);
          } finally {
            yield* asyncio.sleep(0.03);
            log('slow cleanup done', scope.expired());
          }
        });
      } catch (error) {
        const e = $.exc(error);
        if (e instanceof asyncio.TimeoutError) log('timeout');
        else if (e instanceof asyncio.CancelledError) {
          log('cancelled wins', cur().cancelling());
          throw error;
        } else throw error;
      }
    }
    const t = asyncio.create_task(worker());
    yield* asyncio.sleep(0.02);
    t.cancel();
    yield* asyncio.wait(new $.PySet([t]));
    log(t.cancelled());
  },

  *shield_keeps_inner(log) {
    function* inner() {
      yield* asyncio.sleep(0.03);
      log('inner done');
      return 'v';
    }
    const task = asyncio.create_task(inner());
    function* outer() {
      try {
        yield* asyncio.shield(task);
      } catch (error) {
        except(error, asyncio.CancelledError);
        log('outer cancelled', task.done(), task.cancelled());
        throw error;
      }
    }
    const o = asyncio.create_task(outer());
    yield* asyncio.sleep(0.01);
    o.cancel();
    yield* asyncio.wait(new $.PySet([o]));
    log('o', o.cancelled(), 'task', task.done());
    log('value', yield* task);
    const victim = asyncio.create_task(asyncio.sleep(1));
    const waiter = asyncio.shield(victim);
    victim.cancel();
    try {
      yield* waiter;
    } catch (error) {
      except(error, asyncio.CancelledError);
      log('inner cancel reaches waiter', waiter.cancelled());
    }
    log('done passthrough', asyncio.shield(task) === task);
  },

  *queue_handoff(log) {
    const q = asyncio.Queue(kw({ maxsize: 1 }));
    function* producer() {
      for (let i = 0; i < 3; i++) {
        yield* q.put(i);
        log('put', i, q.qsize(), q.full());
      }
    }
    function* consumer(name) {
      for (;;) {
        const item = yield* q.get();
        log(name, 'got', item);
        q.task_done();
      }
    }
    const c1 = asyncio.create_task(consumer('c1'));
    const c2 = asyncio.create_task(consumer('c2'));
    yield* asyncio.sleep(0);
    const p = asyncio.create_task(producer());
    yield* p;
    yield* q.join();
    log('joined');
    c1.cancel();
    q.put_nowait('z');
    log('nowait', q.qsize());
    try {
      q.put_nowait('y');
    } catch (error) {
      except(error, asyncio.QueueFull);
      log('full');
    }
    yield* asyncio.sleep(0.01);
    c2.cancel();
    yield* asyncio.gather(c1, c2, kw({ return_exceptions: true }));
    try {
      q.get_nowait();
    } catch (error) {
      except(error, asyncio.QueueEmpty);
      log('empty', q.empty());
    }
    try {
      q.task_done();
    } catch (error) {
      log(except(error, $.ValueError).args);
    }
  },

  *queue_cancelled_getter_does_not_eat_items(log) {
    const q = asyncio.Queue();
    function* get(name) {
      log(name, yield* q.get());
    }
    const a = asyncio.create_task(get('a'));
    const b = asyncio.create_task(get('b'));
    yield* asyncio.sleep(0);
    q.put_nowait(1);
    a.cancel();
    yield* asyncio.wait(new $.PySet([a, b]), kw({ timeout: 0.05 }));
    log(a.cancelled(), b.done(), q.qsize());
  },

  *cancelled_before_it_ever_ran(log) {
    function* worker() {
      log('never');
      try {
        yield* asyncio.sleep(0);
      } finally {
        log('never either');
      }
    }
    const t = asyncio.create_task(worker());
    log('cancel', t.cancel('early'), t.done(), t.cancelled(), t.cancelling());
    yield* asyncio.sleep(0);
    log('after one turn', t.done(), t.cancelled());
    try {
      t.result();
    } catch (error) {
      log('result raises', except(error, asyncio.CancelledError).args);
    }
  },

  *self_cancel_and_uncancel(log) {
    function* stubborn() {
      const me = cur();
      me.cancel();
      log('still running', me.cancelling());
      try {
        yield* asyncio.sleep(0);
      } catch (error) {
        except(error, asyncio.CancelledError);
        log('caught', me.cancelling(), me.uncancel(), me.cancelling());
      }
      yield* asyncio.sleep(0.01);
      log('survived');
      me.cancel();
      log('uncancel before await', me.uncancel());
      yield* asyncio.sleep(0);
      log('not cancelled');
      me.cancel();
      return 'returned while cancel pending';
    }
    const t = asyncio.create_task(stubborn());
    try {
      yield* t;
    } catch (error) {
      except(error, asyncio.CancelledError);
      log('cancelled at return', t.cancelled());
    }
    function* swallow() {
      try {
        yield* asyncio.sleep(1);
      } catch (error) {
        except(error, asyncio.CancelledError);
        return 'swallowed';
      }
    }
    const s = asyncio.create_task(swallow());
    yield* asyncio.sleep(0);
    s.cancel();
    log(yield* s, s.cancelled(), s.cancelling());
  },

  *stop_reaches_the_chain(log) {
    function* leaf() {
      try {
        yield* asyncio.sleep(5);
      } catch (error) {
        except(error, asyncio.CancelledError);
        log('leaf cancelled');
        throw error;
      }
    }
    function* middle(t) {
      try {
        yield* t;
      } catch (error) {
        except(error, asyncio.CancelledError);
        log('middle cancelled', t.cancelled());
        throw error;
      }
    }
    const a = asyncio.create_task(leaf());
    const b = asyncio.create_task(middle(a));
    const c = asyncio.create_task(middle(b));
    yield* asyncio.sleep(0.01);
    c.cancel();
    yield* asyncio.wait(new $.PySet([c]));
    log(a.cancelled(), b.cancelled(), c.cancelled());
  },

  *lock_event_condition(log) {
    const lock = asyncio.Lock();
    const event = asyncio.Event();
    function* hold(name, d) {
      yield* withAsync(lock, function* () {
        log(name, 'locked');
        yield* asyncio.sleep(d);
      });
      log(name, 'released');
    }
    const a = asyncio.create_task(hold('a', 0.02));
    const b = asyncio.create_task(hold('b', 0.01));
    const c = asyncio.create_task(hold('c', 0.01));
    yield* asyncio.sleep(0.01);
    b.cancel();
    yield* asyncio.wait(new $.PySet([a, b, c]));
    log('locked', lock.locked(), b.cancelled());
    function* waiter(name) {
      yield* event.wait();
      log(name, 'woke');
    }
    const w = ['w1', 'w2'].map((n) => asyncio.create_task(waiter(n)));
    yield* asyncio.sleep(0);
    event.set();
    event.clear();
    yield* asyncio.gather(...w);
    const cond = asyncio.Condition();
    const box = [];
    function* consume(name) {
      yield* withAsync(cond, function* () {
        yield* cond.wait_for(() => box);
        log(name, box.pop());
      });
    }
    const k = ['k1', 'k2'].map((n) => asyncio.create_task(consume(n)));
    yield* asyncio.sleep(0);
    for (const v of [1, 2]) {
      yield* withAsync(cond, function* () {
        box.push(v);
        cond.notify_all();
      });
      yield* asyncio.sleep(0);
    }
    yield* asyncio.gather(...k);
    const sem = asyncio.Semaphore(2);
    function* use(i) {
      yield* withAsync(sem, function* () {
        log('in', i, sem.locked());
        yield* asyncio.sleep(0.01);
      });
      log('out', i);
    }
    yield* asyncio.gather(...[0, 1, 2, 3].map((i) => use(i)));
  },

  *future_callbacks_and_order(log) {
    const loop = asyncio.get_running_loop();
    const f = loop.create_future();
    const cb = (fut) => log('cb', fut.result());
    f.add_done_callback(cb);
    f.add_done_callback(() => log('cb2'));
    loop.call_soon(log, 'soon1');
    loop.call_later(0.02, log, 'later2');
    loop.call_later(0.01, log, 'later1');
    loop.call_soon_threadsafe(log, 'soon2');
    const h = loop.call_soon(log, 'never');
    h.cancel();
    log('removed', f.remove_done_callback(cb));
    f.add_done_callback(cb);
    f.set_result(5);
    log('set', f.done());
    log('awaited', yield* f);
    try {
      f.set_result(6);
    } catch (error) {
      except(error, asyncio.InvalidStateError);
      log('invalid');
    }
    yield* asyncio.sleep(0.03);
    let n = 0;
    const fired = [];
    loop.call_later(0.02, (v) => fired.push(v), 1);
    while (!fired.length && n < 100000) {
      n++;
      yield* asyncio.sleep(0);
    }
    log('timer not starved', n > 10);
  },

  *as_completed_order(log) {
    function* nap(d) {
      yield* asyncio.sleep(d);
      return d;
    }
    for (const f of $.iter(asyncio.as_completed([nap(0.03), nap(0.01), nap(0.02)]))) log(yield* f);
    try {
      for (const f of $.iter(asyncio.as_completed([nap(1)], kw({ timeout: 0.01 })))) yield* f;
    } catch (error) {
      except(error, asyncio.TimeoutError);
      log('timeout');
    }
  },

  *async_generators(log) {
    const count = (n) =>
      asyncio.agen(
        (function* () {
          try {
            for (let i = 0; i < n; i++) {
              yield* asyncio.sleep(0);
              yield asyncio.item(i);
            }
          } finally {
            yield* asyncio.sleep(0);
            log('closed', n);
          }
        })(),
      );
    function* each(source, body) {
      const iterator = asyncio.aiter(source);
      for (;;) {
        const step = yield* asyncio.anext(iterator);
        if (step.done || body(step.value) === false) return;
      }
    }
    yield* each(count(2), (i) => log('item', i));
    const g = count(5);
    yield* each(g, (i) => (log('item', i), false));
    yield* g.aclose();
    log('after aclose');
    const slow = asyncio.agen(function* () {
      try {
        yield* asyncio.sleep(1);
        yield asyncio.item(1);
      } finally {
        log('slow finally');
      }
    });
    function* consume() {
      yield* each(slow(), (i) => log('never', i));
    }
    const t = asyncio.create_task(consume());
    yield* asyncio.sleep(0.01);
    t.cancel();
    yield* asyncio.wait(new $.PySet([t]));
    log(t.cancelled());
    const echo = asyncio.agen(function* () {
      let x = yield asyncio.item('ready');
      for (;;) {
        try {
          x = yield asyncio.item(x);
        } catch (error) {
          except(error, $.KeyError);
          x = 'thrown';
        }
      }
    });
    const e = echo();
    log(yield* e.__anext__(), yield* e.asend(1), yield* e.athrow($.KeyError('k')));
    yield* e.aclose();
    try {
      yield* e.__anext__();
    } catch (error) {
      except(error, $.StopAsyncIteration);
      log('stopped');
    }
    const abandoned = count(9);
    log(yield* abandoned.__anext__());
    keep.push(abandoned);
  },

  *context_managers(log) {
    const sync = contextlib.contextmanager(function* (name) {
      log('enter', name);
      try {
        yield name;
      } catch (error) {
        except(error, $.KeyError);
        log('swallow', name);
      } finally {
        log('exit', name);
      }
    });
    yield* withSync(sync('a'), function* (v) {
      log('body', v);
    });
    yield* withSync(sync('b'), function* () {
      throw $.KeyError('x');
    });
    try {
      yield* withSync(sync('c'), function* () {
        throw $.ValueError('y');
      });
    } catch (error) {
      log('propagated', except(error, $.ValueError).args);
    }
    const scoped = contextlib.asynccontextmanager(function (name) {
      return asyncio.agen(
        (function* () {
          log('aenter', name);
          try {
            yield asyncio.item(name);
          } finally {
            yield* asyncio.sleep(0);
            log('aexit', name);
          }
        })(),
      );
    });
    function* worker() {
      yield* withAsync(scoped('s'), function* () {
        yield* withSync(contextlib.suppress($.KeyError), function* () {
          throw $.KeyError('z');
        });
        yield* asyncio.sleep(1);
      });
    }
    const t = asyncio.create_task(worker());
    yield* asyncio.sleep(0.01);
    t.cancel();
    yield* asyncio.wait(new $.PySet([t]));
    log(t.cancelled());
    function* callback(tag, ...rest) {
      const named = $.takeKw(rest);
      yield* asyncio.sleep(0);
      log('async callback', tag, named.notify);
    }
    const manager = {
      *__aenter__() {
        log('cm in');
        return 'r';
      },
      *__aexit__(type) {
        log('cm out', type ? type.__name__ : null);
      },
    };
    try {
      yield* withAsync(contextlib.AsyncExitStack(), function* (stack) {
        stack.callback(log, 'sync callback');
        stack.push_async_callback(callback, 'x', kw({ notify: false }));
        log(yield* stack.enter_async_context(manager));
        throw $.ValueError('inside');
      });
    } catch (error) {
      log('stack re-raised', except(error, $.ValueError).args);
    }
    yield* withSync(contextlib.nullcontext(3), function* (n) {
      log(n);
    });
  },
};

const EXPECTED = {
  cancel_during_sleep: ['sleeping', 'cancel True True 2 False', 'cancelled [stop] 2', 'cleanup', 'caller got [stop]', 'True True False w'],
  gather_with_exceptions: ['raised [boom] False', 'ok late', 'sibling True late', 'ok 2', 'ok 1', 'collected [1,ValueError,2]', 'cancel gather True False', 'gather cancelled True False', 'empty []'],
  wait_with_timeouts: ['zero [] [a,b,c]', 'first [a] [b,c]', 'timeout [a,b] [c] False', 'after cancel [c] True', 'empty set [Set of Tasks/Futures is empty.]', 'wait_for CancelledError', 'wait_for ok 0.01'],
  nested_timeouts: ['inner False True 1', 'outer True False 0', 'inner only True False 0', 'outer body continues', 'both at once 0', 'when None False', 'reschedule after [Cannot change state of finished Timeout]', 'rescheduled to now True', 'body runs until first await', 'past deadline'],
  timeout_versus_outside_cancel: ['cancelled wins 1', 'True'],
  shield_keeps_inner: ['outer cancelled False False', 'o True task False', 'inner done', 'value v', 'inner cancel reaches waiter True', 'done passthrough True'],
  queue_handoff: ['put 0 1 True', 'c1 got 0', 'put 1 1 True', 'c2 got 1', 'put 2 1 True', 'c1 got 2', 'joined', 'nowait 1', 'full', 'c2 got z', 'empty True', '[task_done() called too many times]'],
  queue_cancelled_getter_does_not_eat_items: ['b 1', 'True True 0'],
  cancelled_before_it_ever_ran: ['cancel True False False 1', 'after one turn True True', 'result raises [early]'],
  self_cancel_and_uncancel: ['still running 1', 'caught 1 0 0', 'survived', 'uncancel before await 0', 'not cancelled', 'cancelled at return True', 'swallowed False 1'],
  stop_reaches_the_chain: ['leaf cancelled', 'middle cancelled True', 'middle cancelled True', 'True True True'],
  lock_event_condition: ['a locked', 'a released', 'c locked', 'c released', 'locked False True', 'w1 woke', 'w2 woke', 'k1 1', 'k2 2', 'in 0 False', 'in 1 True', 'out 0', 'out 1', 'in 2 True', 'in 3 True', 'out 2', 'out 3'],
  future_callbacks_and_order: ['removed 1', 'set True', 'awaited 5', 'invalid', 'soon1', 'soon2', 'cb2', 'cb 5', 'later1', 'later2', 'timer not starved True'],
  as_completed_order: ['0.01', '0.02', '0.03', 'timeout'],
  async_generators: ['item 0', 'item 1', 'closed 2', 'item 0', 'closed 5', 'after aclose', 'slow finally', 'True', 'ready 1 thrown', 'stopped', '0', 'closed 9'],
  context_managers: ['enter a', 'body a', 'exit a', 'enter b', 'swallow b', 'exit b', 'enter c', 'exit c', 'propagated [y]', 'aenter s', 'aexit s', 'True', 'cm in', 'r', 'cm out ValueError', 'async callback x False', 'sync callback', 'stack re-raised [inside]', '3'],
};

const show = (v) => {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (Array.isArray(v)) return `[${v.map(show).join(',')}]`;
  return String(v);
};

for (const [name, scenario] of Object.entries(SCENARIOS)) {
  test(`asyncio matches CPython 3.13: ${name}`, async () => {
    const trace = [];
    await asyncio.run(scenario((...parts) => trace.push(parts.map(show).join(' '))));
    assert.deepEqual(trace, EXPECTED[name]);
  });
}

test('promises, threads and streams bridge into the loop', async () => {
  let aborted = 0;
  const seen = [];
  const result = await asyncio.run(
    (function* () {
      seen.push(yield* asyncio.fromPromise(new Promise((r) => setTimeout(r, 5, 'resolved'))));
      const hung = asyncio.create_task(
        (function* () {
          yield* asyncio.fromPromise(new Promise(() => {}), () => aborted++);
        })(),
      );
      yield* asyncio.sleep(0.005);
      hung.cancel();
      yield* asyncio.wait(new $.PySet([hung]));
      seen.push(hung.cancelled(), aborted);
      let ran = 0;
      const never = asyncio.create_task(asyncio.to_thread(() => ran++));
      never.cancel();
      yield* asyncio.wait(new $.PySet([never]));
      seen.push(ran, yield* asyncio.to_thread((a, b) => a + b.o.plus, 40, kw({ plus: 2 })));
      try {
        yield* asyncio.start_server(null, '127.0.0.1', 0);
      } catch (error) {
        seen.push(except(error, $.NotImplementedError).args[0].includes('start_server'));
      }
      let fired = false;
      setTimeout(() => (fired = true), 5);
      while (!fired) yield* asyncio.sleep(0);
      return yield* asyncio.sleep(0, 'end');
    })(),
  );
  assert.equal(result, 'end');
  assert.deepEqual(seen, ['resolved', true, 1, 0, 42, true]);
  assert.equal(await asyncio.toPromise(asyncio.sleep(0.001, 'outside')), 'outside');
  assert.equal(asyncio.asyncio.start_unix_server, asyncio.start_unix_server);
  assert.throws(() => asyncio.get_running_loop(), $.RuntimeError);
});

test('threading behaves cooperatively and refuses to block', async () => {
  const names = [];
  const done = threading.Event();
  const worker = threading.Thread(
    kw({
      target: (tag) => {
        names.push(tag, threading.current_thread().name);
        done.set();
      },
      args: $.tup('ran'),
      name: 'bg',
      daemon: true,
    }),
  );
  assert.throws(() => worker.join(), $.RuntimeError);
  worker.start();
  assert.equal(done.is_set(), false);
  assert.equal(done.wait(5), true);
  assert.deepEqual(names, ['ran', 'bg']);
  assert.equal(worker.is_alive(), false);
  assert.equal(threading.current_thread(), threading.main_thread());
  const unset = threading.Event();
  assert.equal(unset.wait(0), false);
  assert.throws(() => unset.wait(1), $.RuntimeError);
  const lock = threading.Lock();
  assert.equal(lock.__enter__(), true);
  assert.equal(lock.acquire(kw({ blocking: false })), false);
  assert.throws(() => lock.acquire(), $.RuntimeError);
  lock.__exit__();
  const again = threading.RLock();
  again.acquire();
  again.acquire();
  again.release();
  again.release();
  let fired = 0;
  const timer = threading.Timer(0.005, () => fired++);
  const cancelled = threading.Timer(0.005, () => (fired += 100));
  timer.start();
  cancelled.start();
  cancelled.cancel();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(fired, 1);
  assert.equal(timer.is_alive(), false);
});

test('httpx.URL matches httpx 0.29', () => {
  const rows = [
    ['http://LocalHost:11434/v1', 'http://localhost:11434/v1', 'http', 'localhost', 11434, 'localhost:11434', '/v1', 'http://localhost:11434/models', 'http://localhost:11434/models', 'http://localhost:11434/', 'http://localhost:11434/v1'],
    ['http://[::1]:8000/a/b/', 'http://[::1]:8000/a/b/', 'http', '::1', 8000, '[::1]:8000', '/a/b/', 'http://[::1]:8000/a/b/models', 'http://[::1]:8000/models', 'http://[::1]:8000/', 'http://[::1]:8000/a/b/'],
    ['https://user:pw@host.com:443/a%20b?q=%20 x', 'https://user:pw@host.com/a%20b?q=%20%20x', 'https', 'host.com', null, 'host.com', '/a b', 'https://user:pw@host.com/models', 'https://user:pw@host.com/models', 'https://user:pw@host.com/', 'https://user:pw@host.com/a%20b?q=%20%20x'],
    ['localhost:11434', 'localhost:11434', 'localhost', '', null, '', '11434', 'models', '/models', 'localhost:/', 'http://h.com/v1/11434'],
    ['/v1/models', '/v1/models', '', '', null, '', '/v1/models', '/v1/models', '/models', '/', 'http://h.com/v1/v1/models'],
    ['http://ex\u00e4mple.com/p', 'http://xn--exmple-cua.com/p', 'http', 'ex\u00e4mple.com', null, 'xn--exmple-cua.com', '/p', 'http://xn--exmple-cua.com/models', 'http://xn--exmple-cua.com/models', 'http://xn--exmple-cua.com/', 'http://xn--exmple-cua.com/p'],
    ['HTTP://A.COM:0080', 'http://a.com:80', 'http', 'a.com', 80, 'a.com:80', '/', 'http://a.com/models', 'http://a.com/models', 'http://a.com/', 'http://a.com:80'],
    ['http://a.com/a/./b/../c', 'http://a.com/a/c', 'http', 'a.com', null, 'a.com', '/a/c', 'http://a.com/a/models', 'http://a.com/models', 'http://a.com/', 'http://a.com/a/c'],
    ['http://evil.com\\@good.com', 'http://evil.com%5C@good.com', 'http', 'good.com', null, 'good.com', '/', 'http://evil.com%5C@good.com/models', 'http://evil.com%5C@good.com/models', 'http://evil.com%5C@good.com/', 'http://evil.com%5C@good.com'],
  ];
  for (const [input, ...expected] of rows) {
    const u = httpx.URL(input);
    const got = [
      String(u),
      u.scheme,
      u.host,
      u.port,
      new TextDecoder().decode(u.netloc),
      u.path,
      String(u.join('models')),
      String(u.join('/models')),
      String(u.copy_with(kw({ path: '/', query: null, fragment: null }))),
      String(httpx.Client(kw({ base_url: 'http://h.com/v1' })).build_request('GET', input).url),
    ];
    assert.deepEqual(got, expected, input);
  }
  for (const bad of ['http://a.com:abc', 'http://999.1.1.1/', 'http://[zz]/', 'a\nb', 'http://01.2.3.4/']) assert.throws(() => httpx.URL(bad), httpx.InvalidURL, bad);
});

const serve = async () => {
  const log = { hits: [], closed: [] };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      log.hits.push(req.url);
      res.on('close', () => log.closed.push([req.url, res.writableFinished]));
      if (req.url.startsWith('/echo')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() }));
      } else if (req.url === '/sse') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const parts = ['data: one\r', '\ndata: tw', 'o\n\ndata: \u00e9', 'x\u2028y\ndata: [DONE]\n', 'tail'];
        const next = () => {
          if (!parts.length) return res.end();
          res.write(parts.shift());
          setTimeout(next, 5);
        };
        next();
      } else if (req.url === '/stall') {
        res.writeHead(200);
        res.write('start\n');
      } else if (req.url === '/cut') {
        res.writeHead(200, { 'content-length': '100' });
        res.write('abc');
        setTimeout(() => res.destroy(), 10);
      } else if (req.url === '/drop') req.socket.destroy();
      else if (req.url === '/missing') {
        res.writeHead(404, { 'retry-after': '3' });
        res.end('not json');
      } else if (req.url === '/moved') {
        res.writeHead(301, { location: '/echo' });
        res.end();
      } else if (req.url !== '/never') res.end('ok');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dead = await new Promise((r) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => r(port));
    });
  });
  const close = () => {
    server.closeAllConnections();
    server.close();
  };
  return { base: `http://127.0.0.1:${server.address().port}`, dead, log, close };
};

const raises = function* (call, Kind) {
  try {
    yield* call();
  } catch (error) {
    return except(error, Kind);
  }
  assert.fail(`${Kind.__name__} was not raised`);
};

test('httpx requests, responses, streams and errors', async () => {
  const { base, dead, close } = await serve();
  try {
    await asyncio.run(
      (function* () {
        const c = httpx.AsyncClient(kw({ timeout: httpx.Timeout(2.0), headers: D({ 'user-agent': 'freefall-test' }) }));
        let r = yield* c.post(`${base}/echo`, kw({ json: D({ a: 1, b: '\u00e9' }), headers: D({ 'X-K': 'v' }) }));
        const echo = r.json();
        assert.deepEqual(
          [r.status_code, r.reason_phrase, r.is_success, echo.getitem('method'), echo.getitem('body'), echo.getitem('headers').get('user-agent'), echo.getitem('headers').get('x-k'), echo.getitem('headers').get('content-type')],
          [200, 'OK', true, 'POST', '{"a":1,"b":"\u00e9"}', 'freefall-test', 'v', 'application/json'],
        );
        r = yield* c.head(`${base}/echo`, kw({ timeout: httpx.Timeout(1.0) }));
        yield* r.aclose();
        assert.deepEqual([r.status_code, r.content.length, r.headers.get_list('connection', kw({ split_commas: true })).length], [200, 0, 1]);
        r = yield* c.post(`${base}/echo`, kw({ data: D({ a: 'b c' }), files: D({ file: $.tup('audio.wav', new TextEncoder().encode('RIFF'), 'audio/wav') }) }));
        assert.match(r.json().getitem('body'), /name="a"\r\n\r\nb c[^]*filename="audio.wav"\r\nContent-Type: audio\/wav\r\n\r\nRIFF/);
        r = yield* c.send(c.build_request('GET', `${base}/sse`), kw({ stream: true }));
        assert.throws(() => r.content, httpx.ResponseNotRead);
        const lines = r.aiter_lines();
        const got = [];
        for (;;) {
          const step = yield* asyncio.anext(lines);
          if (step.done) break;
          got.push(step.value);
          if (step.value === 'data: [DONE]') break;
        }
        for (;;) {
          const step = yield* asyncio.anext(lines);
          if (step.done) break;
          got.push(`after ${step.value}`);
        }
        yield* r.aclose();
        assert.deepEqual(got, ['data: one', 'data: two', '', 'data: \u00e9x', 'y', 'data: [DONE]', 'after tail']);
        r = yield* c.get(`${base}/missing`);
        assert.throws(
          () => r.raise_for_status(),
          (e) => e instanceof httpx.HTTPStatusError && e.response === r && e.__str__().startsWith(`Client error '404 Not Found' for url '${base}/missing'\n`),
        );
        assert.equal(r.headers.get('Retry-After'), '3');
        assert.throws(() => r.json(), $.ValueError);
        r = yield* c.get(`${base}/moved`);
        assert.deepEqual([r.status_code, r.is_redirect, r.headers.get('location')], [301, true, '/echo']);
        r = yield* c.get(`${base}/moved`, kw({ follow_redirects: true }));
        assert.deepEqual([r.status_code, String(r.url)], [200, `${base}/echo`]);
        yield* raises(() => c.get(`${base}/never`, kw({ timeout: 0.1 })), httpx.ReadTimeout);
        const stalled = yield* raises(() => c.get(`${base}/stall`, kw({ timeout: 0.1 })), httpx.TimeoutException);
        assert.equal(stalled.__class__.__name__, 'ReadTimeout');
        yield* raises(() => c.get(`${base}/cut`), httpx.RemoteProtocolError);
        yield* raises(() => c.get(`${base}/drop`), httpx.RemoteProtocolError);
        const refused = yield* raises(() => c.get(`http://127.0.0.1:${dead}/`), httpx.ConnectError);
        assert.ok(refused instanceof httpx.TransportError && refused instanceof httpx.HTTPError);
        yield* raises(() => c.get('localhost:1/x'), httpx.UnsupportedProtocol);
        yield* c.aclose();
        assert.equal(c.is_closed, true);
        yield* raises(() => c.get(base), $.RuntimeError);
        assert.throws(() => httpx.Client().get(base), $.NotImplementedError);
      })(),
    );
  } finally {
    close();
  }
});

test('cancelling a task aborts its HTTP request', async () => {
  const { base, log, close } = await serve();
  try {
    await asyncio.run(
      (function* () {
        const c = httpx.AsyncClient(kw({ timeout: null }));
        function* settle(task) {
          yield* asyncio.wait(new $.PySet([task]));
          yield* asyncio.sleep(0.05);
          assert.equal(task.cancelled(), true);
        }
        let task = asyncio.create_task(c.get(`${base}/never`));
        yield* asyncio.sleep(0.1);
        task.cancel();
        yield* settle(task);
        assert.deepEqual(log.closed.splice(0), [['/never', false]]);

        log.hits.length = 0;
        task = asyncio.create_task(c.get(`${base}/never`));
        yield* asyncio.sleep(0);
        task.cancel();
        yield* settle(task);
        assert.deepEqual(log.hits, []);

        const lines = [];
        task = asyncio.create_task(
          (function* () {
            yield* withAsync(c.stream('GET', `${base}/stall`), function* (response) {
              const stream = response.aiter_lines();
              for (;;) {
                const step = yield* asyncio.anext(stream);
                if (step.done) break;
                lines.push(step.value);
              }
            });
          })(),
        );
        yield* asyncio.sleep(0.1);
        task.cancel();
        yield* settle(task);
        assert.deepEqual([lines, log.closed.splice(0)], [['start'], [['/stall', false]]]);

        yield* raises(
          () =>
            withAsync(asyncio.timeout(0.1), function* () {
              yield* c.get(`${base}/never`);
            }),
          asyncio.TimeoutError,
        );
        yield* asyncio.sleep(0.05);
        assert.deepEqual(log.closed.splice(0), [['/never', false]]);
        assert.equal(c._active.size, 0);
        yield* c.aclose();
      })(),
    );
  } finally {
    close();
  }
});
