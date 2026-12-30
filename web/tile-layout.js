import { object } from 'gm-lib';
import { GRID, computeLayout, defaultState, describeLayout, followTerminal, pxOf as tilePx, reduceLayout, stackLayout } from './tile-plan.js';

const STATE_KEY = 'thebird.layout';
const GAP = 8;
const NARROW = '(max-width: 700px)';

const kindOf = (id) => id.split(':')[0];
const nameOf = (id) => (kindOf(id) === 'term' ? 'terminal' : id.split(':').slice(1).join(':') || id);

const loadState = (storage) => {
  try {
    return { ...defaultState(), ...JSON.parse(storage.getItem(STATE_KEY)) };
  } catch {
    return defaultState();
  }
};

const button = (doc, text, title, onClick, className = '') => {
  const element = doc.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.title = title;
  if (className) element.className = className;
  element.addEventListener('click', onClick);
  return element;
};

export const createTileLayout = (doc = globalThis.document, storage = globalThis.localStorage) => {
  let state = loadState(storage);
  let scheduled = false;
  let lastExpanded = null;
  let placed = [];
  let unplaced = [];
  const providers = new Map();

  const narrow = () => globalThis.matchMedia?.(NARROW).matches ?? false;
  const planner = () => (narrow() ? stackLayout : computeLayout);

  const save = () => storage.setItem(STATE_KEY, JSON.stringify(state));

  const rendered = (el) => {
    for (let node = el; node && node !== doc.body; node = node.parentElement) {
      if (node.hidden || getComputedStyle(node).display === 'none') return false;
    }
    return true;
  };

  const elements = () => {
    for (const el of doc.querySelectorAll('.thebird-panel')) el.dataset.tile ??= 'panel:' + el.dataset.panel;
    return [...doc.querySelectorAll('[data-tile]')].filter(rendered);
  };

  const tilesOf = (els) => els.map((el) => ({ id: el.dataset.tile }));

  const areaPx = () => {
    const { left, top, width, height } = doc.getElementById('tile-area').getBoundingClientRect();
    return { left, top, width, height };
  };

  const pxOf = (rect, area) => tilePx(rect, area, GAP);

  const syncExpandedAttributes = (els) => {
    for (const el of els) {
      const want = el.dataset.tile === state.fullscreen ? 'true' : 'false';
      if (el.dataset.expanded !== want) el.dataset.expanded = want;
    }
  };

  const followUserEnlarge = (els) => {
    const expandedNow = els.find((el) => el.dataset.expanded === 'true')?.dataset.tile ?? null;
    const before = state.fullscreen;
    if (expandedNow) state = { ...state, fullscreen: expandedNow };
    else if (lastExpanded && lastExpanded === state.fullscreen) state = { ...state, fullscreen: null };
    if (state.fullscreen !== before) save();
  };

  const renderBar = (els) => {
    let bar = doc.getElementById('layout-bar');
    if (!bar) {
      bar = doc.createElement('span');
      bar.id = 'layout-bar';
      doc.getElementById('tabs').append(bar);
    }
    bar.replaceChildren();
    bar.hidden = !state.fullscreen;
    if (!state.fullscreen) return;
    bar.append(button(doc, 'layout', 'leave full screen', () => setFullscreen(null), 'layout-leave'));
    for (const el of els) {
      const id = el.dataset.tile;
      bar.append(button(doc, nameOf(id), 'show ' + id + ' full screen', () => setFullscreen(id), 'layout-switch'));
      if (id === state.fullscreen) bar.lastChild.dataset.active = 'true';
    }
  };

  const apply = (els) => {
    const area = areaPx();
    const rects = new Map(placed.map((p) => [p.id, p.rect]));
    for (const el of els) {
      const id = el.dataset.tile;
      const rect = rects.get(id);
      if (rect) {
        const box = pxOf(rect, area);
        el.style.setProperty('position', 'fixed', 'important');
        el.style.setProperty('left', box.left + 'px', 'important');
        el.style.setProperty('top', box.top + 'px', 'important');
        el.style.setProperty('width', box.width + 'px', 'important');
        el.style.setProperty('height', box.height + 'px', 'important');
        el.style.setProperty('right', 'auto', 'important');
        el.style.setProperty('bottom', 'auto', 'important');
        el.style.setProperty('z-index', state.fullscreen ? '30' : '2', 'important');
        el.style.removeProperty('visibility');
        el.style.removeProperty('pointer-events');
      } else {
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
      }
    }
  };

  const reflow = () => {
    scheduled = false;
    const els = elements();
    state = followTerminal(state, tilesOf(els));
    followUserEnlarge(els);
    syncExpandedAttributes(els);
    const layout = planner()(state, tilesOf(els));
    placed = layout.placed;
    unplaced = layout.unplaced;
    apply(els);
    renderBar(els);
    lastExpanded = els.find((el) => el.dataset.expanded === 'true')?.dataset.tile ?? null;
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(reflow);
  };

  const setFullscreen = (id) => {
    state = { ...state, fullscreen: id };
    save();
    syncExpandedAttributes(elements());
    reflow();
  };

  const toggleFullscreen = (id) => setFullscreen(state.fullscreen === id ? null : id);

  const describe = () => {
    const tiles = tilesOf(elements());
    const d = describeLayout(followTerminal(state, tiles), tiles, planner());
    const area = areaPx();
    return {
      ...d,
      area: { width: Math.round(area.width), height: Math.round(area.height) },
      tiles: d.tiles.map((t) => ({ ...t, px: Object.fromEntries(Object.entries(pxOf(t, area)).map(([k, v]) => [k, Math.round(v)])) })),
      unplaced,
    };
  };

  const api = {
    start() {
      if (!doc.getElementById('tile-area')) {
        const area = doc.createElement('div');
        area.id = 'tile-area';
        area.setAttribute('aria-hidden', 'true');
        doc.body.append(area);
      }
      if (!doc.getElementById('tab-fullscreen')) {
        const terminalFull = button(doc, '⤢', 'terminal full screen', () => {
          const id = elements().find((el) => el.dataset.tile.startsWith('term:'))?.dataset.tile;
          if (id) toggleFullscreen(id);
        });
        terminalFull.id = 'tab-fullscreen';
        doc.getElementById('tabs').append(terminalFull);
      }
      new MutationObserver((records) => {
        if (records.every((record) => record.target instanceof Element && record.target.closest('#tabs'))) return;
        schedule();
      }).observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-expanded'] });
      new ResizeObserver(schedule).observe(doc.getElementById('tile-area'));
      globalThis.addEventListener('resize', schedule);
      reflow();
      return api;
    },
    reveal() {
      if (state.fullscreen && kindOf(state.fullscreen) !== 'term') setFullscreen(null);
      else schedule();
    },
    provide(id, ensure) {
      providers.set(id, ensure);
      return () => providers.delete(id);
    },
    act(input = {}) {
      if (input.action === 'show') providers.get(input.id)?.();
      const els = elements();
      state = followTerminal(state, tilesOf(els));
      syncExpandedAttributes(els);
      state = reduceLayout(state, input, tilesOf(els));
      if (narrow() && input.action === 'show' && kindOf(input.id) === 'panel') state = { ...state, fullscreen: input.id };
      if (input.action && input.action !== 'get') save();
      reflow();
      return describe();
    },
    tool() {
      return {
        name: 'thebird_layout',
        description: 'Lay out the terminal and every panel on the page. The agent controls the whole layout; the page only enters and leaves full screen. The layout is a 24 by 24 grid. Tiles never overlap and the terminal is always visible. Actions: get (tiles, rectangles, overlaps, unplaced, and the page area in px; tile px is never negative); place {id,x,y,w,h} (overlap is refused); size {id,w,h}; show {id}; hide {id} (not the terminal); split {id, with, dir row|col, ratio}; tabs {ids, active} (stack tiles, the terminal is always the active one); activate {id} (bring one tab of a group made with tabs to the front; a tile in no group is refused, and a group holding the terminal keeps the terminal in front); grid {columns, order} (repack visible tiles into equal cells); order {ids}; fullscreen {id} (empty id leaves); reset. Tile ids: term:primary, panel:<name>.',
        inputSchema: object({
          action: { type: 'string', enum: ['get', 'place', 'size', 'show', 'hide', 'split', 'tabs', 'activate', 'grid', 'order', 'fullscreen', 'reset'] },
          id: { type: 'string' },
          ids: { type: 'array', items: { type: 'string' } },
          with: { type: 'string' },
          active: { type: 'string' },
          dir: { type: 'string', enum: ['row', 'col'] },
          ratio: { type: 'number', minimum: 0.05, maximum: 0.95 },
          x: { type: 'integer', minimum: 0, maximum: GRID - 1 },
          y: { type: 'integer', minimum: 0, maximum: GRID - 1 },
          w: { type: 'integer', minimum: 1, maximum: GRID },
          h: { type: 'integer', minimum: 1, maximum: GRID },
          columns: { type: 'integer', minimum: 1, maximum: 8 },
          order: { type: 'array', items: { type: 'string' } },
        }),
        idempotent: false,
        execute: async (input = {}) => {
          try {
            return JSON.stringify(api.act(input));
          } catch (error) {
            return JSON.stringify({ error: error.message });
          }
        },
      };
    },
    describe,
  };
  return api;
};

export const tileLayout = createTileLayout();
