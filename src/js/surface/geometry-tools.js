/* ================= Geometry tools: rivers, roads, cliffs, plots ================= */
let draft = null;
/* Smooth lines: a centripetal Catmull-Rom spline through the clicked (or dragged) points, sampled about every
   `step` map pixels — no kinks at the corners, the line still passes through every point the user set. */
function smoothPath(pts, step = 0.8){
  if (pts.length < 3) return pts.map(p => p.slice());
  const P = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]]], out = [pts[0].slice()];
  const tj = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
  for (let k = 1; k < P.length - 2; k++) {
    const p0 = P[k - 1], p1 = P[k], p2 = P[k + 1], p3 = P[k + 2], t1 = tj(p0, p1), t2 = t1 + tj(p1, p2), t3 = t2 + tj(p2, p3);
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let q = 1; q <= n; q++) { const t = t1 + (t2 - t1) * q / n, pt = [];
      for (let d = 0; d < 2; d++) { const A1 = (t1 - t) / t1 * p0[d] + t / t1 * p1[d], A2 = (t2 - t) / (t2 - t1) * p1[d] + (t - t1) / (t2 - t1) * p2[d], A3 = (t3 - t) / (t3 - t2) * p2[d] + (t - t2) / (t3 - t2) * p3[d];
        const B1 = (t2 - t) / t2 * A1 + t / t2 * A2, B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3; pt.push((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2); }
      out.push(pt); } }
  return out;
}
// nearest point on any line of a list within tol map pixels: {x, y, k (line), seg, w (its width), tx, ty (its direction)}
function snapLine(list, x, y, tol, skip = -1){
  let best = null, bd = tol;
  list.forEach((l, k) => { if (k === skip || !l.pts) return; const p = l.pts;
    for (let j = 0; j < p.length - 1; j++) { const [ax, ay] = p[j], [bx, by] = p[j + 1]; if (Math.min(ax, bx) - bd > x || Math.max(ax, bx) + bd < x || Math.min(ay, by) - bd > y || Math.max(ay, by) + bd < y) continue;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0, qx = ax + dx * t, qy = ay + dy * t, d = Math.hypot(x - qx, y - qy);
      if (d <= bd) { bd = d; const ln = Math.sqrt(l2) || 1; best = {x: qx, y: qy, k, seg: j, w: l.width || l.floor || 0, tx: dx / ln, ty: dy / ln}; } } });
  return best;
}
const snapTol = () => 12 / cam.zoom;
// where a new river or canyon would join an existing one, for the draft preview and the finished line
function joinAt(kind, x, y){ if (kind === 'river') return snapLine(rivers, x, y, snapTol()); if (kind === 'canyon') return snapLine(canyons.map(c => ({pts: c.course, floor: c.floor})), x, y, snapTol()) || snapLine(rivers, x, y, snapTol()); return null; }
/** The points of a finished line, rounded. One too near to the point before it goes, unless it stands at a target. */
function cleanPts(pts, tolerance = 0.75) {
  const out = [];
  for (const p of pts) {
    const l = out[out.length - 1];
    const isSnapped = snappedPoints.has(p);
    const place = p.map((v) => +v.toFixed(isSnapped ? SNAPPED_DIGITS : 2));
    const isApart = isSnapped
      ? !l || place[0] !== l[0] || place[1] !== l[1]
      : !l || Math.hypot(p[0] - l[0], p[1] - l[1]) > tolerance;
    if (isApart) out.push(place);
  }
  return out;
}
/** Whether finishing a line with the values in hand changes the heights. */
function cutsGround(kind) {
  if (kind === 'river') return brush.carve || brush.deltaArms > 0;
  if (kind === 'road') return brush.roadBed && mppNow() <= 12;
  if (kind === 'lake') return !brush.lakeFlood;
  return kind === 'plot' ? brush.flatten : ['cliff', 'canyon'].includes(kind);
}
/** The layers that a finished line adds something to. */
function layersOfLine(kind) {
  const layers = TOOL_LAYERS[kind] || [];
  return kind === 'canyon' && brush.canyonRiver ? [...layers, 'waterOn'] : layers;
}
function finishDraft(){
  if (!draft || !mayEdit('map')) return;
  if (cutsGround(draft.kind) && !mayChangeHeights()) return; // the line stays in hand
  if (!mayChangeLayers(layersOfLine(draft.kind))) return;
  if (draft.kind === 'drafting') {
    finishGuide();
    return;
  }
  if (draft.kind === 'crest') {
    finishCrest();
    return;
  }
  const pts = cleanPts(draft.pts, draft.kind === 'plot' ? Math.min(0.75, 2 / cam.zoom) : 0.75);
  const kind = draft.kind;
  if (kind === 'zone' && pts.length >= 3 && selfCrossingOf({pts})) {
    // the line stays in hand
    showBlock(null, {
      reason: 'Контур пересекает сам себя. Продолжите линию без пересечения или уберите точку',
      fixLabel: 'Убрать последнюю точку',
      fix() {
        draft?.pts.pop();
        if (!draft?.pts.length) draft = null;
        needsDraw = true;
        syncLineActions();
      },
    });
    return;
  }
  draft = null;
  if (kind === 'zone' && pts.length >= 3) {
    pushUndo(); const t = ZONE_TYPES[brush.zoneType]; const z = {type: t.id, name: `${t.name}${zones.some(q => q.type === t.id) ? ' ' + (zones.filter(q => q.type === t.id).length + 1) : ''}`, pts};
    if (brush.zonePaint) paintZoneBiome(z); zones.push(z); scheduleSave();
  } else if (kind === 'veg' && pts.length >= 3) {
    pushUndo(); vegZones.push({name: `Растительность ${vegZones.length + 1}`, pts, perHa: brush.vegPerHa, share: brush.vegShare.slice(), grass: brush.vegGrass, bush: brush.vegBush}); scheduleSave();
  } else if (kind === 'lake' && pts.length >= 3) {
    if (!lakeMask(pts).inside.some(v => v)) toast('Контур озера получился слишком узким. Обведите участок щелчками по его краю.');
    else if (lakeFloor(pts) < seaLevel()) toast('Участок захватывает море: его самая низкая точка ниже уровня моря. Обведите озеро на суше.');
    else {
      pushUndo(); const {lake: l, M} = makeLake(pts, {depth: brush.lakeDepth, bank: brush.lakeBank, flood: brush.lakeFlood});
      markDirty(M.x0, M.y0, M.x1 + 1, M.y1 + 1); scheduleSave();
      const pct = Math.round(lakeCover(l) * 100);
      toast(!brush.lakeFlood ? `Озеро на высоте ${Math.round(l.level)} м` : pct < 2 ? `Озеро на высоте ${Math.round(l.level)} м, но воды почти не видно: участок лежит на склоне. Поднимите уровень в списке озёр.` : `Озеро на высоте ${Math.round(l.level)} м: вода заняла ${pct}% участка`);
    }
  } else if (kind === 'plot' && pts.length >= 3) {
    pushUndo(); const t = PLOT_TYPES[brush.plotType];
    const pl = {type: t.id, name: `${t.name} ${plots.filter(p => p.type === t.id).length + 1}`, pts, flatten: brush.flatten, margin: brush.plotMargin, wall: brush.plotWall, level: null};
    applyPlot(pl); plots.push(pl); scheduleSave();
  } else if (kind === 'cliff' && pts.length >= 2) {
    pushUndo(); const cl = {pts: thinPts(smoothPath(pts), 1), height: brush.cliffH, slope: brush.cliffSlope, reach: brush.cliffReach, jag: brush.cliffJag, side: brush.cliffSide, mode: brush.cliffMode, ledges: brush.cliffLedges, ...(isSoftForm('cliff') && {form: brush.slopeForm})};
    const bb = applyCliff(cl); cliffs.push(cl);
    if (bb && ero.auto && !isManual())
      keepInLastEdit(bb, () => naturalize(...bb, ero.autoStr * 0.6));
    scheduleSave();
  } else if (kind === 'canyon' && pts.length >= 2) {
    pushUndo(); const cn = drawnCanyon(pts);
    const bb = applyCanyon(cn);
    if (bb && ero.auto && !isManual())
      keepInLastEdit(bb, () => naturalize(...bb, ero.autoStr * 0.7));
    if (cn.course) canyons.push({course: thinPts(cn.course, 1.5), floor: cn.floor, top: cn.top, depth: cn.depth, ...(cn.form && {form: cn.form})});
    if (brush.canyonRiver && cn.course) { const w = Math.max(2, Math.round(brush.canyonFloor * 0.3)); rivers.push({pts: thinPts(chaikin(cn.course, 1), 1.2), width: w, kind: w < 12 ? 'stream' : 'mountain'}); }
    scheduleSave();
  } else if ((kind === 'river' || kind === 'road') && pts.length >= 2) {
    pushUndo();
    if (kind === 'river') { const rv = drawnRiver(pts); rivers.push(rv); if (brush.carve) carveRiver(rv); if (brush.deltaArms > 0) makeDelta(rv, brush.deltaArms, brush.deltaLen, true); lastRiver = rv; }
    else { const rd = drawnRoad(pts); roads.push(rd); if (brush.roadBed && mppNow() <= 12) carveRoadBed(rd); tellRoad(rd); }
    scheduleSave();
  }
  renderToolBody(); needsDraw = true;
}
let lastRiver = null;
/* A drawn river: smoothed through the clicked points; an end that starts or stops at an existing river snaps onto it,
   and the heights decide what it is — a tributary flowing into it, or an arm (branch, distributary) flowing out of it.
   Water always runs from the higher end; on flat ground it meanders («Извилистость»). */
