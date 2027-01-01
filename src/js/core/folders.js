/* ================= Folders, flags of objects and sets of visibility: what the person has arranged ================= */
// All of it is optional and belongs to the editor: a flag stands on a record only while it is on, a folder is named by its
// id, and a map that nobody has arranged stays as it was. The folders and the sets are lists of the document and go
// through its history together with the records. A list is replaced and never changed in place, so an index of it holds.

/**
 * @typedef {object} Folder
 * @property {string} id
 * @property {string} name
 * @property {string} [parent] id of the folder it lies in; one that is not there means the top
 * @property {boolean} [isLocked] this and the other flags hold for everything inside
 * @property {boolean} [isUnpickable]
 * @property {boolean} [isExcluded]
 * @property {boolean} [isFavourite] of the folder alone
 * @property {boolean} [isPinned] of the folder alone
 * @property {SavedFilter} [filter] a dynamic folder: it holds nothing and lists what the filter finds
 *
 * @typedef {object} SavedFilter see `objectFilter`
 * @property {string} [text]
 * @property {string[]} [kinds]
 * @property {string[]} [types] «list:type»
 * @property {string[]} [states]
 * @property {string} [quick]
 * @property {string} [owner]
 * @property {string} [purpose]
 * @property {string} [folder] id
 * @property {string} [area] uid of an area
 *
 * @typedef {object} SightSet a named set of visibility
 * @property {string} id
 * @property {string} name
 * @property {Record<string, boolean>} layers by the id of the layer
 * @property {string[]} folders ids of the hidden ones
 * @property {string[]} objects uids of the hidden ones
 */

/** Flags that a record and a folder may have. */
const STRUCTURE_FLAGS = ['isLocked', 'isUnpickable', 'isExcluded', 'isFavourite', 'isPinned'];
/** Short words about an object that only the editor uses. */
const RECORD_WORDS = ['owner', 'purpose'];
const MAX_STRUCTURE_NAME = 60;
const MAX_FOLDERS = 2000;
const MAX_SIGHT_SETS = 100;
const MAX_STRUCTURE_ID = 40;
/** The lists of a document whose records can be arranged. */
const ARRANGED_LISTS = [
  ...['pois', 'towns', 'rivers', 'lakes', 'roads', 'plots', 'zones', 'vegZones', 'cliffs'],
  ...['canyons', 'placed'],
];

const newStructureId = () => Math.random().toString(36).slice(2, 12);
/** The id by which a set or a filter names a record; given in the step that needs it and never on opening. */
const giveUid = (record) => (record.uid ||= newStructureId());

/* ---------- the index of the folders ---------- */

/** @type {WeakMap<Folder[], object>} a list → its index */
const folderIndexes = new WeakMap();

/**
 * Two branches that are merged may put two folders into each other: the later one of them then lies at the top.
 * @param {Folder[]} list
 */
function indexFolders(list) {
  const byId = new Map();
  for (const folder of list) if (!byId.has(folder.id)) byId.set(folder.id, folder);
  const parents = new Map();
  const leadsTo = (from, id) => {
    for (let at = from; at; at = parents.get(at)) if (at === id) return true;
    return false;
  };
  for (const {id, parent} of byId.values()) {
    const above = byId.get(parent);
    if (above && !above.filter && !leadsTo(parent, id)) parents.set(id, parent);
  }
  return {byId, parents, marked: {}};
}
function folderIndex(doc = active) {
  const list = doc.folders;
  if (!folderIndexes.has(list)) folderIndexes.set(list, indexFolders(list));
  return folderIndexes.get(list);
}

