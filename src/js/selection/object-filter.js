/* ================= Which objects the tree lists: the filter, favourites, recent and pinned ones ================= */
// The filter belongs to the list and to nothing else: the map and the selection stay as they are.

/**
 * @typedef {object} ObjectFilter every part that is given has to hold; an empty one asks for nothing
 * @property {string} text
 * @property {Set<string>} kinds lists
 * @property {Set<string>} types «list:type»
 * @property {Set<string>} states see FILTER_STATES
 * @property {string} quick see QUICK_FILTERS
 * @property {?Ref} area
 * @property {string} owner
 * @property {string} purpose
 * @property {string} folder id
 */
/** @returns {ObjectFilter} */
const emptyFilter = () => ({
  ...{text: '', quick: '', area: null, owner: '', purpose: '', folder: ''},
  ...{kinds: new Set(), types: new Set(), states: new Set()},
});
/** @type {ObjectFilter} */
const objectFilter = emptyFilter();
const FILTER_STATES = {
  visible: 'Только видимые',
  hidden: 'Только скрытые',
  locked: 'Только заблокированные',
  unpickable: 'Только недоступные для выбора',
  excluded: 'Только исключённые из игры',
  linked: 'Только связанные с другой картой',
  conflict: 'Только с конфликтом связи',
};
const QUICK_FILTERS = {favourite: 'Избранные', recent: 'Недавние', pinned: 'Закреплённые'};
const QUICK_FLAGS = {favourite: 'isFavourite', pinned: 'isPinned'};
const MAX_RECENT_OBJECTS = 20;

/** @type {WeakMap<object, Ref[]>} document → what was selected last, the newest first; until the page closes */
const recentRefs = new WeakMap();
const recentOf = (doc = active) => recentRefs.get(doc) || [];
function noteRecentRef(ref) {
  if (!ref) return;
  const others = recentOf().filter((one) => !isSameRef(one, ref));
  recentRefs.set(active, [ref, ...others].slice(0, MAX_RECENT_OBJECTS));
}

/** After an undo the list of recent ones and the area go over to the new records, like the selection. */
function followMarks(follow) {
  recentRefs.set(active, recentOf().map(follow).filter(Boolean));
  objectFilter.area = follow(objectFilter.area);
}

const isAreaOpen = () => zones.includes(objectFilter.area?.record);
const hasFilter = () => {
  const {text, kinds, types, states, quick, owner, purpose, folder} = objectFilter;
  const isAsked = [kinds, types, states].some(({size}) => size > 0);
  return isAsked || !!(text || quick || owner || purpose || folder) || isAreaOpen();
};

function setObjectFilter(change) {
  Object.assign(objectFilter, change);
  // a kind that was closed before stays closed for the whole list only, not for what is searched now
  for (const key of openKinds) if (key.startsWith('-')) openKinds.delete(key);
  if ($('treeFilter').value !== objectFilter.text) $('treeFilter').value = objectFilter.text;
  renderTree();
}
const clearObjectFilter = () => setObjectFilter(emptyFilter());

/** @returns {(list: string, record: object) => boolean} whether one of the open views shows it */
function sightInViews() {
  const sights = (isPairShown() ? BOTH_VIEWS : [layerView()]).map((viewId) => recordSight(viewId));
  return (list, record) => sights.some((isShown) => isShown(list, record));
}

/** The objects that a quick filter lists. @returns {?(record: object) => boolean} */
function quickTest(quick) {
  if (!quick) return null;
  if (quick !== 'recent') return (record) => hasRecordFlag(record, QUICK_FLAGS[quick]);
  const recent = new Set(recentOf().map(({record}) => record));
  return (record) => recent.has(record);
}

/** @returns {Record<string, (list: string, record: object) => boolean>} one test for each state */
function stateTests() {
  const isSeen = sightInViews();
  const [linked, disputed] = [linkedRecords('linked'), linkedRecords('disputed')];
  return {
    visible: isSeen,
    hidden: (list, record) => !isSeen(list, record),
    locked: isRecordLocked,
    unpickable: (list, record) => !isRecordPickable(list, record),
    excluded: (list, record) => hasRecordFlag(record, 'isExcluded'),
    linked: (list, record) => linked.has(record),
    conflict: (list, record) => disputed.has(record),
  };
}

/**
 * Made for one pass over the objects.
 * @param {ObjectFilter} [filter]
 * @returns {(list: string, record: object, name: string) => boolean}
 */
function objectTest(filter = objectFilter) {
  const {kinds, types, states, quick, area, owner, purpose, folder} = filter;
  const text = filter.text.trim().toLocaleLowerCase();
  const isChosen = quickTest(quick);
  const tests = stateTests();
  const asked = [...states].map((state) => tests[state]);
  const zone = zones.includes(area?.record) ? area.record : null;
  const inFolder = folder ? branchesOf(({id}) => id === folder) : null;
  const isText = (list, record, name) =>
    `${name} ${tr(recordType(list, record))}`.toLocaleLowerCase().includes(text);
  return (list, record, name) => {
    if (kinds.size && !kinds.has(list)) return false;
    if (types.size && !types.has(typeKey(list, record))) return false;
    if (isChosen && !isChosen(record)) return false;
    if ((owner && record.owner !== owner) || (purpose && record.purpose !== purpose)) return false;
    if (inFolder && !inFolder.has(record.folder)) return false;
    if (text && !isText(list, record, name)) return false;
    if (!asked.every((test) => test(list, record))) return false;
    return !zone || recordOutline(list, record).some(([x, y]) => isInArea(x, y, zone));
  };
}

/* ---------- a filter kept as a dynamic folder ---------- */

