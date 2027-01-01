/* ================= Control points of a watercourse: its width and depth by points, locked stretches ================= */
// `ctrl` holds the points as parts of the side of the map, `locked` the numbers of the stretches that nothing moves, and
// `widths` the width at every point of the finished line, made from them. A record without `ctrl` is a finished line.

const MAX_RIVER_WIDTH = 2000; // m
const MAX_RIVER_DEPTH = 500; // m
const MAX_RIVER_POINTS = 60;

const ctrlCells = ({ctrl}) => ctrl.map(({u, v, ...own}) => ({x: u * N, y: v * N, ...own}));
const ctrlOf = (points) => points.map(({x, y, ...own}) => ({u: x / N, v: y / N, ...own}));
const placesOf = (points) => points.map(({x, y}) => [x, y]);

/** Writes the width of every point of the line anew, after its points or its own width have changed. */
function spreadWidths(river) {
  delete river.widths;
  if (!river.ctrl?.some(({w}) => w)) return;
  const values = river.ctrl.map(({w}) => w || river.width);
  const places = nearestIndexes(river.pts, placesOf(ctrlCells(river)));
  river.widths = valuesAlong(river.pts, places, values).map((width) => +width.toFixed(1));
}
/** How deep the bed is cut at every point of the line. @returns {number[]} metres */
function bedDepths(river) {
  const usual = (width) => Math.min(6 + width / 12, 3 + width / 6);
  const {ctrl, pts} = river;
  if (!ctrl?.some(({d}) => d)) return pts.map((_, k) => usual(widthAt(river, k)));
  const values = ctrl.map(({w, d}) => d || usual(w || river.width));
  return valuesAlong(pts, nearestIndexes(pts, placesOf(ctrlCells(river))), values);
}

/** Gives a finished line its control points; the line stays as it is. */
function withPoints(river, tolerance = 1.2) {
  const keys = keyIndexesUpTo(river.pts, tolerance, MAX_RIVER_POINTS);
  river.ctrl = ctrlOf(keys.map((k) => ({x: river.pts[k][0], y: river.pts[k][1]})));
  delete river.locked;
  return river;
}
function makeRiverPoints(river) {
  if (river.ctrl || !mayChangeRecord('rivers', river)) return;
  pushUndo();
  withPoints(river);
  commitWater();
}

/* ---------- a new line from changed points ---------- */

/**
 * Which stretch of the old points every new stretch was.
 * @param {number} count of the new stretches
 * @param {{moved?: number, added?: number, removed?: number}} change
 * @returns {number[]} −1 for a stretch that has to be drawn anew
 */
function oldStretches(count, {moved = -9, added = -9, removed = -9}) {
  return Array.from({length: count}, (_, k) => {
    if (k === moved - 1 || k === moved || k === added - 1 || k === added) return -1;
    if (added >= 0 && k > added) return k - 1;
    if (removed < 0 || k < removed - 1) return k;
    // without the first or the last point the stretch beside it is gone and no other changes
    if (removed > 0 && removed <= count && k === removed - 1) return -1;
    return k + 1;
  });
}
/**
 * The record with other points. Only the stretches beside the change are drawn anew, all others keep their line to the
 * last digit, so a locked one cannot move.
 * @param {object} river @param {LinePoint[]} points @param {number[]} from see `oldStretches`
 * @param {(k: number) => ?number[][]} [wayOf] the line of a new stretch between its points; a smooth one without it
 * @returns {{ctrl: object[], pts: number[][], locked?: number[], falls?: number[]}}
 */
function reshapeRiver(river, points, from, wayOf = null) {
  const places = placesOf(points);
  const old = nearestIndexes(river.pts, placesOf(ctrlCells(river)));
  const path = smoothPath(places);
  const marks = nearestIndexes(path, places);
  const pts = [];
  const starts = [];
  for (let k = 0; k < from.length; k++) {
    const isKept = from[k] >= 0;
    const fresh = () => thinPts(path.slice(marks[k], marks[k + 1] + 1), 1.1);
    const part = isKept
      ? river.pts.slice(old[from[k]], old[from[k] + 1] + 1)
      : wayOf?.(k) || fresh();
    starts.push(Math.max(0, pts.length - 1));
    // two stretches meet in one point: the one of a kept stretch counts
    if (pts.length && isKept) pts.pop();
    pts.push(...(pts.length && !isKept ? part.slice(1) : part));
  }
  const falls = (river.falls || []).flatMap((index) => {
    const stretch = old.findIndex((start, k) => index >= start && index < old[k + 1]);
    const k = from.indexOf(stretch);
    return stretch >= 0 && k >= 0 ? [starts[k] + index - old[stretch]] : [];
  });
  const locked = (river.locked || []).map((one) => from.indexOf(one)).filter((k) => k >= 0);
  return {ctrl: ctrlOf(points), pts, locked, falls};
}
function takeShape(river, {ctrl, pts, locked, falls}) {
  Object.assign(river, {ctrl, pts});
  if (locked?.length) river.locked = locked;
  else delete river.locked;
  if (river.falls) river.falls = falls || [];
  spreadWidths(river);
}