function drawnRiver(ctrl){
  const mpp = mppNow(), at = (p) => elev[clamp(Math.round(p[1]), 0, N - 1) * N + clamp(Math.round(p[0]), 0, N - 1)];
  const c = ctrl.map(p => p.slice()), j0 = joinAt('river', c[0][0], c[0][1]), j1 = joinAt('river', c[c.length - 1][0], c[c.length - 1][1]);
  if (j0) c[0] = [j0.x, j0.y]; if (j1) c[c.length - 1] = [j1.x, j1.y];
  const isRouted = brush.riverWay === 'mouth';
  let pts = isRouted ? wayThrough(c) : smoothPath(c), role = 'river', main = null, own = c; const hA = at(pts[0]), hB = at(pts[pts.length - 1]), start = pts[0];
  if (j1 && !j0) { main = rivers[j1.k]; role = hA >= hB - 0.5 ? 'tributary' : 'arm'; if (role === 'arm') pts.reverse(); }
  else if (j0 && !j1) { main = rivers[j0.k]; role = hB >= hA - 0.5 ? 'tributary' : 'arm'; if (role === 'tributary') pts.reverse(); }
  else if (hB > hA + 1) pts.reverse();
  if (pts[0] !== start) own = own.slice().reverse();
  // a line drawn on past the coast stops at the shore (the first point in the water)
  { const wi = pts.findIndex((p, k) => k > 0 && at(p) < seaLevel()); if (wi > 0 && wi < pts.length - 1) { const places = nearestIndexes(pts, own); own = own.filter((_, k) => places[k] < wi); pts = pts.slice(0, wi + 1); own.push(pts[wi]); } }
  let w = brush.riverW; if (brush.riverAutoW && main) w = Math.max(2, Math.round(main.width * (role === 'tributary' ? 0.55 : 0.6)));
  if (brush.riverMeander > 0 && !isRouted) { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) * mpp;
    if (L > 0 && Math.abs(at(pts[0]) - at(pts[pts.length - 1])) / L < 0.006) pts = meanderize(pts, elev, N, w / mpp, w, (rivers.length + 1) * 97, brush.riverMeander * 1.3); }
  pts = thinPts(pts, 1.1);
  const keys = keyIndexesUpTo(own, 1, MAX_RIVER_POINTS), points = ctrlOf(keys.map((k) => ({x: own[k][0], y: own[k][1]})));
  return {pts, width: w, kind: brush.riverKind !== 'auto' ? brush.riverKind : drawnRiverKind(pts, w), role, ctrl: points};
}
/* Delta: where the river meets the sea or a lake, its sediment builds a lobed fan of low land and the river splits into
   arms across it, some of them splitting again. arms — how many, lenM — how far the fan reaches (0 = by the river's size). */
