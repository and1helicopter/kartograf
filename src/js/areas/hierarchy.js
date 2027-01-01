/* ================= Areas: parents and extra links in several hierarchies ================= */
// A hierarchy is a name; the links stand on the areas themselves. An area has at most one main parent in each of them, and
// only main parents give parameters. Parents and extra links together never make a circle. Where a merge of two branches
// has made one all the same, every walk upwards stops at the first area that it meets again.

const areaIndexes = new WeakMap(); // document → its areas by uid
/** Called inside a step that has given ids: the count of edits moves only after it. */
const forgetAreaIndex = (doc = active) => areaIndexes.delete(doc);
function areasByUid(doc = active) {
  const areas = zonesOf(doc);
  const known = areaIndexes.get(doc);
  if (known?.stamp === editsMade && known.areas === areas && known.count === areas.length)
    return known.byUid;
  const byUid = new Map(areas.filter(({uid}) => uid).map((record) => [record.uid, record]));
  areaIndexes.set(doc, {stamp: editsMade, areas, count: areas.length, byUid});
  return byUid;
}

/** @returns {{id: string, name: string, isOwn?: boolean}[]} in the order in which they give parameters */
const hierarchiesOf = (doc = active) => [
  ...BUILT_HIERARCHIES,
  ...(doc.hierarchies || []).map((one) => ({...one, isOwn: true})),
];
const hierarchyName = ({name, isOwn}) => (isOwn ? name : tr(name));
const isHierarchyId = (id, doc = active) => hierarchiesOf(doc).some((one) => one.id === id);

const areaName = (record, doc = active) =>
  recordName('zones', record, zonesOf(doc).indexOf(record));

/** @returns {?object} the main parent of an area */
function parentOfArea(record, hierarchy, doc = active) {
  const uid = record.parents?.[hierarchy];
  const parent = uid ? areasByUid(doc).get(uid) : null;
  return parent && parent !== record ? parent : null;
}
const linkedAreas = (record, hierarchy, doc = active) =>
  (record.links?.[hierarchy] || []).map((uid) => areasByUid(doc).get(uid)).filter(Boolean);

/** The chain of main parents, the nearest first. */
function areasUpFrom(record, hierarchy, doc = active) {
  const way = [];
  const seen = new Set([record]);
  for (let at = parentOfArea(record, hierarchy, doc); at; at = parentOfArea(at, hierarchy, doc)) {
    if (seen.has(at)) break;
    seen.add(at);
    way.push(at);
  }
  return way;
}
/** Whether the way up from an area, by parents and extra links, comes to another one. */
function leadsUpTo(from, target, hierarchy) {
  const seen = new Set();
  const waiting = [from];
  while (waiting.length) {
    const at = waiting.pop();
    if (at === target) return true;
    if (seen.has(at)) continue;
    seen.add(at);
    waiting.push(...linkedAreas(at, hierarchy));
    const parent = parentOfArea(at, hierarchy);
    if (parent) waiting.push(parent);
  }
  return false;
}

/** Areas below some others in every hierarchy, without those themselves. @param {object[]} records @returns {object[]} */
function areasBelow(records, doc = active) {
  const ids = hierarchiesOf(doc).map(({id}) => id);
  const found = new Set(records);
  let hasNew = true;
  while (hasNew) {
    hasNew = false;
    for (const area of zonesOf(doc)) {
      if (found.has(area) || !area.parents) continue;
      if (!ids.some((id) => found.has(parentOfArea(area, id, doc)))) continue;
      found.add(area);
      hasNew = true;
    }
  }
  return [...found].filter((area) => !records.includes(area));
}

/** Parents in the tree: an area whose chain comes back to itself stands at the top. @returns {Map<object, ?object>} */
function parentsInTree(doc, hierarchy) {
  const areas = zonesOf(doc);
  return new Map(
    areas.map((record) => {
      const way = areasUpFrom(record, hierarchy, doc);
      const last = way.at(-1);
      const isCircle = !!last && !!parentOfArea(last, hierarchy, doc);
      return [record, isCircle ? null : way[0] || null];
    }),
  );
}

/* ---------- changing the links ---------- */

/** @param {object} record @param {string} field of maps @param {?*} value null takes it away */
function writeAreaEntry(record, field, key, value) {
  const next = {...record[field]};
  if (value === null) delete next[key];
  else next[key] = value;
  if (Object.keys(next).length) record[field] = next;
  else delete record[field];
}

function refuseCircle(records, parent, hierarchy) {
  const culprit = records.find((record) => leadsUpTo(parent, record, hierarchy));
  if (!culprit) return false;
  const reason =
    culprit === parent
      ? 'Область не может быть родителем самой себе'
      : `«${areaName(parent)}» уже лежит ниже области «${areaName(culprit)}». Получился бы круг, поэтому связь не создана`;
  showBlock(null, {reason});
  renderToolBody(); // the field shows what the areas still have
  return true;
}

