/* ================= Selected objects: any number of them, one is the main one ================= */
// An object is known by its record itself: records have no ids, and a place in a list may belong to a neighbour a moment
// later. The main object of the kinds that have an editor, places and settlements, stays in `selectedPoi` and
// `editingTown`, so everything that asks for them goes on working. Code that only sets these two also ends a selection
// of several: `picks` then names another main object and is out of date.

/** @typedef {{list: string, record: object}} Ref */
/** @type {{main: ?Ref, rest: Ref[]}} of the active view; no `main` means what the two old variables say */
let picks = {main: null, rest: []};

/** The lists that hold objects of the map, in the order of the tree. */
const OBJECT_LISTS = [
  ...['pois', 'towns', 'rivers', 'lakes', 'roads', 'plots', 'zones', 'vegZones', 'cliffs'],
  ...['canyons', 'placed'],
];
const objectLists = () => ({
  ...{pois, towns, rivers, lakes, roads, plots, zones, vegZones, cliffs, canyons},
  placed: active?.placed || [],
});
const layerOfRef = ({list, record}) => layerOfRecord(list, record);
const isSameRef = (one, other) => one?.record === other?.record;

/** A sign of a settlement stands for the settlement. @returns {?Ref} */
function subjectRef({town, poi}) {
  if (town) return {list: 'towns', record: town};
  return poi ? {list: 'pois', record: poi} : null;
}

/**
 * @param {{poi: ?object, town: ?object, picks: object}} state of a view, as `captureView` gives it
 * @returns {Ref[]} the main one first
 */
function refsOfView(state) {
  const subject = subjectRef(state);
  const {main, rest} = state.picks;
  const hasEditor = main && ['pois', 'towns'].includes(main.list);
  if (!main || (hasEditor ? !isSameRef(subject, main) : subject)) return subject ? [subject] : [];
  return presentRefs([main, ...rest]);
}
const openSelection = () => ({town: selectedTown(), poi: pois[selectedPoi] || null, picks});
const selectedRefs = () => refsOfView(openSelection());
const mainRef = () => selectedRefs()[0] || null;
const isRefSelected = (ref) => selectedRefs().some((one) => isSameRef(one, ref));

/** Writes the main object where the editors look for it. */
function putMain(ref) {
  editingTown = ref?.list === 'towns' ? ref.record : null;
  const {outline} = editingTown || {};
  if (outline) selectedPoi = pois.findIndex((p) => townMarker(p) && pointInPoly(p.x, p.y, outline));
  else selectedPoi = ref?.list === 'pois' ? pois.indexOf(ref.record) : -1;
}

/** Puts a selection into the variables without showing it. @param {Ref[]} refs @param {?Ref} [main] */
function putSelection(refs, main = refs[0] || null) {
  pickedGuide = '';
  putMain(main);
  picks = {main, rest: refs.filter((ref) => !isSameRef(ref, main))};
}

const STRUCTURE_LISTS = ['towns', 'roads', 'plots', 'placed'];
const tabOfRef = ({list, record}) =>
  STRUCTURE_LISTS.includes(list) || (list === 'pois' && isStructPoi(record)) ? 'struct' : 'nature';

/**
 * Selects objects and shows it everywhere.
 * @param {Ref[]} refs @param {?Ref} [main] the one whose settings are open
 */
function selectRefs(refs, main = refs[0] || null) {
  // the tab decides which kinds of objects the panel offers and which of them the map dims
  if (main) setTab(tabOfRef(main));
  putSelection(refs, main);
  if (!main) endLooseReveals();
  if (main) propsTab = 'selection';
  noteRecentRef(main);
  syncRibbon();
  renderToolBody();
  needsDraw = true;
}

/**
 * What a click or a frame does with the objects it has found.
 * @param {Ref[]} found
 * @param {''|'add'|'toggle'} mode nothing: they take the place of the selection
 */
function changeSelection(found, mode) {
  const current = selectedRefs();
  if (!mode) {
    selectRefs(found);
    return;
  }
  const isIn = new Set(current.map(({record}) => record));
  const fresh = found.filter(({record}) => !isIn.has(record));
  const dropped = new Set(mode === 'toggle' ? found.map(({record}) => record) : []);
  const kept = current.filter(({record}) => !dropped.has(record));
  selectRefs([...fresh, ...kept]);
}
const selectionMode = ({shiftKey, ctrlKey, metaKey}) =>
  ctrlKey || metaKey ? 'toggle' : shiftKey ? 'add' : '';

/* ---------- through the history ---------- */

const GEOMETRY_FIELDS = ['x', 'y', 'pts', 'course', 'outline'];
/** Where an object stands. A settlement from a file has no place of its own: its buildings and streets tell. */
function geometryOf(record) {
  const own = GEOMETRY_FIELDS.map((field) => record[field]);
  const {buildings, streets, walls} = record;
  return JSON.stringify(own.some(Boolean) ? own : [buildings, streets, walls]);
}

