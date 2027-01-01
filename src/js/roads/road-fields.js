/* ================= Roads: optional fields of a record, its points and what stands on it ================= */
// A road without these fields is what it always was: a line with a width. `ctrl` and `locked` work as in watercourses.

/**
 * @typedef {object} RoadRecord
 * @property {number[][]} pts @property {number} width metres
 * @property {object[]} [ctrl] points {u, v, r?, g?}: `r` metres of fill (+) or cut (−) here, `g` the greatest grade from here on
 * @property {number[]} [locked] stretches between points that nothing moves
 * @property {boolean} [isStraight] straight lines between the points
 * @property {string} [surface] of ROAD_SURFACES
 * @property {number} [lanes] @property {number} [shoulder] metres on each side @property {boolean} [isMarked]
 * @property {string[]} [travel] of ROAD_TRAVEL
 * @property {{kind: string, grade: number, rise: number}} [profile] what «Профиль» was set to last
 * @property {{kind: 'bridge'|'tunnel', pts: number[][], clear?: number}[]} [spans] stretches that leave the ground
 * @property {number[][]} [joins] places where it meets other roads at the same level
 */

const ROAD_SURFACES = {
  earth: {name: 'Грунт', line: '#8a6a48', skin: 'earth', rgb: '#75634b'},
  gravel: {name: 'Щебень', line: '#9b958a', skin: 'earth', rgb: '#8f897d'},
  cobbles: {name: 'Брусчатка', line: '#8d857b', skin: 'cobbles', rgb: '#7f776a'},
  planks: {name: 'Настил', line: '#a67c4c', skin: 'boards', rgb: '#8a6a48'},
  asphalt: {name: 'Асфальт', line: '#5b5f64', skin: 'plain', rgb: '#4b4e52'},
};
const ROAD_TRAVEL = {
  foot: 'Пешком',
  horse: 'Верхом',
  cart: 'Повозки',
  car: 'Машины',
};
const ROAD_PROFILES = {
  ground: 'По земле',
  level: 'Выровнять',
  fill: 'Насыпь',
  cut: 'Выемка',
};
const MAX_ROAD_RISE = 200; // m
const MAX_SPANS = 200;
const usualProfile = {kind: 'ground', grade: 8, rise: 2};
const profileOf = (road) => ({...usualProfile, ...road.profile});

/* ---------- reading ---------- */

const isLineOfCells = (pts) =>
  Array.isArray(pts) &&
  pts.length > 1 &&
  pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
const ROAD_FIELD_RULES = {
  isStraight: (value) => value === true,
  surface: (value) => Object.hasOwn(ROAD_SURFACES, value),
  lanes: (value) => Number.isInteger(value) && value >= 1 && value <= 8,
  shoulder: (value) => isNumberIn(value, 0, 20),
  isMarked: (value) => value === true,
  travel: (value) =>
    Array.isArray(value) && value.every((id) => typeof id === 'string' && id.length < 40),
  profile: (value) =>
    isPlainRecord(value) &&
    Object.hasOwn(ROAD_PROFILES, value.kind) &&
    isNumberIn(value.grade, 0.5, 100) &&
    isNumberIn(value.rise, 0, MAX_ROAD_RISE),
  spans: (value) =>
    Array.isArray(value) &&
    value.length <= MAX_SPANS &&
    value.every(
      (span) =>
        isPlainRecord(span) &&
        ['bridge', 'tunnel'].includes(span.kind) &&
        isLineOfCells(span.pts) &&
        isOptional(span.clear, (metres) => isNumberIn(metres, 0, 100)),
    ),
  joins: (value) => Array.isArray(value) && value.every((p) => isLineOfCells([p, p])),
};
/** Damaged optional fields go, the line stays. @returns {boolean} whether something was dropped */
function cleanRoad(road) {
  let isDamaged = cleanRiver(road);
  for (const [field, isGood] of Object.entries(ROAD_FIELD_RULES))
    if (road[field] !== undefined && !isGood(road[field])) {
      delete road[field];
      isDamaged = true;
    }
  for (const point of road.ctrl || [])
    for (const [key, least, most] of [
      ['r', -MAX_ROAD_RISE, MAX_ROAD_RISE],
      ['g', 0.5, 100],
    ])
      if (point[key] !== undefined && !isNumberIn(point[key], least, most)) {
        delete point[key];
        isDamaged = true;
      }
  return isDamaged;
}
/** A road in the cells of another map. @param {(place: number[]) => number[]} move @param {number} from @param {number} to sides of both maps */
function roadInCells(road, move, from, to) {
  const next = {...road, pts: road.pts.map(move)};
  if (road.ctrl)
    next.ctrl = road.ctrl.map(({u, v, ...own}) => {
      const [x, y] = move([u * from, v * from]);
      return {...own, u: x / to, v: y / to};
    });
  if (road.spans) next.spans = road.spans.map((span) => ({...span, pts: span.pts.map(move)}));
  if (road.joins) next.joins = road.joins.map(move);
  return next;
}

