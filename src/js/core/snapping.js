/* ================= Snapping: its settings and the places that a point can snap to ================= */
// A setting of the browser, like the grid. It changes only the point that is being put down: nothing that is on the map
// moves because of it, and a target works also while the grid itself is hidden.
const SNAP_KEY = 'kartograf.snapping';
const SNAP_RADIUS = {min: 4, max: 40, usual: 12}; // CSS px
/**
 * What a point can snap to, in the order of the settings. `isFirst`: on for a new person. `isLater`: has come after
 * people had chosen their settings, so a record that does not know it keeps it off.
 */
const SNAP_TARGETS = {
  grid: {
    name: 'Сетка',
    note: 'Пересечения главных линий с выбранным шагом, даже если сетка скрыта. Тонкие деления не притягивают',
    isFirst: true,
  },
  guides: {
    name: 'Построения',
    note: 'Точки, пересечения и линии построений, даже если они скрыты в «Отображении»',
    isFirst: true,
  },
  points: {name: 'Точки', note: 'Знаки, точки дорог и углы контуров'},
  lines: {name: 'Линии', note: 'Реки, дороги, обрывы и берега озёр'},
  borders: {name: 'Границы', note: 'Области, участки, рамки регионов и край карты'},
  align: {
    name: 'Выравнивание',
    note: 'На одной вертикали или горизонтали с точкой рядом или с точкой начатой линии. Только на 2D-карте',
    isFirst: true,
    isLater: true,
  },
};

/**
 * @typedef {object} SnapSpot a place that a point takes instead of the one under the pointer
 * @property {number} x
 * @property {number} y in cells
 * @property {string} target of SNAP_TARGETS
 * @property {string} [list] @property {object} [record] the object it belongs to
 * @property {string} [name] of something that is no object
 * @property {{axis: 'x'|'y', at: number[]}[]} [axes] of an alignment: what the place has in common with which one
 *
 * @typedef {object} SnapLens how a view measures the way from the pointer to a place
 * @property {'map'|'scene'} viewId
 * @property {number} reach in cells: nothing further away can be within the radius
 * @property {number} mpp metres per CSS pixel
 * @property {(x: number, y: number) => number} away in CSS pixels
 */

/** @returns {{isOn: boolean, radius: number, targets: Object<string, boolean>}} */
function readSnapping(raw) {
  const isSaved = !!raw && typeof raw === 'object' && !Array.isArray(raw);
  const {isOn, radius, targets} = isSaved ? raw : {};
  const own = targets && typeof targets === 'object' ? targets : {};
  const wanted = Object.entries(SNAP_TARGETS).map(([id, {isFirst = false, isLater = false}]) => [
    id,
    typeof own[id] === 'boolean' ? own[id] : isFirst && !(isSaved && isLater),
  ]);
  return {
    isOn: isOn === true,
    radius: snapRadius(radius),
    targets: Object.fromEntries(wanted),
  };
}
const snapRadius = (value) =>
  Number.isFinite(value)
    ? clamp(Math.round(value), SNAP_RADIUS.min, SNAP_RADIUS.max)
    : SNAP_RADIUS.usual;

function loadSnapping() {
  try {
    return readSnapping(JSON.parse(localStorage.getItem(SNAP_KEY)));
  } catch {
    return readSnapping(null); // blocked storage or a broken record
  }
}
const snapping = loadSnapping();

/** @param {{isOn?: boolean, radius?: number, targets?: Object<string, boolean>}} change */
function setSnapping({targets, ...change}) {
  Object.assign(snapping, change);
  Object.assign(snapping.targets, targets);
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(snapping));
  } catch {
    // storage is optional: the setting then lasts until the page closes
  }
  syncAids();
  syncRibbon();
  needsDraw = true;
}

/* ---------- the nearest place ---------- */

const squareRing = ({x, y, size}) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];
const isWithinMap = (x, y) => x >= 0 && y >= 0 && x <= N && y <= N;

/** Of all the places that are offered keeps the nearest one within the radius. */
function snapSearch(lens, [x, y]) {
  let best = null;
  let bestAway = snapping.radius;
  const offer = (spot) => {
    if (Math.abs(spot.x - x) > lens.reach || Math.abs(spot.y - y) > lens.reach) return;
    if (!isWithinMap(spot.x, spot.y)) return;
    const away = lens.away(spot.x, spot.y);
    if (away > bestAway) return;
    best = spot;
    bestAway = away;
  };
  return {offer, best: () => best};
}