const folderById = (id, doc = active) => folderIndex(doc).byId.get(id) || null;
const allFolders = (doc = active) => [...folderIndex(doc).byId.values()];
const parentOfFolder = ({id}, doc = active) => folderById(folderIndex(doc).parents.get(id), doc);
/** The folder of a record; null at the top, also when the one it names is not there. */
function folderOfRecord({folder: id}, doc = active) {
  const folder = id ? folderById(id, doc) : null;
  return folder?.filter ? null : folder;
}
/** A folder and the ones it lies in, the nearest first. */
function foldersUpFrom(folder, doc = active) {
  const way = [];
  for (let at = folder; at; at = parentOfFolder(at, doc)) way.push(at);
  return way;
}
const isFolderInside = (folder, outer) => foldersUpFrom(folder).includes(outer);
const foldersIn = (parent) => allFolders().filter((folder) => parentOfFolder(folder) === parent);
/** A folder with all folders inside it. */
const folderBranch = (folder) => allFolders().filter((one) => isFolderInside(one, folder));

/** Ids of the folders that are chosen themselves or lie in a chosen one. */
const branchesOf = (isChosen, doc = active) =>
  new Set(
    allFolders(doc)
      .filter((folder) => foldersUpFrom(folder, doc).some(isChosen))
      .map(({id}) => id),
  );

/** Whether a record has a flag of its own or through a folder; for an area also through a parameter. */
const hasRecordFlag = (record, flag, doc = active) =>
  hasArrangedFlag(record, flag, doc) || hasRuleFlag(record, flag, doc);
/** The same without the parameters of areas: what belongs to the record and its folders. */
function hasArrangedFlag(record, flag, doc = active) {
  if (record[flag]) return true;
  if (!record.folder) return false;
  const {marked} = folderIndex(doc);
  marked[flag] ||= branchesOf((folder) => folder[flag], doc);
  return marked[flag].has(record.folder);
}
const hasFolderFlag = (folder, flag) => foldersUpFrom(folder).some((one) => one[flag]);
/** What an outer folder gives to a folder or a record. @returns {?Folder} */
const folderGiving = (folder, flag) => foldersUpFrom(folder).find((one) => one[flag]) || null;

/** @returns {Ref[]} the objects that lie in a folder, with those of the inner folders */
function refsInFolder(folder) {
  if (folder.filter) return refsOfFilter(folder.filter);
  const ids = new Set(folderBranch(folder).map(({id}) => id));
  return Object.entries(objectLists()).flatMap(([list, records]) =>
    records.filter((record) => ids.has(record.folder)).map((record) => ({list, record})),
  );
}

/* ---------- what a file or the browser has: every part is checked, a bad one is left out ---------- */

const isStructureId = (id) =>
  typeof id === 'string' && id.length > 0 && id.length <= MAX_STRUCTURE_ID;
const isStructureWord = (text) =>
  typeof text === 'string' && !!text.trim() && text.length <= MAX_STRUCTURE_NAME;
const readFlags = (raw) =>
  Object.fromEntries(
    STRUCTURE_FLAGS.filter((flag) => raw[flag] === true).map((flag) => [flag, true]),
  );
const readIdList = (raw) =>
  Array.isArray(raw) ? [...new Set(raw)].filter(isStructureId).slice(0, 20000) : [];

/** @returns {?SavedFilter} null when nothing in it can be used */
function readSavedFilter(raw) {
  const {kinds, types, states, quick, text, owner, purpose, folder, area} = asObject(raw);
  const among = (list, isKnown) =>
    Array.isArray(list)
      ? [...new Set(list)].filter((one) => typeof one === 'string' && isKnown(one))
      : [];
  const good = {
    ...(isStructureWord(text) && {text}),
    kinds: among(kinds, (list) => ARRANGED_LISTS.includes(list)),
    types: among(types, (type) => ARRANGED_LISTS.includes(type.split(':')[0]) && type.length < 80),
    states: among(states, (state) => Object.hasOwn(FILTER_STATES, state)),
    ...(['favourite', 'pinned'].includes(quick) && {quick}),
    ...(isStructureWord(owner) && {owner}),
    ...(isStructureWord(purpose) && {purpose}),
    ...(isStructureId(folder) && {folder}),
    ...(isStructureId(area) && {area}),
  };
  for (const key of ['kinds', 'types', 'states']) if (!good[key].length) delete good[key];
  return Object.keys(good).length ? good : null;
}

