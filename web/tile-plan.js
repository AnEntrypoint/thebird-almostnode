export const GRID = 24;
export const MIN_TERMINAL = 6;
const AUTO_SIZES = [[12, 12], [24, 12], [12, 24], [8, 12], [12, 8], [6, 12], [12, 6], [6, 6], [24, 6], [6, 24], [4, 4]];

export const pxOf = (rect, area, gap) => ({
  left: area.left + (rect.x * area.width) / GRID + gap / 2,
  top: area.top + (rect.y * area.height) / GRID + gap / 2,
  width: Math.max(0, (rect.w * area.width) / GRID - gap),
  height: Math.max(0, (rect.h * area.height) / GRID - gap),
});

export const defaultState = () => ({ order: [], rects: {}, hidden: [], tabs: [], fullscreen: null });

export const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const countOverlaps = (rects) => {
  let count = 0;
  for (let a = 0; a < rects.length; a++) for (let b = a + 1; b < rects.length; b++) if (rectsOverlap(rects[a], rects[b])) count++;
  return count;
};

const inBounds = (r) => [r.x, r.y, r.w, r.h].every(Number.isInteger) && r.x >= 0 && r.y >= 0 && r.w >= 1 && r.h >= 1 && r.x + r.w <= GRID && r.y + r.h <= GRID;

const kindOf = (id) => id.split(':')[0];

const nameOf = (id) => id.split(':').slice(1).join(':') || id;

const isTerminal = (id) => kindOf(id) === 'term';

export const followTerminal = (state, tiles) => {
  const shown = tiles.filter((tile) => isTerminal(tile.id));
  if (shown.length !== 1) return state;
  const [{ id }] = shown;
  const rename = (key) => (key && isTerminal(key) ? id : key);
  const entries = Object.entries(state.rects).sort(([a], [b]) => (a === id) - (b === id));
  return {
    ...state,
    order: [...new Set(state.order.map(rename))],
    rects: Object.fromEntries(entries.map(([key, rect]) => [rename(key), rect])),
    tabs: state.tabs.map((group) => ({ members: [...new Set(group.members.map(rename))], active: rename(group.active) })),
    fullscreen: rename(state.fullscreen),
  };
};

export const stackLayout = (state, tiles) => {
  const present = tiles.map((tile) => tile.id).filter((id) => !state.hidden.includes(id));
  const full = present.includes(state.fullscreen) ? state.fullscreen : null;
  const shown = full ?? present.find(isTerminal) ?? present[0];
  const placed = shown ? [{ id: shown, members: [shown], leader: shown, rect: { x: 0, y: 0, w: GRID, h: GRID } }] : [];
  return { placed, unplaced: present.filter((id) => id !== shown), fullscreen: full };
};

export const orderTiles = (ids, order) => {
  const known = order.filter((id) => ids.includes(id));
  return [...known, ...ids.filter((id) => !known.includes(id))];
};

const partition = (total, parts) => Array.from({ length: parts }, (_, i) => Math.floor((total * (i + 1)) / parts) - Math.floor((total * i) / parts));

export const planGrid = (ids, columns = null) => {
  const out = {};
  if (ids.length === 0) return out;
  const perRow = Math.max(1, Math.min(columns ?? Math.ceil(Math.sqrt(ids.length)), ids.length));
  const rows = Math.ceil(ids.length / perRow);
  const heights = partition(GRID, rows);
  let y = 0;
  for (let row = 0; row < rows; row++) {
    const members = ids.slice(row * perRow, (row + 1) * perRow);
    const widths = partition(GRID, members.length);
    let x = 0;
    members.forEach((id, column) => {
      out[id] = { x, y, w: widths[column], h: heights[row] };
      x += widths[column];
    });
    y += heights[row];
  }
  return out;
};

const firstFit = (occupied, sizes) => {
  for (const [w, h] of sizes) {
    for (let y = 0; y + h <= GRID; y++) {
      for (let x = 0; x + w <= GRID; x++) {
        const rect = { x, y, w, h };
        if (!occupied.some((other) => rectsOverlap(other, rect))) return rect;
      }
    }
  }
  return null;
};