function makeDelta(rv, arms, lenM, quiet){
  // all heights here count from the sea
  const mpp = mppNow(), sea = seaLevel(), at = (x, y) => elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)] - sea, p = rv.pts;
  let m = p.length - 1; while (m > 0 && at(p[m][0], p[m][1]) < 0) m--;
  const Lpx = Math.max(8, (lenM > 0 ? lenM : clamp(rv.width * 45, 600, 40000)) / mpp);
  // only where open water is ahead of the mouth
  const [mx0, my0] = p[m], [px0, py0] = p[Math.max(0, m - 4)]; let dl = Math.hypot(mx0 - px0, my0 - py0) || 1, dx = (mx0 - px0) / dl, dy = (my0 - py0) / dl, water = false;
  for (let t = 0; t <= Lpx * 1.5; t += 1) if (at(mx0 + dx * t, my0 + dy * t) < 0) { water = true; break; }
  if (m < 2 || !water) { toast('Дельта строится там, где река впадает в море или озеро: доведите реку до воды'); return false; }
  // the fan grows toward the open water: of the directions within ~70° of the river's, the one with the most water ahead
  { let bestW = -1, bx = dx, by = dy;
    for (let q = -10; q <= 10; q++) { const an = q / 10 * 1.2, ux = dx * Math.cos(an) - dy * Math.sin(an), uy = dx * Math.sin(an) + dy * Math.cos(an); let wsum = 0;
      for (let t = 2; t <= Lpx * 1.3; t += 2) if (at(mx0 + ux * t, my0 + uy * t) < 0) wsum += 1 - t / (Lpx * 1.6);
      wsum *= 1 - 0.6 * Math.abs(an) / 1.2; if (wsum > bestW) { bestW = wsum; bx = ux; by = uy; } }
    dx = bx; dy = by; }
  // the apex — where the river starts to split — a little upstream of the old mouth
  let s = 0, a = m; while (a > 1 && s < Lpx * 0.15) { s += Math.hypot(p[a][0] - p[a - 1][0], p[a][1] - p[a - 1][1]); a--; }
  const A = p[a].slice(), B0 = p[Math.max(0, a - 3)]; let ux = A[0] - B0[0], uy = A[1] - B0[1]; { const l = Math.hypot(ux, uy); if (l < 1e-6) { ux = dx; uy = dy; } else { ux /= l; uy /= l; } }
  const P = Lpx * 0.6, M0 = p[m], g = gradNoise((Math.round(A[0]) * 31 + Math.round(A[1]) * 7) & 0xffff);
  const rot = (ang, len) => [(dx * Math.cos(ang) - dy * Math.sin(ang)) * len, (dx * Math.sin(ang) + dy * Math.cos(ang)) * len];
  const B = Math.ceil(Lpx * 2.6 + 4), bx0 = Math.max(0, Math.floor(A[0] - B)), by0 = Math.max(0, Math.floor(A[1] - B)), bx1 = Math.min(N - 1, Math.ceil(A[0] + B)), by1 = Math.min(N - 1, Math.ceil(A[1] + B));
  const BW = bx1 - bx0 + 1, BH = by1 - by0 + 1, NB = BW * BH;
  // the nearest old shore for every water cell (vector-propagation distance transform)
  const sx = new Int32Array(NB).fill(-1), sy = new Int32Array(NB), land0 = new Uint8Array(NB);
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const j = y * BW + x; if (elev[(y + by0) * N + x + bx0] >= sea) { land0[j] = 1; sx[j] = x; sy[j] = y; } }
  const up = (j, x, y, jn) => { if (sx[jn] < 0) return; const d = (sx[jn] - x) ** 2 + (sy[jn] - y) ** 2; if (sx[j] < 0 || d < (sx[j] - x) ** 2 + (sy[j] - y) ** 2) { sx[j] = sx[jn]; sy[j] = sy[jn]; } };
  for (let y = 0; y < BH; y++) { for (let x = 0; x < BW; x++) { const j = y * BW + x; if (x > 0) up(j, x, y, j - 1); if (y > 0) { up(j, x, y, j - BW); if (x > 0) up(j, x, y, j - BW - 1); if (x < BW - 1) up(j, x, y, j - BW + 1); } }
    for (let x = BW - 2; x >= 0; x--) up(y * BW + x, x, y, y * BW + x + 1); }
  for (let y = BH - 1; y >= 0; y--) { for (let x = BW - 1; x >= 0; x--) { const j = y * BW + x; if (x < BW - 1) up(j, x, y, j + 1); if (y < BH - 1) { up(j, x, y, j + BW); if (x < BW - 1) up(j, x, y, j + BW + 1); if (x > 0) up(j, x, y, j + BW - 1); } }
    for (let x = 1; x < BW; x++) up(y * BW + x, x, y, y * BW + x - 1); }
  // the fan: the old shore pushed out into the water — most at the mouth, fading along the coast to both sides — so the new
  // front is one smooth arc that meets the old shore without a corner; beyond it the shallow delta front slopes to the sea floor
  const Pb = P, sg = P * 1.05, shD = 3.5, OFF = new Float32Array(NB), FB = new Float32Array(NB).fill(-1), T = new Float32Array(NB).fill(-60);
  for (let j = 0; j < NB; j++) {
    const x = j % BW, y = (j / BW) | 0, i = (y + by0) * N + x + bx0;
    if (land0[j]) { T[j] = Math.min(elev[i] - sea, 3); continue; } if (sx[j] < 0) continue;
    const D = Math.hypot(x - sx[j], y - sy[j]), X = x + bx0 + 0.5, Y = y + by0 + 0.5, rM = Math.hypot(X - M0[0], Y - M0[1]);
    const off = Pb * Math.exp(-((rM / sg) ** 2)) * (1 + 0.2 * g.n2(X * 3 / P + 1.7, Y * 3 / P + 0.3));
    FB[j] = D - off; OFF[j] = off;
    if (D <= off) T[j] = 0.3 + 1.2 * Math.pow(1 - D / off, 1.5) + 0.2 * g.n2(x * 0.12, y * 0.12);
    else if (off >= 1.5) T[j] = Math.max(-60, -shD * (D - off) / (0.5 * off));
  }
  const fbAt = (x, y) => { const X = Math.floor(x) - bx0, Y = Math.floor(y) - by0; return X < 0 || Y < 0 || X >= BW || Y >= BH ? NaN : FB[Y * BW + X]; };
  const K0 = Math.max(1, Math.round(arms)), rnd = seeded(Math.round(A[0] * 7 + A[1] * 13) + K0);
  // the arms' mouths spread along the front of the fan (not along the old coast to the sides), each a little beyond it
  const cands = [];
  for (let j = 0; j < NB; j++) if (FB[j] > 0 && FB[j] < 1.5 && OFF[j] > 0.3 * Pb) { const X = j % BW + bx0 + 0.5, Y = ((j / BW) | 0) + by0 + 0.5, vx = X - A[0], vy = Y - A[1], ang = Math.atan2(dx * vy - dy * vx, dx * vx + dy * vy); if (Math.abs(ang) < 1.25) cands.push([X, Y, ang]); }
  let nodes = [];
  if (cands.length) {
    let a0 = Infinity, a1 = -Infinity; for (const c of cands) { a0 = Math.min(a0, c[2]); a1 = Math.max(a1, c[2]); }
    const pad = (a1 - a0) * 0.06; a0 += pad; a1 -= pad;
    for (let k = 0; k < K0; k++) {
      const tgt = K0 === 1 ? (a0 + a1) / 2 : a0 + (a1 - a0) * (k + 0.5 + (rnd() - 0.5) * 0.5) / K0; let best = null, bd = Infinity;
      for (const c of cands) { const v = Math.abs(c[2] - tgt); if (v < bd) { bd = v; best = c; } }
      const l = Math.hypot(best[0] - A[0], best[1] - A[1]) || 1, ex = (0.1 + 0.15 * rnd()) * P; let pos = [best[0] + (best[0] - A[0]) / l * ex, best[1] + (best[1] - A[1]) / l * ex];
      if (!(fbAt(pos[0], pos[1]) > 0)) pos = [best[0] + (best[0] - A[0]) / l * 2, best[1] + (best[1] - A[1]) / l * 2];
      if (nodes.some(nd => Math.hypot(nd.pos[0] - pos[0], nd.pos[1] - pos[1]) < Math.max(4, P * 0.08))) continue;
      nodes.push({pos, ang: Math.atan2(dx * (pos[1] - A[1]) - dy * (pos[0] - A[0]), dx * (pos[0] - A[0]) + dy * (pos[1] - A[1])), r: Math.hypot(pos[0] - A[0], pos[1] - A[1]), kids: [], n: 1});
    }
    nodes.sort((u, v) => u.ang - v.ang);
  }
  if (!nodes.length) { toast('Перед устьем слишком мало открытой воды для дельты'); return false; }
  const nLeaves = nodes.length;
  // distributaries: neighbouring mouths join pairwise, the junctions closer to the apex — a branching tree, forks all the way
  while (nodes.length > 1) {
    let bi = 0, bv = Infinity; for (let i = 0; i < nodes.length - 1; i++) { const v = (nodes[i + 1].ang - nodes[i].ang) * (0.7 + 0.6 * rnd()) * Math.sqrt(nodes[i].n + nodes[i + 1].n); if (v < bv) { bv = v; bi = i; } }
    const c1 = nodes[bi], c2 = nodes[bi + 1], n = c1.n + c2.n, ang = (c1.ang * c1.n + c2.ang * c2.n) / n + (rnd() - 0.5) * 0.08;
    const r = Math.max(P * 0.12, Math.min(c1.r, c2.r) * (0.5 + 0.15 * rnd())), [vx, vy] = rot(ang, r);
    nodes.splice(bi, 2, {pos: [A[0] + vx, A[1] + vy], ang, r, kids: [c1, c2], n});
  }
  // each branch leaves its fork along the parent's course and bends away smoothly: no kinks at the forks
  const edges = [], wOf = (nd) => Math.max(2, Math.round(rv.width * 0.9 * Math.pow(nd.n / nLeaves, 0.65)));
  const build = (from, u, nd) => {
    const C = nd.pos, L = Math.hypot(C[0] - from[0], C[1] - from[1]) || 1;
    const Mq = [((from[0] + u[0] * L * 0.5) + (from[0] + C[0]) / 2) / 2, ((from[1] + u[1] * L * 0.5) + (from[1] + C[1]) / 2) / 2];
    let pts = smoothPath([[from[0] - u[0] * L * 0.3, from[1] - u[1] * L * 0.3], from, Mq, C]);
    let k0 = 0, bd = Infinity; pts.forEach((q, k) => { const d = Math.hypot(q[0] - from[0], q[1] - from[1]); if (d < bd) { bd = d; k0 = k; } });
    pts = pts.slice(k0); pts[0] = from.slice();
    pts = wigglePath(pts, Math.max(10, L / 2.5), Math.round(rnd() * 99999), 0.45);
    edges.push({pts, w: wOf(nd), leaf: !nd.kids.length});
    const q = pts[Math.max(0, pts.length - 4)], l2 = Math.hypot(C[0] - q[0], C[1] - q[1]) || 1;
    for (const kd of nd.kids) build(C, [(C[0] - q[0]) / l2, (C[1] - q[1]) / l2], kd);
  };
  build(A, [ux, uy], nodes[0]);
  // low levees along every arm, reaching out past the front to its mouth
  const hw = Math.max(1.5, rv.width / mpp * 1.2, P * 0.05);
  for (const e of edges) {
    const st = Math.max(0.7, hw * 0.25), smp = arcSamples(e.pts, st), Lt = smp.length * st;
    smp.forEach(([x, y], k) => {
      const W = (e.leaf ? clamp((Lt - k * st) / (Lt * 0.18 + 3), 0.12, 1) : 1) * hw * (0.85 + 0.3 * (g.n2(x * 0.05 + 9.3, y * 0.05) * 0.5 + 0.5));
      for (let yy = Math.max(by0, Math.floor(y - W)); yy <= Math.min(by1, Math.ceil(y + W)); yy++) for (let xx = Math.max(bx0, Math.floor(x - W)); xx <= Math.min(bx1, Math.ceil(x + W)); xx++) {
        const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y); if (d > W) continue; const j = (yy - by0) * BW + xx - bx0, tg = 0.3 + 1.6 * Math.pow(1 - d / W, 1.2); if (tg > T[j]) T[j] = tg; } });
  }
  // the old lower course below the apex silts up: its trench is filled to the level of its banks
  { const R = Math.max(1.2, rv.width / mpp / 2 + Math.max(1.5, 6 / mpp)) + 1;
    for (const [x, y, nx, ny] of arcSamples(p.slice(a), 0.7)) {
      const bank = Math.min(at(x + nx * (R + 1.5), y + ny * (R + 1.5)), at(x - nx * (R + 1.5), y - ny * (R + 1.5))); if (!(bank > 0)) continue;
      for (let yy = Math.max(by0, Math.floor(y - R)); yy <= Math.min(by1, Math.ceil(y + R)); yy++) for (let xx = Math.max(bx0, Math.floor(x - R)); xx <= Math.min(bx1, Math.ceil(x + R)); xx++) {
        const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y) / R; if (d > 1) continue; const i = yy * N + xx, j = (yy - by0) * BW + xx - bx0, f = bank * (0.97 + 0.03 * d);
        if (elev[i] - sea < f) { elev[i] = f + sea; if (land0[j]) T[j] = Math.max(T[j], Math.min(f, 3)); } } } }
  // soften the outline, then build up (never dig down)
  const Tb = new Float32Array(T), tmp = new Float32Array(NB), R2 = 2;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < BH; y++) { let acc = 0; for (let x = -R2; x <= R2; x++) acc += Tb[y * BW + clamp(x, 0, BW - 1)];
      for (let x = 0; x < BW; x++) { tmp[y * BW + x] = acc / (2 * R2 + 1); acc += Tb[y * BW + clamp(x + R2 + 1, 0, BW - 1)] - Tb[y * BW + clamp(x - R2, 0, BW - 1)]; } }
    for (let x = 0; x < BW; x++) { let acc = 0; for (let y = -R2; y <= R2; y++) acc += tmp[clamp(y, 0, BH - 1) * BW + x];
      for (let y = 0; y < BH; y++) { Tb[y * BW + x] = acc / (2 * R2 + 1); acc += tmp[clamp(y + R2 + 1, 0, BH - 1) * BW + x] - tmp[clamp(y - R2, 0, BH - 1) * BW + x]; } }
  }
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const j = (y - by0) * BW + x - bx0, i = y * N + x; if ((!land0[j] || T[j] > Math.min(elev[i] - sea, 3)) && T[j] > -59 && elev[i] - sea < Tb[j]) elev[i] = Tb[j] + sea; }
  // the arms: each mouth runs on into open water; the old lower course gives way to the arms
  rv.pts = p.slice(0, a + 1);
  for (const e of edges) {
    let pts = e.pts;
    if (e.leaf) { const [ex0, ey0] = pts[pts.length - 1], q = pts[Math.max(0, pts.length - 4)], l = Math.hypot(ex0 - q[0], ey0 - q[1]) || 1; let ex = ex0, ey = ey0;
      for (let t = 0; t < P * 0.3 && at(ex, ey) >= 0; t++) { ex += (ex0 - q[0]) / l; ey += (ey0 - q[1]) / l; if (ex < 0 || ey < 0 || ex >= N || ey >= N) break; pts.push([ex, ey]); }
      const wi = pts.findIndex((q2, k) => k > pts.length * 0.6 && at(q2[0], q2[1]) < 0); if (wi > 0) pts = pts.slice(0, wi + 1); }
    const r = {pts: thinPts(pts, 1.1), width: e.w, kind: e.w < 12 ? 'stream' : 'river', role: 'delta'}; carveRiver(r); rivers.push(r);
  }
  markDirty(bx0, by0, bx1 + 1, by1 + 1);
  toast(`Дельта: ${nLeaves} ${plural(nLeaves, 'устье', 'устья', 'устьев')}, ${edges.length} ${plural(edges.length, 'протока', 'протоки', 'проток')}, веер ${fmtLen((P + Lpx * 0.15) * mpp)}`);
  return true;
}
/* A drawn canyon: smoothed through the points; an end that meets an existing canyon (or river) joins its floor — a
   side canyon whose floor comes down to the main one, or a branch that leaves it — never a step or a pit. */
