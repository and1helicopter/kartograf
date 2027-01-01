/* ================= Guidelines: points, lines, circles and levels drawn to measure and to snap to ================= */
// They belong to the editor and never go into a game. The document keeps them in `guides`, and its history has them
// together with the objects. The list and its records are replaced and never changed in place, so what has been worked
// out from a record holds as long as the record. Whether one is hidden is a way of looking and is kept by the views.

/**
 * @typedef {object} Guideline
 * @property {string} id
 * @property {string} type of GUIDE_TYPES
 * @property {string} name
 * @property {number[][]} pts in cells, as many as the type needs: two points of an endless line, the middle and a point of
 *   a circle, three points of an arc, the corners of a contour, one point of the others
 * @property {number} [h] of a level, in metres
 * @property {boolean} [isLocked]
 * @property {string} [group] id of a group; one that is not there means none
 */

/**
 * `presses`: how many points finish it, 0 for a contour, which is finished on purpose; `needsBase`: the first press takes
 * the direction of a line that is there and gives two points at once.
 */
const GUIDE_TYPES = {
  point: {name: 'Точка', presses: 1, hint: 'Щелчок — поставить точку'},
  line: {name: 'Линия', presses: 2, hint: 'Два щелчка — прямая через всю карту'},
  parallel: {
    name: 'Параллель',
    presses: 3,
    needsBase: true,
    hint: 'Щёлкните по линии, затем там, где пройдёт параллель',
  },
  perpendicular: {
    name: 'Перпендикуляр',
    presses: 3,
    needsBase: true,
    hint: 'Щёлкните по линии, затем там, где пройдёт перпендикуляр',
  },
  circle: {name: 'Окружность', presses: 2, hint: 'Щелчок в центре, затем на окружности'},
  arc: {name: 'Дуга', presses: 3, hint: 'Три щелчка: начало, середина и конец дуги'},
  contour: {name: 'Контур', presses: 0, hint: 'Щелчки — углы, Enter или первая точка — замкнуть'},
  level: {name: 'Уровень', presses: 1, hint: 'Щелчок берёт высоту земли, плоскость видна в 3D'},
};
const LINE_GUIDES = ['line', 'parallel', 'perpendicular'];
const MAX_GUIDES = 500;
const MAX_CONTOUR_POINTS = 1000;
const MIN_CONTOUR_POINTS = 3;
const MAX_GUIDE_PLACE = 65536; // cells: far beyond the largest grid, and still exact
const MIN_GUIDE_SIZE = 0.001; // cells between two points that are not the same one

const guideById = (id) => active.guides.find((guide) => guide.id === id) || null;

/* ---------- what a file or the browser has ---------- */

const isGuidePlace = (place) =>
  Array.isArray(place) &&
  place.length === 2 &&
  place.every((v) => Number.isFinite(v) && Math.abs(v) <= MAX_GUIDE_PLACE);
/** How many points a record of a type has. @returns {[number, number]} the least and the most */
function guidePointLimits(type) {
  if (type === 'contour') return [MIN_CONTOUR_POINTS, MAX_CONTOUR_POINTS];
  const count = {point: 1, level: 1, arc: 3}[type] || 2;
  return [count, count];
}
const areApart = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by) >= MIN_GUIDE_SIZE;

/** @returns {?Guideline} */
function readGuide(raw) {
  const {id, type, name, pts, h, group} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name) || !Object.hasOwn(GUIDE_TYPES, type))
    return null;
  const [least, most] = guidePointLimits(type);
  if (!Array.isArray(pts) || pts.length < least || pts.length > most) return null;
  if (!pts.every(isGuidePlace)) return null;
  if (least > 1 && !pts.slice(1).every((place, k) => areApart(place, pts[k]))) return null;
  const isLevel = type === 'level';
  if (isLevel && !(Number.isFinite(h) && Math.abs(h) <= H_MAX)) return null;
  return {
    ...{id, type, name, pts: pts.map(([x, y]) => [x, y])},
    ...(isLevel && {h}),
    ...(raw.isLocked === true && {isLocked: true}),
    ...(isStructureId(group) && {group}),
  };
}

/** The same guidelines on a grid that is so many times finer. */
const scaledGuides = (guides, factor) =>
  guides.map((guide) => ({...guide, pts: guide.pts.map(([x, y]) => [x * factor, y * factor])}));

/* ---------- making one from the points that were put down ---------- */

const roundGuidePlace = (place) => place.map(roundSnapped);

/**
 * @param {string} type
 * @param {number[][]} pts as they were pressed; a parallel begins with two points of its base
 * @returns {?{type: string, pts: number[][]}} null while the points are not enough
 */
