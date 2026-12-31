/* ================= Pointer input ================= */
let panning = null, spaceDown = false, poiDrag = null;
const HOLD_MS = 60; // between two dabs of a held brush
let camMoved = false; // the user has panned or zoomed since the page opened
// Touch screens: two fingers pinch to zoom and drag to pan. What the first finger began (a dab, a point, an object)
// is taken back when the second one lands.
const touches = new Map(); let pinch = null, touchDraft = -1;
// The step that the fingers on the map have made themselves. A task or a key may add steps meanwhile: those stay.
let gestureStep = null, stepBeforePress = null;
/** Whether something is being done to the map with a press that has not ended. */
const isGestureOpen = () => !!(stroke || poiDrag || (gestureStep && touches.size));
// The two listeners stand around the working ones of the same event
const beforeGesture = (e) => {
  if (e.pointerType === 'touch' && active) stepBeforePress = newestStep();
};
const afterGesture = (e) => {
  if (e.pointerType === 'touch' && active && newestStep() !== stepBeforePress) gestureStep = newestStep();
};
function abortTouchAction(){
  panning = null; dropMarquee(); regionDrag = null; poiDrag = null; skStroke = null; skDrag = null;
  dropStroke();
  if (draft) { if (touchDraft < 0) draft = null; else { draft.pts.length = Math.min(draft.pts.length, touchDraft); draft.dragging = false; if (!draft.pts.length) draft = null; } }
  if (!inSketch() && isStillNewest(gestureStep)) cancelStep();
  gestureStep = null;
  needsDraw = true;
}
/**
 * What «Удалить» takes at a place: a sign first, then the kinds of the chosen group. What is hidden is not there for it,
 * so it does not cover what is seen. @returns {?Ref}
 */
