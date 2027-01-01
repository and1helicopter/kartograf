/* ================= Areas: parameters of their own, taken from a parent, or put in its place ================= */
// Order of the sources: an own or a frozen value, then the nearest parent that gives one, hierarchy after hierarchy, then
// what the type of the area says. Nothing that is inherited is written down: a change of a parent is seen at once below it.

/**
 * @typedef {object} ResolvedRule
 * @property {*} value
 * @property {'own'|'frozen'|'inherited'|'apart'|'default'} source
 * @property {?object} giver the parent that gives the value, or would give it without the own one
 * @property {string} hierarchy of the giver
 * @property {string} from name of the area that a frozen value came from
 */

const AREA_RULES = {
  colour: {name: 'Цвет'},
  outline: {name: 'Контур'},
  name: {name: 'Название на карте', words: {true: 'Показывать', false: 'Не показывать'}},
  lock: {name: 'Правка', words: {false: 'Разрешена', true: 'Запрещена'}},
  export: {name: 'Выгрузка в игру', words: {true: 'Выгружать', false: 'Не выгружать'}},
  kinds: {name: 'Какие объекты допустимы'},
};
const zoneTypeOf = ({type}) => ZONE_TYPES.find(({id}) => id === type) || ZONE_TYPES.at(-1);
const RULE_DEFAULTS = {
  colour: (record) => zoneTypeOf(record).color,
  outline: () => 'dash',
  name: () => true,
  lock: () => false,
  export: () => true,
  kinds: () => null, // every kind
};

/** Hierarchies in the order in which they are asked for parameters. */
function ruleHierarchies(record, doc = active) {
  const ids = hierarchiesOf(doc).map(({id}) => id);
  const first = record.rulesFrom;
  return first && ids.includes(first) ? [first, ...ids.filter((id) => id !== first)] : ids;
}

/** What the parents give. @returns {?{value: *, giver: object, hierarchy: string}} */
function inheritedRule(record, key, doc = active) {
  if (!record.parents) return null;
  for (const hierarchy of ruleHierarchies(record, doc)) {
    for (const giver of areasUpFrom(record, hierarchy, doc)) {
      const rule = giver.rules?.[key];
      if (rule?.isApart) break; // it does not listen to those above, so nothing comes through it
      if (rule?.value !== undefined && (!rule.when || rule.when === record.type))
        return {value: rule.value, giver, hierarchy};
    }
  }
  return null;
}

/** @returns {ResolvedRule} */
function resolvedRule(record, key, doc = active) {
  const own = record.rules?.[key];
  const inherited = inheritedRule(record, key, doc);
  const {giver = null, hierarchy = ''} = inherited || {};
  const above = {giver, hierarchy, from: own?.from || ''};
  if (own?.value !== undefined)
    return {...above, value: own.value, source: own.isFrozen ? 'frozen' : 'own'};
  const basic = RULE_DEFAULTS[key](record);
  if (own?.isApart) return {...above, value: basic, source: 'apart'};
  if (inherited) return {...above, value: inherited.value, source: 'inherited'};
  return {...above, value: basic, source: 'default'};
}
function ruleValue(record, key, doc = active) {
  if (!record.rules && !record.parents) return RULE_DEFAULTS[key](record);
  return resolvedRule(record, key, doc).value;
}

/** The flags that a parameter of an area sets besides its own flag and the one of its folder. */
const RULE_FLAGS = {isLocked: ['lock', true], isExcluded: ['export', false]};
function hasRuleFlag(record, flag, doc = active) {
  if (!RULE_FLAGS[flag] || (!record.rules && !record.parents)) return false;
  if (!zonesOf(doc).includes(record)) return false;
  const [key, value] = RULE_FLAGS[flag];
  return ruleValue(record, key, doc) === value;
}

/** Width, line and fill of a border: the own ones, those of a rule, or those of the style. */
const bordersOf = (record) =>
  Object.fromEntries(
    ['width', 'line', 'fill'].map((key) => [
      key,
      lookValue({list: 'zones', record}, `borders.${key}`),
    ]),
  );
/** How the 2D map draws an area. */
const zoneLook = (record) => ({
  ...zoneTypeOf(record),
  color: ruleValue(record, 'colour'),
  outlineLook: ruleValue(record, 'outline'),
  borders: bordersOf(record),
});

/* ---------- a lock that a parameter gives ---------- */

/** @param {Ref[]} refs areas that a parameter keeps from changes @returns {Block} */
function ruleLockBlock(refs) {
  const [{record}] = refs;
  const {giver, source} = resolvedRule(record, 'lock');
  const holder = source === 'inherited' ? giver : record;
  return {
    reason: `Правка запрещена параметром области «${areaName(holder)}». Рельеф под областями менять можно`,
    fixLabel: 'Показать параметр',
    fix() {
      const ref = {list: 'zones', record: holder};
      chooseInAreas([ref], ref);
      openAreaSection('rules');
    },
  };
}

