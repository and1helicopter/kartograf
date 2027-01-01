/* ================= Areas of the project: the tree of the world, its regions and areas, and its one state ================= */
// The tab «Области», the panel and the large window show the same tree. What is open in it, its order, its filter and its
// current row are kept here once, so the three cannot differ. Areas of the open map are selected like any other object;
// a map, or an area of a map that is not open, is only pointed at.

/** @typedef {'world'|'region'|'kind'|'area'} AreaRowType */
/**
 * @typedef {object} AreaNode
 * @property {object|string} key the document or the record itself; a string for a group of one kind
 * @property {AreaRowType} type
 * @property {object} doc the map it belongs to
 * @property {object} [record] of an area
 * @property {?object} [holder] the area round it by its place on the map, or its parent in the chosen hierarchy
 * @property {string} name
 * @property {boolean} isUserText a name typed by a person: shown as it is
 * @property {AreaNode[]} children
 *
 * @typedef {AreaNode & {level: number, isOpen: boolean, hasInside: boolean}} AreaRow
 */

/** Orders that follow from the map itself; those that a person fills come after them, see `hierarchiesOf`. */
const MAP_HIERARCHIES = {places: 'По расположению', kinds: 'По видам'};
const AREA_SORTS = {map: 'Как в проекте', name: 'По названию', size: 'По размеру'};
/** @type {{hierarchy: string, sort: string, text: string, current: ?(object|string)}} */
const areaTree = {hierarchy: 'places', sort: 'map', text: '', current: null};
/** What the person has opened or closed; the rest is as `isOpenAtFirst` says. @type {Map<object|string, boolean>} */
const areaBranches = new Map();
const areaShutInSearch = new Set(); // branches closed while the tree is searched: there they are all open
/** @type {?{doc: object, record: ?object, under: ?object}} `under`: what was selected on the map at that time */
let pointedPlace = null;
let areaShownMain = null; // the selected area that the tree was brought to
let areaAnchor = null; // record where a range of rows begins

const zonesOf = (doc) => (doc === active ? zones : doc.zones || []);
const docName = (doc) => (doc === active ? meta.name : doc.name);
const docCell = (doc) => (doc.km * 1000) / doc.N; // metres

/* ---------- what lies in what ---------- */

/** @type {WeakMap<object, {stamp: number, areas: object[], holders: Map<object, ?object>}>} */
const nestedAreas = new WeakMap();
/** @returns {Map<object, ?object>} see `nestAreas`; counted again only after an edit */
function holdersIn(doc) {
  const known = nestedAreas.get(doc);
  const areas = zonesOf(doc);
  const isSame =
    known?.stamp === editsMade &&
    known.areas.length === areas.length &&
    known.areas.every((record, k) => record === areas[k]);
  if (isSame) return known.holders;
  const holders = nestAreas(areas);
  nestedAreas.set(doc, {stamp: editsMade, areas: [...areas], holders});
  return holders;
}

const areaSize = (doc, record) => areaShape(record).size * docCell(doc) ** 2; // m²

/* ---------- the tree ---------- */

const zoneKind = (record) => tr(recordType('zones', record));

function sortedAreas(doc, areas) {
  if (areaTree.sort === 'map') return areas;
  const all = zonesOf(doc);
  const nameOf = (record) => recordName('zones', record, all.indexOf(record));
  const order =
    areaTree.sort === 'name'
      ? (a, b) => nameOf(a).localeCompare(nameOf(b))
      : (a, b) => areaShape(b).size - areaShape(a).size;
  return [...areas].sort(order);
}
function sortedRegions() {
  const orders = {
    name: (a, b) => docName(a).localeCompare(docName(b)),
    size: (a, b) => b.km - a.km,
  };
  const {regions} = docs;
  return orders[areaTree.sort] ? [...regions].sort(orders[areaTree.sort]) : regions;
}

/** @returns {AreaNode} */
const areaNode = (doc, record, holder, children) => ({
  ...{key: record, type: 'area', doc, record, holder, children},
  name: recordName('zones', record, zonesOf(doc).indexOf(record)),
  isUserText: !!record.name,
});

/** @returns {Map<object, ?object>} area → what it lies in, in the chosen hierarchy */
const holdersNow = (doc) =>
  isHierarchyId(areaTree.hierarchy, doc) ? parentsInTree(doc, areaTree.hierarchy) : holdersIn(doc);

function nodesByHolder(doc) {
  const holders = holdersNow(doc);
  const within = (holder) =>
    sortedAreas(
      doc,
      zonesOf(doc).filter((record) => holders.get(record) === holder),
    ).map((record) => areaNode(doc, record, holder, within(record)));
  return within(null);
}

function nodesByKind(doc) {
  return ZONE_TYPES.map(({id, name}) => {
    const areas = zonesOf(doc).filter((record) => record.type === id);
    return {
      ...{key: `${doc.id}:${id}`, type: 'kind', doc, name, isUserText: false},
      children: sortedAreas(doc, areas).map((record) => areaNode(doc, record, null, [])),
    };
  }).filter(({children}) => children.length);
}

