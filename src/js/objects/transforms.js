/* ================= Placed objects and signs: moving, turning and scaling several of them together ================= */
// A transform is worked out from where the objects were at its start, so a long drag adds no errors. Everything else on
// the map has its shape in the ground already: it is not moved, and the person is told how many such objects there are.

const MOVABLE_LISTS = ['placed', 'pois'];
const isMovable = ({list}) => MOVABLE_LISTS.includes(list);

/**
 * @typedef {object} ObjectMove
 * @property {number[]} [shift] cells to the east and south
 * @property {number} [turn] degrees clockwise
 * @property {number} [scale]
 * @property {number} [rise] metres
 * @property {number[]} pivot in cells
 *
 * @typedef {{ref: Ref, was: object}} MovedObject
 */

const TRANSFORM_FIELDS = ['x', 'y', 'turn', 'scale', 'lift', 'base'];
/** @param {Ref[]} refs @returns {MovedObject[]} */
const rememberPlaces = (refs) =>
  refs.map((ref) => ({
    ref,
    was: Object.fromEntries(TRANSFORM_FIELDS.map((field) => [field, ref.record[field]])),
  }));
/** Places of the map keep more digits than a snapped point: an object may be smaller than a cell. */
const roundPlace = (value) => +value.toFixed(5);
const roundTurn = (turn) => +(((turn % 360) + 360) % 360).toFixed(3);

/** Puts the objects where a transform takes them from their start. @param {MovedObject[]} moved @param {ObjectMove} move */
function applyMove(moved, {shift = [0, 0], turn = 0, scale = 1, rise = 0, pivot}) {
  const way = turnOf(turn);
  const edge = N - POI_EDGE;
  for (const {ref, was} of moved) {
    const {record} = ref;
    const from = [(was.x - pivot[0]) * scale, (was.y - pivot[1]) * scale];
    const [east, south] = turnedPoint(from, way);
    record.x = roundPlace(clamp(pivot[0] + east + shift[0], 0, edge));
    record.y = roundPlace(clamp(pivot[1] + south + shift[1], 0, edge));
    if (ref.list !== 'placed') continue;
    record.turn = roundTurn(was.turn + turn);
    record.scale = clamp(+(was.scale * scale).toFixed(4), 0.01, 100);
    if (record.isOnSurface) record.lift = roundMetres(was.lift + rise);
    else record.base = roundMetres(was.base + rise);
    if (record.isOnSurface === false) record.lift = was.lift;
  }
}

/* ---------- the pivot ---------- */

/** @type {{key: string, place: number[]}} where a person has put the pivot of the objects that are selected */
let ownPivot = {key: '', place: [0, 0]};
const refsKey = (refs) =>
  refs.map(({list, record}) => record.id || `${list}${objectLists()[list].indexOf(record)}`).join();

/** The middle that several objects turn round. */
function pivotOf(refs) {
  if (ownPivot.key && ownPivot.key === refsKey(refs)) return ownPivot.place;
  if (refs.length === 1) return [refs[0].record.x, refs[0].record.y];
  const places = refs.map(({record}) => [record.x, record.y]);
  const [xs, ys] = [0, 1].map((axis) => places.map((place) => place[axis]));
  return [(arrayMin(xs) + arrayMax(xs)) / 2, (arrayMin(ys) + arrayMax(ys)) / 2];
}
function setPivot(refs, place) {
  ownPivot = place ? {key: refsKey(refs), place} : {key: '', place: [0, 0]};
}

/* ---------- one step for a change from «Свойства» or a command ---------- */

/** The objects of a selection that can be moved, and how many cannot. @returns {{movable: Ref[], baked: number}} */
function splitMovable(refs) {
  const movable = refs.filter(isMovable);
  return {movable, baked: refs.length - movable.length};
}
const bakedText = (baked) => (baked ? `${tr('Не сдвинуты, их форма уже в земле')}: ${baked}` : '');

/**
 * @param {Ref[]} refs @param {string} label of the button that repeats it
 * @param {(refs: Ref[]) => void} change @param {string} [done]
 */
function changeMovable(refs, label, change, done = 'Изменено') {
  const {movable, baked} = splitMovable(refs);
  if (!movable.length) {
    showBlock(null, {
      reason: 'Форма этих объектов уже в земле: двигать можно размещённые объекты и знаки',
    });
    return [];
  }
  const changed = changeRefs(movable, {
    ...{action: 'move', label, done, effect: bakedText(baked), isTold: baked > 0},
    apply: change,
  });
  if (changed.length) followPlaced3D();
  return changed;
}
/** @param {Ref[]} refs @param {ObjectMove} move */
const shiftRefs = (refs, move, label = 'Переместить') =>
  changeMovable(refs, label, (free) => {
    const whole = {pivot: pivotOf(free), ...move};
    applyMove(rememberPlaces(free), whole);
    followArrays(free, whole);
  });

/** A change of placed objects alone. @param {(record: PlacedObject) => void} change */
function changePlaced(refs, label, change, done = 'Изменено') {
  const placed = refs.filter(({list}) => list === 'placed');
  const changed = changeRefs(placed, {
    ...{action: 'move', label, done},
    apply: (free) => free.forEach(({record}) => change(record)),
  });
  if (changed.length) followPlaced3D();
  return changed;
}

/* ---------- directions ---------- */

/** The axes that a locked direction and the number fields of a shift go along. */
const OBJECT_AXES_OF = {
  world: 'Карты',
  object: 'Объекта',
  surface: 'Уклона земли',
  guide: 'Ближайшей направляющей',
};
const axesKind = 'world';
/** @param {Ref} ref @returns {number} degrees of the first axis */
function axesTurn({record}) {
  if (axesKind === 'object') return record.turn || 0;
  if (axesKind === 'surface') {
    const reach = 2;
    const {x, y} = record;
    const east = mapGroundAt(x + reach, y) - mapGroundAt(x - reach, y);
    const south = mapGroundAt(x, y + reach) - mapGroundAt(x, y - reach);
    return east || south ? (Math.atan2(south, east) * 180) / Math.PI : 0;
  }
  return axesKind === 'guide' ? (guideTurnNear([record.x, record.y]) ?? 0) : 0;
}
/** @returns {?number} the direction of the nearest stretch of a guideline */
function guideTurnNear([x, y]) {
  let found = null;
  let nearest = Infinity;
  for (const {pts} of active.guides || [])
    for (let k = 1; k < pts.length; k++) {
      const [a, b] = [pts[k - 1], pts[k]];
      const away = distToSeg(x, y, a[0], a[1], b[0], b[1]);
      if (away >= nearest) continue;
      nearest = away;
      found = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    }
  return found;
}
