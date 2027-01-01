/* ================= Where the objects of the map are: outlines, what lies under the pointer, going there ================= */
/** Kinds whose outline encloses ground; a click inside takes them. */
const CLOSED_LISTS = ['lakes', 'plots', 'zones', 'vegZones'];
const isClosedList = (list) => ['towns', 'placed'].includes(list) || CLOSED_LISTS.includes(list);

/** A settlement from a file has no outline: its buildings tell where it stands, or else its streets and walls. */
function townPoints({outline, buildings, streets, walls}) {
  if (outline?.length) return outline;
  const parts = buildings.length ? buildings : [...streets, ...walls];
  return parts.flatMap(({pts}) => pts);
}
/** @returns {?{x: number, y: number}} the middle of a settlement; null when nothing tells where it stands */
function townMiddle(town) {
  if (Number.isFinite(town.x) && Number.isFinite(town.y)) return town;
  const points = townPoints(town);
  return points.length ? townBounds(points) : null;
}

/** @returns {number[][]} points of an object in map pixels: one for a place, a line, or an outline */
function recordOutline(list, record) {
  if (list === 'pois') return [[record.x, record.y]];
  if (list === 'canyons') return record.course;
  if (list === 'placed') return placedOutline(record);
  if (list !== 'towns') return record.pts;
  if (record.outline?.length) return record.outline;
  const points = townPoints(record);
  if (!points.length) return [[N / 2, N / 2]];
  const [xs, ys] = [0, 1].map((k) => points.map((point) => point[k]));
  const [x0, x1] = [arrayMin(xs), arrayMax(xs)];
  const [y0, y1] = [arrayMin(ys), arrayMax(ys)];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; // prettier-ignore
}
const arrayMin = (values) => values.reduce((a, b) => Math.min(a, b));
const arrayMax = (values) => values.reduce((a, b) => Math.max(a, b));

/* ---------- under the pointer ---------- */

/** From what is small and lies on top to what is large and lies below. */
const HIT_ORDER = [
  ...[
    'pois',
    'placed',
    'towns',
    'rivers',
    'roads',
    'cliffs',
    'canyons',
    'lakes',
    'plots',
    'vegZones',
  ],
  'zones',
];
const LINE_REACH_PX = 7;
const PLACE_REACH_PX = 10;

function isLineNear(points, [x, y], reach) {
  for (let k = 1; k < points.length; k++)
    if (distToSeg(x, y, ...points[k - 1], ...points[k]) <= reach) return true;
  return false;
}

/** Inside the outline and in none of the holes. */
const isInArea = (x, y, {pts, holes = []}) =>
  pointInPoly(x, y, pts) && !holes.some((ring) => pointInPoly(x, y, ring));

function isRecordAt(list, record, at) {
  const [x, y] = at;
  if (list === 'pois') return Math.hypot(record.x - x, record.y - y) <= PLACE_REACH_PX / cam.zoom;
  if (list === 'towns')
    return record.outline
      ? townAt(x, y) === record
      : record.buildings.some(({pts}) => pointInPoly(x, y, pts));
  if (list === 'placed') return isPlacedAt(record, at);
  if (CLOSED_LISTS.includes(list)) return isInArea(x, y, record);
  return isLineNear(recordOutline(list, record), at, LINE_REACH_PX / cam.zoom);
}

/** @returns {(list: string, record: object) => boolean} whether «Выбор» may take it: shown and not kept from selection */
function pickTest(viewId) {
  const isShown = recordSight(viewId);
  return (list, record) => isShown(list, record) && isRecordPickable(list, record);
}

/**
 * All objects at a place of the map, the upper ones first. The sign of a settlement stands for the settlement.
 * @returns {Ref[]}
 */
function refsAt(mx, my, viewId = layerView()) {
  if (viewId === 'map' && isInSurroundings(mx, my)) return [];
  const lists = objectLists();
  const canPick = pickTest(viewId);
  const found = HIT_ORDER.flatMap((list) =>
    lists[list]
      .filter((record) => canPick(list, record) && isRecordAt(list, record, [mx, my]))
      .reverse()
      .map((record) => ({list, record})),
  );
  const sign = found.find(({list, record}) => list === 'pois' && townMarker(record))?.record;
  const town = sign && townAt(sign.x, sign.y);
  if (!town || !canPick('towns', town)) return found;
  const others = found.filter(({record}) => record !== sign && record !== town);
  return [{list: 'towns', record: town}, ...others];
}

/* ---------- going there ---------- */

const PLACE_REACH_M = 400; // what is seen around a single place

/** The corners of a square with some places and the ground around them. @param {number[][]} points */
function cornersAround(points, least = PLACE_REACH_M) {
  const {x, y, span} = townBounds(points);
  const reach = Math.max(span / 2, least / mppNow());
  return [
    [x - reach, y - reach],
    [x + reach, y - reach],
    [x + reach, y + reach],
    [x - reach, y + reach],
  ];
}

/** Brings places into the active view. @param {number[][]} points */
function goToPlaces(points) {
  if (!points.length) return;
  if (!isHome()) returnToMap();
  const corners = cornersAround(points);
  if (space === 'scene') inspectScene(corners);
  else frameFeature(corners);
}
/** An object of a hidden layer is shown for as long as it is looked at. */
function goToRef(ref) {
  goToPlaces(recordOutline(ref.list, ref.record));
  revealRecords([ref]);
}

/* ---------- on the 2D map ---------- */

function tracePoints(points, isClosed) {
  ctx.beginPath();
  points.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(x, y)));
  if (isClosed) ctx.closePath();
}

/** Marks everything that is selected. The main one has a wider line, so it is told without colours. */
function drawSelectedRefs() {
  const refs = selectedRefs();
  // the only selected place or settlement has its own look already
  if (refs.length === 1 && ['pois', 'towns'].includes(refs[0].list)) return;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  const isShown = recordSight('map');
  refs.forEach(({list, record}, k) => {
    if (!isShown(list, record)) return;
    const width = k ? 2 : 3.5;
    const outline = recordOutline(list, record);
    if (list === 'pois') {
      ctx.beginPath();
      ctx.arc(...toScreen(...outline[0]), 13, 0, Math.PI * 2);
    } else tracePoints(outline, isClosedList(list));
    ctx.strokeStyle = 'rgba(20,20,20,.75)';
    ctx.lineWidth = width + 3;
    ctx.stroke();
    ctx.strokeStyle = MAPCOL.sel;
    ctx.lineWidth = width;
    ctx.stroke();
  });
  ctx.restore();
}
