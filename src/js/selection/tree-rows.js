/* ================= «Структура», tab «Объекты»: which rows the list has, by folders or by another grouping ================= */
/**
 * @typedef {object} TreeRow
 * @property {object|string} key tells the row from the others: a string, or the record itself
 * @property {'group'|'folder'|'object'} type
 * @property {number} level 1 at the top
 * @property {string} name
 * @property {boolean} isUserText a name typed by a person: shown as it is
 * @property {string} [list] of an object, or the kind that a group stands for
 * @property {object} [record]
 * @property {Folder} [folder]
 * @property {Ref[]} [refs] the objects of a group or a folder that pass the filter
 * @property {number} [total] how many it has without the filter
 */

/** «Группировать»: by what the objects are put together. */
const TREE_GROUPINGS = {
  folders: 'По папкам и видам',
  kinds: 'По видам',
  types: 'По типам',
  areas: 'По областям',
  owners: 'По владельцам',
  purposes: 'По назначению',
};
const TREE_GROUPING_KEY = 'kartograf.objectList';
const MAX_TREE_LEVEL = 8; // deeper folders are not moved further to the right

function readTreeGrouping() {
  try {
    const {grouping} = asObject(JSON.parse(localStorage.getItem(TREE_GROUPING_KEY)));
    return Object.hasOwn(TREE_GROUPINGS, grouping) ? grouping : 'folders';
  } catch {
    return 'folders'; // storage is optional, and a broken text means the usual list
  }
}
let treeGrouping = readTreeGrouping();
function setTreeGrouping(grouping) {
  treeGrouping = grouping;
  try {
    localStorage.setItem(TREE_GROUPING_KEY, JSON.stringify({grouping}));
  } catch {
    // storage is optional: the grouping then lasts until the page closes
  }
  treeShownMain = null; // the selected object is brought into view in its new place
  renderTree();
}

/* ---------- open and closed ---------- */

/** Keys of the open groups and folders; `-key`: closed on purpose during a search. */
const openKinds = new Set();
const isKindOpen = (key) => openKinds.has(key) || (hasFilter() && !openKinds.has(`-${key}`));

/** During a search every group is open until it is closed on purpose. */
function setKindOpen(key, isOpen) {
  openKinds[isOpen ? 'add' : 'delete'](key);
  openKinds[isOpen ? 'delete' : 'add'](`-${key}`);
  renderTree();
}

/* ---------- the groups ---------- */

const typeKey = (list, record) =>
  ['pois', 'plots', 'zones'].includes(list) ? `${list}:${record.type}` : `${list}:`;
const outlineBox = (points) => {
  const [xs, ys] = [0, 1].map((k) => points.map((point) => point[k]));
  return [arrayMin(xs), arrayMin(ys), arrayMax(xs), arrayMax(ys)];
};

/** @returns {(list: string, record: object) => ?object} the area an object stands in; the upper one of several */
function areaFinder() {
  const areas = zones.map((zone) => ({zone, box: outlineBox(zone.pts)})).reverse();
  return (list, record) => {
    if (list === 'zones') return record;
    const points = recordOutline(list, record);
    const found = areas.find(({zone, box: [x0, y0, x1, y1]}) =>
      points.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && isInArea(x, y, zone)),
    );
    return found?.zone || null;
  };
}

/**
 * What group an object belongs to.
 * @returns {(list: string, record: object) => {key: string, name: string, isUserText?: boolean, isRest?: boolean}}
 */
function groupFinder(grouping) {
  const byWord = (word, rest) => (list, record) =>
    record[word]
      ? {key: `${word}:${record[word]}`, name: record[word], isUserText: true}
      : {key: `${word}:`, name: rest, isRest: true};
  if (grouping === 'owners') return byWord('owner', 'Без владельца');
  if (grouping === 'purposes') return byWord('purpose', 'Без назначения');
  if (grouping === 'types')
    return (list, record) => ({
      key: `type:${typeKey(list, record)}`,
      name: NAMED_TYPES.includes(list) ? recordType(list, record) : OBJECT_KINDS[list].many,
    });
  if (grouping === 'areas') {
    const find = areaFinder();
    return (list, record) => {
      const zone = find(list, record);
      if (!zone) return {key: 'area:', name: 'Вне областей', isRest: true};
      return {
        key: `area:${zones.indexOf(zone)}`,
        name: recordName('zones', zone),
        isUserText: true,
      };
    };
  }
  return (list) => ({key: list, name: OBJECT_KINDS[list].many});
}
/** Kinds whose types have names of their own. */
const NAMED_TYPES = ['pois', 'plots', 'zones'];

/** @returns {{ref: Ref, name: string, isPassing: boolean}[]} every object of the map */
function listedObjects() {
  const passes = objectTest();
  return Object.entries(objectLists()).flatMap(([list, records]) =>
    records.map((record, index) => {
      const name = recordName(list, record, index);
      return {ref: {list, record}, name, isPassing: passes(list, record, name)};
    }),
  );
}

