/* ================= Overlays: analyses laid over the picture of a view, more than one at once ================= */
// An overlay is a layer of the registry with an `analysis`: its eye, the link of the views and the work in hand decide
// whether it is shown, as with any other layer. Its opacity and its place among the others belong to one view.

/** The overlays that a view can have, the lowest first. */
function overlaysOf(viewId) {
  const {overlayOrder} = layerSights[viewId];
  const place = ({id}) => (overlayOrder.includes(id) ? overlayOrder.indexOf(id) : LAYERS.length);
  return layersOf(viewId)
    .filter(({analysis}) => analysis)
    .sort((a, b) => place(a) - place(b));
}
/** The natural look of the 3D ground is a material of its own: nothing can be laid over it. */
const canDrawOverlays = (viewId) => viewId === 'map' || v3.look !== 'natural';
const shownOverlays = (viewId) =>
  canDrawOverlays(viewId) ? overlaysOf(viewId).filter(({id}) => isLayerShown(id, viewId)) : [];
const overlayOpacity = (id, viewId) => layerSights[viewId].overlayOpacity[id] ?? USUAL_OPACITY;

/** @param {{x: number, y: number, size: number}} place of the whole map on the canvas */
function putOverlays(context, viewId, place) {
  for (const {id, analysis} of shownOverlays(viewId)) {
    context.save();
    context.globalAlpha = overlayOpacity(id, viewId);
    putAnalysis(context, analysis, place);
    context.restore();
  }
}
const drawOverlays = () => putOverlays(ctx, 'map', {x: cam.x, y: cam.y, size: N * cam.zoom});

/** The same overlays are drawn in another way: the layers themselves have not changed. */
function overlaysChanged(viewId) {
  if (viewId === 'scene') repaintGround3D();
  needsDraw = true;
  syncLooks();
  sessionLayersChanged();
}
function setOverlayOpacity(id, viewId, opacity) {
  layerSights[viewId].overlayOpacity[id] = readOpacity(opacity);
  overlaysChanged(viewId);
}
/** Changes places with the next one that is chosen. @param {-1|1} step 1: up, over the next one */
function moveOverlay(id, viewId, step) {
  const all = overlaysOf(viewId).map((layer) => layer.id);
  const chosen = all.filter((one) => isLayerChosen(one, viewId));
  const other = chosen[chosen.indexOf(id) + step];
  if (!other) return;
  const order = all.map((one) => ({[id]: other, [other]: id})[one] || one);
  layerSights[viewId].overlayOrder = order;
  overlaysChanged(viewId);
}

/* ---------- in the record of the session ---------- */

const takeOverlayLook = (viewId) => ({
  overlayOpacity: {...layerSights[viewId].overlayOpacity},
  overlayOrder: [...layerSights[viewId].overlayOrder],
});
function readOverlayLook(raw) {
  const {overlayOpacity: opacity, overlayOrder} = asObject(raw);
  const known = Object.entries(asObject(opacity)).filter(([id]) => isOverlay(id));
  return {
    overlayOpacity: Object.fromEntries(known.map(([id, value]) => [id, readOpacity(value)])),
    overlayOrder: readLayerIds(overlayOrder, isOverlay),
  };
}