/** @returns {PointLine} */
function riverPointLine(river) {
  return {
    key: river,
    points: ctrlCells(river),
    locked: river.locked || [],
    mayChange: () => mayChangeRecord('rivers', river),
    put(points, change) {
      pushUndo();
      takeShape(river, reshapeRiver(river, points, oldStretches(points.length - 1, change)));
      commitWater();
    },
    lock(k) {
      if (!mayChangeRecord('rivers', river)) return;
      pushUndo();
      const locked = river.locked || [];
      const next = locked.includes(k) ? locked.filter((one) => one !== k) : [...locked, k];
      if (next.length) river.locked = next;
      else delete river.locked;
      commitWater();
    },
    fields: [
      {key: 'w', name: 'Ширина здесь, м', least: 1, most: MAX_RIVER_WIDTH, usual: 'как у русла'},
      {key: 'd', name: 'Глубина здесь, м', least: 0.1, most: MAX_RIVER_DEPTH, usual: 'по ширине'},
    ],
  };
}

/* ---------- «Свойства» of the selected watercourse ---------- */

function cutRiver(river) {
  if (!mayChangeHeights() || !mayChangeRecord('rivers', river)) return;
  pushUndo();
  carveRiver(river);
  commitWater();
}
/** @param {Ref[]} refs @returns {HTMLElement[]} */
function riverSections(refs) {
  if (refs.length !== 1 || refs[0].list !== 'rivers') return [];
  const {record: river} = refs[0];
  const reroute = cardButton('riverReroute', 'Провести заново по рельефу…', () =>
    planReroute(river),
  );
  if (!river.ctrl)
    return [
      hintLine('Это готовая линия. Точки нужны, чтобы двигать её и менять ширину по частям.'),
      buttonRow(
        cardButton('riverPoints', 'Сделать точки', () => makeRiverPoints(river)),
        reroute,
      ),
    ];
  return [
    hintLine(
      'Вырезанное раньше русло остаётся в рельефе: когда точка сдвинется, вода пойдёт по новой линии, а земля не изменится. Прорежьте новое русло кнопкой ниже.',
    ),
    ...(space === 'map' ? linePointSection(riverPointLine(river)) : []),
    buttonRow(
      cardButton('riverCut', 'Врезать русло', () => cutRiver(river)),
      reroute,
    ),
  ];
}

/* ---------- reading ---------- */

const isShare = (value) => Number.isFinite(value) && Math.abs(value) < 100;
const isSize = (value, most) => value === undefined || (value > 0 && value <= most);
/** A watercourse with damaged points stays as a finished line. @returns {boolean} whether something was dropped */
function cleanRiver(river) {
  const {ctrl, locked, widths, pts} = river;
  if (ctrl === undefined && locked === undefined && widths === undefined) return false;
  const isCtrlGood =
    Array.isArray(ctrl) &&
    ctrl.length >= 2 &&
    ctrl.length <= Math.max(2, pts.length) &&
    ctrl.every((point) => {
      const {u, v, w, d} = asObject(point);
      return isShare(u) && isShare(v) && isSize(w, MAX_RIVER_WIDTH) && isSize(d, MAX_RIVER_DEPTH);
    });
  const isStretch = (k) => Number.isInteger(k) && k >= 0 && k < ctrl.length - 1;
  const isLockGood = locked === undefined || (Array.isArray(locked) && locked.every(isStretch));
  if (!isCtrlGood || !isLockGood) {
    delete river.ctrl;
    delete river.locked;
    delete river.widths;
    return true;
  }
  const areWidthsGood =
    widths === undefined ||
    (Array.isArray(widths) &&
      widths.length === pts.length &&
      widths.every((width) => width > 0 && width <= MAX_RIVER_WIDTH));
  if (!areWidthsGood) delete river.widths;
  return !areWidthsGood;
}
