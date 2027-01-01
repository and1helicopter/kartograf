/* ================= Locks of layers, folders and objects: against changes, and apart from that against selection ================= */
// A lock protects records: their fields, their number and their places. The ground below stays free. The guard is asked by
// the functions that write the lists, so a new button cannot forget it. The lock of a view and the guards of a running
// task come before it: they are asked first by `mayEdit`. The lock of a layer belongs to the session; the locks of a
// folder and of an object are fields of the map.

/** @returns {{edit: Set<string>, pick: Set<string>}} ids of layers; they belong to the open project */
function layerLocks() {
  const state = projectState();
  state.layerLocks ||= {edit: new Set(), pick: new Set()};
  return state.layerLocks;
}
const isLayerLocked = (id) => layerLocks().edit.has(id);
const isLayerPickable = (id) => !layerLocks().pick.has(id);
const isRecordLocked = (list, record) =>
  isLayerLocked(layerOfRecord(list, record)) || hasRecordFlag(record, 'isLocked');
const isRecordPickable = (list, record) =>
  isLayerPickable(layerOfRecord(list, record)) && !hasRecordFlag(record, 'isUnpickable');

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

/* ---------- objects ---------- */

/** @returns {{layers: string[], folders: Folder[], refs: Ref[], rules: Ref[]}} everything that keeps some objects from a change */
function lockCauses(refs) {
  const folders = refs.flatMap(({record}) =>
    foldersUpFrom(folderOfRecord(record)).filter(({isLocked}) => isLocked),
  );
  return {
    layers: [...new Set(refs.map(layerOfRef))].filter(isLayerLocked),
    folders: [...new Set(folders)],
    refs: refs.filter(({record}) => record.isLocked),
    rules: refs.filter(({record}) => hasRuleFlag(record, 'isLocked')),
  };
}

function lockReason({layers, folders, refs, rules = []}) {
  const parts = [
    layers.length && `слои — ${layers.length}`,
    folders.length && `папки — ${folders.length}`,
    refs.length && `объекты — ${refs.length}`,
    rules.length && `параметры областей — ${rules.length}`,
  ].filter(Boolean);
  let what = `Заблокировано: ${parts.map(tr).join(', ')}`;
  if (parts.length === 1 && folders.length === 1) what = 'Папка заблокирована';
  else if (parts.length === 1 && refs.length === 1) what = 'Объект заблокирован';
  return `${what}. Рельеф под объектами менять можно`;
}

/** @param {Ref[]} refs that are about to change @returns {?Block} its button takes off every lock that is in the way */
function refsBlock(refs) {
  const causes = lockCauses(refs);
  const {layers, folders, refs: own, rules} = causes;
  if (!folders.length && !own.length)
    return rules.length && !layers.length ? ruleLockBlock(rules) : layersBlock(layers);
  return {
    reason: lockReason(causes),
    fixLabel: 'Снять блокировку',
    fix() {
      if (unlockStructure(folders, own) && layers.length) setLayersLocked(layers, 'edit', false);
    },
  };
}

/** Asked before a step of undo is made; says why when the answer is no. @param {Ref[]} refs */
function mayChangeRefs(refs) {
  const block = refsBlock(refs);
  if (block) showBlock(null, block);
  return !block;
}
const mayChangeRecord = (list, record) => mayChangeRefs([{list, record}]);
/** For a new object, which has no record yet. @param {string} list @param {string} [type] of a place */
const mayAddTo = (list, type = '') => mayChangeLayers([layerOfRecord(list, {type})]);
