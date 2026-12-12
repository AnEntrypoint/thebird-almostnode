import { test } from 'node:test';
import assert from 'node:assert/strict';
import { link } from '../web/rpc.js';

const pair = (left = {}, right = {}) => {
  const { port1, port2 } = new MessageChannel();
  const a = link(port1, left);
  const b = link(port2, right);
  return { a, b, end: () => { port1.close(); port2.close(); } };
};

test('a call reaches the other side by name and its value comes back', async () => {
  const { a, end } = pair({}, { add: (x, y) => x + y, async slow() { return 'late'; } });
  assert.equal(await a.add(2, 3), 5);
  assert.equal(await a.slow(), 'late');
  end();
});

test('both sides call each other through the same link', async () => {
  const { a, b, end } = pair({ ping: () => 'a' }, { ping: () => 'b' });
  assert.deepEqual([await a.ping(), await b.ping()], ['b', 'a']);
  end();
});

test('a failure arrives as an error with the message, and a missing name says so', async () => {
  const { a, end } = pair({}, { boom() { throw new Error('nope'); } });
  await assert.rejects(a.boom(), /nope/);
  await assert.rejects(a.missing(), /no such call: missing/);
  end();
});

test('post is a call with no reply', async () => {
  const seen = [];
  const { a, end } = pair({}, { note: (text) => seen.push(text) });
  a.post.note('x');
  await a.call('note', ['y']);
  assert.deepEqual(seen, ['x', 'y']);
  end();
});

test('an abort signal as the last argument cancels the call on both sides', async () => {
  let inner = null;
  const { a, end } = pair({}, { wait() { inner = this.signal; return new Promise(() => {}); } });
  const controller = new AbortController();
  const waiting = a.wait(1, controller.signal);
  await new Promise((resolve) => setTimeout(resolve, 20));
  controller.abort();
  await assert.rejects(waiting, (error) => error.cancelled === true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(inner.aborted, true);
  await assert.rejects(a.wait(2, controller.signal), (error) => error.cancelled === true);
  end();
});

test('close rejects what is pending, or settles the calls named in settle', async () => {
  const { a, end } = pair({}, { hang: () => new Promise(() => {}) });
  const first = a.hang();
  const second = a.hang();
  a.close(new Error('gone'), { [second.id]: 'kept' });
  await assert.rejects(first, /gone/);
  assert.equal(await second, 'kept');
  end();
});

test('a gate holds outgoing calls until it opens', async () => {
  const { port1, port2 } = new MessageChannel();
  let open;
  const a = link(port1, {}, { gate: new Promise((resolve) => { open = resolve; }) });
  link(port2, { hi: () => 'hello' });
  let answered = false;
  const result = a.hi().then((value) => { answered = value; });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(answered, false);
  open();
  await result;
  assert.equal(answered, 'hello');
  port1.close();
  port2.close();
});