/** @returns {?Folder} */
function readFolder(raw) {
  const {id, name, parent, filter} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name)) return null;
  const saved = filter === undefined ? null : readSavedFilter(filter);
  if (filter !== undefined && !saved) return null;
  return {
    ...{id, name},
    ...(isStructureId(parent) && {parent}),
    ...readFlags(raw),
    ...(saved && {filter: saved}),
  };
}
/** @returns {?SightSet} */
function readSightSet(raw) {
  const {id, name, layers, folders, objects} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name)) return null;
  const shown = Object.entries(asObject(layers)).filter(
    ([layer, isShown]) => layerById(layer) && typeof isShown === 'boolean',
  );
  return {
    ...{id, name, layers: Object.fromEntries(shown)},
    ...{folders: readIdList(folders), objects: readIdList(objects)},
  };
}

/** What the fields of arrangement of a record may hold. */
const RECORD_FIELD_TESTS = {
  ...Object.fromEntries(STRUCTURE_FLAGS.map((flag) => [flag, (value) => value === true])),
  ...Object.fromEntries(RECORD_WORDS.map((word) => [word, isStructureWord])),
  folder: isStructureId,
  uid: isStructureId,
  ...AREA_FIELD_TESTS,
};
const MIN_RING_POINTS = 3;
const isRing = (ring) =>
  Array.isArray(ring) &&
  ring.length >= MIN_RING_POINTS &&
  ring.every((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite));
/** The holes of an area: rings of points inside its outline. */
const areHolesGood = (holes) => Array.isArray(holes) && holes.length > 0 && holes.every(isRing);

const hasGoodHoles = ({holes}) => holes === undefined || areHolesGood(holes);

/**
 * Takes the damaged fields of arrangement out of a document that is being opened; a good record is left alone, or the
 * history would no longer know it.
 */
function cleanArrangement(doc) {
  let dropped = 0;
  const uids = new Set(); // an id names one object of the whole document
  for (const list of ARRANGED_LISTS) {
    for (const record of doc[list] || []) {
      for (const [field, isGood] of Object.entries(RECORD_FIELD_TESTS)) {
        const isAbsent = record[field] === undefined;
        if (isAbsent || (isGood(record[field]) && !(field === 'uid' && uids.has(record.uid))))
          continue;
        delete record[field];
        dropped++;
      }
      if (record.uid) uids.add(record.uid);
      if (!hasGoodHoles(record)) {
        delete record.holes;
        dropped++;
      }
    }
  }
  if (dropped) console.warn(`Damaged fields of folders, flags and holes were left out: ${dropped}`);
  return doc;
}

/* ---------- copying into another document ---------- */

/** The fields of arrangement of a record, for a copy that takes nothing else over. */
const arrangementOf = (record) =>
  Object.fromEntries(
    Object.keys(RECORD_FIELD_TESTS)
      .filter((field) => record[field] !== undefined)
      .map((field) => [field, record[field]]),
  );

/**
 * The folders of a copy get new ids, and so do the objects that somebody refers to: an id belongs to one document.
 * @param {object} from the document that the records of `to` were copied from
 * @param {object} to
 */
function copyArrangement(from, to) {
  const used = new Set();
  for (const list of ARRANGED_LISTS)
    for (const record of to[list]) {
      const folder = record.folder && folderOfRecord(record, from);
      if (folder) for (const {id} of foldersUpFrom(folder, from)) used.add(id);
      else delete record.folder;
    }
  const ids = new Map([...used].map((id) => [id, newStructureId()]));
  to.folders = allFolders(from)
    .filter(({id}) => used.has(id))
    .map((folder) => {
      const copy = {...structuredClone(folder), id: ids.get(folder.id)};
      const above = parentOfFolder(folder, from);
      if (above) copy.parent = ids.get(above.id);
      else delete copy.parent;
      return copy;
    });
  for (const list of ARRANGED_LISTS)
    for (const record of to[list]) {
      if (record.folder) record.folder = ids.get(record.folder);
      for (const field of AREA_MAP_FIELDS) delete record[field]; // they name areas and cells of the original
      delete record.uid; // the sets and the filters that name it stay with the original
    }
}
