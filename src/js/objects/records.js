/* ================= Placed objects: what a document keeps about them ================= */
// Everything here is optional and belongs to the editor: signs, zones and plots are never turned into placed objects. Each
// record has an `id` that stays through edits; series, arrays, cuts and accepted overlaps name objects by it. Lengths are
// metres, places are cells of the map and turns are degrees clockwise. A good record is kept as it is when a project opens.

/**
 * @typedef {object} ObjectPart one built-in model, or another component, inside an object
 * @property {string} id
 * @property {string} [model] of MODELS
 * @property {string} [component] id of a component instead of a model
 * @property {number} [version] of that component
 * @property {number[]} [size] width, height and depth
 * @property {string} [colour]
 * @property {number} x metres to the right of the middle of the object
 * @property {number} y metres above its base
 * @property {number} z metres towards its back
 * @property {number} turn
 *
 * @typedef {object} PlacedObject
 * @property {string} id
 * @property {string} name
 * @property {string} [model] of MODELS
 * @property {number[]} [size]
 * @property {string} [colour]
 * @property {ObjectPart[]} [parts] several models as one object
 * @property {string} [component] id of its series; then the series gives the parts
 * @property {number} [version] of the series
 * @property {Record<string, object>} [overrides] own values of this instance, by the id of a part
 * @property {number} x @property {number} y @property {number} turn
 * @property {number} scale
 * @property {boolean} [isMirrored]
 * @property {'upright'|'normal'|'pad'} axis
 * @property {boolean} isOnSurface whether the height follows the ground
 * @property {number} lift metres above the ground, with `isOnSurface`
 * @property {number} [base] metres above the zero of the heights, without it
 * @property {string} [array] id of the array that has made it
 * @property {number} [slot] its number there
 * @property {boolean} [isOwnPlace] the array leaves it alone
 * @property {object[]} [cuts] live cuts, see cuts.js
 * @property {object[]} [openings] fixed cuts in the metres of the object itself
 *
 * @typedef {object} ObjectComponent a series
 * @property {string} id @property {string} name
 * @property {number} version
 * @property {ObjectPart[]} parts
 * @property {{version: number, parts: ObjectPart[]}[]} past versions that instances may still have
 */

const MAX_PLACED = 5000;
const MAX_COMPONENTS = 300;
const MAX_PAST_VERSIONS = 40;
const MAX_PARTS = 60;
const MAX_ARRAYS = 300;
const MAX_PICK_SETS = 200;
const MAX_ACCEPTED = 2000;
const MAX_OBJECT_SIDE = 2000; // metres
const MAX_CUTS = 40;
const OBJECT_AXES = ['upright', 'normal', 'pad'];
const CUT_KINDS = ['minus', 'common', 'half'];

const isNumberIn = (value, least, most) =>
  Number.isFinite(value) && value >= least && value <= most;
const isOptional = (value, isGood) => value === undefined || isGood(value);
const isObjectSize = (size) =>
  Array.isArray(size) &&
  size.length === 3 &&
  size.every((side) => isNumberIn(side, 0.1, MAX_OBJECT_SIDE));
const isObjectColour = (colour) => typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour);
const isTurn = (turn) => isNumberIn(turn, -3600, 3600);

function isObjectPart(part) {
  if (!isPlainRecord(part) || !isStructureId(part.id)) return false;
  const {model, component, version, size, colour, x, y, z, turn} = part;
  const isOfSeries = isStructureId(component) && Number.isInteger(version) && version > 0;
  const isPlace = [x, y, z].every((at) => isNumberIn(at, -MAX_OBJECT_SIDE, MAX_OBJECT_SIDE));
  return (
    (isOfSeries || Object.hasOwn(MODELS, model)) &&
    isPlace &&
    isTurn(turn) &&
    isOptional(size, isObjectSize) &&
    isOptional(colour, isObjectColour)
  );
}
const areObjectParts = (parts) =>
  Array.isArray(parts) &&
  parts.length > 0 &&
  parts.length <= MAX_PARTS &&
  parts.every(isObjectPart) &&
  new Set(parts.map(({id}) => id)).size === parts.length;

const isOverride = (own) =>
  isPlainRecord(own) &&
  isOptional(own.size, isObjectSize) &&
  isOptional(own.colour, isObjectColour) &&
  isOptional(own.isHidden, (flag) => flag === true);
const areOverrides = (overrides) =>
  isPlainRecord(overrides) &&
  Object.entries(overrides).every(([id, own]) => isStructureId(id) && isOverride(own));

const isObjectCut = (cut) =>
  isPlainRecord(cut) &&
  isStructureId(cut.id) &&
  isStructureId(cut.cutter) &&
  typeof cut.isEnabled === 'boolean' &&
  isOptional(cut.kind, (kind) => CUT_KINDS.includes(kind));
