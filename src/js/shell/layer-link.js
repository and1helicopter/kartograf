/* ================= Layers of the two views together, and the commands that work on layers ================= */
const linkItemBlock = () => (layerLink.isOn ? '' : 'Сначала включите «Связать показ 2D и 3D»');

/** The linked layers that the two views show differently. */
const layersApart = (ids) =>
  ids.filter((id) => layerSights.map.own[id] !== layerSights.scene.own[id]);

/**
 * Joins layers of the two views. When they differ, the person says which view is right: nothing is mixed by itself.
 * @param {string[]} ids
 * @param {() => void} link
 */
async function joinLayers(ids, link) {
  const differing = layersApart(ids);
  let from = 'map';
  if (differing.length) {
    const names = differing.map((id) => layerById(id).name).join(', ');
    from = await askAbove('layerLinkModal', {
      focus: $('layerLinkMap'),
      show: () => ($('layerLinkText').textContent = `Сейчас виды различаются: ${names}.`),
    });
    if (!from) return;
  }
  changeLayers(() => {
    link();
    for (const id of differing) chooseLayer(id, otherView(from), layerSights[from].own[id]);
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
  if (isStructureShown('mapOpts') && $('structure').contains(document.activeElement))
    return pickedLayers.size
      ? [...pickedLayers]
      : [rowLayer(document.activeElement)].filter(Boolean);
  const chosen = selectedRefs().map(layerOfRef);
  return chosen.length ? [...new Set(chosen)] : [...pickedLayers];
}

/** Those of them that hold objects. */
const lockableInWork = () => (isHome() ? layersInWork().filter(canLockLayer) : []);

function isolateInWork() {
  const viewId = layerView();
  const ids = layersInWork();
  if (ids.length) isolateLayers(ids, viewId);
  else if (isIsolated(viewId)) endIsolation(viewId);
  else toast('Выберите слой в «Структуре» или объект на карте');
}
