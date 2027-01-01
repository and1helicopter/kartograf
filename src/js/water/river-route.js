/* ================= Ways of water over the relief: a cheapest way between two points, and the preview of a recalculation ================= */

const CLIMB_COST = 60; // of a metre upwards, in metres of way
const HEIGHT_COST = 1.5; // of the highest ground of the window over its lowest, in lengths of the way

/** A heap of cells, the cheapest first. */
function cellHeap() {
  const cells = [];
  const costs = [];
  const swap = (i, j) => {
    [cells[i], cells[j]] = [cells[j], cells[i]];
    [costs[i], costs[j]] = [costs[j], costs[i]];
  };
  return {
    size: () => cells.length,
    push(cell, cost) {
      let i = cells.push(cell) - 1;
      costs.push(cost);
      for (let up = (i - 1) >> 1; i > 0 && costs[up] > costs[i]; i = up, up = (i - 1) >> 1)
        swap(i, up);
    },
    pop() {
      swap(0, cells.length - 1);
      const [cell, cost] = [cells.pop(), costs.pop()];
      for (let i = 0; ; ) {
        const [left, right] = [2 * i + 1, 2 * i + 2];
        let least = i;
        if (left < cells.length && costs[left] < costs[least]) least = left;
        if (right < cells.length && costs[right] < costs[least]) least = right;
        if (least === i) break;
        swap(i, least);
        i = least;
      }
      return [cell, cost];
    },
  };
}

/**
 * The way that water would rather take between two places: along low ground, climbing only where nothing else is left.
 * @param {{bed: Float32Array, n: number, factor: number}} grid see `runoffGrid`
 * @param {number[]} from cells of the map @param {number[]} to
 * @returns {number[][]} with both places at its ends
 */
function wayOverRelief({bed, n, factor}, from, to) {
  const [ax, ay, bx, by] = [...from, ...to].map((v) => clamp(Math.floor(v / factor), 0, n - 1));
  const margin = Math.ceil(Math.hypot(bx - ax, by - ay) * 0.5) + 8;
  const [x0, x1] = [
    Math.max(0, Math.min(ax, bx) - margin),
    Math.min(n - 1, Math.max(ax, bx) + margin),
  ];
  const [y0, y1] = [
    Math.max(0, Math.min(ay, by) - margin),
    Math.min(n - 1, Math.max(ay, by) + margin),
  ];
  const width = x1 - x0 + 1;
  const count = width * (y1 - y0 + 1);
  const heightOf = (cell) => bed[(y0 + Math.floor(cell / width)) * n + x0 + (cell % width)];
  let [low, high] = [Infinity, -Infinity];
  for (let cell = 0; cell < count; cell++) {
    low = Math.min(low, heightOf(cell));
    high = Math.max(high, heightOf(cell));
  }
  const metres = mppNow() * factor;
  const relief = Math.max(1, high - low);
  const costs = new Float64Array(count).fill(Infinity);
  const before = new Int32Array(count).fill(-1);
  const start = (ay - y0) * width + ax - x0;
  const goal = (by - y0) * width + bx - x0;
  const heap = cellHeap();
  costs[start] = 0;
  heap.push(start, 0);
  while (heap.size()) {
    const [cell, cost] = heap.pop();
    if (cell === goal) break;
    if (cost > costs[cell]) continue;
    const [x, y] = [cell % width, Math.floor(cell / width)];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= width || ny > y1 - y0) continue;
        const next = ny * width + nx;
        const climb = Math.max(0, heightOf(next) - heightOf(cell));
        const way = Math.hypot(dx, dy) * metres;
        const share = (heightOf(next) - low) / relief;
        const total = cost + way * (1 + HEIGHT_COST * share) + climb * CLIMB_COST;
        if (total >= costs[next]) continue;
        costs[next] = total;
        before[next] = cell;
        heap.push(next, total);
      }
  }
  const cells = [];
  for (let cell = goal; cell >= 0; cell = before[cell]) cells.push(cell);
  const middle = cells
    .reverse()
    .slice(1, -1)
    .map((cell) => [
      (x0 + (cell % width) + 0.5) * factor,
      (y0 + Math.floor(cell / width) + 0.5) * factor,
    ]);
  return thinPts(chaikin([from, ...middle, to], 2), Math.max(1.1, factor * 0.8));
}
/** One way through several places. */
function wayThrough(places) {
  const grid = runoffGrid();
  return places
    .slice(1)
    .reduce(
      (way, place, k) => [...way, ...wayOverRelief(grid, places[k], place).slice(1)],
      [places[0]],
    );
}

/* ---------- the preview ---------- */

/**
 * @typedef {object} WaterPlan a recalculation that is only shown until it is accepted
 * @property {object} doc
 * @property {number} edits `editsMade` when it was made: another edit ends it
 * @property {number[][][]} old lines that will go
 * @property {number[][][]} fresh lines that will come
 * @property {string} text
 * @property {() => boolean} accept false: it cannot be taken now
 */
/** @type {?WaterPlan} */
let waterPlan = null;