/**
 * The changed records that are surely the same objects. Their places in the lists say little: an edit may have put a whole
 * new network of rivers in. An object with the id that it had, or that stands where it stood, is the same one; one that has moved is, when it is the
 * only one and has kept its name. Any other leaves the selection: that is better than a neighbour in it.
 * @param {{index: number, from: string, to: string}[]} changed
 */
function surePairs(changed) {
  const pairs = changed.map(({index, from, to}) => {
    const [old, now] = [JSON.parse(from), JSON.parse(to)];
    const isSameId = ['id', 'uid'].some((key) => old[key] && old[key] === now[key]);
    const isInPlace = geometryOf(old) === geometryOf(now);
    return {index, to, isSameId, isInPlace, isNamed: !!old.name && old.name === now.name};
  });
  const isOneMoved = pairs.filter((one) => !one.isSameId && !one.isInPlace).length === 1;
  return pairs.filter(
    ({isSameId, isInPlace, isNamed}) => isSameId || isInPlace || (isOneMoved && isNamed),
  );
}

/**
 * Which record of the new list stands for each of the old one.
 * @param {string} list @param {object[]} before @param {object[]} after
 * @param {boolean} isOneEdit then a changed record is the same object; after a longer way only an equal one is
 * @returns {Map<object, object>} without the records that have no successor
 */
function pairRecords(list, before, after, isOneEdit) {
  if (before === after) return new Map(before.map((record) => [record, record]));
  const [old, now] = [before, after].map((records) => records.map((one) => JSON.stringify(one)));
  const changed = isOneEdit ? listOps(list, old, now).filter(({from, to}) => from && to) : [];
  const successors = new Map(surePairs(changed).map(({index, to}) => [index, to]));
  const places = new Map();
  now.forEach((text, index) => places.set(text, [...(places.get(text) || []), index]));
  const pairs = new Map();
  old.forEach((text, index) => {
    // equal records keep their order among themselves
    const place = places.get(successors.get(index) ?? text)?.shift();
    if (place !== undefined) pairs.set(before[index], after[place]);
  });
  return pairs;
}

/** @returns {(ref: ?Ref) => ?Ref} finds a selected object among the records that the history has put in */
function refFollower(oldLists, isOneEdit) {
  const lists = objectLists();
  const pairs = {};
  return (ref) => {
    if (!ref) return null;
    const {list, record} = ref;
    pairs[list] ||= pairRecords(list, oldLists[list], lists[list], isOneEdit);
    const successor = pairs[list].get(record);
    return successor ? {list, record: successor} : null;
  };
}

/**
 * The selection of a view after an undo: what has no successor leaves it, and nobody takes its place.
 * @param {{refs: Ref[], poi: ?object, town: ?object}} old taken before the lists have changed
 */
function followSelection({refs, poi, town}, follow) {
  const found = refs.map(follow);
  const main = found[0] || found.find(Boolean) || null;
  const [object, settlement] = [
    follow(poi && {list: 'pois', record: poi}),
    follow(town && {list: 'towns', record: town}),
  ].map((ref) => ref?.record || null);
  const isPlain = refs.length < 2 && ['pois', 'towns'].includes(main?.list);
  const isMainThere = !!found[0];
  return {
    picks: isPlain
      ? {main: null, rest: []}
      : {main, rest: found.filter((ref) => ref && !isSameRef(ref, main))},
    // another object takes the first place only among those that are selected already
    poi: isMainThere ? object : main?.list === 'pois' ? main.record : null,
    town: isMainThere ? settlement : main?.list === 'towns' ? main.record : null,
  };
}

/** Takes down the selections of both views before the history puts new lists in; the answer brings them over. */
function holdSelections() {
  const oldLists = objectLists();
  const states = [openSelection(), ...Object.values(parkedViews).filter(Boolean)].map((state) => ({
    state,
    old: {refs: refsOfView(state), poi: state.poi, town: state.town},
  }));
  return (isOneEdit) => {
    const follow = refFollower(oldLists, isOneEdit);
    const [open, ...parked] = states.map(({old}) => followSelection(old, follow));
    picks = open.picks;
    selectedPoi = pois.indexOf(open.poi);
    editingTown = open.town;
    followMarks(follow);
    followAreaRows(follow);
    followHeld(follow);
    followHidden(oldLists, follow);
    noteDrawnRecords();
    parked.forEach((next, k) => {
      const {state} = states[k + 1];
      Object.assign(state, next, {
        subject: next.town || next.poi || next.picks.main?.record || null,
      });
    });
  };
}

/* ---------- deleting ---------- */