/** @param {object[]} records @param {?object} parent null: to the top of the hierarchy */
function setAreaParent(records, hierarchy, parent) {
  if (parent && refuseCircle(records, parent, hierarchy)) return;
  const refs = records.map((record) => ({list: 'zones', record}));
  const changed = changeRefs(refs, {
    ...{action: 'parent', value: `${hierarchy}:${parent ? areaName(parent) : ''}`},
    ...{label: `Изменить: ${splitLocked(refs).free.length}`, done: 'Родитель изменён'},
    isHarmless: true,
    apply(free) {
      if (parent) giveUid(parent);
      for (const {record} of free) {
        writeAreaEntry(record, 'parents', hierarchy, parent ? parent.uid : null);
        // the main parent is no extra one
        const links = (record.links?.[hierarchy] || []).filter((uid) => uid !== parent?.uid);
        writeAreaEntry(record, 'links', hierarchy, links.length ? links : null);
      }
      forgetAreaIndex();
    },
  });
  if (!changed.length) renderToolBody();
}

/** @param {boolean} isOn add the link or take it away */
function setAreaLink(record, hierarchy, other, isOn) {
  if (isOn && refuseCircle([record], other, hierarchy)) return;
  const links = record.links?.[hierarchy] || [];
  const isThere =
    !!other.uid && (links.includes(other.uid) || record.parents?.[hierarchy] === other.uid);
  if (isOn && isThere) {
    toast('Эта связь уже есть');
    return;
  }
  if (isOn && links.length >= MAX_AREA_LINKS) {
    toast(`Связей уже ${MAX_AREA_LINKS}, больше нельзя`);
    return;
  }
  changeRefs([{list: 'zones', record}], {
    ...{action: 'link', value: `${hierarchy}:${areaName(other)}:${isOn}`, label: 'Изменить'},
    ...{done: 'Связи изменены', isHarmless: true},
    apply() {
      giveUid(other);
      const next = isOn ? [...links, other.uid] : links.filter((uid) => uid !== other.uid);
      writeAreaEntry(record, 'links', hierarchy, next.length ? next : null);
      forgetAreaIndex();
    },
  });
}

/* ---------- hierarchies of one's own ---------- */

function stepOfHierarchies(change) {
  pushUndo();
  change();
  forgetAreaIndex();
  saveActive();
  objectsChanged();
}

async function askNewHierarchy() {
  if (!mayEdit()) return;
  if (active.hierarchies.length >= MAX_HIERARCHIES) {
    toast(`Своих иерархий уже ${MAX_HIERARCHIES}, больше нельзя`);
    return;
  }
  const doc = active;
  const name = await askName({
    ...{title: 'Новая иерархия', value: '', goText: 'Создать', maxLength: MAX_STRUCTURE_NAME},
  });
  if (!name || doc !== active || !mayEdit()) return;
  const hierarchy = {id: newStructureId(), name: cleanFolderName(name)};
  stepOfHierarchies(() => (active.hierarchies = [...active.hierarchies, hierarchy]));
  setAreaTree({hierarchy: hierarchy.id});
}

async function askHierarchyName({id, name: before}) {
  if (!mayEdit()) return;
  const doc = active;
  const name = await askName({
    ...{title: 'Название иерархии', value: before, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (!name || name === before || doc !== active || !isHierarchyId(id) || !mayEdit()) return;
  stepOfHierarchies(
    () =>
      (active.hierarchies = active.hierarchies.map((one) =>
        one.id === id ? {...one, name: cleanFolderName(name)} : one,
      )),
  );
}

/** The areas stay; only what they were to each other in this hierarchy goes. */
function dropHierarchy({id, name}) {
  const isUsed = ({parents, links, rulesFrom}) => parents?.[id] || links?.[id] || rulesFrom === id;
  const used = zones.filter(isUsed);
  if (
    !mayEdit() ||
    (used.length && !mayChangeRefs(used.map((record) => ({list: 'zones', record}))))
  )
    return;
  stepOfHierarchies(() => {
    active.hierarchies = active.hierarchies.filter((one) => one.id !== id);
    for (const record of used) {
      writeAreaEntry(record, 'parents', id, null);
      writeAreaEntry(record, 'links', id, null);
      if (record.rulesFrom === id) delete record.rulesFrom;
    }
  });
  if (areaTree.hierarchy === id) setAreaTree({hierarchy: 'places'});
  toast(`Иерархия «${name}» удалена. Области остались: ${zones.length}`);
}
