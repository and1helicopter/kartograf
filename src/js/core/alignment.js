/* ================= Alignment: a new point on one line with a place that is there already ================= */
// A help of the moment, worked out anew for every picture: nothing of it is kept, so nothing can stay behind when a line
// is finished or another map opens. It is the last of the targets: a real place, a line or the grid comes first.

const ALIGN_REACH_PX = 200; // how far along its line an object is still beside the pointer
const OWN_VERTICES = 12; // the latest points of the line in hand; a line drawn by hand has hundreds of them

/**
 * @typedef {object} AlignAnchor a place that a point can stand over, under or beside
 * @property {number[]} at in cells
 * @property {string} name in the language of the interface
 */

/** A point of the line in hand will be written rounded: the new one has to meet it there. */
const vertexAsWritten = (point) =>
  tool === 'drafting' || snappedPoints.has(point)
    ? point.map(roundSnapped)
    : point.map((v) => +v.toFixed(2));

/** The first and the latest points of the line in hand. @returns {AlignAnchor[]} */
function draftAnchors() {
  if (!draft) return [];
  const isBase = draft.kind === 'drafting' && GUIDE_TYPES[guideTypeInHand()].needsBase;
  const own = draft.pts.slice(isBase ? 2 : 0).map((at, k) => ({at, k}));
  return [...own.slice(0, 1), ...own.slice(1).slice(-OWN_VERTICES)].map(({at, k}) => ({
    at: vertexAsWritten(at),
    name: `${tr('точка')} ${k + 1}`,
  }));
}

/** The nearest anchor for each axis: on a full map the one that is meant is the one close by. @param {number[]} place @param {number} radius in cells */
function alignSearch([x, y], radius) {
  const best = {x: null, y: null};
  const offer = ({at, name}) => {
    const away = {x: Math.abs(at[0] - x), y: Math.abs(at[1] - y)};
    // near in both directions is the place itself, and that is what «Точки» are for
    if (away.x <= radius && away.y <= radius) return;
    const far = Math.hypot(away.x, away.y);
    for (const axis of ['x', 'y'])
      if (away[axis] <= radius && far < (best[axis]?.far ?? Infinity))
        best[axis] = {axis, at, name, far, away: away[axis]};
  };
  return {best, offer};
}

/** Places of objects and guidelines beside the pointer. @param {(anchor: () => AlignAnchor) => void} offer */
function offerObjectAnchors([x, y], {lens, moved, offer}) {
  const reach = ALIGN_REACH_PX / cam.zoom;
  const isBeside = (at) => Math.hypot(at[0] - x, at[1] - y) <= reach && isWithinMap(...at);
  for (const list of POINT_LISTS)
    for (const record of shownRecords(list, lens.viewId)) {
      if (record === moved) continue;
      for (const at of pointsOfRecord(list, record))
        if (isBeside(at)) offer({at, name: recordName(list, record)});
    }
  for (const guide of guidesToSnapTo(lens.viewId))
    for (const at of guideAnchors(guide)) if (isBeside(at)) offer({at, name: guide.name});
}

/** Whether the point at the pointer is put down on purpose: a brush and a line drawn by hand have their own way. */
const canAlign = ({viewId}, moved) =>
  viewId === 'map' && (!!moved || (!BRUSH_TOOLS.includes(tool) && !draft?.dragging && !regionDrag));

/** The target «Выравнивание» of `SNAP_RANKS`. */
function offerAlignment({lens, search, place, moved}) {
  if (!canAlign(lens, moved)) return;
  const radius = lens.reach;
  const own = moved ? [] : draftAnchors();
  const isNear = ({at}) => Math.hypot(at[0] - place[0], at[1] - place[1]) <= radius;
  if (own.some(isNear)) return; // the same point twice would be no help
  const ownSearch = alignSearch(place, radius);
  own.forEach(ownSearch.offer);
  const others = alignSearch(place, radius);
  offerObjectAnchors(place, {lens, moved, offer: others.offer});
  const found = ['x', 'y']
    .map((axis) => ownSearch.best[axis] || others.best[axis])
    .filter(Boolean)
    .sort((a, b) => a.away - b.away);
  if (!found.length) return;
  const isBoth = Math.hypot(...found.map(({away}) => away)) <= radius;
  const axes = isBoth ? found : found.slice(0, 1);
  const onAxis = (axis, k) => axes.find((one) => one.axis === axis)?.at[k] ?? place[k];
  search.offer({
    ...{x: onAxis('x', 0), y: onAxis('y', 1), target: 'align', axes},
    name: [...new Set(axes.map(({name}) => name))].join(' · '),
  });
}
