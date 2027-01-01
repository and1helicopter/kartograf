/* ================= Lists with ids and a limit: folders, sets of visibility, looks, guidelines and their groups ================= */
// A project that is opened keeps every good entry, and what could not be taken is told once. A change that joins two
// lists, as a merge does, is measured before anything happens: a list over its limit would be cut on the next opening.

/** @type {Record<string, {read: (raw: object) => ?object, most: number, over: string}>} by the field of a document */
const ID_LISTS = {
  folders: {read: readFolder, most: MAX_FOLDERS, over: 'Папок стало бы больше, чем помещается'},
  sightSets: {
    read: readSightSet,
    most: MAX_SIGHT_SETS,
    over: 'Наборов показа стало бы больше, чем помещается',
  },
  mapLooks: {
    read: readMapLook,
    most: MAX_MAP_LOOKS,
    over: 'Сочетаний стало бы больше, чем помещается',
  },
  guideGroups: {
    read: readGuideGroup,
    most: MAX_GUIDE_GROUPS,
    over: 'Групп построений стало бы больше, чем помещается',
  },
  hierarchies: {
    read: readHierarchy,
    most: MAX_HIERARCHIES,
    over: 'Иерархий стало бы больше, чем помещается',
  },
  guides: {read: readGuide, most: MAX_GUIDES, over: 'Построений стало бы больше, чем помещается'},
  terrainLayers: {
    read: readTerrainLayer,
    most: MAX_TERRAIN_LAYERS,
    over: 'Слоёв рельефа стало бы больше, чем помещается',
  },
  terrainMasks: {
    read: readTerrainMask,
    most: MAX_TERRAIN_MASKS,
    over: 'Масок стало бы больше, чем помещается',
  },
  operationSets: {
    read: readOpSet,
    most: MAX_OP_SETS,
    over: 'Наборов операций стало бы больше, чем помещается',
  },
  heightSets: {
    read: readHeightSet,
    most: MAX_HEIGHT_SETS,
    over: 'Наборов высот стало бы больше, чем помещается',
  },
  ...OBJECT_ID_LISTS,
};

/* ---------- reading ---------- */

/** @type {WeakMap<object[], number>} a list that has been read → how many entries were left out of it */
const leftOut = new WeakMap();

/** The good entries of a list, each id once and no more than the limit. @param {string} field of ID_LISTS */
function readIdRecords(field, raw) {
  const {read, most} = ID_LISTS[field];
  const entries = Array.isArray(raw) ? raw : [];
  const byId = new Map();
  for (const entry of entries) {
    if (byId.size >= most) break;
    const one = read(entry);
    if (one && !byId.has(one.id)) byId.set(one.id, one);
  }
  const good = [...byId.values()];
  const isNoList = raw !== undefined && raw !== null && !Array.isArray(raw);
  const missing = entries.length - good.length + Number(isNoList);
  if (missing) leftOut.set(good, missing);
  return good;
}
/** All the lists of a document out of a file or the browser. */
const readIdLists = (raw) =>
  Object.fromEntries(
    Object.keys(ID_LISTS).map((field) => [field, readIdRecords(field, raw[field])]),
  );

/**
 * What has been left out of the project that is open now. Called once when it opens.
 * @returns {string} a text for the person, empty when everything was good
 */
function leftOutText() {
  const counts = Object.keys(ID_LISTS)
    .map((field) => [
      field,
      projectDocs().reduce((sum, doc) => sum + (leftOut.get(doc[field]) || 0), 0),
    ])
    .filter(([, count]) => count);
  const lost = joinProblems(lostTerrainText(), lostLinksText(), damagedFieldsText());
  if (!counts.length) return lost;
  const all = counts.map(([field, count]) => `${field} ${count}`).join(', ');
  console.warn(`Damaged or surplus entries were left out: ${all}`);
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  const text = `Повреждённые или лишние папки, наборы показа, сочетания, построения и размещённые объекты пропущены: ${total}. Остальное на месте`;
  return joinProblems(text, lost);
}

/* ---------- before two lists are joined ---------- */

/**
 * Why the operations cannot be made; nothing is changed by asking.
 * @param {object} doc @param {RecordOp[]} ops
 * @returns {string} empty when every list stays good
 */
function listsBlock(doc, ops) {
  const fields = Object.keys(ID_LISTS).filter((field) => ops.some((op) => op.field === field));
  const copy = Object.fromEntries(fields.map((field) => [field, doc[field]]));
  applyOps(
    copy,
    ops.filter(({field}) => fields.includes(field)),
  );
  for (const field of fields) {
    const {most, over} = ID_LISTS[field];
    const count = copy[field].length;
    if (count > most) return `${tr(over)}: ${count} / ${most}. ${tr('Сначала удалите лишнее')}`;
    if (new Set(copy[field].map(({id}) => id)).size < count)
      return 'Одна запись появилась бы дважды. Отмените или исключите одну из правок';
  }
  return '';
}