const objectRow = ({ref: {list, record}, name}, level, key = record) => ({
  ...{key, type: 'object', level, list, record, name},
  isUserText: true,
});

/** A group and, when it is open, its objects. */
function pushGroup(rows, group, members) {
  const passing = members.filter(({isPassing}) => isPassing);
  if (hasFilter() && !passing.length) return;
  rows.push({
    ...{type: 'group', level: 1, ...group, total: members.length},
    refs: passing.map(({ref}) => ref),
  });
  if (isKindOpen(group.key)) rows.push(...passing.map((entry) => objectRow(entry, 2)));
}

/** @param {object[]} entries @param {string} grouping one of TREE_GROUPINGS besides «folders» */
function pushGroups(rows, entries, grouping) {
  const find = groupFinder(grouping);
  const groups = new Map();
  // the kinds are listed also while the map has none of them
  if (grouping === 'kinds')
    for (const list of OBJECT_LISTS) groups.set(list, {group: {...find(list), list}, members: []});
  for (const entry of entries) {
    const {list, record} = entry.ref;
    const group = find(list, record);
    if (!groups.has(group.key)) groups.set(group.key, {group: {...group, list}, members: []});
    groups.get(group.key).members.push(entry);
  }
  const all = [...groups.values()];
  if (['owners', 'purposes'].includes(grouping))
    all.sort((a, b) => a.group.name.localeCompare(b.group.name));
  // what belongs nowhere stands last
  const isRest = ({group}) => !!group.isRest;
  for (const {group, members} of [...all.filter((one) => !isRest(one)), ...all.filter(isRest)])
    pushGroup(rows, group, members);
}

/** An object of a dynamic folder stands in the list a second time, so its row needs a key of its own. */
const secondKeys = new WeakMap();
function secondKey(record, folder) {
  if (!secondKeys.has(record)) secondKeys.set(record, new Map());
  const keys = secondKeys.get(record);
  if (!keys.has(folder.id)) keys.set(folder.id, {record});
  return keys.get(folder.id);
}

/** Whether a folder itself is what the filter looks for. */
function isFolderSought({name, isFavourite, isPinned}) {
  const {quick, text} = objectFilter;
  const sought = text.trim().toLocaleLowerCase();
  if (quick) return quick === 'favourite' ? !!isFavourite : quick === 'pinned' && !!isPinned;
  return !!sought && name.toLocaleLowerCase().includes(sought);
}

/** @param {Map<?string, object[]>} byFolder the objects right in each folder */
function pushFolder(rows, folder, level, byFolder) {
  const inner = [];
  for (const one of foldersIn(folder)) pushFolder(inner, one, level + 1, byFolder);
  let own = byFolder.get(folder.id) || [];
  if (folder.filter) {
    const isFound = objectTest(filterOfSaved(folder.filter));
    own = [...byFolder.values()]
      .flat()
      .filter(({ref, name}) => isFound(ref.list, ref.record, name));
  }
  const passing = own.filter(({isPassing}) => isPassing);
  const innerFolders = inner.filter(({type, level: at}) => type === 'folder' && at === level + 1);
  if (hasFilter() && !passing.length && !inner.length && !isFolderSought(folder)) return;
  rows.push({
    ...{key: folder.id, type: 'folder', level, folder, name: folder.name, isUserText: true},
    refs: [...passing.map(({ref}) => ref), ...innerFolders.flatMap(({refs}) => refs)],
    total: own.length + innerFolders.reduce((sum, {total}) => sum + total, 0),
  });
  if (!isKindOpen(folder.id)) return;
  rows.push(...inner);
  const keyOf = ({ref}) => (folder.filter ? secondKey(ref.record, folder) : ref.record);
  rows.push(...passing.map((entry) => objectRow(entry, level + 1, keyOf(entry))));
}

/** @returns {TreeRow[]} */
function collectTreeRows() {
  const entries = listedObjects();
  const rows = [];
  if (treeGrouping !== 'folders') {
    pushGroups(rows, entries, treeGrouping);
    return rows;
  }
  const byFolder = new Map();
  const loose = [];
  for (const entry of entries) {
    const id = folderOfRecord(entry.ref.record)?.id || '';
    if (!id) loose.push(entry);
    if (!byFolder.has(id)) byFolder.set(id, []);
    byFolder.get(id).push(entry);
  }
  for (const folder of foldersIn(null)) pushFolder(rows, folder, 1, byFolder);
  pushGroups(rows, loose, 'kinds');
  return rows;
}

/** The keys of the rows that have to be open for an object to be seen, from the top. @param {Ref} ref */
function keysAbove({list, record}) {
  const folder = treeGrouping === 'folders' ? folderOfRecord(record) : null;
  if (folder)
    return foldersUpFrom(folder)
      .map(({id}) => id)
      .reverse();
  return [groupFinder(treeGrouping === 'folders' ? 'kinds' : treeGrouping)(list, record).key];
}
