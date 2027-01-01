/* ================= Areas: what the person adds to them besides an outline ================= */
// Everything here is optional and belongs to the editor: which area is the parent in which hierarchy, what each of them
// sets for itself or for the ones below, how its border behaves and the heights it stands for. An area names another one by
// its `uid`; one that is not there means none, so a deleted parent takes nothing else with it.

/**
 * @typedef {object} AreaRule one parameter as an area sets it
 * @property {*} [value] its own value, or the one that was frozen
 * @property {boolean} [isFrozen] the value was taken over from a parent and no longer follows it
 * @property {string} [from] name of the area that a frozen value came from
 * @property {boolean} [isApart] an exception: the parents are not listened to
 * @property {string} [when] only areas of this type inherit the value
 *
 * @typedef {object} AreaHierarchy one that the person has made
 * @property {string} id
 * @property {string} name
 */

const BUILT_HIERARCHIES = [
  {id: 'geo', name: 'Географическая'},
  {id: 'politics', name: 'Политическая'},
  {id: 'climate', name: 'Климатическая'},
];
const MAX_HIERARCHIES = 20;
const MAX_AREA_LINKS = 50; // of one area in one hierarchy
const MAX_SEAM_POINTS = 2000;

/** Kinds of objects that an area may allow or refuse. */
const KINDS_IN_AREAS = [
  ...['pois', 'towns', 'rivers', 'lakes', 'roads', 'plots', 'vegZones', 'cliffs', 'canyons'],
  'placed',
];
const OUTLINE_LOOKS = {dash: 'Пунктир', line: 'Сплошной', bold: 'Толстый', none: 'Без контура'};

/** What a parameter may hold, by its key. */
const AREA_RULE_TESTS = {
  colour: (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value),
  outline: (value) => Object.hasOwn(OUTLINE_LOOKS, value),
  name: (value) => typeof value === 'boolean',
  lock: (value) => typeof value === 'boolean',
  export: (value) => typeof value === 'boolean',
  kinds: (value) => Array.isArray(value) && value.every((list) => KINDS_IN_AREAS.includes(list)),
};

const isPlainRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const areEntriesGood = (value, isGood) =>
  isPlainRecord(value) &&
  Object.keys(value).length <= MAX_HIERARCHIES + BUILT_HIERARCHIES.length &&
  Object.entries(value).every(([key, one]) => isStructureId(key) && isGood(one));

function isAreaRule(key, rule) {
  if (!Object.hasOwn(AREA_RULE_TESTS, key) || !isPlainRecord(rule)) return false;
  const {value, isFrozen, isApart, from, when} = rule;
  const isFlag = (flag) => flag === undefined || flag === true;
  return (
    (value === undefined ? isApart === true : AREA_RULE_TESTS[key](value)) &&
    isFlag(isFrozen) &&
    isFlag(isApart) &&
    (from === undefined || isStructureWord(from)) &&
    (when === undefined || ZONE_TYPES.some(({id}) => id === when))
  );
}

const isHeightRange = (range) =>
  Array.isArray(range) &&
  range.length === 2 &&
  range.every((h) => Number.isFinite(h) && Math.abs(h) <= H_MAX) &&
  range[0] < range[1];

/** What the fields of an area may hold; anything else is left out when a file is read. */
const AREA_FIELD_TESTS = {
  parents: (value) => areEntriesGood(value, isStructureId),
  links: (value) =>
    areEntriesGood(
      value,
      (ids) => Array.isArray(ids) && ids.length <= MAX_AREA_LINKS && ids.every(isStructureId),
    ),
  rules: (value) =>
    isPlainRecord(value) && Object.entries(value).every(([key, rule]) => isAreaRule(key, rule)),
  rulesFrom: (value) => isStructureId(value),
  range: isHeightRange,
  border: (value) => value === 'shared',
  isBorderLocked: (value) => value === true,
  seams: (value) =>
    Array.isArray(value) &&
    value.length <= MAX_SEAM_POINTS &&
    value.every(
      (point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite),
    ),
};
/** Fields that mean something on one map only: ids of its areas, and places of its cells. */
const AREA_MAP_FIELDS = ['parents', 'links', 'rulesFrom', 'seams', 'border'];

/** @returns {?AreaHierarchy} */
function readHierarchy(raw) {
  const {id, name} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name)) return null;
  return BUILT_HIERARCHIES.some((one) => one.id === id) ? null : {id, name};
}