const activeOf = (group, members) => {
  const terminal = members.find((id) => kindOf(id) === 'term');
  if (terminal) return terminal;
  return members.includes(group.active) ? group.active : members[0];
};

export const computeLayout = (state, tiles) => {
  const present = new Set(tiles.map((tile) => tile.id));
  const hidden = new Set(state.hidden);
  const grouped = new Set();
  const items = [];
  for (const group of state.tabs) {
    const members = group.members.filter((id) => present.has(id) && !hidden.has(id));
    if (members.length === 0) continue;
    members.forEach((id) => grouped.add(id));
    items.push({ key: group.members[0], leader: group.members[0], members, active: activeOf(group, members) });
  }
  for (const id of present) if (!grouped.has(id) && !hidden.has(id)) items.push({ key: id, leader: id, members: [id], active: id });
  const terminalsFirst = items.map((item) => item.key).sort((a, b) => isTerminal(b) - isTerminal(a));
  const ordered = orderTiles(terminalsFirst, state.order).map((key) => items.find((item) => item.key === key));

  const occupied = [];
  const placed = [];
  const unplaced = [];
  const explicit = ordered.filter((item) => state.rects[item.leader]);
  const auto = ordered.filter((item) => !state.rects[item.leader]);
  for (const item of explicit) {
    const rect = state.rects[item.leader];
    if (occupied.some((other) => rectsOverlap(other, rect))) unplaced.push(item.key);
    else {
      occupied.push(rect);
      placed.push({ item, rect });
    }
  }
  if (explicit.length === 0) {
    const grid = planGrid(auto.map((item) => item.key));
    for (const item of auto) placed.push({ item, rect: grid[item.key] });
  } else {
    for (const item of auto) {
      const rect = firstFit(occupied, AUTO_SIZES);
      if (rect) {
        occupied.push(rect);
        placed.push({ item, rect });
      } else unplaced.push(item.key);
    }
  }

  const full = placed.find(({ item }) => item.members.includes(state.fullscreen));
  const shown = full
    ? [{ item: full.item, rect: { x: 0, y: 0, w: GRID, h: GRID } }]
    : placed;
  const tiles_ = shown.map(({ item, rect }) => ({ id: item.active, members: item.members, leader: item.leader, rect }));
  return { placed: tiles_, unplaced, fullscreen: full ? state.fullscreen : null };
};

const rectOf = (state, tiles, id) => computeLayout(state, tiles).placed.find((p) => p.members.includes(id))?.rect ?? null;

const ungroup = (next, id) => {
  next.tabs = next.tabs
    .map((group) => ({ ...group, members: group.members.filter((member) => member !== id) }))
    .filter((group) => group.members.length > 1);
};

const validate = (next, tiles) => {
  const layout = computeLayout(next, tiles);
  const present = new Set(tiles.map((tile) => tile.id));
  for (const key of Object.keys(next.rects)) {
    if (present.has(key) && !next.hidden.includes(key) && layout.unplaced.includes(key)) {
      throw new Error('no free space for ' + key + ': it overlaps another tile');
    }
  }
  return next;
};

export const describeLayout = (state, tiles, plan = computeLayout) => {
  const layout = plan(state, tiles);
  return {
    fullscreen: layout.fullscreen,
    tiles: layout.placed.map(({ id, members, rect }) => ({ id, members, ...rect })),
    unplaced: layout.unplaced,
    hidden: state.hidden,
    tabs: state.tabs,
    overlaps: countOverlaps(layout.placed.map((p) => p.rect)),
    terminalVisible: layout.placed.some((p) => kindOf(p.id) === 'term'),
  };
};