/** What a filter looks like in the project. It gives the area an id, so it is called inside a step. */
function savedFilterOf({text, kinds, types, states, quick, area, owner, purpose, folder}) {
  const zone = zones.includes(area?.record) ? area.record : null;
  const saved = {
    ...{text: text.trim(), quick, owner, purpose, folder},
    ...{kinds: [...kinds], types: [...types], states: [...states]},
    area: zone ? giveUid(zone) : '',
  };
  return readSavedFilter(
    Object.fromEntries(Object.entries(saved).filter(([, value]) => value.length)),
  );
}
/** An area that is gone leaves nothing to find. @param {SavedFilter} saved @returns {ObjectFilter} */
function filterOfSaved(saved) {
  const record = saved.area ? zones.find(({uid}) => uid === saved.area) : null;
  const lists = ['kinds', 'types', 'states'].map((key) => [key, new Set(saved[key])]);
  const isLost = !!saved.area && !record;
  return {
    ...emptyFilter(),
    ...saved,
    ...Object.fromEntries(lists),
    ...(isLost && {kinds: new Set(['none'])}),
    area: record ? {list: 'zones', record} : null,
  };
}
/** @returns {Ref[]} what a dynamic folder holds now */
function refsOfFilter(saved) {
  const passes = objectTest(filterOfSaved(saved));
  return Object.entries(objectLists()).flatMap(([list, records]) =>
    records
      .filter((record, index) => passes(list, record, recordName(list, record, index)))
      .map((record) => ({list, record})),
  );
}

async function askDynamicFolder() {
  if (!mayEdit() || !hasFilter() || objectFilter.quick === 'recent') return;
  const doc = active;
  const name = await askName({
    ...{title: 'Динамическая папка', value: freeFolderName(tr('Фильтр')), goText: 'Сохранить'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (!name || active !== doc || !hasFilter() || !mayEdit() || !hasRoomForFolder()) return;
  let folder = null;
  stepOfFolders(() => {
    const filter = savedFilterOf(objectFilter);
    folder = putNewFolder({name, filter});
  });
  clearObjectFilter();
  showFolderInTree(folder);
}
/** Puts the filter of a dynamic folder into the list, to be looked at or changed. */
const openSavedFilter = ({filter}) => setObjectFilter(filterOfSaved(filter));

/* ---------- its menu ---------- */

const toggled = (set, value) => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};

/** What is seen and what is hidden exclude each other. */
function toggleState(id) {
  const states = toggled(objectFilter.states, id);
  if (id === 'visible') states.delete('hidden');
  if (id === 'hidden') states.delete('visible');
  setObjectFilter({states});
}

function areaItem() {
  const main = mainRef();
  const area = isAreaOpen() ? objectFilter.area : main?.list === 'zones' ? main : null;
  return {
    label: 'Только в выделенной области',
    isChecked: isAreaOpen(),
    isToggle: true,
    blocked: area ? '' : 'Сначала выделите область',
    run: () => setObjectFilter({area: isAreaOpen() ? null : area}),
  };
}

/** The values that a word has on the map, in the order of the alphabet. */
const wordsOnMap = (word) =>
  [
    ...new Set(
      Object.values(objectLists())
        .flat()
        .map((record) => record[word])
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));

/** One of several values; the chosen one once more asks for nothing. @returns {(MenuItem|string)[]} */
function wordItems(title, key, words) {
  if (!words.length) return [];
  return [
    title,
    ...words.map(([value, label]) => ({
      ...{label, isUserText: true, isToggle: true, isChecked: objectFilter[key] === value},
      run: () => setObjectFilter({[key]: objectFilter[key] === value ? '' : value}),
    })),
  ];
}

/** The types that the map has, of the kinds where they have names. */
function typeItems() {
  const found = new Map();
  for (const list of NAMED_TYPES)
    for (const record of objectLists()[list])
      found.set(typeKey(list, record), recordType(list, record));
  if (!found.size) return [];
  return [
    'Типы',
    ...[...found].map(([key, label]) => ({
      ...{label, isToggle: true, isChecked: objectFilter.types.has(key)},
      run: () => setObjectFilter({types: toggled(objectFilter.types, key)}),
    })),
  ];
}

function filterItems() {
  const isRecent = objectFilter.quick === 'recent';
  const folders = allFolders().filter(({filter}) => !filter);
  const own = (words) => words.map((word) => [word, word]);
  return [
    {
      label: 'Сбросить фильтр',
      blocked: hasFilter() ? '' : 'Фильтр не задан',
      run: clearObjectFilter,
    },
    {
      label: 'Сохранить как динамическую папку…',
      blocked:
        (!hasFilter() && 'Сначала задайте фильтр') ||
        (isRecent && 'Недавние объекты не сохраняются в проекте') ||
        editBlock()?.reason,
      run: askDynamicFolder,
    },
    'Состояние',
    ...Object.entries(FILTER_STATES).map(([id, label]) => ({
      label,
      isChecked: objectFilter.states.has(id),
      isToggle: true,
      run: () => toggleState(id),
    })),
    areaItem(),
    'Виды объектов',
    ...Object.entries(OBJECT_KINDS).map(([list, {many}]) => ({
      label: many,
      isChecked: objectFilter.kinds.has(list),
      isToggle: true,
      run: () => setObjectFilter({kinds: toggled(objectFilter.kinds, list)}),
    })),
    ...typeItems(),
    ...wordItems('Владелец', 'owner', own(wordsOnMap('owner'))),
    ...wordItems('Назначение', 'purpose', own(wordsOnMap('purpose'))),
    ...wordItems(
      'Папка',
      'folder',
      folders.map((folder) => [folder.id, folderPath(folder)]),
    ),
  ];
}
