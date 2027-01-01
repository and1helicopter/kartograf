/* ================= Snapping under the pointer: which tools it helps, the key that holds it back, the named marker ================= */
/** The lines and outlines whose points snap. The others follow the relief, and a river ends where it joins another one. */
const SNAPPING_LINES = ['river', 'road', 'plot', 'zone', 'drafting'];
const SNAPPING_PLACES = ['region', 'poi', 'town'];
const SNAP_HOLD_CODE = 'Backquote'; // the key left of «1», whatever the layout types with it
const CLOSE_PX = 10; // a press so near to the first point closes an outline

/* ---------- the key that holds snapping back ---------- */

let isSnapHeldBack = false;
function holdSnapping(isHeld) {
  if (isSnapHeldBack === isHeld) return;
  isSnapHeldBack = isHeld;
  needsDraw = true;
  followSceneSnap();
}
for (const type of ['keydown', 'keyup'])
  window.addEventListener(
    type,
    (e) => {
      if (e.code !== SNAP_HOLD_CODE) return;
      const isFree = !isTextField(e.target) && !isDialogOpen() && !commandForKey(e);
      holdSnapping(type === 'keydown' && isFree);
    },
    true,
  );

/* ---------- where a press would land ---------- */

const flatLens = ([x, y]) => ({
  viewId: 'map',
  reach: snapping.radius / cam.zoom,
  mpp: mppNow() / cam.zoom,
  away: (toX, toY) => Math.hypot(toX - x, toY - y) * cam.zoom,
});

const SCENE_TILT = 0.15; // a low camera squeezes the ground: the same pixels are further apart on it
/** @param {number[]} screenAt the pointer in pixels of the window */
function sceneLens(place, screenAt) {
  const away = worldPoint3D(...place).distanceTo(T3.camera.position);
  const pixel = (pixelAt3D(away) * N) / 1000;
  return {
    viewId: 'scene',
    reach: (snapping.radius * pixel) / SCENE_TILT,
    mpp: gridScale3D(),
    away(x, y) {
      const at = screenPoint3D(x, y);
      return at ? Math.hypot(at[0] - screenAt[0], at[1] - screenAt[1]) : Infinity;
    },
  };
}

const isOutline = (kind) => OUTLINE_TOOLS.includes(kind) || isContourDrawn(kind);
/** Whether a place on the map closes the outline in hand. */
function closesDraft([x, y]) {
  if (!draft || !isOutline(draft.kind) || draft.pts.length < 3) return false;
  const [firstX, firstY] = draft.pts[0];
  return Math.hypot(firstX - x, firstY - y) * cam.zoom < CLOSE_PX;
}

/** Whether a press there takes what stands on the map and puts nothing down. */
function takesExisting([x, y]) {
  if (tool === 'poi' && isModelPlaced()) return false;
  if (tool === 'poi') return hitPoi(x, y) >= 0 || !!hitProposalAt(x, y);
  const marker = pois[hitPoi(x, y)];
  // a settlement in a plot takes the outline of the plot
  return !!townAt(x, y) || (!!marker && townMarker(marker)) || hitPlot(x, y) >= 0;
}
const hitProposalAt = (x, y) => tab === 'struct' && showProps && hitProposalPoi(x, y);

/** The tools whose points snap, whatever is under the pointer. */
const canSnap = (id) => [...BRUSH_TOOLS, ...SNAPPING_LINES, ...SNAPPING_PLACES].includes(id);

/** Whether the tool in hand puts down a point of its own at a place of the 2D map. */
function putsPoint(place) {
  if (BRUSH_TOOLS.includes(tool)) return !(tool === 'flatten' && pickArmed);
  if (SNAPPING_LINES.includes(tool)) {
    if (offeredDraft() || closesDraft(place) || isBaseWanted()) return false;
    return tool !== 'river' || !joinAt(tool, ...place);
  }
  if (!SNAPPING_PLACES.includes(tool)) return false;
  return tool === 'region' || !takesExisting(place);
}

const isSnapping = () => snapping.isOn && !isSnapHeldBack;

/** @param {number[]} place under the pointer on the 2D map @returns {?SnapSpot} */
function snapOnMap(place) {
  if (!isSnapping() || space !== 'map' || !isWithinMap(...place) || !putsPoint(place)) return null;
  return findSnap(flatLens(place), place);
}
/** A sign that is being moved. @returns {?SnapSpot} */
const snapMoved = (place, record) =>
  isSnapping() && isWithinMap(...place) ? findSnap(flatLens(place), place, record) : null;

/** The start of a stroke on the 3D ground. @returns {?SnapSpot} */
function snapOnScene(place, screenAt) {
  const isBrush = space === 'scene' && v3.edit && BRUSH_TOOLS.includes(tool);
  if (!isSnapping() || !isBrush || isWalkMoving() || isDrawingPaused()) return null;
  if (tool === 'flatten' && pickArmed) return null;
  return findSnap(sceneLens(place, screenAt), place);
}

/* ---------- the marker ---------- */

