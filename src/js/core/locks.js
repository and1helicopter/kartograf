/* ================= Locks of layers: against changes, and apart from that against selection ================= */
// A lock protects the records of a layer: their fields, their number and their places. The ground below stays free. The
// guard is asked by the functions that write the lists, so a new button cannot forget it. The lock of a view and the
// guards of a running task come before it: they are asked first by `mayEdit`.

/** @returns {{edit: Set<string>, pick: Set<string>}} ids of layers; they belong to the open project */
function layerLocks() {
  const state = projectState();
  state.layerLocks ||= {edit: new Set(), pick: new Set()};
  return state.layerLocks;
}
const isLayerLocked = (id) => layerLocks().edit.has(id);
const isLayerPickable = (id) => !layerLocks().pick.has(id);
const isRecordLocked = (list, record) => isLayerLocked(layerOfRecord(list, record));

/** Layers that hold objects; the others have nothing to lock. */
const canLockLayer = (id) => !!layerById(id)?.lists;

/** @param {'edit'|'pick'} kind @param {string[]} ids */
function setLayersLocked(ids, kind, isLocked) {
  const locks = layerLocks()[kind];
  for (const id of ids) if (canLockLayer(id)) locks[isLocked ? 'add' : 'delete'](id);
  hideBlock();
  layersChanged();
  renderToolBody();
  syncRibbon();
}

/** @param {string[]} ids of locked layers @returns {Block} */
function lockBlock(ids) {
  const names = ids.map((id) => `«${layerById(id).name}»`).join(', ');
  const what = ids.length === 1 ? `Слой ${names} заблокирован` : `Слои заблокированы: ${names}`;
  return {
    reason: `${what}. Рельеф под объектами менять можно`,
    fixLabel: 'Снять блокировку',
    fix: () => setLayersLocked(ids, 'edit', false),
  };
}

/** @param {string[]} ids of layers that are about to change @returns {?Block} */
function layersBlock(ids) {
  const locked = [...new Set(ids)].filter(isLayerLocked);
  return locked.length ? lockBlock(locked) : null;
}

/** Asked before a step of undo is made; says why when the answer is no. */
function mayChangeLayers(ids) {
  const block = layersBlock(ids);
  if (block) showBlock(null, block);
  return !block;
}
const mayChangeRecord = (list, record) => mayChangeLayers([layerOfRecord(list, record)]);
/** For a new object, which has no record yet. @param {string} list @param {string} [type] of a place */
const mayAddTo = (list, type = '') => mayChangeLayers([layerOfRecord(list, {type})]);