function erasedAt(mx, my) {
  const courses = () => canyons.map(({course}) => ({pts: course}));
  const kinds =
    tab === 'nature'
      ? {
          pois: () => hitPoi(mx, my),
          cliffs: () => hitLine(cliffs, mx, my),
          rivers: () => hitLine(rivers, mx, my),
          canyons: () => hitLine(courses(), mx, my),
          zones: () => hitZone(mx, my),
          lakes: () => hitLake(mx, my),
          vegZones: () => hitVeg(mx, my),
        }
      : {
          pois: () => hitPoi(mx, my),
          roads: () => hitLine(roads, mx, my),
          towns: () => hitTown(mx, my),
          plots: () => hitPlot(mx, my),
        };
  for (const [list, find] of Object.entries(kinds)) {
    // the signs belong to several layers, and `hitPoi` asks for each of them
    if (list !== 'pois' && !isLayerShown(layerOfRecord(list), 'map')) continue;
    const index = find();
    if (index >= 0) return {list, record: objectLists()[list][index]};
  }
  return null;
}
const liftTouch = (e) => { touches.delete(e.pointerId); if (!touches.size) pinch = gestureStep = null; };
document.addEventListener('contextmenu', (e) => e.target.matches?.(PANE_SURFACES) && e.preventDefault());
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', beforeGesture);
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top; const [mx, my] = toMap(sx, sy);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, [sx, sy]);
    if (touches.size === 1) { gestureStep = null; touchDraft = draft ? draft.pts.length : -1; }
    else { if (!pinch) abortTouchAction(); const [a, b] = [...touches.values()]; pinch = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2}; return; }
    if (pinch) return;
  }
  startMenuPress(e);
  const action = pressAction(e, inSketch() ? 'sketch' : 'map');
  if (action === 'none') return; // the right button only opens the menu, when it goes up
  const isCameraOnly = isDrawingPaused() || isWalkMoving() || (isHome() && space !== 'map');
  const isPanOnly = action === 'pan' || tool === 'hand' || isCameraOnly;
  if (isPanOnly || tool === 'select') {
    // «Выбор» decides on release: a press that has not moved selects, a drag moves the map or draws a frame
    const pick = !isPanOnly ? [mx, my] : null;
    const frameFrom = pick && isFrameWanted(e) ? [e.clientX, e.clientY] : null;
    panning = {sx, sy, cx: cam.x, cy: cam.y, pick, frameFrom};
    if (!pick) cv.style.cursor = 'grabbing';
    return;
  }
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  if (inSketch()) {
    skDown(e, mx, my);
    return;
  }
  if (tool === 'flatten' && (e.altKey || pickArmed)) { pickHeight(mx, my); return; }
  if (!mayEdit('map')) return;
  if (tool === 'peak') {
    if (!mayChangeHeights()) return;
    if (mx >= 0 && my >= 0 && mx < N && my < N) {
      placePeak(mx, my);
      peakHoverPlan = null;
    }
    return;
  }
  if (BRUSH_TOOLS.includes(tool)) {
    if (tool !== 'biome' && !mayChangeHeights()) return;
    const step = pushUndo();
    const sign = isReversed(e) ? -1 : 1;
    stroke = {
      last: [mx, my],
      cur: [mx, my],
      sign,
      bb: [Infinity, Infinity, -Infinity, -Infinity],
      tool,
      step,
    };
    dab(mx, my, sign);
    // holding the button keeps working on the spot: a hill grows, a hollow deepens, a patch evens out
    holdStroke();
    return;
  }
  if (tool === 'lake' && hydro.basin) {
    fillBasin(mx, my);
    return;
  }
  if (LINE_TOOLS.includes(tool)) {
    if (isDraftOffered()) return;
    if (!draft) draft = {kind: tool, pts: []};
    if ((draft.kind === 'plot' || draft.kind === 'zone' || draft.kind === 'lake' || draft.kind === 'veg') && draft.pts.length >= 3) { const f = draft.pts[0]; if (Math.hypot(f[0] - mx, f[1] - my) * cam.zoom < 10) { finishDraft(); return; } }
    draft.pts.push([mx, my]); draft.dragging = true; needsDraw = true; return;
  }
  if (tool === 'runoff' || tool === 'falls') {
    if (tool === 'runoff') traceSpring(mx, my);
    else toggleFall(mx, my);
    return;
  }
  if (tool === 'town') {
    townClick(mx, my);
    return;
  }
  if (tool === 'region') {
    const k = hitRegion(mx, my);
    regionDrag = {a: [clamp(mx, 0, N), clamp(my, 0, N)], b: [clamp(mx, 0, N), clamp(my, 0, N)], hit: k}; return;
  }
  if (tool === 'poi') {
    const k = hitPoi(mx, my);
    if (k >= 0) { selectedPoi = k; poiDrag = {k, moved: false}; renderToolBody(); needsDraw = true; return; }
    if (mx < 0 || my < 0 || mx >= N || my >= N) return;
    if (tab === 'struct' && showProps) { const q = hitProposalPoi(mx, my); if (q) { addProposals(pr => pr === q); selectedPoi = pois.indexOf(q.item); renderToolBody(); return; } }
    if (!mayAddTo('pois', curPoiType())) return;
    pushUndo(); const type = POI_TYPES.find(t => t.id === curPoiType()); const count = pois.filter(p => p.type === type.id).length + 1;
    pois.push(Object.assign({type: type.id, name: `${type.name} ${count}`, x: +mx.toFixed(2), y: +my.toFixed(2)}, POI_DEFAULTS[type.id] || {}));
    selectedPoi = pois.length - 1; renderToolBody(); needsDraw = true; scheduleSave(); return;
  }
  if (tool === 'erase') {
    const ref = erasedAt(mx, my);
    if (ref) deleteRefs([ref]);
  }
});
cv.addEventListener('pointerdown', afterGesture);
cv.addEventListener('pointermove', beforeGesture);
cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top; const [mx, my] = toMap(sx, sy);
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, [sx, sy]);
    if (pinch && touches.size >= 2) {
      const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      if (pinch.d > 0 && d > 0) zoomAt(cx, cy, d / pinch.d);
      cam.x += cx - pinch.cx; cam.y += cy - pinch.cy; pinch = {d, cx, cy}; needsDraw = true; return;
    }
    if (pinch) return; // one finger is still down after a pinch: it does not draw
  }
  followMenuPress(e);
  followReverse(e);
  hover = [mx, my]; needsDraw = true; updateReadout(mx, my);
  if (panning) {
    if (panning.isSpent) return;
    if (panning.pick && Math.hypot(sx - panning.sx, sy - panning.sy) <= CLICK_SLOP) return;
    panning.pick = null;
    if (panning.frameFrom) {
      if (!marquee) startMarquee(panning.frameFrom);
      moveMarquee([e.clientX, e.clientY]);
      return;
    }
    cv.style.cursor = 'grabbing';
    cam.x = panning.cx + sx - panning.sx;
    cam.y = panning.cy + sy - panning.sy;
    camMoved = true;
    return;
  }
  const isOnlySelecting = space === 'map' && tool === 'select';
  if (isHome() && !isToolReady('map') && !isOnlySelecting) {
    cv.style.cursor = 'default'; // the title says what a press does
    return;
  }
  if (space === 'scene' || isDrawingPaused()) return;
  if (tool === 'select') cv.style.cursor = toolCursor(hover);
  if (inSketch()) { skMove(e, mx, my); return; }
  if (stroke) { stroke.cur = [mx, my]; strokeTo(mx, my); return; }
  if (regionDrag) { regionDrag.b = [clamp(mx, 0, N), clamp(my, 0, N)]; return; }
  if (draft && draft.dragging && (e.buttons & 1)) { const l = draft.pts[draft.pts.length - 1]; if (Math.hypot(mx - l[0], my - l[1]) * cam.zoom > 9) draft.pts.push([mx, my]); return; }
  if (poiDrag && (e.buttons & 1)) { if (!poiDrag.moved) { if (!mayChangeRecord('pois', pois[poiDrag.k])) { poiDrag = null; return; } pushUndo(); poiDrag.moved = true; } pois[poiDrag.k].x = +clamp(mx, 0, N - 0.01).toFixed(2); pois[poiDrag.k].y = +clamp(my, 0, N - 0.01).toFixed(2); }
});
cv.addEventListener('pointermove', afterGesture);
/** Holding the button keeps working on the spot, on the 2D map and on the 3D ground. */
function holdStroke() {
  if (tool === 'biome') return; // a painted biome does not grow
  const share = tool === 'erode' ? 0.5 : 0.35;
  stroke.timer = setInterval(() => {
    if (!stroke || stroke.tool !== tool) return;
    dab(...stroke.cur, stroke.sign, share);
    if (stroke.is3D) follow3DStroke();
  }, HOLD_MS);
}