/** Those of them that are still on the map: a menu or a note may be older than the last change. @param {Ref[]} refs */
function presentRefs(refs) {
  const lists = objectLists();
  const present = {};
  return refs.filter(({list, record}) => {
    present[list] ||= new Set(lists[list]);
    return present[list].has(record);
  });
}

/** @returns {{free: Ref[], locked: Ref[]}} what a change of these objects would reach */
function splitLocked(refs) {
  const locked = refs.filter(({list, record}) => isRecordLocked(list, record));
  return {locked, free: refs.filter((ref) => !locked.includes(ref))};
}

/** Told after a change of several objects that has left the locked ones out. */
function tellSkipped(text, locked) {
  if (!locked.length) {
    toast(text);
    return;
  }
  const {fixLabel, fix} = refsBlock(locked);
  showBlock(null, {reason: `${text}, заблокировано и пропущено: ${locked.length}`, fixLabel, fix});
}

function takeOutOfLists(refs) {
  const gone = new Set(refs.map(({record}) => record));
  const lists = objectLists();
  for (const name of new Set(refs.map(({list}) => list))) {
    const kept = lists[name].filter((record) => !gone.has(record));
    kept.forEach((record, k) => (lists[name][k] = record)); // the list itself stays: the history knows it
    lists[name].length = kept.length;
  }
}

/**
 * @typedef {object} RefsChange
 * @property {string} action see `UnseenAction`
 * @property {string} [value]
 * @property {string} label of the button that repeats it after a question
 * @property {string} done what is told after a change of several objects: «Удалено»
 * @property {boolean} [isForLocked] it is about the lock itself, so a lock does not stop it
 * @property {boolean} [isHarmless] nothing on the map or in the game follows from it, so unseen objects are not asked about
 * @property {boolean} [isTold] it is told also when there is one object
 * @property {string} [effect] what else has followed, told after the number
 * @property {string} [numbers] see `UnseenAction`
 * @property {boolean} [isAlwaysAsked] see `UnseenAction`
 * @property {(free: Ref[]) => void} apply writes the change
 */

/**
 * The one way in which something is done to several objects, from the tree, menus, lists, keys and «Свойства». The guards
 * of the view and of the tasks come first, then the locks, then the question about objects that nobody sees. A refusal
 * leaves no step; a change is one step.
 * @param {Ref[]} refs
 * @param {RefsChange} change
 * @returns {Ref[]} the changed ones
 */
function changeRefs(refs, change) {
  const present = presentRefs(refs);
  if (!present.length || !mayEdit()) return [];
  const {free, locked} = change.isForLocked ? {free: present, locked: []} : splitLocked(present);
  if (!free.length) {
    showBlock(null, refsBlock(locked));
    return [];
  }
  const {action, value, label, isHarmless, numbers, isAlwaysAsked, effect} = change;
  const run = () => changeRefs(present, change);
  const asked = {action, value, label, run, numbers, isAlwaysAsked};
  if (!isHarmless && !mayChangeUnseen(free, asked)) return [];
  pushUndo();
  change.apply(free);
  saveActive();
  objectsChanged();
  if (present.length > 1 || change.isTold)
    tellSkipped([`${tr(change.done)}: ${free.length}`, effect].filter(Boolean).join('. '), locked);
  return free;
}

/** Everything that shows the objects follows a change of them. */
function objectsChanged() {
  layersChanged(); // a folder may have hidden or uncovered some of them
  renderToolBody();
  syncRibbon();
  needsDraw = true;
  scheduleSave();
}

/**
 * The one way in which objects of the map are deleted: from the tree, menus, lists, keys and the eraser.
 * @param {Ref[]} refs
 * @returns {number} how many are gone
 */
function deleteRefs(refs) {
  const closing = closingText(refs);
  const gone = changeRefs(refs, {
    action: 'delete',
    label: refs.length > 1 ? deleteLabel(presentRefs(refs)) : 'Удалить',
    done: 'Удалено',
    ...(closing && {effect: closing, isTold: true}),
    apply(free) {
      dropRecords(free);
      dropPlacedLinks();
    },
  });
  if (gone.length && isSceneShown() && T3) placePois3D();
  return gone.length;
}

/** Takes objects off the map, inside a step that has been made already. */
function dropRecords(refs) {
  const selected = selectedRefs();
  takeOutOfLists(refs);
  const lakesGone = refs.filter(({list}) => list === 'lakes');
  if (lakesGone.length) rebuildLakes();
  if (refs.some(({list}) => list === 'lakes' || list === 'rivers')) dropWetness();
  for (const {record} of lakesGone) lakeDirty(record);
  hlObj = null;
  const gone = new Set(refs.map(({record}) => record));
  putSelection(selected.filter(({record}) => !gone.has(record)));
}