/** The place of a path that is nearest to a point, null when the whole path is out of reach. */
const nearestOnPath = (path, isClosed, place, reach) =>
  nearestStretch(path, isClosed, place, reach)?.place || null;
/** The same with the stretch where it lies. @returns {?{place: number[], along: number[][], away: number}} */
function nearestStretch(path, isClosed, [x, y], reach) {
  let best = null;
  let bestAway = reach;
  for (let k = isClosed ? 0 : 1; k < path.length; k++) {
    const [ax, ay] = path[k ? k - 1 : path.length - 1];
    const [bx, by] = path[k];
    if (Math.min(ax, bx) - bestAway > x || Math.max(ax, bx) + bestAway < x) continue;
    if (Math.min(ay, by) - bestAway > y || Math.max(ay, by) + bestAway < y) continue;
    const [dx, dy] = [bx - ax, by - ay];
    const length = dx * dx + dy * dy;
    const part = length ? clamp(((x - ax) * dx + (y - ay) * dy) / length, 0, 1) : 0;
    const place = [ax + dx * part, ay + dy * part];
    const away = Math.hypot(x - place[0], y - place[1]);
    if (away > bestAway) continue;
    if (!length) continue;
    bestAway = away;
    best = {
      place,
      away,
      along: [
        [ax, ay],
        [bx, by],
      ],
    };
  }
  return best;
}

/* ---------- what each target offers ---------- */

const POINT_LISTS = ['pois', 'roads', 'plots', 'zones', 'vegZones', 'lakes', 'rivers', 'cliffs'];
const MAX_CROSSED = 20; // guidelines near one place whose crossings are looked for
const SIDE_BY_SIDE = 0.01; // sine of the angle between two lines that have no clear crossing
const LINE_LISTS = ['rivers', 'roads', 'cliffs', 'lakes'];
const BORDER_LISTS = ['zones', 'plots', 'vegZones'];

/** The course of a river or a cliff is smoothed after it is drawn: only its ends are points that somebody has put. */
function pointsOfRecord(list, {x, y, pts = []}) {
  if (list === 'pois') return [[x, y]];
  return ['rivers', 'cliffs'].includes(list) ? [pts[0], pts.at(-1)].filter(Boolean) : pts;
}

function offerPoints({lens, search, moved}) {
  for (const list of POINT_LISTS)
    for (const record of shownRecords(list, lens.viewId)) {
      if (record === moved) continue;
      for (const [x, y] of pointsOfRecord(list, record))
        search.offer({x, y, target: 'points', list, record});
    }
}

function offerPaths({lens, search, place}, target, lists) {
  for (const list of lists)
    for (const record of shownRecords(list, lens.viewId)) {
      const isClosed = isClosedList(list);
      for (const ring of [record.pts, ...(record.holes || [])]) {
        const near = ring && nearestOnPath(ring, isClosed, place, lens.reach);
        if (near) search.offer({x: near[0], y: near[1], target, list, record});
      }
    }
}

function offerBorders(quest) {
  offerPaths(quest, 'borders', BORDER_LISTS);
  const {lens, search, place} = quest;
  const offerRing = (ring, name) => {
    const near = nearestOnPath(ring, true, place, lens.reach);
    if (near) search.offer({x: near[0], y: near[1], target: 'borders', name});
  };
  if (lens.viewId === 'map' && areFramesShown())
    for (const {name, rect} of docs.regions) offerRing(squareRing(rect), name);
  offerRing(squareRing({x: 0, y: 0, size: N}), tr('край карты'));
}