function showWaterPlan(plan) {
  waterPlan = {...plan, doc: active, edits: editsMade};
  if (space !== 'map') switchSpace('map');
  revealWater();
  syncWaterPlan();
}
function dropWaterPlan() {
  waterPlan = null;
  syncWaterPlan();
}
/** @returns {?WaterPlan} */
function livingWaterPlan() {
  const isAlive = waterPlan?.doc === active && waterPlan.edits === editsMade;
  if (waterPlan && !isAlive) {
    waterPlan = null;
    setHidden($('waterOffer'), true);
  }
  return waterPlan;
}
function acceptWaterPlan() {
  const plan = livingWaterPlan();
  if (plan?.accept()) dropWaterPlan();
}
function syncWaterPlan() {
  const plan = livingWaterPlan();
  setHidden($('waterOffer'), !plan || space !== 'map');
  if (plan) setText($('waterOfferText'), plan.text);
  needsDraw = true;
  syncLineActions();
}
$('waterAccept').onclick = acceptWaterPlan;
$('waterCancel').onclick = dropWaterPlan;
/** @returns {boolean} whether the key was for the preview */
function pressWaterPlanKey(key) {
  if (!livingWaterPlan() || space !== 'map') return false;
  if (key === 'Enter') acceptWaterPlan();
  else dropWaterPlan();
  return true;
}

function drawWaterPlan() {
  const plan = livingWaterPlan();
  if (!plan) return;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  const passes = [
    {lines: plan.old, colour: '#e2553d', dash: [6, 6]},
    {lines: plan.fresh, colour: '#ffd23f', dash: []},
  ];
  for (const {lines, colour, dash} of passes)
    for (const line of lines) {
      tracePoints(line, false);
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(20,20,20,.7)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.setLineDash(dash);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  ctx.restore();
}

/* ---------- what is planned ---------- */

const waterPlanText = (title, {changed, kept, skipped}) =>
  `${tr(title)}: ${tr('изменится')} ${changed}, ${tr('останется')} ${kept}, ${tr('пропущено')} ${skipped}`;

/** One watercourse again over the ground as it is now; its points and locked stretches stay. */
function planReroute(river) {
  if (!mayChangeRecord('rivers', river)) return;
  const source = river.ctrl ? river : withPoints({...river}, Infinity); // the ends alone
  const points = ctrlCells(source);
  const places = placesOf(points);
  const locked = source.locked || [];
  const grid = runoffGrid();
  const from = places.slice(1).map((_, k) => (locked.includes(k) ? k : -1));
  if (!from.includes(-1)) {
    showBlock(null, {reason: 'Все отрезки закреплены: пересчитывать нечего'});
    return;
  }
  const shape = reshapeRiver(source, points, from, (k) =>
    wayOverRelief(grid, places[k], places[k + 1]),
  );
  const changed = from.filter((one) => one < 0).length;
  showWaterPlan({
    old: [river.pts],
    fresh: [shape.pts],
    text: waterPlanText('Отрезков русла', {changed, kept: locked.length, skipped: 0}),
    accept() {
      if (!rivers.includes(river) || !mayChangeRecord('rivers', river)) return false;
      pushUndo();
      takeShape(river, shape);
      if (!source.locked && source !== river) withPoints(river);
      commitWater();
      return true;
    },
  });
}

/** The whole automatic network. Locked records, and those with a locked stretch, stay. */
function planNetwork() {
  const {bed, n, factor} = runoffGrid();
  const network = riverNetwork(bed, n, mppNow() * factor, {
    seed: meta.seed,
    dens: hydro.density / 100,
  }).filter((r) => r.pts.length >= 2);
  if (!network.length) {
    toast('Недостаточно стока. Увеличьте густоту сети.');
    return;
  }
  if (!mayAddTo('rivers')) return;
  for (const r of network) r.pts = r.pts.map(([x, y]) => [x * factor, y * factor]);
  const isHeld = (r) => isRecordLocked('rivers', r) || !!r.locked?.length;
  const automatic = rivers.filter((r) => r.runoff);
  const held = automatic.filter(isHeld);
  const gone = automatic.filter((r) => !isHeld(r));
  const counts = {kept: rivers.length - automatic.length, skipped: held.length};
  showWaterPlan({
    old: gone.map(({pts}) => pts),
    fresh: network.map(({pts}) => pts),
    text: `${waterPlanText('Рек', {changed: gone.length, ...counts})}. ${tr('Новых')}: ${network.length}`,
    accept() {
      if ((hydro.incise && !mayChangeHeights()) || !mayAddTo('rivers')) return false;
      pushUndo();
      for (const r of network) {
        r.runoff = true;
        if (hydro.incise) carveRiver(r);
        r.falls = findFalls(r);
      }
      rivers = rivers.filter((r) => !gone.includes(r)).concat(network);
      commitWater();
      return true;
    },
  });
}

/** The waiting line of a watercourse again where the ground under it has changed. It stays a line that waits. */
function planDraft() {
  const waiting = offeredDraft();
  if (waiting?.kind !== 'river') return;
  const {changed} = consequencesOf(waiting);
  if (!changed.length) {
    showBlock(null, {reason: 'Земля под линией не изменилась: проводить заново нечего'});
    return;
  }
  const grid = runoffGrid();
  const {pts} = waiting;
  const next = pts.slice(1).reduce(
    (line, point, k) => {
      if (!changed.includes(k)) return [...line, point];
      const way = wayOverRelief(grid, pts[k], point);
      const keys = keyIndexesUpTo(way, 1.5, 12).slice(1, -1);
      return [...line, ...keys.map((i) => way[i]), point];
    },
    [pts[0]],
  );
  const kept = pts.length - 1 - changed.length;
  showWaterPlan({
    old: [smoothPath(pts)],
    fresh: [smoothPath(next)],
    text: waterPlanText('Отрезков линии', {changed: changed.length, kept, skipped: 0}),
    accept() {
      if (waitingDrafts().get('river') !== waiting) return false;
      Object.assign(waiting, {pts: next, ground: surveyLine('river', next)});
      Object.assign(waiting, {earlier: null, news: null});
      saveActive();
      scheduleSave(false);
      return true;
    },
  });
}
$('draftReroute').onclick = planDraft;