/** Ends a stroke at once, without its touch-up. */
function dropStroke() {
  if (stroke?.timer) clearInterval(stroke.timer);
  stroke = null;
}

function endStroke() {
  const done = stroke;
  const {timer, bb, step} = done;
  stroke = null;
  if (timer) clearInterval(timer);
  // Ctrl+Z works while the button is held; then the newest step is an earlier edit, and a touch-up would take
  // that edit for the stroke
  const isLastEdit = isStillNewest(step);
  const hasTouchUp = ero.auto && !isManual() && AUTO_ERO_TOOLS.includes(tool);
  const isOnMap = bb[2] >= bb[0];
  if (isLastEdit && hasTouchUp && isOnMap) touchUpStroke(bb);
  if (isLastEdit && isOnMap) showLastEdit(done);
  scheduleSave();
}
/** @param {PointerEvent} [e] none when the press is ended from outside: then nothing is selected */
function endPointer(e) {
  if (skStroke || skDrag) skUp();
  if (panning) {
    const {pick, sx, sy, isSpent} = panning;
    panning = null;
    if (marquee && e) endMarquee(e);
    else dropMarquee();
    if (pick && e && !isSpent) selectAt(...pick, {mode: selectionMode(e), screenAt: [sx, sy]});
    cv.style.cursor = toolCursor(hover);
  }
  if (stroke) endStroke();
  if (draft) draft.dragging = false;
  if (poiDrag) {
    if (poiDrag.moved) scheduleSave();
    poiDrag = null;
  }
  if (regionDrag) {
    const d = regionDrag;
    regionDrag = null;
    needsDraw = true;
    const moved = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) * cam.zoom > 6;
    if (!moved) {
      if (d.hit >= 0) openDoc(docs.regions[d.hit]);
      return;
    }
    const q = squareRect(d.a, d.b);
    if (q.size * mppNow() < 100) {
      toast('Слишком маленький участок — нужно хотя бы 100 м');
      return;
    }
    openRegionDialog(q);
  }
}
cv.addEventListener('pointerup', (e) => {
  const isMenu = endMenuPress(e);
  endPointer(e);
  if (isMenu) openMenuAt('map', e);
});
cv.addEventListener('pointercancel', () => {
  menuPress = null;
  endPointer(); // a press the system took away is not a click
});
cv.addEventListener('pointerup', liftTouch);
cv.addEventListener('pointercancel', liftTouch);
cv.addEventListener('pointerleave', () => { hover = null; needsDraw = true; });
/** The second press of a double click has put a point next to the first one: it ends the line and is no point of it. */
function dropRepeatedPoint() {
  const [before, last] = draft.pts.slice(-2);
  if (last && Math.hypot(last[0] - before[0], last[1] - before[1]) * cam.zoom <= CLICK_SLOP * 2)
    draft.pts.pop();
}
cv.addEventListener('dblclick', (e) => {
  if (e.button || !draft || space !== 'map' || isDrawingPaused() || !isWholeDoubleClick()) return;
  if (!mayEdit()) return;
  dropRepeatedPoint();
  finishDraft();
});
cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(wheelZoom(e, WHEEL_2D))); }, {passive: false});
function zoomAt(sx, sy, f) {
  camMoved = true;
  const nz = clamp(cam.zoom * f, 0.1, maxMapZoom());
  const k = nz / cam.zoom;
  cam.x = sx - (sx - cam.x) * k;
  cam.y = sy - (sy - cam.y) * k;
  cam.zoom = nz;
  needsDraw = true;
  updateZoomHud();
}
function centerZoom(f){ const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); }
let lastReadout = [-1, -1]; // what the footer shows, to write it again when the way of counting changes
let readoutVersion = -1; // `editVer` of the ground it was read from
/** The ground has changed under a pointer that stands still: after a stroke, its touch-up or an undo. */
const isReadoutStale = () => readoutVersion !== editVer;
const refreshReadout = () => updateReadout(...lastReadout);
/** @param {{height: number, slope: number}} [shown] ground of the 3D view, finer than the map */
function updateReadout(mx, my, shown){
  lastReadout = [mx, my, shown];
  readoutVersion = editVer;
  const x = Math.floor(mx), y = Math.floor(my);
  if (x < 0 || y < 0 || x >= N || y >= N) { ['roXY','roH','roS','roB','roC','roR'].forEach(id => $(id).textContent = '—'); return; }
  const i = y * N + x; const mpp = mppNow();
  $('roXY').textContent = isLayerShown('gridOn', layerView()) ? gridReadout(x * mpp, y * mpp) : `${fmtLen(x * mpp)} · ${fmtLen(y * mpp)}`;
  const h = shown ? shown.height : elev[i];
  $('roH').textContent = `${h.toFixed(Math.abs(h) < 100 ? 1 : 0)} м`;
  const hl = elev[y * N + Math.max(0, x - 1)], hr = elev[y * N + Math.min(N - 1, x + 1)], hu = elev[Math.max(0, y - 1) * N + x], hd = elev[Math.min(N - 1, y + 1) * N + x];
  let s = Math.atan(Math.hypot((hr - hl) / (2 * mpp), (hd - hu) / (2 * mpp))) * 180 / Math.PI;
  if (shown) s = shown.slope;
  $('roS').textContent = `${s.toFixed(0)}°${s > 35 ? ' · скала' : ''}`;
  $('roB').textContent = elev[i] < 0 || (lakeLvl&&lakeLvl[i]>elev[i]) ? 'вода' : BIOMES[resolvedBiome(i)].name + (biome[i] ? '' : ' (авто)');
  const c = climateAt(i); $('roC').textContent = `${c[0].toFixed(1)}° · ${Math.round(c[2])} мм`;
  $('roR').textContent = riverInfoAt(mx, my, mpp);
}
// the river under the cursor (within its width plus a few screen pixels): kind, width, basin
function riverInfoAt(mx, my, mpp){
  let best = null, bd = Infinity;
  for (const rv of rivers) { const reach = rv.width / mpp / 2 + 4 / cam.zoom, p = rv.pts;
    for (let k = 0; k < p.length - 1; k++) { const [ax, ay] = p[k], [bx, by] = p[k + 1]; if (Math.min(ax, bx) - reach > mx || Math.max(ax, bx) + reach < mx || Math.min(ay, by) - reach > my || Math.max(ay, by) + reach < my) continue;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((mx - ax) * dx + (my - ay) * dy) / l2, 0, 1) : 0, d = Math.hypot(mx - ax - dx * t, my - ay - dy * t);
      if (d <= reach && d < bd) { bd = d; best = rv; } } }
  if (!best) return '—';
  return [best.name, RIVER_KINDS[best.kind] || 'река', fmtLen(best.width)].filter(Boolean).join(' · ') + (best.km2 ? ` · бассейн ${best.km2 >= 100 ? Math.round(best.km2 / 10) * 10 : best.km2} км²` : '');
}