function drawnCanyon(ctrl){
  const at = (p) => elev[clamp(Math.round(p[1]), 0, N - 1) * N + clamp(Math.round(p[0]), 0, N - 1)];
  const c = ctrl.map(p => p.slice()), j0 = joinAt('canyon', c[0][0], c[0][1]), j1 = joinAt('canyon', c[c.length - 1][0], c[c.length - 1][1]);
  if (j0) c[0] = [j0.x, j0.y]; if (j1) c[c.length - 1] = [j1.x, j1.y];
  let pts = smoothPath(c); const cn = {depth: brush.canyonDepth, top: brush.canyonTop, floor: brush.canyonFloor, steps: brush.canyonSteps, jag: brush.canyonJag, fixedDir: true, ...(isSoftForm('canyon') && {form: brush.valleyForm})};
  let head = null, mouth = null; const hA = at(pts[0]), hB = at(pts[pts.length - 1]);
  if (j0 && !j1) { if (hB > hA) { pts.reverse(); mouth = hA; } else head = hA; }
  else if (j1 && !j0) { if (hA >= hB) mouth = hB; else { pts.reverse(); head = hB; } }
  else if (hB > hA) pts.reverse();
  if (j0 && j1) { const f = Math.min(hA, hB); mouth = f; }
  cn.pts = pts; if (mouth != null) cn.mouthFloor = mouth; if (head != null) cn.headFloor = head;
  return cn;
}
function polyLength(pts){ let L = 0; for (let k = 0; k < pts.length - 1; k++) L += Math.hypot(pts[k+1][0] - pts[k][0], pts[k+1][1] - pts[k][1]); return L; }
// kind of a hand-drawn river from its width and the fall of the ground along it
function drawnRiverKind(pts, w){
  const mpp = mppNow(), at = (p) => elev[clamp(Math.round(p[1]), 0, N - 1) * N + clamp(Math.round(p[0]), 0, N - 1)];
  let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) * mpp;
  return riverKind(w, L > 0 ? Math.abs(at(pts[0]) - at(pts[pts.length - 1])) / L : 0, 0, 1);
}
function carveRiver(rv){
  const mpp = mppNow(); const samples = [], depths = bedDepths(rv);
  for (let k = 0; k < rv.pts.length - 1; k++) {
    const [ax, ay] = rv.pts[k], [bx, by] = rv.pts[k + 1]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.7));
    for (let s = 0; s < n; s++) samples.push([ax + (bx - ax) * s / n, ay + (by - ay) * s / n, lerp(widthAt(rv, k), widthAt(rv, k + 1), s / n), lerp(depths[k], depths[k + 1], s / n)]);
  }
  { const last = rv.pts.length - 1; samples.push([...rv.pts[last], widthAt(rv, last), depths[last]]); }
  const at = (x, y) => elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)];
  let run = Infinity;
  let minx = N, miny = N, maxx = 0, maxy = 0;
  // read the ground along the whole line before carving, otherwise each step would dig below the previous one
  const ground = samples.map(([x, y]) => at(x, y));
  for (let s = 0; s < samples.length; s++) {
    const [x, y, width, depth] = samples[s], radius = Math.max(1.2, width / mpp / 2 + Math.max(1.5, 6 / mpp)); run = Math.min(run, ground[s]); const bed = run - depth;
    const x0 = Math.max(0, Math.floor(x - radius)), x1 = Math.min(N - 1, Math.ceil(x + radius));
    const y0 = Math.max(0, Math.floor(y - radius)), y1 = Math.min(N - 1, Math.ceil(y + radius));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y) / radius; if (d > 1) continue;
      const sm = d * d * (3 - 2 * d); const i = yy * N + xx; elev[i] = Math.min(elev[i], bed + (elev[i] - bed) * sm);
    }
    minx = Math.min(minx, x0); miny = Math.min(miny, y0); maxx = Math.max(maxx, x1); maxy = Math.max(maxy, y1);
  }
  markDirty(minx, miny, maxx + 1, maxy + 1);
}
// Road bed: cut and fill to a smoothed centre line so the road is drivable; 5 m shoulders blend into the slope
function carveRoadBed(rd){
  const mpp = mppNow(), n = N, H = elev, sea = seaLevel(); if (rd.pts.length < 2) return;
  const at = (x, y) => H[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)];
  const smp = []; for (let k = 0; k < rd.pts.length - 1; k++) { const [ax, ay] = rd.pts[k], [bx, by] = rd.pts[k + 1]; const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.7)); for (let s2 = 0; s2 < m; s2++) smp.push([ax + (bx - ax) * s2 / m, ay + (by - ay) * s2 / m]); }
  smp.push(rd.pts[rd.pts.length - 1]); const hs = smp.map(([x, y]) => Math.max(sea + 0.6, at(x, y))); const win = Math.max(1, Math.round(14 / mpp));
  const hsm = hs.map((_, k) => { let s2 = 0, c = 0; for (let q = Math.max(0, k - win); q <= Math.min(hs.length - 1, k + win); q++) { s2 += hs[q]; c++; } return s2 / c; });
  const half = Math.max(0.5, rd.width / mpp / 2), sh = Math.max(1, 5 / mpp), R = half + sh; let x0 = n, y0 = n, x1 = 0, y1 = 0; for (const [x, y] of smp) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = clamp(Math.floor(x0 - R - 1), 0, n - 1); y0 = clamp(Math.floor(y0 - R - 1), 0, n - 1); x1 = clamp(Math.ceil(x1 + R + 1), 0, n - 1); y1 = clamp(Math.ceil(y1 + R + 1), 0, n - 1);
  const W = x1 - x0 + 1, bd = new Float32Array(W * (y1 - y0 + 1)).fill(Infinity), bt = new Float32Array(bd.length);
  smp.forEach(([sx, sy], k) => { for (let y = Math.max(y0, Math.floor(sy - R)); y <= Math.min(y1, Math.ceil(sy + R)); y++) for (let x = Math.max(x0, Math.floor(sx - R)); x <= Math.min(x1, Math.ceil(sx + R)); x++) { const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy); const o = (y - y0) * W + x - x0; if (d < bd[o]) { bd[o] = d; bt[o] = hsm[k]; } } });
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = (y - y0) * W + x - x0, d = bd[o]; if (d >= R) continue; const i = y * n + x; if (H[i] < sea) continue; const t = d <= half ? 1 : 1 - smooth((d - half) / sh); H[i] = lerp(H[i], bt[o], t); }
  markDirty(x0, y0, x1 + 1, y1 + 1);
}
// Cliff: sharp step along a line; high ground on `side` (+1 = left of drawing direction)
/* Rock walls as geology builds them. Beds are horizontal: hard ones (cap rock) stand nearly vertical, soft ones weather
   back to a slope, so ledges run level across a wall at fixed heights instead of following the line. strataWall gives the
   height of such a wall at horizontal distance D metres from its foot (zFoot) up to zTop: beds of period P with a hard
   share hf, aligned to z0, a concave scree apron at the foot. */
