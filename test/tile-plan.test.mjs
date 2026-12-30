import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRID, computeLayout, defaultState, describeLayout, followTerminal, planGrid, pxOf, reduceLayout, stackLayout } from '../web/tile-plan.js';

const tiles = (...ids) => ids.map((id) => ({ id }));
const TERM = 'term:primary';
const SET = tiles(TERM, 'panel:weather', 'panel:widget', 'panel:status');

const assertClean = (state, set = SET) => {
  const d = describeLayout(state, set);
  assert.equal(d.overlaps, 0, 'no overlap');
  assert.equal(d.terminalVisible, true, 'terminal visible');
  for (const t of d.tiles) {
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= GRID && t.y + t.h <= GRID, 'inside the grid: ' + t.id);
  }
  return d;
};

test('the default layout places every visible tile with no overlap and fills the grid', () => {
  for (let n = 1; n <= 12; n++) {
    const set = Array.from({ length: n }, (_, i) => ({ id: i === 0 ? TERM : 'panel:p' + i }));
    const d = assertClean(defaultState(), set);
    assert.equal(d.tiles.length, n);
    const area = d.tiles.reduce((sum, t) => sum + t.w * t.h, 0);
    assert.equal(area, GRID * GRID, 'tiles cover the grid for ' + n);
  }
});

test('planGrid splits the grid into whole units that sum exactly', () => {
  for (let n = 1; n <= 9; n++) {
    const rects = Object.values(planGrid(Array.from({ length: n }, (_, i) => 'x' + i), null));
    assert.equal(rects.reduce((s, r) => s + r.w * r.h, 0), GRID * GRID);
  }
});

test('place puts a tile at the given rectangle and nothing else moves onto it', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 12, h: 24 }, SET);
  s = reduceLayout(s, { action: 'place', id: 'panel:weather', x: 12, y: 0, w: 12, h: 8 }, SET);
  const d = assertClean(s);
  const weather = d.tiles.find((t) => t.id === 'panel:weather');
  assert.deepEqual([weather.x, weather.y, weather.w, weather.h], [12, 0, 12, 8]);
});

test('place over an occupied area is refused and names the tile', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 12, h: 24 }, SET);
  assert.throws(() => reduceLayout(s, { action: 'place', id: 'panel:weather', x: 6, y: 0, w: 12, h: 12 }, SET), /conflict|overlaps|panel:weather/);
});

test('the terminal cannot be hidden or made smaller than the minimum', () => {
  const s = defaultState();
  assert.throws(() => reduceLayout(s, { action: 'hide', id: TERM }, SET), /stays visible/);
  assert.throws(() => reduceLayout(s, { action: 'place', id: TERM, x: 0, y: 0, w: 4, h: 4 }, SET), /at least/);
});

test('size changes a tile keeping its corner, and hide and show re-flow the rest', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 12, h: 24 }, SET);
  s = reduceLayout(s, { action: 'size', id: TERM, w: 10, h: 24 }, SET);
  assertClean(s);
  s = reduceLayout(s, { action: 'hide', id: 'panel:weather' }, SET);
  const hidden = describeLayout(s, SET);
  assert.ok(!hidden.tiles.some((t) => t.id === 'panel:weather'));
  assertClean(s);
  s = reduceLayout(s, { action: 'show', id: 'panel:weather' }, SET);
  assert.ok(describeLayout(s, SET).tiles.some((t) => t.id === 'panel:weather'));
  assertClean(s);
});

test('split puts two tiles side by side or stacked with no overlap', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 24, h: 24 }, SET);
  s = reduceLayout(s, { action: 'split', id: TERM, with: 'panel:weather', dir: 'row', ratio: 0.25 }, SET);
  const d = assertClean(s);
  const a = d.tiles.find((t) => t.id === TERM);
  const b = d.tiles.find((t) => t.id === 'panel:weather');
  assert.equal(a.w + b.w, GRID);
  assert.equal(b.x, a.x + a.w);
});

test('tabs stack tiles in one area with the terminal active, and only the active tab shows', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 12, h: 24 }, SET);
  s = reduceLayout(s, { action: 'tabs', ids: [TERM, 'panel:weather'] }, SET);
  const d = assertClean(s);
  assert.equal(d.tiles.filter((t) => t.members.length > 1 || t.id === TERM).length >= 1, true);
  assert.equal(d.tiles.some((t) => t.id === 'panel:weather'), false, 'inactive tab is not a visible tile');
  assert.throws(() => reduceLayout(s, { action: 'tabs', ids: ['panel:weather', TERM], active: 'panel:weather' }, SET), /terminal/);
});

test('grid repacks every visible tile into equal cells with the chosen columns', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 6, h: 6 }, SET);
  s = reduceLayout(s, { action: 'grid', columns: 2 }, SET);
  const d = assertClean(s);
  assert.equal(d.tiles.length, 4);
  const tops = new Set(d.tiles.map((t) => t.y));
  assert.equal(tops.size, 2);
});

