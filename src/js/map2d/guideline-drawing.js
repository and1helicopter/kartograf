/* ================= Guidelines on the 2D map: which are shown, how they are drawn and found ================= */
const GUIDE_INK = {line: '#5fe3f0', halo: 'rgba(8,24,32,.7)'};
const GUIDE_DASH = [10, 4, 2, 4]; // an endless line; what has an end is drawn whole
const GUIDE_REACH_PX = 6; // a click this near means the guideline
const GUIDE_FONT = '600 11px "JetBrains Mono", ui-monospace, monospace';

/** The guidelines that a view shows. @param {'map'|'scene'} viewId @returns {Guideline[]} */
function shownGuides(viewId) {
  if (hasFixedLayers || !isLayerShown('guidesOn', viewId)) return [];
  return guidesToSnapTo(viewId);
}
/** What a point can snap to: like the grid, guidelines work while their layer is hidden, but not one by one or in a group. */
const guidesToSnapTo = (viewId) =>
  active.guides.filter((guide) => !isGuideUnseen(guide, layerSights[viewId]));

const levelText = (h) => `${Math.round(h)} м`;

function drawGuides() {
  const shown = shownGuides('map');
  if (!shown.length) return;
  const chosen = guideInHand();
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  ctx.clip();
  for (const guide of shown) if (guide !== chosen) drawGuide(guide, false);
  if (shown.includes(chosen)) drawGuide(chosen, true);
  ctx.restore();
}

function traceGuide(path) {
  ctx.beginPath();
  path.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(x, y)));
}
/** @param {Guideline} guide @param {boolean} isChosen */
function drawGuide(guide, isChosen) {
  const {type, pts, name, h} = guide;
  const colour = isChosen ? MAPCOL.sel : GUIDE_INK.line;
  const path = guidePath(guide);
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  if (path.length) {
    traceGuide(path);
    ctx.strokeStyle = GUIDE_INK.halo;
    ctx.lineWidth = isChosen ? 6 : 3.5;
    ctx.stroke();
    if (LINE_GUIDES.includes(type)) ctx.setLineDash(GUIDE_DASH);
    ctx.strokeStyle = colour;
    ctx.lineWidth = isChosen ? 2.5 : 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const place of guideAnchors(guide)) drawGuideCross(place, colour);
  const at = toScreen(...pts[0]);
  if (type === 'level') writeGuideText(`${name} · ${tr(levelText(h))}`, at, colour);
  else if (isChosen || type === 'point') writeGuideText(name, at, colour);
}

/** A point is a small cross: a round mark would look like a sign of the map. */
function drawGuideCross(place, colour) {
  const [x, y] = toScreen(...place);
  for (const [style, width] of [
    [GUIDE_INK.halo, 4],
    [colour, 1.5],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x, y + 6);
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function writeGuideText(text, [x, y], colour) {
  ctx.font = GUIDE_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = GUIDE_INK.halo;
  ctx.strokeText(text, x + 9, y - 9);
  ctx.fillStyle = colour;
  ctx.fillText(text, x + 9, y - 9);
}

/** What the tool in hand is building: the finished shape as soon as the points are enough for it. */
function drawGuideDraft(pts) {
  const type = guideTypeInHand();
  const shape = guideShape(type, pts);
  ctx.save();
  if (shape) drawGuide({name: '', h: 0, ...shape}, true);
  const isHelpShown = !shape || type === 'contour' || GUIDE_TYPES[type].needsBase;
  if (isHelpShown && pts.length > 1) {
    traceGuide(GUIDE_TYPES[type].needsBase ? pts.slice(0, 2) : pts);
    ctx.strokeStyle = MAPCOL.sel;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  drawVertices(GUIDE_TYPES[type].needsBase ? pts.slice(2) : pts);
  ctx.restore();
}

/** The guideline at a place, the one drawn last first. @param {number[]} place in cells @returns {?Guideline} */
function guideAt(place, viewId = layerView()) {
  const reach = GUIDE_REACH_PX / cam.zoom;
  const isNear = (guide) => {
    const isOnAnchor = guideAnchors(guide).some(
      ([x, y]) => Math.hypot(x - place[0], y - place[1]) <= reach,
    );
    return isOnAnchor || !!nearestOnPath(guidePath(guide), false, place, reach);
  };
  return shownGuides(viewId).filter(isNear).at(-1) || null;
}