function strataWall(D, zFoot, zTop, tanS, P, hf, z0, wob, bench = -1){
  if (D <= 0) return zFoot; const H = zTop - zFoot; if (H <= 0) return zTop;
  const dz = Math.max(0.25, H / 180); let z = zFoot, X = 0;
  while (z < zTop) {
    const zz = (z + wob - z0) / P, ph = P > 0 ? ((zz % 1) + 1) % 1 : 0, hard = P > 0 && ph > 1 - hf, u = (z - zFoot) / H;
    // bench: the soft bed of the band `bench` below the rim weathers back into a wide, almost level platform
    const isBench = !hard && bench >= 0 && Math.floor(-zz) === bench;
    const t = (hard ? 4.5 : isBench ? tanS * 0.1 : tanS) * (u < 0.12 ? 0.5 + 0.5 * u / 0.12 : 1), dX = dz / t;
    if (X + dX >= D) return Math.min(zTop, z + (D - X) * t);
    X += dX; z += dz;
  }
  return zTop;
}
// slope of the soft beds that makes a wall of height H as wide as W metres, given its hard share
function softSlopeFor(W, H, hf){ const avg = Math.max(0.02, W / Math.max(1, H)), inv = (avg - hf / 4.5) / (1 - hf); return inv <= 1 / 4.5 ? 4.5 : clamp(1 / inv, 0.18, 4.5); }
/* Escarpment: the drawn line is the rim. «Поднять верх» lifts the top side, «Опустить низ» drops the low side. The rim
   is scalloped into amphitheatres and notched by gullies (more with «Неровность»), the height wanders along the edge,
   the wall is layered (cap rock over slopes, «Полки» = more hard beds), scree gathers at its foot. */
function applyCliff(cl){
  const mpp = mppNow(), pts = cl.pts, nseg = pts.length - 1; if (nseg < 1) return;
  const H = Math.abs(cl.height), lower = cl.mode === 'lower' ? -1 : 1, side = cl.side || 1;
  const Wm = Math.max(cl.slope, H > 30 ? H * 0.45 : H * 0.12), Wpx = Math.max(0.6, Wm / mpp), isGentle = cl.form === 'gentle', Wtal = isGentle ? 0.8 : Math.max(0.8, 0.3 * H / 0.65 / mpp), R = Math.max(Wpx * 1.5, cl.reach / mpp);
  const ledges = cl.ledges || 0, hf = ledges ? 0.4 : 0.35, P = H / (ledges + 1), tanS = softSlopeFor(Wm, H * 0.88, hf);
  const cum = [0]; for (let k = 0; k < nseg; k++) cum.push(cum[k] + Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]));
  const L = cum[nseg]; if (L < 0.5) return;
  const taper = Math.min(L * 0.25, Math.max(Wpx * 3, H / mpp * 1.5)), Hp = H / mpp;
  const jag = cl.jag ?? 0.4, g = gradNoise(((pts[0][0] * 131) ^ (pts[0][1] * 977)) & 0xffff), lam1 = Math.max(6, 4 * Hp + 2 * Wpx), lamN = Math.max(4, 2.2 * Hp + Wpx);
  const recessMax = jag * (0.6 * Wpx + 1.6 * Hp + 2);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity; for (const p of pts) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); }
  const pad = R * 1.7 + Wpx + Wtal + recessMax + 3;
  const x0 = clamp(Math.floor(minx - pad), 0, N - 1), x1 = clamp(Math.ceil(maxx + pad), 0, N - 1), y0 = clamp(Math.floor(miny - pad), 0, N - 1), y1 = clamp(Math.ceil(maxy + pad), 0, N - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5; let best = Infinity, sd = 0, arc = 0;
    for (let k = 0; k < nseg; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (l2 < 1e-6) continue;
      const tc = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1), dist = Math.hypot(px - ax - dx * tc, py - ay - dy * tc);
      if (dist < best) { best = dist; const len = Math.sqrt(l2); sd = -(dx * (py - ay) - dy * (px - ax)) / len; arc = cum[k] + tc * len; }
    }
    if (best > pad) continue;
    // distance into the top side from a rim that wanders: broad amphitheatres plus gully notches
    // wide alcoves between narrow promontories: recess ~ √|noise|, zero only where the noise crosses zero
    const alc = Math.sqrt(Math.min(1, Math.abs(g.n2(arc / lamN + 3.3, 0.5)) * 1.6));
    const recess = jag * ((0.5 * Wpx + 0.8 * Hp) * (0.5 + 0.5 * g.n2(arc / lam1 + 1.1, 4.2)) + 1.2 * Hp * alc) + jag * 0.8 * (detail[y * N + x] - 0.5);
    const dT = sd * side - recess, hv = 0.82 + 0.36 * (g.n2(arc / (lam1 * 3) + 7.7, 2.2) + 0.5) * 0.5 * 2;
    // frac: 0 below the scree, 1 on the top; the wall spans dT ∈ [−Wpx, 0]
    let frac;
    if (dT >= 0) frac = 1;
    else if (isGentle) frac = smooth((dT + Wpx) / Wpx); // an even slope without beds, scree and re-entrants
    else if (dT > -Wpx) frac = 0.12 + 0.88 * strataWall((dT + Wpx) * mpp, 0, H * 0.88, tanS, P, hf, H * 0.88, 0.04 * P * g.n2(x * 0.05, y * 0.05)) / (H * 0.88);
    else if (dT > -Wpx - Wtal) { const u = (dT + Wpx + Wtal) / Wtal; frac = 0.12 * u * u; }
    else frac = 0;
    const tp = taper > 0 ? smooth(arc / taper) * smooth((L - arc) / taper) : 1;
    let delta;
    if (lower > 0) { const far = dT > R ? 1 - smooth((dT - R) / (0.7 * R)) : 1; delta = H * hv * frac * far; }
    else { const dl = -dT - Wpx - Wtal, far = dl > R ? 1 - smooth((dl - R) / (0.7 * R)) : 1; delta = -H * hv * (1 - frac) * far; }
    if (!delta) continue;
    const i = y * N + x; elev[i] = clamp(elev[i] + delta * tp, -H_MAX, H_MAX);
  }
  // re-entrants: short canyons that cut back into the top from the foot of the wall, ending in amphitheatres, so the
  // escarpment is a line of promontories and bays (Book Cliffs, Vermilion Cliffs), more with «Неровность»
  const nre = Hp >= 1.5 && !isGentle ? Math.min(30, Math.round(jag * L / Math.max(4, 2.6 * Hp + Wpx))) : 0;
  if (nre > 0) {
    const rnd = seeded(((pts[0][0] * 31) ^ (pts[0][1] * 7)) & 0xffff), at = (s) => { let k = 0; while (k < nseg - 1 && cum[k + 1] < s) k++; const t = clamp((s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]), 0, 1); return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, k]; };
    const hAt = (x, y) => elev[clamp(Math.round(y), 0, N - 1) * N + clamp(Math.round(x), 0, N - 1)];
    let bx0 = x0, by0 = y0, bx1 = x1, by1 = y1;
    for (let b = 0; b < nre; b++) {
      const s = L * (b + 0.25 + 0.5 * rnd()) / nre; if (s < taper * 0.6 || s > L - taper * 0.6) continue;
      const [rx, ry, k] = at(s), [ax, ay] = pts[k], [cx, cy] = pts[k + 1], tl = Math.hypot(cx - ax, cy - ay) || 1, tx = (cx - ax) / tl, ty = (cy - ay) / tl;
      const nx = ty * side, ny = -tx * side, an = (rnd() - 0.5) * 0.9, dx = nx * Math.cos(an) - ny * Math.sin(an), dy = nx * Math.sin(an) + ny * Math.cos(an);
      const len = (1.2 + 2.4 * rnd()) * Hp + Wpx, foot = Wpx + Wtal * 0.6;
      let sp = []; for (let q = 0; q <= 5; q++) { const t = -foot + q / 5 * (len + foot); sp.push([rx + dx * t, ry + dy * t]); }
      sp = wigglePath(sp, Math.max(6, len * 0.7), b * 13 + 5, 0.8);
      const Fb = hAt(...sp[0]), hTop = hAt(...sp[sp.length - 1]), rise = Math.max(0, hTop - Fb - H * 0.03), hw2 = Math.max(1, (0.45 + 0.6 * rnd()) * Hp * 0.8 + 1);
      const bb = carveCanyonPath(sp, {hw: hw2, fw: Math.max(0.3, hw2 * 0.25), jag: jag * 0.6, floorAt: (u) => Fb + rise * Math.pow(u, 2), mpp, g, tanS, P, hf, z0: hTop, bench: -1});
      if (bb) { bx0 = Math.min(bx0, bb[0]); by0 = Math.min(by0, bb[1]); bx1 = Math.max(bx1, bb[2]); by1 = Math.max(by1, bb[3]); }
    }
    markDirty(bx0, by0, bx1 + 1, by1 + 1); return [bx0, by0, bx1, by1];
  }
  markDirty(x0, y0, x1 + 1, y1 + 1); return [x0, y0, x1, y1];
}
// wall profile from the foot (u = 0) to the rim (u = 1): smooth, or n flat ledges between steep risers
function stepProfile(u, n){
  u = clamp(u, 0, 1); if (!n) return smooth(u);
  const q = u * (n + 1), b = Math.min(n, Math.floor(q)), fr = q - b, ledge = 0.42;
  return (b + smooth(clamp((fr - ledge) / (1 - ledge), 0, 1))) / (n + 1);
}
/* Canyon: the river that cut it bends (entrenched meanders), its floor only goes down from the first point to the last
   (water runs out, a ridge in the way is cut through), the walls are layered rock — level ledges at fixed heights
   («Уступы»), cap rock at the rim — and the rim is scalloped; side canyons come in from both sides and end in
   amphitheatres (more of them with «Неровность»). «Ширина» is the width at the rim, «Дно» the flat floor. */
