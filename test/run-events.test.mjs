import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRunEvents, degenerate, rankModels } from '../web/run-events.js';

test('a repeated line is degenerate, normal prose is not', () => {
  assert.equal(degenerate(Array.from({ length: 12 }, () => 'the same line again').join('\n')), true);
  assert.equal(degenerate('Read the file, then edit the function.\nRun the tests.\nAll green.'), false);
});

test('a repeated chunk in a long tail is degenerate', () => {
  const chunk = 'and then we loop over the same words, ';
  assert.equal(degenerate(chunk.repeat(60)), true);
});

test('models rank strongest first across families', () => {
  assert.deepEqual(rankModels(['tiny-mini', 'gpt-4o', 'claude-opus-5-5', 'gemini-flash']).slice(0, 2), ['claude-opus-5-5', 'gpt-4o']);
});

test('tool calls, retries and file writes land in the log with the current step', () => {
  const log = createRunEvents();
  const seen = [];
  log.subscribe((view) => seen.push(view.step));
  log.record({ type: 'tool_start', id: 'c1', name: 'write_file', input: { path: '/workspace/a.txt' } });
  log.record({ type: 'tool_end', id: 'c1', name: 'write_file', content: 'wrote 3 bytes', isError: false });
  log.record({ type: 'transport.retry', attempt: 1, waitMs: 2000, error: 'HTTP 429' });
  log.record({ type: 'transport.fallback', from: 'a', to: 'b', reason: 'Key limit exceeded' });
  log.record({ type: 'turn_end', stopReason: 'end_turn' });
  const view = log.snapshot();
  assert.deepEqual(view.entries.map((e) => e.kind), ['tool', 'tool-result', 'file', 'wait', 'fallback', 'turn']);
  assert.equal(view.entries.find((e) => e.kind === 'file').path, '/workspace/a.txt');
  assert.equal(view.entries.find((e) => e.kind === 'wait').seconds, 2);
  assert.equal(view.step, 'idle');
  assert.ok(seen.includes('running write_file') && seen.includes('waiting'));
});

test('ranking prefers the newest model of the strongest family and skips batch, alias and image variants', () => {
  const ids = ['anthropic/claude-opus-4.8', 'anthropic/claude-opus-5.5:batch', 'anthropic/claude-opus-5.5', '~anthropic/claude-opus-latest', 'anthropic/claude-opus-5', 'openai/gpt-5.6-luna-pro', 'google/gemini-3-pro-image', 'anthropic/claude-sonnet-5.5'];
  assert.deepEqual(rankModels(ids).slice(0, 3), ['anthropic/claude-opus-5.5', 'anthropic/claude-opus-5', 'anthropic/claude-opus-4.8']);
});

test('the log keeps only the latest entries', () => {
  const log = createRunEvents();
  for (let i = 0; i < 350; i++) log.record({ type: 'warning', text: 'w' + i });
  assert.equal(log.snapshot().entries.length, 300);
  assert.equal(log.snapshot().entries[0].detail, 'w50');
});