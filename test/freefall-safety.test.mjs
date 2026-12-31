import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as $ from '../web/freefall/py/rt.js';
import { environ } from '../web/freefall/py/os.js';
import '../web/freefall/app/index.js';
import * as json from '../web/freefall/py/json.js';
import { Brain } from '../web/freefall/app/brain/loop.js';
import { Usage } from '../web/freefall/app/live/base.js';
import { Provider } from '../web/freefall/app/providers/base.js';
import { _arg } from '../web/freefall/app/providers/vercel.js';
import { Image, ImageDraw } from '../web/freefall/py/pil.js';
import { _mix_wav, resample } from '../web/freefall/app/audio/sources.js';
import { MODULES as TIPS } from '../web/freefall/app/brain/tips/__init__.js';
import { ChangeGate } from '../web/freefall/app/capture/gate.js';
import { Command } from '../web/freefall/app/commands.js';
import { redact } from '../web/freefall/app/redact.js';
import { load_config } from '../web/freefall/app/config.js';
import { make_backend } from '../web/freefall/app/live/__init__.js';
import { SafetyGate, ansi_c_spells_command } from '../web/freefall/app/safety/gate.js';
import { ScrubbedStream, forget_all, remember, scrub_secrets } from '../web/freefall/app/typed_text.js';

const gate = () => SafetyGate($.kw({ platform: 'macos' }));
const typed = (text) => gate().rule_check(Command('type', $.dictOf(['text', text]), $.kw({ raw: '' })));

test('the gate reads $\'...\' inside substitutions and here-documents as bash does', () => {
  const cases = [
    ['cat <<E\n5$\'\nE\n$\'\\x73\'udo ls', 'deny'],
    ['cat <<E\n5$\' $( $\'\\x73\'udo ls )\nE', 'deny'],
    ['cat <<EOF\n$( $\'\\x73\'udo ls )\nEOF', 'deny'],
    ['cat <<\'EOF\'\n$\'\nEOF\necho "$($\'\\x73\'udo ls)"', 'deny'],
    ['echo $((1<<2))\n$\'\\x73\'udo ls', 'deny'],
    ['echo "$\'" "$($\'\\x73\'udo ls)"', 'deny'],
    ['"${x:-$\'\\x72\'m}" -rf /', 'confirm'],
  ];
  for (const [text, action] of cases) assert.equal(typed(text)?.action, action, JSON.stringify(text));
  assert.equal(ansi_c_spells_command('$\'\\x73\'udo'), true);
  assert.equal(ansi_c_spells_command('echo $\'It\\x27s done\''), false);
});

test('a typed password is replaced by its placeholder, not by "undefined"', () => {
  forget_all();
  remember('Tr0ub4dor&3xyz', 'password');
  assert.equal(scrub_secrets('type Tr0ub4dor&3xyz'), 'type [typed 14 chars: password]');
  assert.equal(scrub_secrets('status: Tr0ub4dor&3xyz was refused'), 'status: [typed 14 chars: password] was refused');
  forget_all();
});

test('proxy passwords from the environment are redacted, raw and percent-decoded', () => {
  const [head, tail] = ['synthetic', 'proxy-pass'];
  environ.set('SOCKS_PROXY', `socks5://user:${head}%2F${tail}@127.0.0.1:9`);
  try {
    assert.equal(redact(`auth failed: ${head}/${tail} and ${head}%2F${tail}`), 'auth failed: [redacted] and [redacted]');
  } finally {
    environ.delete('SOCKS_PROXY');
  }
});

const screen = (extra) => {
  const im = Image.new('RGB', $.tup(1280, 800), $.tup(246, 246, 246));
  const d = ImageDraw.Draw(im);
  d.rectangle($.tup(0, 0, 240, 800), $.kw({ fill: $.tup(238, 238, 242) }));
  d.rectangle($.tup(250, 214, 264, 228), $.kw({ outline: $.tup(60, 60, 60) }));
  if (extra) d.rectangle($.tup(253, 219, 261, 223), $.kw({ fill: $.tup(20, 120, 255) }));
  return im;
};

test('the change gate sees a change the thumbnail mean averages away', () => {
  const same = ChangeGate($.kw({ heartbeat_s: 2 }));
  assert.deepEqual([...same.check(screen(false), 0)].slice(0, 2), [true, true]);
  assert.deepEqual([...same.check(screen(false), 0.5)], [false, false, 0]);
  assert.deepEqual([...same.check(screen(false), 2)].slice(0, 2), [true, false]);
  const small = ChangeGate();
  small.check(screen(false), 0);
  const [keep, changed, score] = small.check(screen(true), 0.25);
  assert.deepEqual([keep, changed, score < 1.5], [true, true, true]);
});

test('PIL reduce rounds as Pillow does', () => {
  const im = new Image.Image('L', 5, 3, Uint8Array.of(0, 10, 200, 3, 7, 20, 31, 90, 4, 8, 255, 0, 1, 2, 9));
  assert.deepEqual([...im.reduce(2).tobytes()], [15, 74, 8, 128, 2, 9]);
  assert.deepEqual([...im.reduce($.tup(3, 2)).tobytes()], [58, 6, 85, 6]);
  assert.deepEqual([...new Image.Image('L', 3, 1, Uint8Array.of(0, 1, 1)).reduce($.tup(3, 1)).tobytes()], [0]);
});