const isOpening = (opening) =>
  isPlainRecord(opening) &&
  isRing(opening.ring) &&
  isNumberIn(opening.low, -1e5, 1e5) &&
  isNumberIn(opening.high, opening.low, 1e5) &&
  isOptional(opening.kind, (kind) => CUT_KINDS.includes(kind)) &&
  isOptional(opening.group, isStructureId);

function isPlacedObject(raw) {
  const {id, name, model, parts, component, version, x, y, turn, scale, axis} = raw;
  const isOfSeries = isStructureId(component) && Number.isInteger(version) && version > 0;
  const hasHeight = raw.isOnSurface === true || isNumberIn(raw.base, -H_MAX * 2, H_MAX * 2);
  const isCutList = (isGood) => (list) =>
    Array.isArray(list) && list.length <= MAX_CUTS * 20 && list.every(isGood);
  return (
    isStructureId(id) &&
    isStructureWord(name) &&
    (isOfSeries || areObjectParts(parts) || Object.hasOwn(MODELS, model)) &&
    [x, y].every((at) => isNumberIn(at, -MAX_GUIDE_PLACE, MAX_GUIDE_PLACE)) &&
    isTurn(turn) &&
    isNumberIn(scale, 0.01, 100) &&
    OBJECT_AXES.includes(axis) &&
    typeof raw.isOnSurface === 'boolean' &&
    isNumberIn(raw.lift, -H_MAX, H_MAX) &&
    hasHeight &&
    isOptional(raw.size, isObjectSize) &&
    isOptional(raw.colour, isObjectColour) &&
    isOptional(raw.overrides, areOverrides) &&
    isOptional(raw.array, isStructureId) &&
    isOptional(raw.slot, (slot) => Number.isInteger(slot) && slot >= 0) &&
    isOptional(raw.cuts, isCutList(isObjectCut)) &&
    isOptional(raw.openings, isCutList(isOpening))
  );
}

function isObjectComponent({id, name, version, parts, past}) {
  const isPast = (one) =>
    isPlainRecord(one) && Number.isInteger(one.version) && areObjectParts(one.parts);
  return (
    isStructureId(id) &&
    isStructureWord(name) &&
    Number.isInteger(version) &&
    version > 0 &&
    areObjectParts(parts) &&
    Array.isArray(past) &&
    past.length <= MAX_PAST_VERSIONS &&
    past.every(isPast)
  );
}

const ARRAY_KINDS = ['line', 'ring', 'grid', 'path', 'area'];
const ARRAY_TURNS = ['keep', 'along', 'out'];
function isObjectArray(raw) {
  const {id, name, kind, count, rows, step, rowStep, radius, turn, facing, spread, seed} = raw;
  const {turnSpread, sizeSpread, sample, x, y, ring} = raw;
  return (
    isStructureId(id) &&
    isStructureWord(name) &&
    ARRAY_KINDS.includes(kind) &&
    ARRAY_TURNS.includes(facing) &&
    [count, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 1000) &&
    [step, rowStep, radius].every((m) => isNumberIn(m, 0.1, 1e5)) &&
    isTurn(turn) &&
    isNumberIn(spread, 0, 1e4) &&
    isNumberIn(turnSpread, 0, 180) &&
    isNumberIn(sizeSpread, 0, 0.9) &&
    Number.isInteger(seed) &&
    [x, y].every((at) => isNumberIn(at, -MAX_GUIDE_PLACE, MAX_GUIDE_PLACE)) &&
    isPlainRecord(sample) &&
    isPlacedObject({...sample, id, x: 0, y: 0}) &&
    isOptional(ring, (way) => Array.isArray(way) && way.length > 1 && way.every(isGuidePlace))
  );
}

const PICK_SET_KINDS = ['union', 'common', 'minus'];
/** A set holds objects by their uid, or puts two other sets together. */
function isPickSet({id, name, objects, kind, of}) {
  const isMade = PICK_SET_KINDS.includes(kind) && Array.isArray(of) && of.length === 2;
  const isPlain = kind === undefined && Array.isArray(objects) && objects.every(isStructureId);
  return (
    isStructureId(id) && isStructureWord(name) && (isPlain || (isMade && of.every(isStructureId)))
  );
}
/** An overlap that somebody has found right: it holds while both objects keep their models. */
const isAcceptedOverlap = ({id, pair, models}) =>
  isStructureId(id) &&
  [pair, models].every(
    (two) => Array.isArray(two) && two.length === 2 && two.every((one) => typeof one === 'string'),
  );