/** @returns {AreaNode} a map with its areas; the world has its regions before them */
function docNode(doc) {
  const isWorld = doc === docs.world;
  const areas = areaTree.hierarchy === 'kinds' ? nodesByKind(doc) : nodesByHolder(doc);
  return {
    ...{key: doc, type: isWorld ? 'world' : 'region', doc, isUserText: true},
    name: docName(doc),
    children: [...(isWorld ? sortedRegions().map(docNode) : []), ...areas],
  };
}

function isNodeFound({type, name, record}, text) {
  const words = {area: () => zoneKind(record), region: () => tr('Регион'), world: () => tr('Мир')};
  return `${type === 'kind' ? tr(name) : name} ${words[type]?.() || ''}`
    .toLocaleLowerCase()
    .includes(text);
}
/** What passes the search, with everything that it lies in. @returns {?AreaNode} */
function foundPart(node, text) {
  const children = node.children.map((child) => foundPart(child, text)).filter(Boolean);
  return children.length || isNodeFound(node, text) ? {...node, children} : null;
}

const isSearched = () => !!areaTree.text.trim();
/** A region that is not open stays closed: its areas belong to another map. */
const isOpenAtFirst = ({type, doc}) => type !== 'region' || doc === active;
const isBranchOpen = (node) =>
  isSearched()
    ? !areaShutInSearch.has(node.key)
    : (areaBranches.get(node.key) ?? isOpenAtFirst(node));

/** @returns {AreaRow[]} */
function areaRows() {
  const text = areaTree.text.trim().toLocaleLowerCase();
  const world = docNode(docs.world);
  const root = text ? foundPart(world, text) : world;
  const rows = [];
  const add = (node, level) => {
    const hasInside = node.children.length > 0;
    const isOpen = hasInside && isBranchOpen(node);
    rows.push({...node, level, isOpen, hasInside});
    if (isOpen) for (const child of node.children) add(child, level + 1);
  };
  if (root) add(root, 1);
  return rows;
}

/* ---------- what is open, filtered and ordered ---------- */

function setBranchOpen({key}, isOpen) {
  if (isSearched()) areaShutInSearch[isOpen ? 'delete' : 'add'](key);
  else areaBranches.set(key, isOpen);
  renderAreas();
}
/** @param {Partial<typeof areaTree>} change */
function setAreaTree(change) {
  if ('text' in change) areaShutInSearch.clear();
  Object.assign(areaTree, change);
  renderAreas();
}

/** Opens everything that a map or an area lies in. */
function uncoverArea(doc, record) {
  if (doc !== docs.world) areaBranches.set(docs.world, true);
  if (!record) return;
  areaBranches.set(doc, true);
  areaBranches.set(`${doc.id}:${record.type}`, true);
  const holders = holdersNow(doc);
  for (let holder = holders.get(record); holder; holder = holders.get(holder))
    areaBranches.set(holder, true);
}

/** The history has put other records in: the open branches and the current row go on with them. */
function followAreaRows(follow) {
  const successor = (record) => follow({list: 'zones', record})?.record || null;
  for (const [key, isOpen] of [...areaBranches]) {
    if (typeof key === 'string' || key.kind) continue;
    const next = successor(key);
    if (!next || next === key) continue;
    areaBranches.delete(key);
    areaBranches.set(next, isOpen);
  }
  const {current} = areaTree;
  if (current && typeof current !== 'string' && !current.kind)
    areaTree.current = successor(current) || current;
}

/** Another project: nothing of the old tree stays. */
function forgetAreaTree() {
  areaBranches.clear();
  areaShutInSearch.clear();
  Object.assign(areaTree, {text: '', current: null});
  if (!Object.hasOwn(MAP_HIERARCHIES, areaTree.hierarchy)) areaTree.hierarchy = 'places';
  pointedPlace = areaShownMain = areaAnchor = null;
}

/* ---------- what is selected ---------- */

/** The map, or the area of another map, that the tree points at: until something else is selected on the map. */
function placeInHand() {
  if (!pointedPlace) return null;
  const {doc, record, under} = pointedPlace;
  const isThere = isDocOpen(doc) && (!record || zonesOf(doc).includes(record));
  // an area of the map that has been opened since is an ordinary selection
  if (!isThere || (mainRef()?.record || null) !== under || (record && doc === active))
    pointedPlace = null;
  return pointedPlace;
}
/** @returns {Set<object>} keys of the selected rows */
function selectedAreaKeys() {
  const place = placeInHand();
  if (place) return new Set([place.record || place.doc]);
  return new Set(
    selectedRefs()
      .filter(({list}) => list === 'zones')
      .map(({record}) => record),
  );
}

/** What was selected somewhere else is found in the tree. @returns {boolean} whether the tree has to show another row */
function followMainArea() {
  const main = mainRef();
  const record = main?.list === 'zones' ? main.record : null;
  if (record === areaShownMain) return false;
  areaShownMain = record;
  if (!record) return false;
  areaTree.current = record;
  uncoverArea(active, record);
  return true;
}