test('grid repacks grouped tab members too, so none is left unplaced', () => {
  let s = reduceLayout(defaultState(), { action: 'tabs', ids: [TERM, 'panel:weather'], active: TERM }, SET);
  s = reduceLayout(s, { action: 'grid', columns: 2 }, SET);
  const d = assertClean(s);
  assert.deepEqual(d.unplaced, []);
  assert.equal(d.tiles.length, SET.length - 0);
});

test('fullscreen shows one tile over the whole grid and leaving restores the layout', () => {
  let s = reduceLayout(defaultState(), { action: 'fullscreen', id: 'panel:weather' }, SET);
  const d = describeLayout(s, SET);
  assert.equal(d.tiles.length, 1);
  assert.deepEqual([d.tiles[0].w, d.tiles[0].h], [GRID, GRID]);
  s = reduceLayout(s, { action: 'fullscreen', id: '' }, SET);
  assert.equal(describeLayout(s, SET).tiles.length, SET.length);
});

test('state survives a JSON round trip, as a refresh would', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 12, h: 24 }, SET);
  s = reduceLayout(s, { action: 'hide', id: 'panel:status' }, SET);
  const restored = JSON.parse(JSON.stringify(s));
  assert.deepEqual(describeLayout(restored, SET), describeLayout(s, SET));
});

test('computeLayout ignores tiles that are not on the page', () => {
  const d = computeLayout({ ...defaultState(), rects: { 'panel:gone': { x: 0, y: 0, w: 24, h: 24 } } }, tiles(TERM));
  assert.equal(d.placed.length, 1);
});
test('size keeps the corner, and order sets the auto placement order', () => {
  let s = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 0, y: 0, w: 12, h: 24 }, SET);
  s = reduceLayout(s, { action: 'size', id: TERM, w: 10, h: 20 }, SET);
  const term = describeLayout(s, SET).tiles.find((t) => t.id === TERM);
  assert.deepEqual([term.x, term.y, term.w, term.h], [0, 0, 10, 20]);
  s = reduceLayout(s, { action: 'order', ids: ['panel:status', 'panel:weather'] }, SET);
  assert.deepEqual(s.order.slice(0, 2), ['panel:status', 'panel:weather']);
  assertClean(s);
});

test('a tile rectangle in pixels is never negative, even in an area smaller than the gap', () => {
  const rect = { x: 12, y: 0, w: 12, h: 24 };
  assert.deepEqual(pxOf(rect, { left: 8, top: 44, width: 1264, height: 712 }, 8), { left: 644, top: 48, width: 624, height: 704 });
  for (const size of [0, 1, 7, 8]) {
    const px = pxOf(rect, { left: 8, top: 44, width: size, height: size }, 8);
    assert.ok(px.width >= 0 && px.height >= 0, JSON.stringify(px));
  }
});

test('activate brings a tab of a group to the front and explains a tile in no group or a group led by the terminal', () => {
  let state = reduceLayout(defaultState(), { action: 'tabs', ids: ['panel:weather', 'panel:widget'] }, SET);
  state = reduceLayout(state, { action: 'activate', id: 'panel:widget' }, SET);
  assert.equal(state.tabs[0].active, 'panel:widget');
  assert.throws(() => reduceLayout(state, { action: 'activate', id: TERM }, SET), /activate brings one tab of a tab group to the front, and term:primary is in no tab group: it already shows in its own tile/);
  const withTerminal = reduceLayout(defaultState(), { action: 'tabs', ids: [TERM, 'panel:status'] }, SET);
  assert.throws(() => reduceLayout(withTerminal, { action: 'activate', id: 'panel:status' }, SET), /the terminal is always the active tab of its group/);
});

test('a new terminal tab takes the place of the terminal before it, ahead of the panels', () => {
  const first = computeLayout(defaultState(), tiles('panel:observability', 'term:tab-2'));
  assert.deepEqual(first.placed.map((tile) => [tile.id, tile.rect.x]), [['term:tab-2', 0], ['panel:observability', 12]]);
  const placed = reduceLayout(defaultState(), { action: 'place', id: TERM, x: 4, y: 0, w: 20, h: 24 }, tiles(TERM));
  const state = followTerminal({ ...placed, fullscreen: TERM }, tiles('term:tab-2'));
  assert.deepEqual(state.rects['term:tab-2'], { x: 4, y: 0, w: 20, h: 24 });
  assert.equal(state.fullscreen, 'term:tab-2');
});

test('a narrow screen shows the terminal at full size, or the one tile asked for full screen', () => {
  const set = tiles('panel:observability', TERM);
  const plain = stackLayout(defaultState(), set);
  assert.deepEqual(plain.placed.map((tile) => [tile.id, tile.rect.w, tile.rect.h]), [[TERM, GRID, GRID]]);
  assert.deepEqual(plain.unplaced, ['panel:observability']);
  const full = stackLayout({ ...defaultState(), fullscreen: 'panel:observability' }, set);
  assert.deepEqual(full.placed.map((tile) => tile.id), ['panel:observability']);
  assert.equal(describeLayout(defaultState(), set, stackLayout).terminalVisible, true);
});