const SPOT_NAMES = {
  guides: 'Построение',
  grid: 'Узел сетки',
  points: 'Точка',
  lines: 'Линия',
  borders: 'Граница',
};
const ALIGN_NAMES = {x: 'По вертикали', y: 'По горизонтали', xy: 'По обеим осям'};
/** The word for the target; an alignment says which one it is. */
const spotKind = ({target, axes}) =>
  target === 'align' ? ALIGN_NAMES[axes.length > 1 ? 'xy' : axes[0].axis] : SPOT_NAMES[target];
const LABEL_AWAY = 12; // px from the ring to its label, as in the styles

function buildSnapMark() {
  const mark = document.createElement('div');
  mark.className = 'snapmark';
  mark.setAttribute('aria-hidden', 'true');
  const label = document.createElement('div');
  const name = document.createElement('span');
  name.dataset.noi18n = ''; // a name given by a person, or a word that is translated already
  label.append(document.createElement('b'), name);
  const lines = document.createElement('div');
  lines.className = 'alignlines';
  mark.append(label, lines);
  return mark;
}

/** From the marker to the place that it is aligned with. They are a part of the marker and go together with it. */
function alignLine({axis, at}, spot) {
  const line = document.createElement('i');
  line.dataset.axis = axis;
  const k = axis === 'x' ? 1 : 0; // a common x makes an upright line
  const way = (at[k] - (k ? spot.y : spot.x)) * cam.zoom;
  line.classList.toggle('back', way < 0);
  line.style[k ? 'height' : 'width'] = `${Math.abs(way)}px`;
  line.style[k ? 'top' : 'left'] = `${Math.min(way, 0)}px`;
  return line;
}
/** One for each view: the pane of a view may stand in a window of its own. */
const snapMarks = {map: buildSnapMark(), scene: buildSnapMark()};

const spotName = ({list, record, name = ''}) => (record ? recordName(list, record) : name);

/**
 * Whether the label belongs on the left of the ring: there is no room on the right, or a panel lies over it there.
 * @param {number[]} at of the ring in the pane
 */
function isLabelLeft(pane, label, [x, y]) {
  const reach = LABEL_AWAY + label.offsetWidth;
  const {left, top} = pane.getBoundingClientRect();
  const isSeen = (way) => {
    const end = x + way * reach;
    if (end < 0 || end > pane.clientWidth) return false;
    return pane.contains(pane.ownerDocument.elementFromPoint(left + end, top + y + LABEL_AWAY));
  };
  return !isSeen(1) && isSeen(-1);
}

/**
 * Shows the place that the pointer would take, with the name of the target.
 * @param {'map'|'scene'} viewId
 * @param {?SnapSpot} spot none hides the marker
 * @param {?number[]} [at] the place in pixels of the pane
 */
function showSnapMark(viewId, spot, at = null) {
  const mark = snapMarks[viewId];
  if (!spot || !at) {
    mark.remove();
    return;
  }
  const pane = viewPane(viewId);
  const [label, lines] = mark.children;
  const [kind, name] = label.children;
  setText(kind, spotKind(spot));
  setText(name, spotName(spot));
  mark.dataset.target = spot.target;
  lines.replaceChildren(...(spot.axes || []).map((one) => alignLine(one, spot)));
  mark.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
  if (mark.parentElement !== pane) pane.append(mark);
  mark.classList.toggle('toleft', isLabelLeft(pane, label, at));
}

/** The place where the tool works now: under the pointer, or the one it snaps to. Called once for each picture. */
function snappedHover() {
  const at = toolHover();
  const isInWork = stroke || (regionDrag && !regionDrag.spot);
  let spot = null;
  if (poiDrag) spot = poiDrag.spot;
  else if (at && isBaseWanted() && !offeredDraft()) spot = baseLineAt(at);
  else if (at && !isInWork) spot = snapOnMap(at);
  showSnapMark('map', spot, spot && toScreen(spot.x, spot.y));
  return spot && !poiDrag ? [spot.x, spot.y] : at;
}

/* ---------- the marker over the 3D ground ---------- */

/** @type {?{spot: SnapSpot, place: number[], screenAt: number[]}} */
let sceneSnap = null;

/** @param {?number[]} place under the pointer, none when it is off the ground @param {number[]} [screenAt] */
function pointSceneSnap(place, screenAt) {
  const spot = place && snapOnScene(place, screenAt);
  sceneSnap = place && {spot, place, screenAt};
  layoutSceneSnap();
}
/** After a change of the setting or of the key, with the pointer standing still. */
function followSceneSnap() {
  if (sceneSnap) pointSceneSnap(sceneSnap.place, sceneSnap.screenAt);
}
/** Called before each picture of the view: the camera may have moved. */
function layoutSceneSnap() {
  const spot = sceneSnap?.spot;
  const at = spot && screenPoint3D(spot.x, spot.y);
  const {left, top} = viewPane('scene').getBoundingClientRect();
  showSnapMark('scene', spot, at && [at[0] - left, at[1] - top]);
}
