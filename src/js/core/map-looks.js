/* ================= Named combinations: a picture, its overlays and the layers of a view, as they are kept ================= */
// The list `mapLooks` belongs to the document like the saved views: it goes into the project and the autosave, never into
// the map for a game, and it has no step of undo.
const MAX_MAP_LOOKS = 40;
const OPACITY_LIMITS = [0.1, 1];
const USUAL_OPACITY = 0.55;

/**
 * @typedef {object} MapLook
 * @property {string} id
 * @property {string} name
 * @property {string} picture of PICTURES
 * @property {{id: string, opacity: number}[]} overlays the lowest first
 * @property {Object<string, boolean>} layers by the id of the layer, without the overlays
 * @property {string[]} dimmed ids of layers
 * @property {string[]} seenThrough ids of layers
 */

const readOpacity = (value) =>
  Number.isFinite(value) ? clamp(value, ...OPACITY_LIMITS) : USUAL_OPACITY;
const isOverlay = (id) => !!layerById(id)?.analysis;
/** The known layers of a list, each once. */
const readLayerIds = (raw, isGood) =>
  Array.isArray(raw) ? [...new Set(raw)].filter((id) => layerById(id) && isGood(id)) : [];

function readLookOverlays(raw) {
  const byId = new Map();
  for (const entry of Array.isArray(raw) ? raw : []) {
    const {id, opacity} = asObject(entry);
    if (isOverlay(id) && !byId.has(id)) byId.set(id, {id, opacity: readOpacity(opacity)});
  }
  return [...byId.values()];
}

/** @returns {?MapLook} null for a record without an id or a name; of the rest only what is unknown is left out */
function readMapLook(raw) {
  const {id, name, picture, overlays, layers, dimmed, seenThrough} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name)) return null;
  const shown = Object.entries(asObject(layers)).filter(
    ([layer, isShown]) => layerById(layer) && !isOverlay(layer) && typeof isShown === 'boolean',
  );
  return {
    ...{id, name, picture: isPictureKept(picture) ? picture : 'map'},
    overlays: readLookOverlays(overlays),
    layers: Object.fromEntries(shown),
    dimmed: readLayerIds(dimmed, (layer) => layerById(layer).canDim || canFade3D(layer)),
    seenThrough: readLayerIds(seenThrough, canFade3D),
  };
}
