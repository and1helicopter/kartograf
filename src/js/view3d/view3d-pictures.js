/* ================= Pictures of the 3D ground: the natural look, or one of the pictures of the map ================= */
// `v3.look` tells the two kinds of material apart; `v3.picture` is the picture that the flat one shows.
const NATURAL_PICTURE = 'natural';
const scenePicture = () => (v3.look === 'natural' ? NATURAL_PICTURE : v3.picture);

/** @param {string} id NATURAL_PICTURE or a way of the 2D map. A way of looking: nothing in the map changes. */
function setScenePicture(id) {
  const isNatural = id === NATURAL_PICTURE;
  if (!isNatural && !isMode2d(id)) return;
  const isSameLook = isNatural === (v3.look === 'natural');
  v3.look = isNatural ? 'natural' : 'map';
  if (!isNatural) v3.picture = id;
  if (id === 'height') updHRange();
  syncLooks();
  syncRibbon();
  sessionLayersChanged();
  if (!T3) return;
  if (isSameLook && !isNatural) repaintGround3D();
  else scheduleView3D({keepView: true, selection: built?.window});
}

/** Whether the ground of the open 3D view is coloured with an analysis. */
const isPaintedOnGround = (id) => v3.look !== 'natural' && v3.picture === id;

const REPAINT_PAUSE = 80; // ms: a slider asks many times
let repaintTimer = 0;
/** Puts new colours on the ground that stands, once for all that has asked. */
function repaintGround3D() {
  repaintTimer ||= setTimeout(() => {
    repaintTimer = 0;
    repaintGroundNow();
  }, REPAINT_PAUSE);
}
function repaintGroundNow() {
  if (!T3 || !built || built.doc !== active || v3.look === 'natural') return;
  if (!isSceneShown()) return; // an opened 3D view is built anew
  if (CHUNKS.root) swapChunkMaterial3D(T3.THREE);
  else build3D(true);
}

/** «Покраска» names a picture that it cannot choose itself. */
function syncLookSelect() {
  const isOther = v3.look !== 'natural' && v3.picture !== 'map';
  const other = $('v3LookOther');
  setHidden(other, !isOther);
  if (isOther) setText(other, pictureById(v3.picture).name);
  $('v3Look').value = isOther ? 'other' : v3.look;
}
