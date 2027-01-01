/* ================= Layers of the two views together, and the commands that work on layers ================= */
const linkItemBlock = () => (layerLink.isOn ? '' : 'Сначала включите «Связать показ 2D и 3D»');

/** The linked layers that the two views show differently. */
const layersApart = (ids) =>
  ids.filter((id) => layerSights.map.own[id] !== layerSights.scene.own[id]);

/** Whether different objects or folders are hidden in the two views. */
function areHiddenApart() {
  const {map, scene} = layerSights;
  return ['hiddenRecords', 'hiddenFolders'].some(
    (key) => map[key].size !== scene[key].size || [...map[key]].some((one) => !scene[key].has(one)),
  );
}

/**
 * Joins layers of the two views. When they differ, the person says which view is right: nothing is mixed by itself.
 * @param {string[]} ids
 * @param {() => void} link
 * @param {boolean} [withObjects] whether the objects and folders that are hidden by themselves become the same too
 */
async function joinLayers(ids, link, withObjects = false) {
  const differing = layersApart(ids);
  const areObjectsApart = withObjects && areHiddenApart();
  let from = 'map';
  if (differing.length || areObjectsApart) {
    const names = [
      ...differing.map((id) => layerById(id).name),
      ...(areObjectsApart ? ['скрытые объекты'] : []),
    ].join(', ');
    from = await askAbove('layerLinkModal', {
      focus: $('layerLinkMap'),
      show: () => ($('layerLinkText').textContent = `Сейчас виды различаются: ${names}.`),
    });
    if (!from) return;
  }
  changeLayers(() => {
    link();
    for (const id of differing) chooseLayer(id, otherView(from), layerSights[from].own[id]);
    if (!areObjectsApart) return;
    const other = layerSights[otherView(from)];
    other.hiddenRecords = new Set(layerSights[from].hiddenRecords);
    other.hiddenFolders = new Set(layerSights[from].hiddenFolders);
  });
}
for (const [button, answer] of [
  ['layerLinkMap', 'map'],
  ['layerLinkScene', 'scene'],
  ['layerLinkCancel', null],
])
  $(button).onclick = () => answerQuestion('layerLinkModal', answer);

const pairedLayers = () => LAYERS.filter(({views}) => views.length > 1).map(({id}) => id);
function toggleLayerLink() {
  if (layerLink.isOn) changeLayers(() => (layerLink.isOn = false));
  else
    joinLayers(
      pairedLayers().filter((id) => !layerLink.apart.has(id)),
      () => (layerLink.isOn = true),
      true,
    );
}
function setLayerApart(ids, isApart) {
  const paired = ids.filter((id) => layerById(id).views.length > 1);
  if (isApart) changeLayers(() => paired.forEach((id) => layerLink.apart.add(id)));
  else joinLayers(paired, () => paired.forEach((id) => layerLink.apart.delete(id)));
}

$('layerLink').onclick = toggleLayerLink;

/* ---------- commands ---------- */

/** The rows that are picked, or the layers of what is selected on the map. */
function layersInWork() {
  if (areLayersInWork())
    return pickedLayers.size
      ? [...pickedLayers]
      : [rowLayer(document.activeElement)].filter(Boolean);
  const chosen = selectedRefs().map(layerOfRef);
  return chosen.length ? [...new Set(chosen)] : [...pickedLayers];
}

const areLayersInWork = () =>
  isStructureShown('mapOpts') && $('structure').contains(document.activeElement);
/** What «Блокировка» works on: the selected objects, or the layers that are picked in the list. */
function lockableInWork() {
  if (!isHome()) return {refs: [], layers: []};
  const refs = areLayersInWork() ? [] : selectedRefs();
  return {refs, layers: refs.length ? [] : layersInWork().filter(canLockLayer)};
}
function isWorkLocked() {
  const {refs, layers} = lockableInWork();
  if (refs.length) return refs.every(({record}) => hasRecordFlag(record, 'isLocked'));
  return layers.length > 0 && layers.every(isLayerLocked);
}
/** A lock that comes from folders is taken off there. @returns {?Block} */
function lockedByFolder(refs) {
  const isInherited = isWorkLocked() && refs.every(({record}) => !record.isLocked);
  return isInherited ? refsBlock(refs) : null;
}

function isolateInWork() {
  const viewId = layerView();
  const ids = layersInWork();
  if (ids.length) isolateLayers(ids, viewId);
  else if (isIsolated(viewId)) endIsolation(viewId);
  else toast('Выберите слой в «Структуре» или объект на карте');
}