/** Settings of a grove under a name. */
const isGrovePreset = ({id, name, zone, rules}) =>
  isStructureId(id) &&
  isStructureWord(name) &&
  isPlainRecord(zone) &&
  isPlainRecord(rules) &&
  isNumberIn(zone.perHa, 0, 1200) &&
  Array.isArray(zone.share) &&
  zone.share.length === 4 &&
  zone.share.every((share) => isNumberIn(share, 0, 1)) &&
  ['grass', 'bush', 'sMin', 'sMax'].every((key) =>
    isOptional(zone[key], (value) => isNumberIn(value, 0, 5)),
  );

/** @returns {(raw: any) => ?object} the record itself when it is good */
const readWhole = (isGood) => (raw) => (isPlainRecord(raw) && isGood(raw) ? raw : null);

/** The lists of this phase for `ID_LISTS`. */
const OBJECT_ID_LISTS = {
  placed: {
    read: readWhole(isPlacedObject),
    most: MAX_PLACED,
    over: 'Размещённых объектов стало бы больше, чем помещается',
  },
  components: {
    read: readWhole(isObjectComponent),
    most: MAX_COMPONENTS,
    over: 'Серий стало бы больше, чем помещается',
  },
  arrays: {
    read: readWhole(isObjectArray),
    most: MAX_ARRAYS,
    over: 'Массивов стало бы больше, чем помещается',
  },
  pickSets: {
    read: readWhole(isPickSet),
    most: MAX_PICK_SETS,
    over: 'Сохранённых выделений стало бы больше, чем помещается',
  },
  grovePresets: {
    read: readWhole(isGrovePreset),
    most: 100,
    over: 'Готовых настроек рощи стало бы больше, чем помещается',
  },
  accepted: {
    read: readWhole(isAcceptedOverlap),
    most: MAX_ACCEPTED,
    over: 'Намеренных пересечений стало бы больше, чем помещается',
  },
};
const OBJECT_FIELDS = Object.keys(OBJECT_ID_LISTS);
/** The lists that hold something, for a file. */
const objectFieldsOf = (doc) =>
  Object.fromEntries(
    OBJECT_FIELDS.filter((field) => doc[field]?.length).map((field) => [field, doc[field]]),
  );
const emptyObjectFields = () => Object.fromEntries(OBJECT_FIELDS.map((field) => [field, []]));

/** How close objects may come and how steep the ground under them may be; a project may have its own. */
const USUAL_LIMITS = {gap: 0.3, sink: 0.5, near: 1, slope: 20, road: 1};
const LIMIT_RANGES = {
  gap: [0, 100],
  sink: [0, 100],
  near: [0, 1000],
  slope: [1, 89],
  road: [0, 100],
};
function readObjectLimits(raw) {
  if (!isPlainRecord(raw)) return null;
  const good = Object.entries(raw).filter(
    ([key, value]) => LIMIT_RANGES[key] && isNumberIn(value, ...LIMIT_RANGES[key]),
  );
  return good.length ? Object.fromEntries(good) : null;
}
const objectLimits = () => ({...USUAL_LIMITS, ...active.objectLimits});

/* ---------- finding them ---------- */

/** @type {?Map<string, PlacedObject>} copies that stand for objects while the export corrects them */
let placedStandIns = null;
function withStandIns(records, work) {
  placedStandIns = new Map(records.map((record) => [record.id, record]));
  try {
    return work();
  } finally {
    placedStandIns = null;
  }
}
const placedById = (id) =>
  placedStandIns?.get(id) || active.placed.find((record) => record.id === id) || null;
const componentById = (id, doc = active) => doc.components?.find((one) => one.id === id) || null;
const arrayById = (id) => active.arrays.find((one) => one.id === id) || null;
/** What stands for an object whose series is not in the map: bright, so that nobody takes it for a house. */
const LOST_PARTS = [
  {
    ...{id: 'lost', model: 'house', size: [4, 4, 4], colour: '#d6338a'},
    ...{x: 0, y: 0, z: 0, turn: 0},
  },
];
/** The parts of a version of a series; the newest one when that version is not there any more. */
function componentParts(id, version, doc = active) {
  const component = componentById(id, doc);
  if (!component) return LOST_PARTS;
  const old = component.past.find((one) => one.version === version);
  return (component.version !== version && old ? old : component).parts;
}

/**
 * Copies of placed objects in another document get new ids, and what names them follows; a name without its object is
 * dropped. The series go with them, the arrays do not.
 * @param {object} from @param {object} to
 */
function copyPlacedLinks(from, to) {
  const ids = new Map(to.placed.map(({id}) => [id, newStructureId()]));
  for (const record of to.placed) {
    record.id = ids.get(record.id);
    for (const field of ['array', 'slot', 'isOwnPlace']) delete record[field];
    const cuts = (record.cuts || []).filter(({cutter}) => ids.has(cutter));
    if (cuts.length) record.cuts = cuts.map((cut) => ({...cut, cutter: ids.get(cut.cutter)}));
    else delete record.cuts;
  }
  to.components = structuredClone(from.components || []);
}
