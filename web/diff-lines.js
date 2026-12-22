const LONG_EDIT = 4096;
const FAR = 0x7fffffff;
const RUN = 3;
const EARLY = 8;

const diagonals = (one, two) => {
  const cells = new Int32Array(one.length + two.length + 3);
  const zero = two.length + 1;
  return {
    get: (line) => cells[zero + line],
    set: (line, x) => {
      cells[zero + line] = x;
    },
  };
};

const divide = (one, two, [forward, backward], [xoff, xlim, yoff, ylim], minimal, limit) => {
  const [low, high] = [xoff - ylim, xlim - yoff];
  const [front, back] = [xoff - yoff, xlim - ylim];
  forward.set(front, xoff);
  backward.set(back, xlim);
  let [fmin, fmax, bmin, bmax] = [front, front, back, back];
  const odd = (front - back) % 2 !== 0;
  for (let cost = 1; ; cost++) {
    if (fmin > low) forward.set(--fmin - 1, -1);
    else fmin++;
    if (fmax < high) forward.set(++fmax + 1, -1);
    else fmax--;
    for (let line = fmax; line >= fmin; line -= 2) {
      const [below, above] = [forward.get(line - 1), forward.get(line + 1)];
      let x = below < above ? above : below + 1;
      let y = x - line;
      while (x < xlim && y < ylim && one[x] === two[y]) {
        x++;
        y++;
      }
      forward.set(line, x);
      if (odd && bmin <= line && line <= bmax && backward.get(line) <= x) return { x, y, first: true, second: true };
    }
    if (bmin > low) backward.set(--bmin - 1, FAR);
    else bmin++;
    if (bmax < high) backward.set(++bmax + 1, FAR);
    else bmax--;
    for (let line = bmax; line >= bmin; line -= 2) {
      const [below, above] = [backward.get(line - 1), backward.get(line + 1)];
      let x = below < above ? below : above - 1;
      let y = x - line;
      while (xoff < x && yoff < y && one[x - 1] === two[y - 1]) {
        x--;
        y--;
      }
      backward.set(line, x);
      if (!odd && fmin <= line && line <= fmax && x <= forward.get(line)) return { x, y, first: true, second: true };
    }
    if (minimal || cost < limit) continue;
    let [best, bestX] = [-1, 0];
    for (let line = fmax; line >= fmin; line -= 2) {
      let x = Math.min(forward.get(line), xlim);
      let y = x - line;
      if (ylim < y) [x, y] = [ylim + line, ylim];
      if (best < x + y) [best, bestX] = [x + y, x];
    }
    let [least, leastX] = [Infinity, 0];
    for (let line = bmax; line >= bmin; line -= 2) {
      let x = Math.max(xoff, backward.get(line));
      let y = x - line;
      if (y < yoff) [x, y] = [yoff + line, yoff];
      if (x + y < least) [least, leastX] = [x + y, x];
    }
    if (xlim + ylim - least < best - (xoff + yoff)) return { x: bestX, y: best - bestX, first: true, second: false };
    return { x: leastX, y: least - leastX, first: false, second: true };
  }
};

const compare = (one, two, minimal, mark) => {
  let limit = 1;
  for (let size = one.length + two.length + 3; size !== 0; size >>= 2) limit <<= 1;
  limit = Math.max(LONG_EDIT, limit);
  const reach = [diagonals(one, two), diagonals(one, two)];
  const waiting = [[0, one.length, 0, two.length, minimal]];
  while (waiting.length) {
    let [xoff, xlim, yoff, ylim, exact] = waiting.pop();
    while (xoff < xlim && yoff < ylim && one[xoff] === two[yoff]) {
      xoff++;
      yoff++;
    }
    while (xoff < xlim && yoff < ylim && one[xlim - 1] === two[ylim - 1]) {
      xlim--;
      ylim--;
    }
    if (xoff === xlim) for (let at = yoff; at < ylim; at++) mark(1, at);
    else if (yoff === ylim) for (let at = xoff; at < xlim; at++) mark(0, at);
    else {
      const part = divide(one, two, reach, [xoff, xlim, yoff, ylim], exact, limit);
      waiting.push([part.x, xlim, part.y, ylim, part.second], [xoff, part.x, yoff, part.y, part.first]);
    }
  }
};