/* ---------- the line in parts ---------- */

/** The point of a line nearest to a place. @returns {{away: number, k: number, at: number[]}} k: of the stretch */
function nearestOnLine(pts, [x, y]) {
  let best = {away: Infinity, k: 0, at: pts[0]};
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const at = [a[0] + dx * t, a[1] + dy * t];
    const away = Math.hypot(at[0] - x, at[1] - y);
    if (away < best.away) best = {away, k: k - 1, at, t};
  }
  return best;
}
/** Metres along a line up to a place on it. */
function metresAlong(pts, place) {
  const {k, at} = nearestOnLine(pts, place);
  let sum = 0;
  for (let i = 1; i <= k; i++)
    sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return (sum + Math.hypot(at[0] - pts[k][0], at[1] - pts[k][1])) * mppNow();
}
const metresOfLine = (pts) => metresAlong(pts, pts.at(-1));
/** The part of a line between two lengths, in metres from its start. */
function partOfLine(pts, from, to) {
  const mpp = mppNow();
  const part = [];
  let run = 0;
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * mpp;
    const at = (metres) =>
      [0, 1].map((axis) => lerp(a[axis], b[axis], (metres - run) / (length || 1)));
    if (run + length >= from && run <= to) {
      if (!part.length) part.push(at(Math.max(from, run)));
      part.push(run + length <= to ? b : at(to));
    }
    run += length;
  }
  return part;
}
/** Where the spans of a road begin and end along it. @returns {{from: number, to: number, span: object}[]} */
const spanRanges = ({pts, spans}) =>
  (spans || [])
    .map((span) => {
      const ends = [span.pts[0], span.pts.at(-1)].map((place) => metresAlong(pts, place));
      return {from: Math.min(...ends), to: Math.max(...ends), span};
    })
    .sort((a, b) => a.from - b.from);
/** The stretches of a road that lie on the ground. @returns {number[][][]} */
function roadRuns(road) {
  if (!road.spans?.length) return [road.pts];
  const runs = [];
  let at = 0;
  const end = metresOfLine(road.pts);
  for (const {from, to} of spanRanges(road)) {
    if (from > at) runs.push(partOfLine(road.pts, at, from));
    at = Math.max(at, to);
  }
  if (at < end) runs.push(partOfLine(road.pts, at, end));
  return runs.filter((run) => run.length > 1);
}
/** What no longer lies on the line after it was moved goes. @returns {number} how many spans */
function dropLostSpans(road) {
  const reach = Math.max(0.5, 1 / mppNow());
  const isOn = (place) => nearestOnLine(road.pts, place).away <= reach;
  const spans = (road.spans || []).filter(({pts}) => isOn(pts[0]) && isOn(pts.at(-1)));
  const lost = (road.spans?.length || 0) - spans.length;
  if (spans.length) road.spans = spans;
  else delete road.spans;
  const joins = (road.joins || []).filter(isOn);
  if (joins.length) road.joins = joins;
  else delete road.joins;
  return lost;
}

/* ---------- points ---------- */

/** After every change of roads. */
function roadsChanged() {
  saveActive();
  objectsChanged();
  if (isSceneShown() && T3) placePois3D();
}
/** The line of a road between two of its points. */
const roadWayOf = (road, points) =>
  road.isStraight ? (k) => placesOf([points[k], points[k + 1]]) : null;

/** @returns {PointLine} */
function roadPointLine(road) {
  return {
    key: road,
    points: ctrlCells(road),
    locked: road.locked || [],
    mayChange: () => mayChangeRecord('roads', road),
    put(points, change) {
      pushUndo();
      const from = oldStretches(points.length - 1, change);
      const isMoved = ['moved', 'added', 'removed'].some((key) => change[key] !== undefined);
      if (isMoved) takeShape(road, reshapeRiver(road, points, from, roadWayOf(road, points)));
      else road.ctrl = ctrlOf(points);
      const lost = isMoved ? dropLostSpans(road) : 0;
      roadsChanged();
      if (lost) toast(`${tr('Мосты и тоннели остались в стороне и убраны из дороги')}: ${lost}`);
    },
    lock(k) {
      if (!mayChangeRecord('roads', road)) return;
      pushUndo();
      const locked = road.locked || [];
      const next = locked.includes(k) ? locked.filter((one) => one !== k) : [...locked, k];
      if (next.length) road.locked = next;
      else delete road.locked;
      roadsChanged();
    },
    fields: [
      {
        ...{key: 'r', name: 'Насыпь (+) или выемка (−) здесь, м', usual: 'как у профиля'},
        ...{least: -MAX_ROAD_RISE, most: MAX_ROAD_RISE},
      },
      {key: 'g', name: 'Уклон дальше не больше, %', least: 0.5, most: 100, usual: 'как у профиля'},
    ],
  };
}
function makeRoadPoints(road) {
  if (road.ctrl || !mayChangeRecord('roads', road)) return;
  pushUndo();
  withPoints(road, 0.6);
  roadsChanged();
}