function carveCanyonPath(pts, o){
  const nseg = pts.length - 1; if (nseg < 1) return null;
  const cum = [0]; for (let k = 0; k < nseg; k++) cum.push(cum[k] + Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]));
  const L = cum[nseg]; if (L < 1) return null;
  const {hw, fw, mpp, g, jag} = o, scal = jag * (hw - fw) * 0.45, lamS = Math.max(5, (hw - fw) * 2.2), lamN = Math.max(4, (hw - fw) * 1.1);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity; for (const p of pts) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); }
  const pad = hw * 1.4 + scal * 1.6 + 3;
  const x0 = clamp(Math.floor(minx - pad), 0, N - 1), x1 = clamp(Math.ceil(maxx + pad), 0, N - 1), y0 = clamp(Math.floor(miny - pad), 0, N - 1), y1 = clamp(Math.ceil(maxy + pad), 0, N - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5; let best = Infinity, arc = 0, sd = 0;
    for (let k = 0; k < nseg; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (l2 < 1e-6) continue;
      const tc = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1), dist = Math.hypot(px - ax - dx * tc, py - ay - dy * tc);
      if (dist < best) { best = dist; const len = Math.sqrt(l2); arc = cum[k] + tc * len; sd = dx * (py - ay) - dy * (px - ax); }
    }
    if (best >= pad) continue;
    // each wall has its own scallops and gully notches
    // alcoves are wide and the spurs between them narrow, as on a real rim: recess ~ √|noise|, zero only at its crossings
    const sg = sd >= 0 ? 1 : -1, alc = Math.sqrt(Math.min(1, Math.abs(g.n2(arc / lamN + 5.5 * sg, 1.7 * sg)) * 1.6));
    const d = best - scal * ((0.4 + 0.4 * g.n2(arc / lamS + 2.2 * sg, 9.1)) + 1.1 * alc) - jag * 0.6 * (detail[y * N + x] - 0.5);
    const i = y * N + x, orig = elev[i], F = o.floorAt(arc / L); if (orig <= F) continue;
    const tgt = d <= fw ? F : o.isSoft ? F + (orig - F) * smooth((d - fw) / Math.max(0.5, hw - fw)) : strataWall((d - fw) * mpp, F, orig, o.tanS, o.P, o.hf, o.z0, 0.05 * o.P * g.n2(x * 0.04, y * 0.04), o.bench ?? -1);
    if (tgt < orig) elev[i] = tgt;
  }
  return [x0, y0, x1, y1];
}
function applyCanyon(cn){
  const mpp = mppNow(); if (cn.pts.length < 2) return null;
  // water runs from the higher end: a line drawn from the mouth up still makes a canyon that drains to the mouth
  const hEnd = (p) => elev[clamp(Math.floor(p[1]), 0, N - 1) * N + clamp(Math.floor(p[0]), 0, N - 1)];
  if (!cn.fixedDir && hEnd(cn.pts[0]) < hEnd(cn.pts[cn.pts.length - 1])) cn.pts = cn.pts.slice().reverse();
  const hw = Math.max(1.2, cn.top / 2 / mpp), fw = Math.max(0.35, Math.min(hw * 0.85, cn.floor / 2 / mpp)), jag = cn.jag ?? 0.35;
  const seed = ((cn.pts[0][0] * 131) ^ (cn.pts[0][1] * 977)) & 0xffff, g = gradNoise(seed);
  // entrenched meanders: the river bent before it cut down, so the whole canyon winds (goosenecks), more with «Неровность»
  const pts = jag > 0 ? wigglePath(cn.pts, Math.max(10, hw * 5.5), seed, 0.5 + 2.2 * jag) : cn.pts.slice();
  cn.course = pts;
  const nseg = pts.length - 1, cum = [0]; for (let k = 0; k < nseg; k++) cum.push(cum[k] + Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]));
  const L = cum[nseg]; if (L < 1) return null;
  const at = (s) => { let k = 0; while (k < nseg - 1 && cum[k + 1] < s) k++; const t = clamp((s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]), 0, 1); return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, k]; };
  const bil = (x, y) => { x = clamp(x - 0.5, 0, N - 1.001); y = clamp(y - 0.5, 0, N - 1.001); const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * N + xi;
    return (elev[i] * (1 - fx) + elev[i + 1] * fx) * (1 - fy) + (elev[i + N] * (1 - fx) + elev[i + N + 1] * fx) * fy; };
  // floor along the course: ground minus the depth (eased in at the head), never rising downstream
  const ns = Math.max(2, Math.ceil(L / 0.5)), fl = new Float32Array(ns + 1), head = Math.min(L * 0.2, hw * 3);
  for (let q = 0; q <= ns; q++) { const s = q / ns * L, [x, y] = at(s); fl[q] = bil(x, y) - cn.depth * (head > 0 && cn.headFloor == null ? smooth(s / head) : 1); }
  if (cn.headFloor != null) fl[0] = Math.min(fl[0], cn.headFloor);
  for (let q = 1; q <= ns; q++) fl[q] = Math.min(fl[q], fl[q - 1]);
  // a side canyon comes down to the main canyon's floor and stops there: no pit below it
  if (cn.mouthFloor != null) for (let q = 0; q <= ns; q++) fl[q] = Math.max(fl[q], cn.mouthFloor);
  const floorAt = (u) => fl[clamp(Math.round(u * ns), 0, ns)];
  // rock: beds level across the canyon, aligned to the rim at its head. No ledges: a basalt rim over a scree slope
  // (Georgian canyons); with ledges: alternating cliffs and slopes, from 2 ledges up one wide bench (Canyonlands)
  const steps = cn.steps || 0, hf = steps ? 0.38 : 0.22, P = steps ? cn.depth / (steps + 1) : cn.depth * 1.02, z0 = bil(pts[0][0], pts[0][1]);
  const bench = steps >= 2 ? Math.round((steps + 1) * 0.55) : -1, Wm = (hw - fw) * mpp;
  // soft-bed slope that gives the asked width: W = hard/4.5 + soft/tanS (+ the bench at a tenth of the slope)
  const hardT = cn.depth * hf, softT = cn.depth * (1 - hf), benchT = bench >= 0 ? P * (1 - hf) : 0;
  const tanS = clamp((softT + benchT * 9) / Math.max(1, Wm - hardT / 4.5), 0.18, 4.5);
  const isSoft = cn.form === 'river', common = {mpp, g, tanS, P, hf, z0, bench, isSoft};
  const bbs = [carveCanyonPath(pts, Object.assign({hw, fw, jag, floorAt}, common))];
  // side canyons join at the floor and climb to the rim, ending in amphitheatres; the larger ones branch again
  const rnd = seeded(seed + 17);
  const branch = (s0, depthLvl, base, hwB, fwB, Fj0, dirSign, count) => {
    for (let b = 0; b < count; b++) {
      const s = s0.L * (0.12 + 0.8 * (b + 0.3 + 0.4 * rnd()) / count), [bx, by, k] = s0.at(s), [ax, ay] = s0.pts[k], [cx, cy] = s0.pts[k + 1], tl = Math.hypot(cx - ax, cy - ay) || 1;
      const tx = (cx - ax) / tl, ty = (cy - ay) / tl, sg = (dirSign || ((b % 2 ? 1 : -1) * (rnd() < 0.2 ? -1 : 1))), an = 0.3 + 0.55 * rnd();
      const dx = -ty * sg * Math.cos(an) - tx * Math.sin(an), dy = tx * sg * Math.cos(an) - ty * Math.sin(an), len = hwB * (1.7 + 2.2 * rnd());
      let sp = [[bx + dx * fwB * 0.8, by + dy * fwB * 0.8]]; for (let q = 1; q <= 5; q++) { const t = q / 5 * len; sp.push([bx + dx * t, by + dy * t]); }
      sp = wigglePath(sp, Math.max(6, len * 0.6), seed + b * 31 + depthLvl * 7, 0.6 + jag);
      const Fj = s0.floorAt(s / s0.L), [hx, hy] = sp[sp.length - 1], hTop = bil(clamp(hx, 0, N - 1), clamp(hy, 0, N - 1)), rise = Math.max(0, hTop - Fj - cn.depth * 0.04);
      const hw2 = Math.max(1, hwB * (0.32 + 0.22 * rnd())), fw2 = Math.max(0.3, Math.min(hw2 * 0.4, fwB * 0.35)), fa = (u) => Fj + rise * Math.pow(u, 2.2);
      bbs.push(carveCanyonPath(sp, Object.assign({hw: hw2, fw: fw2, jag: jag * 0.7, floorAt: fa}, common)));
      // a second order of branches on the bigger side canyons
      if (depthLvl === 0 && hw2 > 2.5 && jag > 0.25) { const c2 = [0]; for (let q = 0; q < sp.length - 1; q++) c2.push(c2[q] + Math.hypot(sp[q + 1][0] - sp[q][0], sp[q + 1][1] - sp[q][1]));
        const L2 = c2[c2.length - 1], at2 = (u) => { let q = 0; while (q < sp.length - 2 && c2[q + 1] < u) q++; const t = clamp((u - c2[q]) / Math.max(1e-6, c2[q + 1] - c2[q]), 0, 1); return [sp[q][0] + (sp[q + 1][0] - sp[q][0]) * t, sp[q][1] + (sp[q + 1][1] - sp[q][1]) * t, q]; };
        branch({pts: sp, L: L2, at: at2, floorAt: (u) => fa(u)}, 1, null, hw2, fw2, 0, 0, Math.round(rnd() * 2.4 * jag)); }
    }
  };
  const nb = L > hw * 4 && !isSoft ? Math.min(14, Math.round(jag * L / (hw * 2.2))) : 0;
  branch({pts, L, at, floorAt}, 0, null, hw, fw, 0, 0, nb);
  let X0 = N, Y0 = N, X1 = 0, Y1 = 0; for (const bb of bbs) if (bb) { X0 = Math.min(X0, bb[0]); Y0 = Math.min(Y0, bb[1]); X1 = Math.max(X1, bb[2]); Y1 = Math.max(Y1, bb[3]); }
  if (X1 < X0) return null;
  markDirty(X0, Y0, X1 + 1, Y1 + 1); return [X0, Y0, X1, Y1];
}
let pickArmed = false;
function pickHeight(mx, my){ const x = clamp(Math.floor(mx), 0, N - 1), y = clamp(Math.floor(my), 0, N - 1); brush.flatH = Math.round(elev[y * N + x]); brush.isFirstTouch = false; pickArmed = false; renderToolBody(); needsDraw = true; toast(`Целевая высота: ${brush.flatH} м`); }
function pointInPoly(x, y, pts){ let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; }
function distToSeg(px, py, ax, ay, bx, by){ const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy; let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = clamp(t, 0, 1); return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); }
function distToPolyEdge(x, y, pts){ let m = Infinity; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) m = Math.min(m, distToSeg(x, y, pts[j][0], pts[j][1], pts[i][0], pts[i][1])); return m; }
// Plot: flatten the ground under a polygon to its median height, blend or wall at the edge
function applyPlot(pl){
  const mpp = mppNow(); const M = pl.wall ? Math.max(0.6, 1.5 / mpp) : Math.max(0.8, pl.margin / mpp);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity; for (const p of pl.pts) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); }
  const x0 = clamp(Math.floor(minx - M - 1), 0, N - 1), x1 = clamp(Math.ceil(maxx + M + 1), 0, N - 1);
  const y0 = clamp(Math.floor(miny - M - 1), 0, N - 1), y1 = clamp(Math.ceil(maxy + M + 1), 0, N - 1);
  const inside = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (pointInPoly(x + 0.5, y + 0.5, pl.pts)) inside.push(elev[y * N + x]);
  if (!inside.length) return;
  inside.sort((a, b) => a - b); const level = pl.fixedLevel != null ? pl.fixedLevel : Math.round(inside[inside.length >> 1] * 4) / 4; pl.level = level;
  if (!pl.flatten) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * N + x; const px = x + 0.5, py = y + 0.5;
    if (pointInPoly(px, py, pl.pts)) { elev[i] = level; continue; }
    const d = distToPolyEdge(px, py, pl.pts); if (d >= M) continue;
    elev[i] = level + (elev[i] - level) * smooth(d / M);
  }
  markDirty(x0, y0, x1 + 1, y1 + 1);
}
function hitPoi(mx, my, isAnyTab = false){ const tol = 10 / cam.zoom, isShown = recordSight(layerView()); for (let k = pois.length - 1; k >= 0; k--) { const p = pois[k]; if ((!isAnyTab && !poiInTab(p)) || !isShown('pois', p)) continue; if (Math.hypot(p.x - mx, p.y - my) <= tol) return k; } return -1; }
function hitPlot(mx, my){ for (let k = plots.length - 1; k >= 0; k--) if (pointInPoly(mx, my, plots[k].pts)) return k; return -1; }
/* ---------- lakes: an outline with a water level; the basin is dug below the level and rises to the shore ---------- */
const LAKE_TYPE = {id: 'lake', name: 'Озеро', color: '#3a77ab'};
const LAKE_DEPTH_M = 6; // default depth of the basin below the water level, metres
// the level a lake fills to: the lowest point of its rim
function lakeAutoLevel(pts, exact){
  let lo = Infinity;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length], L = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let s = 0; s <= L; s++) { const x = a[0] + (b[0] - a[0]) * s / L, y = a[1] + (b[1] - a[1]) * s / L; lo = Math.min(lo, elev[clamp(Math.round(y), 0, N - 1) * N + clamp(Math.round(x), 0, N - 1)]); }
  }
  return Number.isFinite(lo) ? (exact ? lo : Math.round(lo)) : 0;
}
// Pixels inside the outline and each one's distance to the shore, in pixels. The box is the outline's bounding box,
// widened by `pad` pixels; with a pad, `out` is the distance of an outside pixel from the shore.
function lakeMask(pts, pad = 0){
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
  const px0 = Math.floor(a), py0 = Math.floor(b), px1 = Math.ceil(c), py1 = Math.ceil(d);
  const x0 = clamp(px0 - pad, 0, N - 1), y0 = clamp(py0 - pad, 0, N - 1), x1 = clamp(px1 + pad, 0, N - 1), y1 = clamp(py1 + pad, 0, N - 1);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, inside = new Uint8Array(w * h), dist = new Float32Array(w * h);
  // Scanline even-odd fill. The outline of a natural basin can have thousands of corners.
  for (let y = Math.max(y0, py0); y <= Math.min(y1, py1); y++) {
    const cuts=[];
    for(let k=0,j=pts.length-1;k<pts.length;j=k++){
      const [ax,ay]=pts[j], [bx,by]=pts[k];
      if((ay>y+0.5)!==(by>y+0.5)) cuts.push(Math.ceil(ax+(bx-ax)*(y+0.5-ay)/(by-ay)-0.5));
    }
    cuts.sort((a,b)=>a-b);
    const offset=(y-y0)*w;
    for(let k=0;k+1<cuts.length;k+=2)inside.fill(1,offset+clamp(cuts[k]-x0,0,w),offset+clamp(cuts[k+1]-x0,0,w));
  }
  // two-pass chamfer distance transform: `on` picks the pixels that get a distance, the others are the zero set
  const chamfer = (D, on) => {
    for (let i = 0; i < D.length; i++) D[i] = inside[i] === on ? 1e9 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (inside[i] !== on) continue; let v = D[i];
      if (x > 0) v = Math.min(v, D[i - 1] + 1); if (y > 0) { v = Math.min(v, D[i - w] + 1); if (x > 0) v = Math.min(v, D[i - w - 1] + 1.414); if (x < w - 1) v = Math.min(v, D[i - w + 1] + 1.414); } D[i] = v; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (inside[i] !== on) continue; let v = D[i];
      if (x < w - 1) v = Math.min(v, D[i + 1] + 1); if (y < h - 1) { v = Math.min(v, D[i + w] + 1); if (x < w - 1) v = Math.min(v, D[i + w + 1] + 1.414); if (x > 0) v = Math.min(v, D[i + w - 1] + 1.414); } D[i] = v; }
    return D;
  };
  chamfer(dist, 1);
  return {x0, y0, x1, y1, w, h, inside, dist, out: pad ? chamfer(new Float32Array(w * h), 0) : null};
}
// the lowest ground inside the outline
function lakeFloor(pts, M = lakeMask(pts)){
  let lo = Infinity;
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) if (M.inside[y * M.w + x]) lo = Math.min(lo, elev[(M.y0 + y) * N + M.x0 + x]);
  return Number.isFinite(lo) ? lo : lakeAutoLevel(pts);
}
// the share of the outlined area that is under water
function lakeCover(l){
  const M = lakeMask(l.pts); let n = 0, w = 0;
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) if (M.inside[y * M.w + x]) { n++; if (elev[(M.y0 + y) * N + M.x0 + x] < l.level) w++; }
  return n ? w / n : 0;
}
// A new lake. The whole outlined area becomes water: its surface stands at the lowest point of the area, the ground
// inside is dug below it and the ground around is cut back to gentle banks (carveLake). With `flood` the relief is left
// alone instead: the surface stands `depth` metres above the lowest ground and covers only what lies below it.
function makeLake(pts, o = {}){
  const depth = o.depth ?? LAKE_DEPTH_M, floor = lakeFloor(pts);
  const l = {name: o.name || `Озеро ${lakes.length + 1}`, pts, level: o.level ?? (o.flood ? +(floor + depth).toFixed(1) : Math.floor(Math.min(floor, lakeAutoLevel(pts, true)) * 10) / 10), depth};
  lakes.push(l); const M = o.flood ? lakeMask(pts) : carveLake(l, o.bank); rebuildLakes();
  return {lake: l, M};
}
// redraws the map under a lake after its level changed
function lakeDirty(l){ let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of l.pts) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } markDirty(Math.floor(a) - 1, Math.floor(b) - 1, Math.ceil(c) + 2, Math.ceil(d) + 2); needsDraw = true; }
const LAKE_BANK_DEG = 30; // default steepness of the banks cut around a lake
// Digs the lake. Inside the outline the ground drops below the water level, deeper away from the shore. Outside it
// the ground is cut back to a bank that starts as a beach and then rises no steeper than `bankDeg`, so a lake drawn
// on a slope gets shores instead of sheer walls. Returns the mask of the box that changed.
function carveLake(l, bankDeg = LAKE_BANK_DEG){
  const s = Math.tan(clamp(bankDeg, 5, 80) * Math.PI / 180) * mppNow(), depth = l.depth ?? LAKE_DEPTH_M, ramp = 6;
  let top = -Infinity; for (let i = 0; i < elev.length; i++) if (elev[i] > top) top = elev[i];
  const M = lakeMask(l.pts, clamp(Math.ceil((top - l.level) / s) + 4, 2, N));
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) { const k = y * M.w + x, i = (M.y0 + y) * N + M.x0 + x;
    const d = M.out[k], t = M.inside[k] ? l.level - depth * Math.min(1, M.dist[k] / ramp) : l.level + s * d * d / (d + 3);
    if (elev[i] > t) elev[i] = t; }
  return M;
}
// the water level of every pixel inside a lake's outline (NaN elsewhere): rendering shows water where the ground is below it
function rebuildLakes(){
  if (!lakes.length || !N) { lakeLvl = null; return; }
  lakeLvl = lakeLevels(lakes);
}
/** Water level per pixel of some lakes, NaN outside them. */
function lakeLevels(list) {
  const levels = new Float32Array(N * N).fill(NaN);
  for (const {pts, level} of list) {
    const M = lakeMask(pts);
    for (let y = 0; y < M.h; y++)
      for (let x = 0; x < M.w; x++)
        if (M.inside[y * M.w + x]) levels[(M.y0 + y) * N + M.x0 + x] = level;
  }
  return levels;
}
/* ---------- vegetation: zones with their own tree density, species, grass and bush; biomes give the defaults ---------- */
const VEG_TYPE = {id: 'veg', name: 'Растительность', color: '#4f8f3a'};
// a biome's vegetation: the default, with the map's own per-biome override on top
function vegOfBiome(id){ return Object.assign({}, VEG_DEFAULTS[id] || VEG_DEFAULTS.glacier, vegBiome[id] || {}); }
// species shares as fractions that add up to 1 (all zero stays zero)
function normSpecies(share){ const s = share.reduce((a, b) => a + b, 0) || 1; return {conifer: +(share[0] / s).toFixed(3), broadleaf: +(share[1] / s).toFixed(3), palm: +(share[2] / s).toFixed(3), acacia: +(share[3] / s).toFixed(3)}; }
// what world.json carries per biome
function vegExport(id){ const v = vegOfBiome(id); return {trees_per_ha: +v.perHa.toFixed(2), species: normSpecies(v.share), tree_scale: [v.sMin, v.sMax], grass: +v.grass.toFixed(3), bush: +v.bush.toFixed(3)}; }
function hitVeg(mx, my){ for (let k = vegZones.length - 1; k >= 0; k--) if (pointInPoly(mx, my, vegZones[k].pts)) return k; return -1; }
// fills the zone's biome inside its outline (land only), so a whole climate belt is painted at once
function paintZoneBiome(z){
  const t = ZONE_TYPES.find(q => q.id === z.type); if (!t || !t.biome) return;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of z.pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
  const x0 = clamp(Math.floor(a), 0, N - 1), x1 = clamp(Math.ceil(c), 0, N - 1), y0 = clamp(Math.floor(b), 0, N - 1), y1 = clamp(Math.ceil(d), 0, N - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * N + x; if (elev[i] >= seaLevel() && isInArea(x + 0.5, y + 0.5, z)) biome[i] = t.biome; }
  markDirty(x0, y0, x1 + 1, y1 + 1);
}
function hitRegion(mx, my){ for (let k = docs.regions.length - 1; k >= 0; k--) { const r = docs.regions[k].rect; if (mx >= r.x && my >= r.y && mx <= r.x + r.size && my <= r.y + r.size) return k; } return -1; }

