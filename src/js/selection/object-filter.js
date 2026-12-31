/* ================= Which objects the tree lists: the filter, favourites, recent and pinned ones ================= */
// The filter belongs to the list and to nothing else: the map and the selection stay as they are.

/** @type {{text: string, kinds: Set<string>, states: Set<string>, quick: string, area: ?Ref}} no kinds: all of them */
const objectFilter = {text: '', kinds: new Set(), states: new Set(), quick: '', area: null};
const FILTER_STATES = {
  visible: 'Только видимые',
  hidden: 'Только скрытые',
  locked: 'Только заблокированные',
};
const QUICK_FILTERS = {favourite: 'Избранные', recent: 'Недавние', pinned: 'Закреплённые'};
const MAX_RECENT_OBJECTS = 20;

/** @type {WeakMap<object, Record<string, Ref[]>>} document → what the person has marked in it; until the page closes */
const objectMarks = new WeakMap();
function marksOf(doc = active) {
  if (!objectMarks.has(doc)) objectMarks.set(doc, {favourite: [], recent: [], pinned: []});
  return objectMarks.get(doc);
}
const isMarked = (mark, record) => marksOf()[mark].some((ref) => ref.record === record);

function markRefs(mark, refs, isOn) {
  const marks = marksOf();
  const meant = new Set(refs.map(({record}) => record));
  const others = marks[mark].filter(({record}) => !meant.has(record));
  marks[mark] = isOn ? [...others, ...refs] : others;
  renderTree();
}

/** The object that was worked with last stands first. */
function noteRecentRef(ref) {
  if (!ref) return;
  const marks = marksOf();
  marks.recent = [ref, ...marks.recent.filter((one) => !isSameRef(one, ref))].slice(
    0,
    MAX_RECENT_OBJECTS,
  );
}

/** After an undo the marks and the area go over to the new records, like the selection. */
function followMarks(follow) {
  const marks = marksOf();
  for (const mark of Object.keys(marks)) marks[mark] = marks[mark].map(follow).filter(Boolean);
  objectFilter.area = follow(objectFilter.area);
}

const isAreaOpen = () => zones.includes(objectFilter.area?.record);
const hasFilter = () =>
  !!(objectFilter.text || objectFilter.kinds.size || objectFilter.states.size) ||
  !!objectFilter.quick ||
  isAreaOpen();

function setObjectFilter(change) {
  Object.assign(objectFilter, change);
  // a kind that was closed before stays closed for the whole list only, not for what is searched now
  for (const key of openKinds) if (key.startsWith('-')) openKinds.delete(key);
  if ($('treeFilter').value !== objectFilter.text) $('treeFilter').value = objectFilter.text;
  renderTree();
}
const clearObjectFilter = () =>
  setObjectFilter({text: '', kinds: new Set(), states: new Set(), quick: '', area: null});

/** @returns {(list: string, record: object) => boolean} whether one of the open views shows it */
function sightInViews() {
  const sights = (isPairShown() ? BOTH_VIEWS : [layerView()]).map((viewId) => recordSight(viewId));
  return (list, record) => sights.some((isShown) => isShown(list, record));
}

/** @returns {(list: string, record: object, name: string) => boolean} */
function objectTest() {
  const {kinds, states, quick} = objectFilter;
  const text = objectFilter.text.trim().toLocaleLowerCase();
  const chosen = quick ? new Set(marksOf()[quick].map(({record}) => record)) : null;
  const border = isAreaOpen() ? objectFilter.area.record.pts : null;
  const isSeen = sightInViews();
  return (list, record, name) => {
    if (kinds.size && !kinds.has(list)) return false;
    if (chosen && !chosen.has(record)) return false;
    if (text && !`${name} ${tr(recordType(list, record))}`.toLocaleLowerCase().includes(text))
      return false;
    if (states.has('visible') && !isSeen(list, record)) return false;
    if (states.has('hidden') && isSeen(list, record)) return false;
    if (states.has('locked') && !isRecordLocked(list, record)) return false;
    return !border || recordOutline(list, record).some(([x, y]) => pointInPoly(x, y, border));
  };
}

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

function filterItems() {
  return [
    ...Object.entries(FILTER_STATES).map(([id, label]) => ({
      label,
      isChecked: objectFilter.states.has(id),
      isToggle: true,
      run: () => toggleState(id),
    })),
    {
      label: 'Только исключённые из игры',
      isChecked: false,
      isToggle: true,
      blocked: 'Исключать объекты из экспорта пока нельзя',
      run() {},
    },
    areaItem(),
    'Виды объектов',
    ...Object.entries(OBJECT_KINDS).map(([list, {many}]) => ({
      label: many,
      isChecked: objectFilter.kinds.has(list),
      isToggle: true,
      run: () => setObjectFilter({kinds: toggled(objectFilter.kinds, list)}),
    })),
    '',
    {
      label: 'Сбросить фильтр',
      blocked: hasFilter() ? '' : 'Фильтр не задан',
      run: clearObjectFilter,
    },
  ];
}
