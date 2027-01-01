/* ================= Region and world: their objects in one frame, and which of them are the same one ================= */
// A region has copies of the objects of the world with places of their own cells. To compare two of them, the one of the
// region is put into the cells of the world. Folders, flags and ids belong to each map alone and are never compared.

/** Keys under which a record holds places; the numbers under the others are metres, people or kinds. */
const PLACE_KEYS = ['x', 'y', 'pts', 'course', 'outline', 'holes', 'towers'];
const PLACE_SLACK = 0.5; // cells of the world: less than that cannot be seen there
/** Kinds that cover ground: a frame inside one of them holds a part of it. */
const COVERING_LISTS = ['zones', 'lakes', 'vegZones'];

/**
 * @typedef {object} ObjectPair one object as the two maps have it
 * @property {string} list
 * @property {?object} world the record there, null when it has none
 * @property {?object} region
 * @property {string[]} fields what is different in the two records
 */

/* ---------- from one map into the other ---------- */

/** @returns {{toWorld: (point: number[]) => number[], toRegion: (point: number[]) => number[]}} */
function frameMoves({rect, N: size}) {
  const round = (value, digits) => +value.toFixed(digits);
  const scale = rect.size / size;
  const moved =
    (move) =>
    ([x, y, ...rest]) => [...move(x, y), ...rest]; // the third number of a tower is its size
  // control points of lines are parts of the side of their map
  const worldSize = docs.world.N;
  return {
    toWorld: Object.assign(
      moved((x, y) => [round(rect.x + x * scale, 3), round(rect.y + y * scale, 3)]),
      {from: size, to: worldSize},
    ),
    toRegion: Object.assign(
      moved((x, y) => [round((x - rect.x) / scale, 2), round((y - rect.y) / scale, 2)]),
      {from: worldSize, to: size},
    ),
  };
}

/** A copy of a record with its places in the cells of the other map. @param {(point: number[]) => number[]} move */
function movedRecord(record, move) {
  const copy = record.placement || record.edits ? movedGrove(record, move) : {...record};
  for (const key of ['pts', 'course', 'outline', 'towers'])
    if (Array.isArray(copy[key])) copy[key] = copy[key].map(move);
  if (move.from && (copy.ctrl || copy.spans || copy.joins)) {
    const {ctrl, spans, joins} = roadInCells(record, move, move.from, move.to);
    Object.assign(copy, {...(ctrl && {ctrl}), ...(spans && {spans}), ...(joins && {joins})});
  }
  if (copy.holes) copy.holes = copy.holes.map((ring) => ring.map(move));
  for (const key of ['buildings', 'streets', 'walls'])
    if (Array.isArray(copy[key])) copy[key] = copy[key].map((part) => movedRecord(part, move));
  if (Number.isFinite(copy.x) && Number.isFinite(copy.y)) [copy.x, copy.y] = move([copy.x, copy.y]);
  return copy;
}

/* ---------- what is different ---------- */

/** @param {number} slack how far two numbers may be from each other */
function isAlikeWithin(one, other, slack) {
  if (typeof one === 'number' && typeof other === 'number') return Math.abs(one - other) <= slack;
  if (!one || !other || typeof one !== 'object' || typeof other !== 'object')
    return (one ?? null) === (other ?? null);
  if (Array.isArray(one))
    return (
      one.length === other.length && one.every((item, k) => isAlikeWithin(item, other[k], slack))
    );
  return !differentKeys(one, other, slack).length;
}
const differentKeys = (one, other, slack) =>
  [...new Set([...Object.keys(one), ...Object.keys(other)])].filter(
    (key) => !isAlikeWithin(one[key], other[key], PLACE_KEYS.includes(key) ? PLACE_SLACK : slack),
  );

/** Names of other records of the same map: they mean nothing in the other one. */
const LINKING_FIELDS = ['array', 'slot', 'isOwnPlace', 'cuts'];
/** What makes an object: everything but the fields by which a person has arranged it. */
const objectFields = (record) =>
  Object.fromEntries(
    Object.entries(record).filter(
      ([key]) =>
        !RECORD_FIELD_TESTS[key] &&
        !LINKING_FIELDS.includes(key) &&
        // a placed object keeps its id in each of the maps
        !(key === 'id' && 'isOnSurface' in record),
    ),
  );
