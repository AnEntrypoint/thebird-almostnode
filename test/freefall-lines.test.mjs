import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../desktop/freefall/lines.js';

test('each step of freefall is read as it is written', () => {
  const steps = [
    ['click 412 88', { verb: 'click', at: [412, 88], button: 'left', times: 1 }],
    ['click 412, 88 right', { verb: 'click', at: [412, 88], button: 'right', times: 1 }],
    ['click(4 8) x2', { verb: 'click', at: [4, 8], button: 'left', times: 2 }],
    ['double 4 8', { verb: 'click', at: [4, 8], button: 'left', times: 2 }],
    ['right_click 4 8', { verb: 'click', at: [4, 8], button: 'right', times: 1 }],
    ['drag 1 2 3 4', { verb: 'drag', at: [1, 2], to: [3, 4] }],
    ['scroll 1 2 0 -240', { verb: 'scroll', at: [1, 2], by: [0, -240] }],
    [String.raw`type "a \"b\"\n\\c"`, { verb: 'type', text: 'a "b"\n\\c' }],
    ['type no quotes', { verb: 'type', text: 'no quotes' }],
    ['press Ctrl + Shift + S', { verb: 'press', keys: ['ctrl', 'shift', 's'] }],
    ['press ctrl++', { verb: 'press', keys: ['ctrl', '+'] }],
    ['hold shift', { verb: 'hold', key: 'shift' }],
    ['release mouse', { verb: 'release', button: 'left' }],
    ['wait 999999', { verb: 'wait', ms: 10000 }],
    ['open "/workspace/a b.txt"', { verb: 'open', name: '/workspace/a b.txt' }],
    ['say "hello"', { verb: 'none' }],
    ['press #3', { verb: 'click', n: 3, button: 'left', times: 1 }],
    ['focus #1', { verb: 'click', n: 1, button: 'left', times: 1 }],
    ['type #2 "a b"', { verb: 'type', n: 2, text: 'a b' }],
  ];
  for (const [line, step] of steps) assert.deepEqual(parse(line), step, line);
});

test('a line that cannot be done is refused with the reason', () => {
  for (const line of ['', 'fly 1 2', 'click 1', 'click one two', 'drag 1 2 3', 'click #4']) assert.throws(() => parse(line), /^Error: bad_command: /, line);
});
