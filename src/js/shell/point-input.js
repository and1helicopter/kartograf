/* ================= Points that a press or a drag puts on the 2D map: lines, signs, corners of a region ================= */
/** A press with a line tool: one more point, or the end of an outline at its first one. */
function pressLine(place, spot) {
  if (isDraftOffered()) return;
  // most guidelines have their number of points: a double click only repeats the last one
  linePresses[1] = tool !== 'drafting' || isContourDrawn(tool);
  if (tool === 'drafting') {
    pressGuide(place, spot);
    return;
  }
  if (!draft) draft = {kind: tool, pts: []};
  const point = newLinePoint(place, spot);
  const isOnFirst =
    isOutline(tool) && draft.pts.length >= 3 && String(point) === String(draft.pts[0]);
  if (closesDraft(place) || isOnFirst) {
    finishDraft();
    return;
  }
  draft.pts.push(point);
  draft.dragging = true;
  needsDraw = true;
}

/** A line drawn with the button held gets a point every few pixels of the way of the pointer. */
function dragLine(place) {
  const last = draft.pts.at(-1);
  const [fromX, fromY] = pressedPlaces.get(last) || last;
  const way = Math.hypot(place[0] - fromX, place[1] - fromY) * cam.zoom;
  if (way <= 9 || isInSurroundings(...place)) return;
  const point = newLinePoint(place, snapOnMap(place));
  // a target that has the last point already gets no second one
  if (String(point) !== String(last)) draft.pts.push(point);
}

/** Puts a new sign of the chosen type on the map. */
function placePoi(x, y, digits) {
  if (!mayAddTo('pois', curPoiType())) return;
  pushUndo();
  const type = POI_TYPES.find(({id}) => id === curPoiType());
  const count = pois.filter((p) => p.type === type.id).length + 1;
  const place = {x: +x.toFixed(digits), y: +y.toFixed(digits)};
  pois.push({type: type.id, name: `${type.name} ${count}`, ...place, ...POI_DEFAULTS[type.id]});
  selectedPoi = pois.length - 1;
  renderToolBody();
  needsDraw = true;
  scheduleSave();
}

const POI_EDGE = 0.01; // cells: a sign stands inside the map
function dragPoi(place, at) {
  const poi = pois[poiDrag.k];
  if (!poiDrag.moved) {
    // a press that has hardly moved only selects: with snapping it would throw the sign to a target
    if (snapping.isOn && Math.hypot(at[0] - poiDrag.at[0], at[1] - poiDrag.at[1]) <= CLICK_SLOP)
      return;
    if (!mayChangeRecord('pois', poi)) {
      poiDrag = null;
      return;
    }
    pushUndo();
    poiDrag.moved = true;
  }
  poiDrag.spot = snapMoved(place, poi);
  const {spot} = poiDrag;
  const [x, y] = (spot ? [spot.x, spot.y] : place).map((v) => clamp(v, 0, N - POI_EDGE));
  const digits = spot ? SNAPPED_DIGITS : 2;
  poi.x = +x.toFixed(digits);
  poi.y = +y.toFixed(digits);
}

/** One corner of a new region: where the pointer is, and where it has snapped. */
function regionCorner(place) {
  const spot = snapOnMap(place);
  const inside = place.map((v) => clamp(v, 0, N));
  return {raw: inside, at: spot ? [spot.x, spot.y] : inside, spot};
}
function startRegion(place) {
  const {raw, at, spot} = regionCorner(place);
  regionDrag = {
    a: at,
    b: at,
    from: raw,
    to: raw,
    hit: hitRegion(...place),
    spot,
    isSnapped: !!spot,
  };
}
function dragRegion(place) {
  const {raw, at, spot} = regionCorner(place);
  Object.assign(regionDrag, {b: at, to: raw, spot});
  regionDrag.isSnapped ||= !!spot;
}

/** A stroke that has snapped stays at its target until the pointer really moves. @param {number[]} at in pixels */
function isStrokeHeld([x, y]) {
  const {heldAt} = stroke;
  if (heldAt && Math.hypot(x - heldAt[0], y - heldAt[1]) <= CLICK_SLOP) return true;
  stroke.heldAt = null;
  return false;
}