/** @param {object} moved the other record in the same cells @returns {string[]} names of fields */
const fieldsBetween = (record, moved) =>
  differentKeys(objectFields(record), objectFields(moved), 0);
const STANDING_KEYS = [...PLACE_KEYS, 'buildings', 'streets', 'walls'];

/* ---------- which one is which ---------- */

/** All points of an object, also of a settlement without an outline. */
function pointsOfObject(list, record) {
  if (list === 'towns') return townPoints(record);
  if (list === 'pois' || list === 'placed') return [[record.x, record.y]];
  return (list === 'canyons' ? record.course : record.pts) || [];
}
/** Whether the frame of a region holds an object of the world, or a part of it: as when a region is cut out. */
function isInRegionFrame(list, record, {x, y, size}) {
  const points = pointsOfObject(list, record);
  if (!COVERING_LISTS.includes(list))
    return points.some(([px, py]) => px >= x && py >= y && px <= x + size && py <= y + size);
  if (!points.length) return false;
  const {x0, y0, x1, y1} = areaShape({pts: points});
  return x1 >= x && y1 >= y && x0 <= x + size && y0 <= y + size;
}

/** Whether two objects stand at one place. Most are told apart by their first point, so many of them stay quick. */
function standsAlike(list, world, moved) {
  const [ours, theirs] = [world, moved].map((record) => pointsOfObject(list, record));
  const isFar = ours.length !== theirs.length || !isAlikeWithin(ours[0], theirs[0], PLACE_SLACK);
  return !isFar && !fieldsBetween(world, moved).some((key) => STANDING_KEYS.includes(key));
}

/** The sign of a settlement goes with it, although it is a record of another list. @returns {string} a kind of object */
function kindOfRecord(list, record, doc) {
  const isSign = list === 'pois' && townMarker(record);
  const town =
    isSign && doc.towns.find(({outline}) => outline && pointInPoly(record.x, record.y, outline));
  return town ? 'towns' : list;
}

/**
 * Pairs the objects of the two maps without any record of where they came from. The surest sign goes first: the id that an
 * earlier link gave to both, then one place with one name, one place with one type, and a name that only one object of the
 * type has on each map. A place or a name alone is not enough, for two unrelated objects may share it. Whoever is left is
 * on one map only.
 * @param {string} list @param {object[]} ours of the world @param {{record: object, moved: object}[]} theirs of the region
 * @param {(world: object) => boolean} [isNear] whether an object of the world may have moved within the region
 * @returns {ObjectPair[]} without the objects of the world that have found nobody
 */
function pairObjects(list, ours, theirs, isNear = () => true) {
  const free = new Set(ours);
  const pairs = [];
  let lonely = theirs;
  /** @param {(one: {record: object, moved: object}) => ?object} find a free object of the world */
  const joinBy = (find) => {
    lonely = lonely.filter((one) => {
      const world = find(one);
      if (!world) return true;
      free.delete(world);
      pairs.push({list, world, region: one.record, fields: fieldsBetween(world, one.moved)});
      return false;
    });
  };
  const byUid = new Map(ours.filter(({uid}) => uid).map((world) => [world.uid, world]));
  joinBy(({record}) => {
    const world = byUid.get(record.uid);
    return world && free.has(world) && isNear(world) ? world : null;
  });
  const isSameName = (world, {name}) => !!name && world.name === name;
  const isSameType = (world, {type}) => world.type === type;
  for (const isAlike of [isSameName, isSameType])
    joinBy(({record, moved}) =>
      [...free].find((world) => isAlike(world, record) && standsAlike(list, world, moved)),
    );
  const namesakes = (records, {name, type}) =>
    records.filter((one) => one.name === name && one.type === type);
  const near = [...free].filter(isNear);
  const waiting = lonely.map(({record}) => record);
  joinBy(({record}) => {
    if (!record.name || namesakes(waiting, record).length > 1) return null;
    const [world, second] = namesakes(near, record);
    return second ? null : world;
  });
  const alone = lonely.map(({record}) => ({list, world: null, region: record, fields: []}));
  return [...pairs, ...alone];
}
