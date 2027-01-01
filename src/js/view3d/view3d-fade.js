/* ================= 3D view: pale objects, and objects that show through the ground ================= */
// Only what stands on the ground by itself can do it: models of places, their pins and names. Settlements, roads and plots
// are a part of the picture on the ground or share one material, so the menu says why they cannot.
const canFade3D = (id) => STANDING_LAYERS.includes(id);
const HIDDEN_TINT = {color: '#ffcf4d', opacity: 0.45}; // of the part of a model behind the ground

const isLayerDimmed = (id, viewId) => layerSights[viewId].dimmed.has(id);
const isSeenThrough = (id) => layerSights.scene.seenThrough.has(id);

/** @returns {string} why a view cannot draw a layer pale; empty when it can */
function dimBlock(id, viewId) {
  if (viewId === 'scene' ? canFade3D(id) : layerById(id).canDim) return '';
  if (isOverlay(id)) return 'Прозрачность наложения — в «Анализ и наложения»';
  if (viewId === 'map') return 'Этот слой рисуется вместе с рельефом и не бывает бледным';
  return 'В 3D этот слой нарисован на земле и не бывает бледным';
}
/** @param {ViewId[]} shown the open views that have the layer */
function seeThroughBlock(id, shown) {
  if (!shown.includes('scene'))
    return canShowLayer(id, 'scene')
      ? 'Откройте 3D-вид: на 2D-карте рельеф ничего не закрывает'
      : 'Этого слоя нет в 3D-виде';
  if (canFade3D(id)) return '';
  return id === 'xray'
    ? 'Этот слой уже показывает туннели сквозь рельеф'
    : 'В 3D этот слой лежит на земле, и сквозь рельеф его не видно';
}

function setLayersDimmed(ids, viewId, isDim) {
  const {dimmed} = layerSights[viewId];
  for (const id of ids) if (!dimBlock(id, viewId)) dimmed[isDim ? 'add' : 'delete'](id);
  layersChanged();
  if (viewId === 'scene') refadeObjects3D();
}
function setLayersSeenThrough(ids, isSeen) {
  const {seenThrough} = layerSights.scene;
  for (const id of ids) if (canFade3D(id)) seenThrough[isSeen ? 'add' : 'delete'](id);
  layersChanged();
  refadeObjects3D();
}
function refadeObjects3D() {
  if (T3 && isSceneShown()) placePois3D();
}

/* ---------- the materials ---------- */

/** A material of its own: models of one kind may share theirs. */
function makePale(object) {
  object.traverse((part) => {
    if (!part.material) return;
    part.material = part.material.clone();
    part.material.transparent = true;
    part.material.opacity *= DIM_ALPHA;
  });
}

/**
 * Draws the part of a model behind the ground as a flat tint. The ground comes first, then the tint, where something is
 * nearer, and the model itself over it, so the tint stays only on what is covered.
 */
function addHiddenPart(root) {
  const {THREE} = T3;
  const meshes = [];
  root.traverse((part) => part.isMesh && meshes.push(part));
  for (const mesh of meshes) {
    const tint = new THREE.MeshBasicMaterial({
      ...{...HIDDEN_TINT, toneMapped: false},
      // not `transparent`: it has to be drawn before the model, among the solid things
      ...{blending: THREE.CustomBlending, depthFunc: THREE.GreaterDepth, depthWrite: false},
    });
    const covered = mesh.isInstancedMesh
      ? new THREE.InstancedMesh(mesh.geometry, tint, mesh.count)
      : new THREE.Mesh(mesh.geometry, tint);
    if (mesh.isInstancedMesh) covered.instanceMatrix = mesh.instanceMatrix;
    covered.renderOrder = 1;
    mesh.renderOrder = 2;
    mesh.add(covered);
  }
}

/** After the places have been put on the ground anew. */
function fadeObjects3D() {
  fadeAnchors3D([...T3.anchors, ...T3.nameAnchors]);
}
function fadeAnchors3D(anchors) {
  const {dimmed} = layerSights.scene;
  for (const {p, objects} of anchors) {
    const layer = layerOfRecord('pois', p);
    for (const object of objects) {
      const isSign = object.parent === T3.poiGroup; // a pin or a name
      const id = isSign ? 'namesOn' : layer;
      if (dimmed.has(id)) makePale(object);
      if (!isSeenThrough(id)) continue;
      if (!isSign) addHiddenPart(object);
      else Object.assign(object.material, {depthTest: false, transparent: true});
    }
  }
}

/* ---------- in the record of the session ---------- */

const takeSceneLook = () => ({
  dimmed: [...layerSights.scene.dimmed],
  seenThrough: [...layerSights.scene.seenThrough],
  picture: scenePicture(),
});
function readSceneLook(raw) {
  const {dimmed, seenThrough, picture} = asObject(raw);
  return {
    dimmed: readLayerIds(dimmed, canFade3D),
    seenThrough: readLayerIds(seenThrough, canFade3D),
    picture: isPictureKept(picture) ? picture : NATURAL_PICTURE,
  };
}
function putSceneLookBack({dimmed, seenThrough, picture}) {
  layerSights.scene.dimmed = new Set(dimmed);
  layerSights.scene.seenThrough = new Set(seenThrough);
  if (picture !== scenePicture()) setScenePicture(picture);
  refadeObjects3D();
}