test('cancelling stereo channels are recovered the way upstream does it', () => {
  const pcm = (samples) => new Uint8Array(Int16Array.from(samples).buffer);
  for (const [frame, expected] of [
    [[3600, -3600], 3600],
    [[-3600, 3600], -3600],
    [[2400, -2284], 2400],
    [[2400, -2282], 59],
    [[1000, -900], 1000],
    [[1000, -899], 50],
    [[-23, -14], -19],
  ]) {
    const data = pcm(Array.from({ length: 480 }, () => frame).flat());
    const mixed = _mix_wav(data, frame.length, 16000);
    assert.deepEqual([...mixed], [...pcm(Array(480).fill(expected))], JSON.stringify(frame));
  }
});

test('a scrubbed stream still forwards the calls it does not wrap', () => {
  let flushed = 0;
  const stream = ScrubbedStream({ write: () => 0, flush: () => ++flushed, isatty: () => true });
  stream.flush();
  assert.equal(flushed, 1);
  assert.equal(stream.isatty(), true);
});

test('a whole number is accepted for a float setting', () => {
  environ.set('FREEFALL_RISK_THRESHOLD', '1');
  environ.set('FREEFALL_HEARTBEAT_S', '4.5');
  try {
    const cfg = load_config();
    assert.deepEqual([cfg.risk_threshold, cfg.heartbeat_s], [1, 4.5]);
  } finally {
    environ.delete('FREEFALL_RISK_THRESHOLD');
    environ.delete('FREEFALL_HEARTBEAT_S');
  }
});

test('every Live provider the config can name is part of the translation', () => {
  for (const spec of ['gemini-live:m', 'gemini-duplex:m', 'openai-realtime:m', 'qwen:m', 'fake:m']) {
    try {
      make_backend(spec, load_config());
    } catch (error) {
      assert.doesNotMatch(String($.str($.exc(error))), /No module named|not available/, spec);
    }
  }
});

test('the planner tips are loaded', () => {
  assert.equal(TIPS.length, 6);
});

test('a slice assignment with a step fills every other place', () => {
  const pcm = new Uint8Array(Int16Array.of(3, 30, 50, 6, 60, 80).buffer);
  assert.deepEqual([...new Int16Array(resample(pcm, 24000, 16000).buffer)], [3, 40, 6, 70]);
});

test('no generated default reads itself', () => {
  const app = fileURLToPath(new URL('../web/freefall/app', import.meta.url));
  const found = [];
  for (const name of readdirSync(app, { recursive: true })) {
    if (!name.endsWith('.js')) continue;
    for (const match of readFileSync(join(app, name), 'utf8').matchAll(/if \(([\w$]+) === undefined\) \1 = \1;/g)) found.push(`${name}: ${match[1]}`);
  }
  assert.deepEqual(found, []);
});

test('a frame stamped with a whole second is still compared with its table read', () => {
  const frame = { meta: $.dictOf(['captured', $.float('2.0')]) };
  assert.equal(Brain._table_ahead(frame, { read_t: 2.3 }), 2.3);
  assert.equal(Brain._table_ahead(frame, { read_t: 1.95 }), null);
});

test('json reads control characters only when not strict, with CPython errors', () => {
  const event = '{"a": "first \n\n  third"}';
  assert.equal(json.loads(event, $.kw({ strict: false })).get('a'), 'first \n\n  third');
  for (const [text, message, at] of [
    ['"a\nb"', 'Invalid control character at', 2],
    ['"abc', 'Unterminated string starting at', 0],
    ['"a\\x"', 'Invalid \\escape', 2],
    ['"a\\u12"', 'Invalid \\uXXXX escape', 3],
    ['{"a": "x\\', 'Unterminated string starting at', 6],
  ])
    assert.throws(() => json.loads(text), (error) => error.msg === message && error.pos === at, JSON.stringify(text));
});

test('a subclass inherits a class attribute that JavaScript functions also have', () => {
  const Base = $.cls(class Base extends $.PyObject {});
  $.classattr(Base, 'name', 'stub');
  const Sub = $.cls(class Sub extends Base {});
  assert.deepEqual([Sub.name, Sub().name, Sub.__name__], ['stub', 'stub', 'Sub']);
});

test('live usage adds up over the dataclass fields', () => {
  const usage = Usage($.kw({ in_text: 3, out_audio: 4 }));
  usage.add(Usage($.kw({ in_text: 2 })));
  assert.deepEqual([usage.in_text, usage.out_audio, usage.total()], [5, 4, 9]);
});

test('a runtime-checkable protocol accepts any object with its members', () => {
  assert.equal($.isinstance({ name: 'x', supports_images: true, supports_audio_in: false, stream() {} }, Provider), true);
  assert.equal($.isinstance({ name: 'x', stream() {} }, Provider), false);
});

test('a fractional tool argument is written as a number', () => {
  assert.deepEqual([_arg(4.5), _arg(4), _arg(true)], ['4.5', '4', 'true']);
});