export const reduceLayout = (state, input = {}, tiles) => {
  const present = new Set(tiles.map((tile) => tile.id));
  const need = (id) => {
    if (!present.has(id)) throw new Error('no tile ' + id + ' on the page');
    return id;
  };
  const rect = (id) => rectOf(state, tiles, id);
  const next = structuredClone(state);
  const { action = 'get' } = input;
  const checkRect = (id, r) => {
    if (!inBounds(r)) throw new Error('rectangle must be whole units inside 0..' + GRID + ': ' + JSON.stringify(r));
    if (kindOf(id) === 'term' && (r.w < MIN_TERMINAL || r.h < MIN_TERMINAL)) throw new Error('the terminal needs at least ' + MIN_TERMINAL + 'x' + MIN_TERMINAL);
  };
  if (action === 'get') return state;
  if (action === 'reset') return defaultState();
  if (action === 'place') {
    const id = need(input.id);
    const r = { x: input.x, y: input.y, w: input.w, h: input.h };
    checkRect(id, r);
    ungroup(next, id);
    next.hidden = next.hidden.filter((x) => x !== id);
    next.rects[id] = r;
  } else if (action === 'size') {
    const id = need(input.id);
    const cur = rect(id);
    if (!cur) throw new Error(id + ' has no place yet: use place first');
    const r = { x: cur.x, y: cur.y, w: input.w, h: input.h };
    checkRect(id, r);
    next.rects[id] = r;
  } else if (action === 'show') {
    const id = need(input.id);
    next.hidden = next.hidden.filter((x) => x !== id);
  } else if (action === 'hide') {
    const id = need(input.id);
    if (kindOf(id) === 'term') throw new Error('the terminal stays visible and cannot be hidden');
    if (!next.hidden.includes(id)) next.hidden.push(id);
    if (next.fullscreen === id) next.fullscreen = null;
  } else if (action === 'split') {
    const id = need(input.id);
    const other = need(input.with);
    const cur = rect(id);
    if (!cur) throw new Error(id + ' has no place yet');
    const ratio = input.ratio ?? 0.5;
    const row = input.dir !== 'col';
    const length = row ? cur.w : cur.h;
    const first = Math.min(length - 1, Math.max(1, Math.round(length * ratio)));
    const a = row ? { x: cur.x, y: cur.y, w: first, h: cur.h } : { x: cur.x, y: cur.y, w: cur.w, h: first };
    const b = row ? { x: cur.x + first, y: cur.y, w: cur.w - first, h: cur.h } : { x: cur.x, y: cur.y + first, w: cur.w, h: cur.h - first };
    checkRect(id, a);
    checkRect(other, b);
    ungroup(next, id);
    ungroup(next, other);
    next.hidden = next.hidden.filter((x) => x !== id && x !== other);
    next.rects[id] = a;
    next.rects[other] = b;
  } else if (action === 'tabs') {
    const ids = (input.ids ?? []).map(need);
    if (ids.length < 2) throw new Error('tabs needs at least two tile ids');
    const leader = ids[0];
    const cur = rect(leader);
    if (!cur) throw new Error(leader + ' has no place yet');
    const terminal = ids.find((id) => kindOf(id) === 'term');
    const active = terminal ?? input.active ?? ids[0];
    if (terminal && input.active && input.active !== terminal) throw new Error('the terminal must be the active tab');
    if (!ids.includes(active)) throw new Error('active must be one of the ids');
    for (const id of ids) {
      ungroup(next, id);
      if (id !== leader) delete next.rects[id];
    }
    next.hidden = next.hidden.filter((x) => !ids.includes(x));
    next.rects[leader] = cur;
    next.tabs.push({ members: ids, active });
  } else if (action === 'activate') {
    const id = need(input.id);
    const group = next.tabs.find((g) => g.members.includes(id));
    if (!group) throw new Error(`activate brings one tab of a tab group to the front, and ${id} is in no tab group: it already shows in its own tile (show {id} brings back a hidden tile, tabs {ids} makes a group)`);
    const terminal = group.members.find((member) => kindOf(member) === 'term');
    if (terminal && id !== terminal) throw new Error(`${id} shares a tab group with the terminal, and the terminal is always the active tab of its group`);
    group.active = id;
  } else if (action === 'grid') {
    const ids = input.order?.map(need) ?? orderTiles(tiles.map((t) => t.id).filter((id) => !state.hidden.includes(id)), state.order);
    next.tabs = [];
    next.rects = {};
    const plan = planGrid(ids, input.columns ?? null);
    for (const id of ids) next.rects[id] = plan[id];
    next.order = ids;
  } else if (action === 'order') {
    next.order = (input.ids ?? []).map(need);
  } else if (action === 'fullscreen') {
    next.fullscreen = input.id ? need(input.id) : null;
  } else throw new Error('unknown action ' + action);
  return validate(next, tiles);
};