/** Places that stand for themselves: what was put down, and where two guidelines cross. */
function offerGuidePoints({lens, search, place}) {
  const near = [];
  for (const guide of guidesToSnapTo(lens.viewId)) {
    const spot = {target: 'guides', name: guide.name};
    for (const [x, y] of guideAnchors(guide)) search.offer({x, y, ...spot});
    const stretch = nearestStretch(guidePath(guide), false, place, lens.reach);
    if (stretch) near.push({...stretch, spot});
  }
  near.slice(0, MAX_CROSSED).forEach((one, k) => {
    for (const other of near.slice(k + 1, MAX_CROSSED)) {
      const at = crossingOf(one.along, other.along);
      if (at)
        search.offer({
          x: at[0],
          y: at[1],
          ...one.spot,
          name: `${one.spot.name} × ${other.spot.name}`,
        });
    }
  });
}
/** Where two straight lines cross, null when they run side by side. */
function crossingOf([[ax, ay], [bx, by]], [[cx, cy], [dx, dy]]) {
  const [east, south, otherEast, otherSouth] = [bx - ax, by - ay, dx - cx, dy - cy];
  const size = east * otherSouth - south * otherEast;
  const least = SIDE_BY_SIDE * Math.hypot(east, south) * Math.hypot(otherEast, otherSouth);
  if (Math.abs(size) <= least) return null;
  const part = ((cx - ax) * otherSouth - (cy - ay) * otherEast) / size;
  return [ax + east * part, ay + south * part];
}
function offerGuideLines({lens, search, place}) {
  for (const guide of guidesToSnapTo(lens.viewId)) {
    const spot = {target: 'guides', name: guide.name};
    const isPlane = guide.type === 'level' && lens.viewId === 'scene';
    const near = isPlane
      ? levelPlaceNear(place, guide.h)
      : nearestOnPath(guidePath(guide), false, place, lens.reach);
    if (!near) continue;
    const [x, y] = isPlane ? near : onCircle(guide, near);
    search.offer({x, y, ...spot});
  }
}
/** The path of a circle is made of straight parts; the point belongs on the circle itself. */
function onCircle(guide, [x, y]) {
  const circle = guideCircle(guide);
  if (!circle) return [x, y];
  const {middle, radius} = circle;
  const scale = radius / Math.hypot(x - middle[0], y - middle[1]);
  return [middle[0] + (x - middle[0]) * scale, middle[1] + (y - middle[1]) * scale];
}

/** Exact places win over a place anywhere on a line, and a line over the grid, which is everywhere. Alignment is a last help. */
const SNAP_RANKS = [
  {points: offerPoints, guides: offerGuidePoints},
  {
    guides: offerGuideLines,
    lines: (quest) => offerPaths(quest, 'lines', LINE_LISTS),
    borders: offerBorders,
  },
  {
    grid({lens, search, place}) {
      const [x, y] = gridNodeNear(place, lens.mpp);
      search.offer({x, y, target: 'grid'});
    },
  },
  {align: offerAlignment},
];

/**
 * The place that a point near a target takes.
 * @param {SnapLens} lens
 * @param {[number, number]} place under the pointer, in cells
 * @param {?object} [moved] the object that is being moved: it does not snap to itself
 * @returns {?SnapSpot}
 */
function findSnap(lens, place, moved = null) {
  for (const rank of SNAP_RANKS) {
    const search = snapSearch(lens, place);
    for (const [target, offer] of Object.entries(rank))
      if (snapping.targets[target]) offer({lens, search, place, moved});
    const spot = search.best();
    if (spot) return spot;
  }
  return null;
}

/* ---------- points that have snapped ---------- */

const SNAPPED_DIGITS = 4; // of a cell: a cell may be 80 m wide, and two digits would miss the line of the grid by a metre
/** @type {WeakMap<number[], number[]>} a point of the line in hand → where the pointer was, in cells */
const pressedPlaces = new WeakMap();
/** @type {WeakSet<number[]>} */
const snappedPoints = new WeakSet();

/** A new point of a line. @param {?SnapSpot} spot none leaves it under the pointer */
function newLinePoint(place, spot) {
  const point = spot ? [spot.x, spot.y] : [...place];
  pressedPlaces.set(point, place);
  if (spot) snappedPoints.add(point);
  return point;
}
/** Which points of a line have snapped: a record of the line carries their numbers. @returns {number[]} */
const snappedIndexes = (pts) => [...pts.keys()].filter((k) => snappedPoints.has(pts[k]));
/** Other arrays for the same points, out of a record or on a finer grid, stay where their targets are. */
function markSnapped(pts, indexes) {
  for (const k of indexes) snappedPoints.add(pts[k]);
  return pts;
}
const roundSnapped = (value) => +value.toFixed(SNAPPED_DIGITS);