function guideShape(type, pts) {
  const {needsBase} = GUIDE_TYPES[type];
  const [least, most] = needsBase ? [3, 3] : guidePointLimits(type);
  if (pts.length < least || pts.length > most) return null;
  if (!needsBase) {
    const places = pts.map(roundGuidePlace);
    const isGood = places.slice(1).every((place, k) => areApart(place, places[k]));
    return isGood ? {type, pts: places} : null;
  }
  const [[ax, ay], [bx, by], through] = pts;
  const size = Math.hypot(bx - ax, by - ay);
  if (size < MIN_GUIDE_SIZE) return null;
  const [dx, dy] = [(bx - ax) / size, (by - ay) / size];
  const reach = N / 4; // the second point is far enough to keep the direction exact
  const [east, south] = type === 'parallel' ? [dx, dy] : [-dy, dx];
  const other = [through[0] + east * reach, through[1] + south * reach];
  return {type, pts: [through, other].map(roundGuidePlace)};
}

/* ---------- where it runs ---------- */

const CIRCLE_PARTS = 360;
const FLAT_ARC = 1e-6; // three points so nearly in a row have no circle

/** The part of an endless line that lies on the map. @returns {?number[][]} */
function lineOnMap([[ax, ay], [bx, by]], size) {
  let [from, to] = [-Infinity, Infinity];
  for (const [at, way] of [
    [ax, bx - ax],
    [ay, by - ay],
  ]) {
    if (!way && (at < 0 || at > size)) return null;
    if (!way) continue;
    const ends = [-at / way, (size - at) / way];
    from = Math.max(from, Math.min(...ends));
    to = Math.min(to, Math.max(...ends));
  }
  if (!(from < to)) return null;
  return [from, to].map((part) => [ax + (bx - ax) * part, ay + (by - ay) * part]);
}

/** The circle of an arc. @returns {?{middle: number[], radius: number, from: number, way: number}} angles */
function arcCircle([[ax, ay], [bx, by], [cx, cy]]) {
  const doubled = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const span = Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - bx, cy - by));
  if (Math.abs(doubled) < FLAT_ARC * span * span) return null;
  const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  const x = (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / doubled;
  const y = (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / doubled;
  const angleOf = (atX, atY) => Math.atan2(atY - y, atX - x);
  const whole = 2 * Math.PI;
  const turnTo = (angle, from) => (((angle - from) % whole) + whole) % whole;
  const from = angleOf(ax, ay);
  const end = turnTo(angleOf(cx, cy), from);
  const isForward = turnTo(angleOf(bx, by), from) <= end;
  return {
    middle: [x, y],
    radius: Math.hypot(ax - x, ay - y),
    from,
    way: isForward ? end : end - whole,
  };
}
/** @returns {?{middle: number[], radius: number, from: number, way: number}} null for what is not round */
function guideCircle({type, pts}) {
  if (type === 'arc') return arcCircle(pts);
  if (type !== 'circle') return null;
  const [middle, [x, y]] = pts;
  const radius = Math.hypot(x - middle[0], y - middle[1]);
  return {middle, radius, from: 0, way: 2 * Math.PI};
}

function workOutPath(guide, size) {
  const {type, pts} = guide;
  if (type === 'point' || type === 'level') return [];
  if (LINE_GUIDES.includes(type)) return lineOnMap(pts, size) || [];
  if (type === 'contour') return [...pts, pts[0]];
  const circle = guideCircle(guide);
  if (!circle) return [pts[0], pts[2]];
  const {middle, radius, from, way} = circle;
  const parts = Math.max(8, Math.ceil((CIRCLE_PARTS * Math.abs(way)) / (2 * Math.PI)));
  return Array.from({length: parts + 1}, (_, k) => {
    const angle = from + (way * k) / parts;
    return [middle[0] + radius * Math.cos(angle), middle[1] + radius * Math.sin(angle)];
  });
}
/** @type {WeakMap<Guideline, {size: number, path: number[][]}>} */
const guidePaths = new WeakMap();
/** The course of a guideline as a line of short stretches; empty for a point and a level. @returns {number[][]} */
function guidePath(guide, size = N) {
  const known = guidePaths.get(guide);
  if (known?.size === size) return known.path;
  const path = workOutPath(guide, size);
  guidePaths.set(guide, {size, path});
  return path;
}

/** The places of a guideline that somebody has put or that are its middle. */
function guideAnchors(guide) {
  const {type, pts} = guide;
  if (type === 'parallel' || type === 'perpendicular') return pts.slice(0, 1);
  const circle = type === 'arc' && guideCircle(guide);
  return circle ? [...pts, circle.middle] : pts;
}