/* ---------- changing ---------- */

/** @param {object[]} records @param {string} key @param {(record: object) => ?AreaRule} ruleOf null: inherit again */
function changeAreaRule(records, key, ruleOf, value) {
  const refs = records.map((record) => ({list: 'zones', record}));
  return changeRefs(refs, {
    ...{action: 'rule', value: `${key}:${value}`, label: `Изменить: ${refs.length}`},
    ...{done: 'Параметр изменён', isForLocked: true, isHarmless: true},
    apply(free) {
      for (const {record} of free) writeAreaEntry(record, 'rules', key, ruleOf(record));
    },
  });
}
/** A condition stays when the value is replaced; an exception and a frozen source end. */
const setAreaRule = (records, key, value) =>
  changeAreaRule(
    records,
    key,
    ({rules}) => ({value, ...(rules?.[key]?.when && {when: rules[key].when})}),
    JSON.stringify(value),
  );
const inheritAgain = (records, key) => changeAreaRule(records, key, () => null, 'inherit');
const setApart = (records, key) => changeAreaRule(records, key, () => ({isApart: true}), 'apart');
const freezeRule = (records, key) =>
  changeAreaRule(
    records,
    key,
    (record) => {
      const {value, giver, source} = resolvedRule(record, key);
      if (source !== 'inherited') return record.rules?.[key] || null;
      const from = areaName(giver).slice(0, MAX_STRUCTURE_NAME);
      return {value: structuredClone(value), isFrozen: true, ...(isStructureWord(from) && {from})};
    },
    'freeze',
  );
/** @param {string} type of the areas that inherit the value; empty: all */
const setRuleCondition = (records, key, type) =>
  changeAreaRule(
    records,
    key,
    ({rules}) => {
      const rule = {...rules[key]};
      if (type) rule.when = type;
      else delete rule.when;
      return rule;
    },
    `when:${type}`,
  );

/* ---------- objects that an area does not allow ---------- */

const objectPlaces = (list, record) => {
  if (list === 'towns') return townPoints(record);
  if (list === 'pois') return [[record.x, record.y]];
  return recordOutline(list, record);
};

/** Objects in an area of kinds that it does not allow. Nothing is done to them. @returns {Ref[]} */
function forbiddenIn(area) {
  const allowed = ruleValue(area, 'kinds');
  if (!allowed) return [];
  return Object.entries(objectLists())
    .filter(([list]) => list !== 'zones' && !allowed.includes(list))
    .flatMap(([list, records]) =>
      records
        .filter((record) => objectPlaces(list, record).some(([x, y]) => isInArea(x, y, area)))
        .map((record) => ({list, record})),
    );
}

const CONFLICT_DELAY = 350; // ms after the last edit
let conflictTimer = 0;
/** What has been found already: only a new conflict is told. */
let knownConflicts = {doc: null, rules: '', keys: new Set()};

/** After every edit: a new object may stand where its kind is not allowed. */
function followAreaRules() {
  if (!zones.some(({rules, parents}) => rules || parents)) return;
  clearTimeout(conflictTimer);
  conflictTimer = setTimeout(tellNewConflicts, CONFLICT_DELAY);
}
function tellNewConflicts() {
  if (!active || stroke || isGestureOpen() || isProjectBusy()) return;
  const limited = zones.filter((area) => ruleValue(area, 'kinds'));
  // a change of the rules or of the outlines is shown in «Свойства» and not told as a new object
  const rules = JSON.stringify(
    limited.map((area) => [area.pts, area.holes, ruleValue(area, 'kinds')]),
  );
  const keys = new Map();
  for (const area of limited)
    for (const ref of forbiddenIn(area)) {
      const place = objectPlaces(ref.list, ref.record)[0];
      keys.set(`${zones.indexOf(area)}:${ref.list}:${place}`, {area, ref});
    }
  const isSame = knownConflicts.doc === active && knownConflicts.rules === rules;
  const isFirst = !knownConflicts.doc;
  const fresh = isSame ? [...keys].filter(([key]) => !knownConflicts.keys.has(key)) : [];
  knownConflicts = {doc: active, rules, keys: new Set(keys.keys())};
  if (isFirst || !fresh.length) return;
  const [, {area, ref}] = fresh[0];
  const kind = tr(OBJECT_KINDS[ref.list].many).toLocaleLowerCase();
  showBlock(null, {
    reason: `«${areaName(area)}» не допускает: ${kind}. Объект оставлен на карте`,
    fixLabel: 'Показать',
    fix() {
      const {list, record} = ref;
      if (presentRefs([ref]).length) selectRefs([{list, record}]);
    },
  });
}