const cancelRun = (discards, from, length, step) => {
  let run = 0;
  for (let at = 0; at < length; at++) {
    const where = from + at * step;
    if (at >= EARLY && discards[where] === 1) break;
    if (discards[where] === 2) {
      run = 0;
      discards[where] = 0;
    } else if (discards[where] === 0) run = 0;
    else run++;
    if (run === RUN) break;
  }
};

const discardable = (keys, counts) => {
  let many = 5;
  for (let size = Math.floor(keys.length / 64) >> 2; size > 0; size >>= 2) many *= 2;
  const discards = keys.map((key) => {
    const matches = counts.get(key) ?? 0;
    return matches === 0 ? 1 : matches > many ? 2 : 0;
  });
  for (let at = 0; at < discards.length; at++) {
    if (discards[at] === 2) discards[at] = 0;
    else if (discards[at] !== 0) {
      let end = at;
      let provisional = 0;
      for (; end < discards.length && discards[end] !== 0; end++) if (discards[end] === 2) provisional++;
      while (end > at && discards[end - 1] === 2) {
        discards[--end] = 0;
        provisional--;
      }
      const length = end - at;
      if (provisional * 4 > length) {
        while (end > at) if (discards[--end] === 2) discards[end] = 0;
        continue;
      }
      let least = 1;
      for (let size = (length >> 2) >> 2; size > 0; size >>= 2) least <<= 1;
      least++;
      for (let inner = 0, run = 0; inner < length; inner++) {
        if (discards[at + inner] !== 2) run = 0;
        else if (least === ++run) inner -= run;
        else if (least < run) discards[at + inner] = 0;
      }
      cancelRun(discards, at, length, 1);
      at += length - 1;
      cancelRun(discards, at, length, -1);
    }
  }
  return discards;
};

const settle = (keys, changed, others) => {
  const end = keys.length;
  let at = 0;
  let other = 0;
  for (;;) {
    while (at < end && !changed[at]) {
      while (others[other++]);
      at++;
    }
    if (at === end) return;
    let start = at;
    while (changed[++at]);
    while (others[other]) other++;
    let length;
    let matching;
    do {
      length = at - start;
      while (start && keys[start - 1] === keys[at - 1]) {
        changed[--start] = 1;
        changed[--at] = 0;
        while (changed[start - 1]) start--;
        while (others[--other]);
      }
      matching = others[other - 1] ? at : end;
      while (at !== end && keys[start] === keys[at]) {
        changed[start++] = 0;
        changed[at++] = 1;
        while (changed[at]) at++;
        while (others[++other]) matching = at;
      }
    } while (length !== at - start);
    while (matching < at) {
      changed[--start] = 1;
      changed[--at] = 0;
      while (others[--other]);
    }
  }
};

export const lineChanges = (left, right, { minimal = false, horizon = 0 } = {}) => {
  const shortest = Math.min(left.length, right.length);
  let head = 0;
  while (head < shortest && left[head] === right[head]) head++;
  let tail = 0;
  while (tail < shortest - head && left[left.length - 1 - tail] === right[right.length - 1 - tail]) tail++;
  tail = Math.max(0, tail - horizon);
  const sides = [left.slice(head, left.length - tail), right.slice(head, right.length - tail)];
  const changed = sides.map((side) => new Array(side.length).fill(0));
  const counts = sides.map((side) => {
    const count = new Map();
    for (const key of side) count.set(key, (count.get(key) ?? 0) + 1);
    return count;
  });
  const kept = sides.map((side, which) => {
    const discards = minimal ? null : discardable(side, counts[1 - which]);
    const places = [];
    side.forEach((key, at) => {
      if (!discards || discards[at] === 0) places.push(at);
      else changed[which][at] = 1;
    });
    return places;
  });
  compare(kept[0].map((at) => sides[0][at]), kept[1].map((at) => sides[1][at]), minimal, (which, at) => {
    changed[which][kept[which][at]] = 1;
  });
  settle(sides[0], changed[0], changed[1]);
  settle(sides[1], changed[1], changed[0]);
  const changes = [];
  let [one, two] = [0, 0];
  while (one < sides[0].length || two < sides[1].length) {
    if (!changed[0][one] && !changed[1][two]) {
      one++;
      two++;
      continue;
    }
    const [fromOne, fromTwo] = [one, two];
    while (changed[0][one]) one++;
    while (changed[1][two]) two++;
    changes.push({ left: head + fromOne, right: head + fromTwo, deleted: one - fromOne, inserted: two - fromTwo });
  }
  return changes;
};
