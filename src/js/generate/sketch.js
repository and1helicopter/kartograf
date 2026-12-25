/* ================= Sketch: a hand-drawn plan → a map of points → the model ================= */
// Stage 1 «Эскиз»: land outlined by hand on paper, labelled marks for forests, mountains, towns, strokes for ridges, rivers, roads.
// Stage 2 «Карта точек»: the same marks over a flat colour plan of what the generator will read; everything stays editable.
// Stage 3 «Модель»: the plan becomes classes → worldFromClasses (relief + erosion) → rivers, biomes, places, zones.
const SK_AREA = [
  {id: 'forest', name: 'Лес', col: '#5f8f55'}, {id: 'meadow', name: 'Луга', col: '#a9c98a'}, {id: 'desert', name: 'Пустыня', col: '#e2c08c'},
  {id: 'swamp', name: 'Болото', col: '#7f9a72'}, {id: 'hills', name: 'Холмы', col: '#b7be80'}, {id: 'mountains', name: 'Горы', col: '#a59a8a'},
  {id: 'highmtn', name: 'Высокие горы', col: '#8f8679'}, {id: 'snow', name: 'Снега', col: '#eef1f2'}, {id: 'lake', name: 'Озеро', col: '#7fb2c9'},
  {id: 'plateau', name: 'Плато', col: '#c8b88f'},
];
const SK_POINT = [
  {id: 'city', name: 'Город'}, {id: 'village', name: 'Деревня'}, {id: 'port', name: 'Порт'}, {id: 'castle', name: 'Замок'}, {id: 'ruins', name: 'Руины'},
  {id: 'temple', name: 'Храм'}, {id: 'cave', name: 'Пещера'}, {id: 'peak', name: 'Вершина'}, {id: 'text', name: 'Подпись'},
];
const SK_RIDGE = [{id: 'hills', name: 'Холмы'}, {id: 'mtn', name: 'Горы'}, {id: 'high', name: 'Высокие, снег'}];
const SK_CLS_RGB = [[127, 178, 201], [226, 192, 140], [169, 201, 138], [95, 143, 85], [165, 154, 138], [244, 244, 242]];
const skKind = (id) => SK_AREA.find(k => k.id === id) || SK_POINT.find(k => k.id === id) || {id, name: id};
const skIsArea = (id) => SK_AREA.some(k => k.id === id);
const skBrush = {kind: 'forest', r: 0.06, ridgeH: 'mtn', ridgeW: 0.07, riverW: 0, label: '', valleyW: 0.05, gorgeW: 0.012, lineRiver: true};
let skStroke = null, skDrag = null, skSel = -1, skUndoStack = [], skRedoStack = [];
const skCache = {land: null, coast: null, plan: null};
function inSketch(){ return !!(sketch && sketch.stage !== 'model' && active && active.kind === 'world'); }
const skDefaultRiverW = () => Math.round(clamp(meta.km * 1000 / 800, 8, 220));
const r1 = (p) => [+p[0].toFixed(1), +p[1].toFixed(1)];

function skData(){ return JSON.stringify({land: sketch.land, marks: sketch.marks, lines: sketch.lines}); }
function skPush(){ skUndoStack.push(skData()); if (skUndoStack.length > 150) skUndoStack.shift(); skRedoStack.length = 0; updUndo(); }
function skUndoStep(dir){
  const from = dir < 0 ? skUndoStack : skRedoStack, to = dir < 0 ? skRedoStack : skUndoStack; if (!from.length) return;
  to.push(skData()); Object.assign(sketch, JSON.parse(from.pop())); skSel = -1; skChanged(); renderToolBody(); updUndo();
}
function skChanged(live){
  skCache.land = null; skCache.coast = null; skCache.plan = null; needsDraw = true;
  if (!live) { scheduleSave(); if (tool !== 'sk_mark' || !skDrag) renderSkCounts(); }
}
function renderSkCounts(){ const el = $('skCounts'); if (el && sketch) el.textContent = skCountText(); }
function skCountText(){
  const a = sketch.marks.filter(m => skIsArea(m.kind)).length, p = sketch.marks.length - a, L = (k) => sketch.lines.filter(l => l.kind === k).length;
  return `Суша: ${sketch.land.filter(l => !l.cut).length} · вода: ${sketch.land.filter(l => l.cut).length} · областей ${a} · мест ${p} · хребтов ${L('ridge')} · долин ${L('valley')} · ущелий ${L('gorge')} · рек ${L('river')} · дорог ${L('road')}`;
}

function syncSketchUI(){
  const sk = inSketch();
  if(sk)space='sketch';else if(space==='sketch')space='map';
  $('tabsRow').hidden = sk; $('showStructRow').hidden = sk; $('skSteps').hidden = !sk;
  $('skBack').hidden = !(sketch && !sk && active && active.kind === 'world');
  if (sk && tab !== 'sketch') { savedMode=mode2d; tab = 'sketch'; tool = lastTool.sketch || 'sk_land'; if (view !== 'map') setView('map'); }
  else if (!sk && tab === 'sketch') { tab = 'nature'; tool = lastTool.nature; $('tabNature').setAttribute('aria-selected', 'true'); $('tabStruct').setAttribute('aria-selected', 'false'); }
  if(sketch && !sk)sketch.fromMap=true;
  if (sk) $('skSteps').querySelectorAll('button').forEach(b => b.setAttribute('aria-current', b.dataset.step === sketch.stage ? 'step' : 'false'));
  // The top navigation always provides a way back to the current terrain.
  syncStudio();
  if (typeof syncMapOpts === 'function') syncMapOpts();
  cv.style.cursor = tool === 'hand' ? 'grab' : 'crosshair';
  renderRail(); renderToolBody(); renderProps(); updUndo(); needsDraw = true;
}
function setSkStage(st){
  if (!sketch) return;
  if (st === 'model') { buildFromSketch(); return; }
  if (st === 'points' && !sketch.land.some(l => !l.cut) && !sketch.lines.some(l => l.kind === 'ridge') && !sketch.marks.some(m => m.kind === 'mountains' || m.kind === 'highmtn')) { toast('Сначала обведите сушу: инструмент «Суша» (L)'); return; }
  sketch.stage = st; skSel = -1; skStroke = null; skDrag = null; skCache.plan = null; syncSketchUI(); scheduleSave();
}

/* --- hit tests and pointer --- */
function distToPolyline(px, py, pts){
  let best = Infinity;
  for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1]; const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1) : 0; const d = Math.hypot(px - ax - dx * t, py - ay - dy * t); if (d < best) best = d; }
  return best;
}
function skHit(mx, my, marksOnly){
  const tol = 9 / cam.zoom; let bestArea = -1, bestR = Infinity;
  for (let k = sketch.marks.length - 1; k >= 0; k--) { const m = sketch.marks[k], d = Math.hypot(m.x - mx, m.y - my);
    if (d <= tol) return {type: 'mark', k};
    if (skIsArea(m.kind) && d <= m.r && m.r < bestR) { bestR = m.r; bestArea = k; } }
  if (bestArea >= 0) return {type: 'mark', k: bestArea};
  if (marksOnly) return null;
  for (let k = sketch.lines.length - 1; k >= 0; k--) { const l = sketch.lines[k]; const w = l.kind === 'ridge' || l.kind === 'valley' ? (l.w || 0) / 2 : 0; if (distToPolyline(mx, my, l.pts) <= Math.max(tol, w)) return {type: 'line', k}; }
  for (let k = sketch.land.length - 1; k >= 0; k--) if (pointInPoly(mx, my, sketch.land[k].pts)) return {type: 'land', k};
  return null;
}
function skDown(e, mx, my){
  const inMap = mx >= 0 && my >= 0 && mx <= N && my <= N;
  if (tool === 'sk_erase') {
    const h = skHit(mx, my); if (!h) return; skPush();
    if (h.type === 'mark') sketch.marks.splice(h.k, 1); else if (h.type === 'line') sketch.lines.splice(h.k, 1); else sketch.land.splice(h.k, 1);
    skSel = -1; skChanged(); renderToolBody(); return;
  }
  if (tool === 'sk_mark') {
    const h = skHit(mx, my, true);
    if (h) { const m = sketch.marks[h.k]; skSel = h.k; skDrag = {mode: 'move', k: h.k, dx: m.x - mx, dy: m.y - my, pushed: false}; renderToolBody(); needsDraw = true; return; }
    if (!inMap) return;
    skPush(); const area = skIsArea(skBrush.kind);
    sketch.marks.push({kind: skBrush.kind, x: +mx.toFixed(1), y: +my.toFixed(1), r: area ? +(skBrush.r * N).toFixed(1) : 0, label: skBrush.label.trim()}); skBrush.label = '';
    skSel = sketch.marks.length - 1; skDrag = {mode: area ? 'size' : 'move', k: skSel, x0: mx, y0: my, dx: 0, dy: 0, pushed: true};
    skChanged(); renderToolBody(); return;
  }
  if (!inMap) return;
  skStroke = {tool, pts: [[clamp(mx, 0, N), clamp(my, 0, N)]]}; needsDraw = true;
}
function skMove(e, mx, my){
  if (skStroke) { const l = skStroke.pts[skStroke.pts.length - 1]; if (Math.hypot(mx - l[0], my - l[1]) * cam.zoom > 3) skStroke.pts.push([clamp(mx, 0, N), clamp(my, 0, N)]); needsDraw = true; return; }
  if (skDrag && (e.buttons & 1)) {
    const m = sketch.marks[skDrag.k]; if (!m) return;
    if (!skDrag.pushed) { skPush(); skDrag.pushed = true; }
    if (skDrag.mode === 'size') { const d = Math.hypot(mx - skDrag.x0, my - skDrag.y0); if (d * cam.zoom > 6) m.r = +Math.max(2, d).toFixed(1); }
    else { m.x = +clamp(mx + skDrag.dx, 0, N).toFixed(1); m.y = +clamp(my + skDrag.dy, 0, N).toFixed(1); }
    skChanged(true);
  }
}
function skUp(){
  if (skStroke) { const s = skStroke; skStroke = null; skFinishStroke(s); }
  if (skDrag) { const m = sketch.marks[skDrag.k]; if (skDrag.mode === 'size' && m) skBrush.r = m.r / N; const moved = skDrag.pushed; skDrag = null; if (moved) { skChanged(); renderToolBody(); } }
}
function skFinishStroke(s){
  let pts = s.pts; if (pts.length < 2) return;
  let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  if (len * cam.zoom < 8) return;
  pts = thinPts(pts, Math.max(0.4, 2.5 / cam.zoom));
  if (s.tool === 'sk_land' || s.tool === 'sk_sea') {
    if (pts.length < 3) return;
    skPush(); sketch.land.push({pts: chaikin(pts, 1).map(r1), cut: s.tool === 'sk_sea'});
  } else {
    const kind = {sk_ridge: 'ridge', sk_river: 'river', sk_road: 'road', sk_valley: 'valley', sk_gorge: 'gorge'}[s.tool]; if (!kind) return;
    skPush(); const L = {kind, pts: chaikin(pts, 2).map(r1), label: skBrush.label.trim()};
    if (kind === 'ridge') { L.h = skBrush.ridgeH; L.w = +(skBrush.ridgeW * N).toFixed(1); }
    if (kind === 'valley' || kind === 'gorge') { L.w = +((kind === 'valley' ? skBrush.valleyW : skBrush.gorgeW) * N).toFixed(1); L.river = skBrush.lineRiver; }
    if (kind === 'river') L.w = skBrush.riverW || skDefaultRiverW();
    sketch.lines.push(L); skBrush.label = ''; renderToolBody();
  }
  skChanged();
}

/* --- drawing: paper sketch and the map of points --- */
let skHatch = null;
function skLandCanvas(){
  if (skCache.land) return skCache.land;
  const M = Math.min(N, 1024), s = M / N, c = document.createElement('canvas'); c.width = c.height = M; const g = c.getContext('2d');
  g.fillStyle = '#f4ead1';
  for (const L of sketch.land) { g.globalCompositeOperation = L.cut ? 'destination-out' : 'source-over'; g.beginPath(); L.pts.forEach(([x, y], k) => k ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)); g.closePath(); g.fill(); }
  if (!skHatch) { const h = document.createElement('canvas'); h.width = h.height = 10; const hg = h.getContext('2d'); hg.strokeStyle = 'rgba(110,92,64,.22)'; hg.lineWidth = 1; hg.beginPath(); hg.moveTo(0, 10); hg.lineTo(10, 0); hg.stroke(); skHatch = h; }
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = g.createPattern(skHatch, 'repeat'); g.fillRect(0, 0, M, M);
  g.globalCompositeOperation = 'source-over'; skCache.land = c; return c;
}
function skCoast(){
  if (skCache.coast) return skCache.coast;
  const M = 256, c = document.createElement('canvas'); c.width = c.height = M; const g = c.getContext('2d'); g.drawImage(skLandCanvas(), 0, 0, M, M);
  const a = g.getImageData(0, 0, M, M).data, n2 = M + 2, F = new Float32Array(n2 * n2);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) F[(y + 1) * n2 + x + 1] = a[(y * M + x) * 4 + 3] / 255;
  const k = N / M; skCache.coast = contourLines(F, n2, 0.5, () => true).filter(L => L.length > 3).map(L => L.map(([x, y]) => [(x - 1 + 0.5) * k, (y - 1 + 0.5) * k]));
  return skCache.coast;
}
// the generator's reading of the sketch: water, desert, green, forest, rock, snow — plus a hills field
let skNoiseC = {key: ''};
function skNoise(seed, w){
  const key = seed + ':' + w; if (skNoiseC.key === key) return skNoiseC;
  const g = gradNoise(seed * 7 + 3), a = new Float32Array(w * w), b = new Float32Array(w * w), c = new Float32Array(w * w);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = y * w + x, u = x / w * 9, v = y / w * 9; a[i] = g.fbm(u, v, 3); b[i] = g.fbm(u + 17.3, v + 4.1, 3); c[i] = g.fbm(u * 2.3 + 8.8, v * 2.3 + 1.7, 3); }
  skNoiseC = {key, a, b, c}; return skNoiseC;
}
function sketchRaster(sk, Nsk, w, seed, S){
  const s = w / Nsk, nz = skNoise(seed, w), rough = sk.opt.rough ?? 0.5, W2 = w * w, mppW = (S || 60000) / w;
  const c = document.createElement('canvas'); c.width = c.height = w; const g = c.getContext('2d'); g.fillStyle = '#fff';
  for (const L of sk.land) { g.globalCompositeOperation = L.cut ? 'destination-out' : 'source-over'; g.beginPath(); L.pts.forEach(([x, y], k) => k ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)); g.closePath(); g.fill(); }
  const A = g.getImageData(0, 0, w, w).data, cls = new Uint8Array(W2), hills = new Float32Array(W2), amp = new Float32Array(W2), swamp = new Float32Array(W2), meadow = new Float32Array(W2), plat = new Float32Array(W2), masks = [];
  // coastline: the hand-drawn outline, warped by noise so it does not look traced with a compass
  const wamp = (1.5 + rough * 12) * w / 512;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, sx = clamp(Math.round(x + nz.a[i] * wamp), 0, w - 1), sy = clamp(Math.round(y + nz.b[i] * wamp), 0, w - 1);
    cls[i] = A[(sy * w + sx) * 4 + 3] / 255 + nz.c[i] * 0.35 * rough > 0.5 ? 2 : 0;
  }
  const wob = 0.25 + 0.5 * rough;
  const paint = (cx, cy, r, f) => {
    const x0 = Math.max(0, Math.floor(cx - r * 1.6)), x1 = Math.min(w - 1, Math.ceil(cx + r * 1.6)), y0 = Math.max(0, Math.floor(cy - r * 1.6)), y1 = Math.min(w - 1, Math.ceil(cy + r * 1.6));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x, d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r * (1 + wob * nz.c[i]); if (d < 1) f(i, d); }
  };
  for (const kind of ['plateau', 'meadow', 'forest', 'desert', 'swamp', 'hills', 'snow', 'mountains', 'highmtn', 'lake'])
    for (const m of sk.marks) {
      if (m.kind !== kind) continue;
      const mk = m.label ? new Uint8Array(W2) : null; if (mk) masks.push({m, mask: mk});
      const a = clamp(m.r * 2 * s * mppW / 9000, 0.3, 1);
      paint(m.x * s, m.y * s, Math.max(1, m.r * s), (i, d) => {
        const land = cls[i] !== 0;
        if (mk && (land || kind === 'mountains' || kind === 'highmtn' || kind === 'lake')) mk[i] = 1;
        if (kind === 'mountains' || kind === 'highmtn') amp[i] = Math.max(amp[i], a); else if (kind === 'swamp' && land) swamp[i] = 1; else if (kind === 'meadow' && land) meadow[i] = 1;
        if (kind === 'forest') { if (land) cls[i] = 3; } else if (kind === 'desert') { if (land) cls[i] = 1; }
        else if (kind === 'meadow' || kind === 'swamp') { if (land) cls[i] = 2; } else if (kind === 'snow') { if (land) cls[i] = 5; }
        else if (kind === 'hills') { if (land) hills[i] = Math.max(hills[i], smooth(1 - d)); }
        else if (kind === 'plateau') { if (land) { plat[i] = Math.max(plat[i], smooth((1 - d) / 0.35)); if (cls[i] === 0 || cls[i] === 2) cls[i] = 2; } }
        else if (kind === 'mountains') cls[i] = 4; else if (kind === 'highmtn') cls[i] = d < 0.42 ? 5 : 4; else if (kind === 'lake') cls[i] = 0;
      });
    }
  for (const l of sk.lines) {
    if (l.kind !== 'ridge' || l.pts.length < 2) continue;
    const half = Math.max(1, (l.w || Nsk * 0.04) * s / 2), pts = l.pts.map(p => [p[0] * s, p[1] * s]), a = clamp(half * 2 * mppW / 9000, 0.3, 1);
    const mk = l.label ? new Uint8Array(W2) : null; if (mk) masks.push({l, mask: mk});
    let x0 = w, y0 = w, x1 = 0, y1 = 0; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 = Math.max(0, Math.floor(x0 - half * 1.6)); y0 = Math.max(0, Math.floor(y0 - half * 1.6)); x1 = Math.min(w - 1, Math.ceil(x1 + half * 1.6)); y1 = Math.min(w - 1, Math.ceil(y1 + half * 1.6));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x, d = distToPolyline(x + 0.5, y + 0.5, pts) / half * (1 + wob * nz.c[i]); if (d >= 1) continue;
      if (mk) mk[i] = 1; if (l.h !== 'hills') amp[i] = Math.max(amp[i], a);
      if (l.h === 'hills') { hills[i] = Math.max(hills[i], smooth(1 - d)); if (!cls[i]) cls[i] = 2; }
      else if (l.h === 'high') cls[i] = d < 0.38 ? 5 : 4; else cls[i] = 4;
    }
  }
  // foothills: how far the ground keeps rising toward the mountains (the «Предгорья» setting)
  const fo = sk.opt.foot ?? 0.55, mm = new Uint8Array(W2); let anyM = false; for (let i = 0; i < W2; i++) if (cls[i] === 4 || cls[i] === 5) { mm[i] = 1; anyM = true; }
  const foot = new Float32Array(W2);
  if (anyM && fo > 0) { const dM = distanceField(mm, w), Lf = (4 + 56 * fo) * w / 512; for (let i = 0; i < W2; i++) foot[i] = mm[i] ? 1 : clamp(Math.exp(-dM[i] / Lf) * (0.8 + 0.45 * nz.c[i]), 0, 1); }
  return {cls, hills, amp, swamp, meadow, plat, foot, masks};
}
function skPlanCanvas(){
  if (skCache.plan) return skCache.plan;
  const w = 512, R = sketchRaster(sketch, N, w, sketch.opt.seed, meta.km * 1000), c = document.createElement('canvas'); c.width = c.height = w;
  const g = c.getContext('2d'), img = g.createImageData(w, w), d = img.data;
  for (let i = 0; i < w * w; i++) { let [r, gg, b] = SK_CLS_RGB[R.cls[i]]; const hl = R.hills[i] * 0.55; if (hl > 0) { r = lerp(r, 176, hl); gg = lerp(gg, 178, hl); b = lerp(b, 116, hl); }
    const land = R.cls[i] === 1 || R.cls[i] === 2 || R.cls[i] === 3, fo = land ? R.foot[i] * 0.5 : 0, pl = R.plat[i] * 0.65;
    if (fo > 0) { r = lerp(r, 168, fo); gg = lerp(gg, 156, fo); b = lerp(b, 120, fo); } if (pl > 0) { r = lerp(r, 200, pl); gg = lerp(gg, 184, pl); b = lerp(b, 143, pl); }
    d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); skCache.plan = c; return c;
}
const SK_INK = '#4b4034';
function skSymbol(kind, x, y, s){
  const c = ctx; c.beginPath();
  switch (kind) {
    case 'forest': c.moveTo(x, y + s * 0.9); c.lineTo(x, y + s * 0.2); c.stroke(); c.beginPath(); c.arc(x, y - s * 0.15, s * 0.55, 0, Math.PI * 2); c.fillStyle = 'rgba(105,140,86,.75)'; c.fill(); c.stroke(); return;
    case 'meadow': c.moveTo(x - s * 0.5, y - s * 0.3); c.lineTo(x - s * 0.15, y + s * 0.3); c.lineTo(x + s * 0.1, y - s * 0.4); c.moveTo(x + s * 0.2, y - s * 0.2); c.lineTo(x + s * 0.4, y + s * 0.3); c.lineTo(x + s * 0.6, y - s * 0.3); c.stroke(); return;
    case 'desert': for (const [dx, dy] of [[-0.4, 0.1], [0.1, -0.3], [0.35, 0.3]]) { c.moveTo(x + dx * s + 1.2, y + dy * s); c.arc(x + dx * s, y + dy * s, 1.2, 0, Math.PI * 2); } c.fillStyle = '#9a7848'; c.fill(); return;
    case 'swamp': c.moveTo(x - s * 0.6, y + s * 0.3); c.lineTo(x + s * 0.6, y + s * 0.3); for (const dx of [-0.3, 0, 0.3]) { c.moveTo(x + dx * s, y + s * 0.3); c.lineTo(x + dx * s * 1.3, y - s * 0.35); } c.stroke(); return;
    case 'hills': c.arc(x, y + s * 0.4, s * 0.7, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); return;
    case 'plateau': c.moveTo(x - s * 0.85, y + s * 0.4); c.lineTo(x - s * 0.45, y - s * 0.25); c.lineTo(x + s * 0.45, y - s * 0.25); c.lineTo(x + s * 0.85, y + s * 0.4); c.fillStyle = 'rgba(232,220,190,.9)'; c.fill(); c.stroke();
      c.beginPath(); for (const dx of [-0.6, -0.35, 0.35, 0.6]) { c.moveTo(x + dx * s, y + s * 0.05); c.lineTo(x + dx * s * 1.15, y + s * 0.35); } c.stroke(); return;
    case 'snow': for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; c.moveTo(x - Math.cos(a) * s * 0.45, y - Math.sin(a) * s * 0.45); c.lineTo(x + Math.cos(a) * s * 0.45, y + Math.sin(a) * s * 0.45); } c.strokeStyle = '#6f88a0'; c.stroke(); c.strokeStyle = SK_INK; return;
    case 'mountains': case 'highmtn': {
      c.moveTo(x - s * 0.8, y + s * 0.5); c.lineTo(x, y - s * 0.7); c.lineTo(x + s * 0.8, y + s * 0.5); c.fillStyle = 'rgba(244,234,209,.9)'; c.fill(); c.stroke();
      c.beginPath(); c.moveTo(x, y - s * 0.7); c.lineTo(x + s * 0.3, y + s * 0.5); c.moveTo(x + s * 0.12, y - s * 0.3); c.lineTo(x + s * 0.5, y + s * 0.45); c.stroke();
      if (kind === 'highmtn') { c.beginPath(); c.moveTo(x - s * 0.28, y - s * 0.28); c.lineTo(x, y - s * 0.7); c.lineTo(x + s * 0.28, y - s * 0.28); c.lineTo(x + s * 0.1, y - s * 0.38); c.lineTo(x - s * 0.08, y - s * 0.25); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.stroke(); }
      return; }
  }
}
function skScatter(m, k, count){ const rnd = seeded(k * 7919 + Math.round(m.x * 13 + m.y * 7)); const out = []; for (let q = 0; q < count; q++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.82; out.push([Math.cos(a) * r, Math.sin(a) * r]); } return out; }
function skLabel(text, x, y, opts){
  ctx.font = opts.font; ctx.textAlign = opts.align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5; ctx.strokeStyle = opts.halo || 'rgba(244,236,214,.92)'; ctx.strokeText(text, x, y); ctx.fillStyle = opts.color || SK_INK; ctx.fillText(text, x, y);
}
function drawSketch(overlay=false){
  const Z = cam.zoom, X0 = cam.x, Y0 = cam.y, S = N * Z, plan = sketch.stage === 'points';
  const sp = (p) => [X0 + p[0] * Z, Y0 + p[1] * Z];
  ctx.save();
  if (plan) { ctx.imageSmoothingEnabled = true; ctx.drawImage(skPlanCanvas(), X0, Y0, S, S); }
  else {
    if(!overlay){ctx.fillStyle = '#dbe5e4'; ctx.fillRect(X0, Y0, S, S);}else ctx.globalAlpha=.32;
    ctx.imageSmoothingEnabled = true; ctx.drawImage(skLandCanvas(), X0, Y0, S, S);
    if(overlay)ctx.globalAlpha=1;
    if(!overlay&&$('trace').checked){ctx.globalAlpha=.32;ctx.drawImage(base,X0,Y0,S,S);ctx.globalAlpha=1;}
    ctx.strokeStyle = 'rgba(90,80,64,.09)'; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 1; k < 8; k++) { const v = k / 8 * S; ctx.moveTo(X0 + v, Y0); ctx.lineTo(X0 + v, Y0 + S); ctx.moveTo(X0, Y0 + v); ctx.lineTo(X0 + S, Y0 + v); } ctx.stroke();
    ctx.strokeStyle = SK_INK; ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const L of skCoast()) { ctx.beginPath(); L.forEach((p, k) => { const [x, y] = sp(p); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }
  }
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.strokeRect(X0 - 0.5, Y0 - 0.5, S + 1, S + 1);
  ctx.beginPath(); ctx.rect(X0, Y0, S, S); ctx.clip();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // lines: ridges as chains of peaks, rivers, roads
  for (const l of sketch.lines) {
    const pts = l.pts.map(sp); if (pts.length < 2) continue;
    const path = () => { ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); };
    if (l.kind === 'river') { path(); ctx.setLineDash([]); ctx.strokeStyle = plan ? '#2f6f9f' : '#3f74a3'; ctx.lineWidth = Math.max(1.8, Math.min(6, (l.w || 50) / mppNow() * Z)); ctx.stroke(); }
    else if (l.kind === 'road') { path(); ctx.setLineDash([7, 5]); ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]); }
    else if (l.kind === 'valley') {
      // a valley: a pale band the width it was drawn, its floor line, the river if it has one
      path(); ctx.strokeStyle = plan ? 'rgba(150,176,112,.55)' : 'rgba(150,170,110,.28)'; ctx.lineWidth = Math.max(6, (l.w || 20) * Z); ctx.stroke();
      path(); ctx.strokeStyle = 'rgba(75,64,52,.55)'; ctx.setLineDash([2, 5]); ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
      if (l.river !== false) { path(); ctx.strokeStyle = plan ? '#2f6f9f' : '#3f74a3'; ctx.lineWidth = 1.6; ctx.stroke(); }
    } else if (l.kind === 'gorge') {
      // a gorge: dark line with ticks on both sides, like rock walls on a hiking map
      const half = clamp((l.w || 8) * Z / 2, 3, 12); path(); ctx.strokeStyle = SK_INK; ctx.lineWidth = 2.2; ctx.stroke(); ctx.beginPath(); let acc = 3;
      for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.hypot(bx - ax, by - ay); if (L < 0.01) continue; const nx = -(by - ay) / L, ny = (bx - ax) / L;
        while (acc <= L) { const x = ax + (bx - ax) * acc / L, y = ay + (by - ay) * acc / L; ctx.moveTo(x + nx * 2, y + ny * 2); ctx.lineTo(x + nx * (2 + half), y + ny * (2 + half)); ctx.moveTo(x - nx * 2, y - ny * 2); ctx.lineTo(x - nx * (2 + half), y - ny * (2 + half)); acc += 5; }
        acc -= L; }
      ctx.lineWidth = 1.1; ctx.stroke();
      if (l.river !== false) { path(); ctx.strokeStyle = '#3f74a3'; ctx.lineWidth = 1.2; ctx.stroke(); }
    } else {
      const wpx = (l.w || 20) * Z;
      if (plan) { path(); ctx.strokeStyle = 'rgba(80,70,58,.55)'; ctx.lineWidth = 2; ctx.stroke(); }
      else { path(); ctx.strokeStyle = 'rgba(75,64,52,.25)'; ctx.lineWidth = 1; ctx.stroke(); }
      const sz = clamp(wpx * 0.55, 6, 22), stepPx = sz * 1.15; let acc = stepPx / 2; ctx.strokeStyle = SK_INK; ctx.lineWidth = 1.3;
      for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.hypot(bx - ax, by - ay);
        while (acc <= L) { const t = acc / L, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; skSymbol(l.h === 'hills' ? 'hills' : l.h === 'high' ? 'highmtn' : 'mountains', x, y, sz); acc += stepPx; }
        acc -= L; }
    }
    if (l.label) { const mid = pts[Math.floor(pts.length / 2)]; skLabel(l.label, mid[0], mid[1] - 14, {font: 'italic 600 14px Georgia, "Times New Roman", serif', color: l.kind === 'river' ? '#2c5c86' : SK_INK}); }
  }
  // marks
  sketch.marks.forEach((m, k) => {
    const [x, y] = sp([m.x, m.y]), sel = k === skSel, def = skKind(m.kind), name = m.label || def.name;
    if (skIsArea(m.kind)) {
      const r = m.r * Z;
      if (m.kind === 'lake' && !plan) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(160,196,212,.85)'; ctx.fill(); ctx.strokeStyle = SK_INK; ctx.lineWidth = 1.4; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.setLineDash(plan ? [] : [5, 5]);
      ctx.strokeStyle = sel ? MAPCOL.sel : plan ? 'rgba(255,255,255,.9)' : 'rgba(75,64,52,.4)'; ctx.lineWidth = sel ? 2.4 : plan ? 1.6 : 1.2; ctx.stroke(); ctx.setLineDash([]);
      if (plan) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(40,40,40,.35)'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = def.col || '#888'; ctx.fill(); ctx.strokeStyle = '#1f1f1f'; ctx.lineWidth = 1.4; ctx.stroke(); }
      else if (m.kind !== 'lake') { const cnt = clamp(Math.round(r * r / 650), 3, 46); ctx.strokeStyle = SK_INK; ctx.lineWidth = 1.2; const sz = clamp(r / 6, 5, 11);
        for (const [dx, dy] of skScatter(m, k, cnt)) skSymbol(m.kind, x + dx * r, y + dy * r, sz); }
      skLabel(name, x, plan ? y - 13 : y, {font: (m.label ? '' : 'italic ') + `600 ${clamp(r / 4, 12, 18)}px Georgia, "Times New Roman", serif`, color: m.label ? SK_INK : 'rgba(75,64,52,.75)'});
    } else {
      if (m.kind === 'text') { skLabel(name, x, y, {font: 'italic 700 17px Georgia, "Times New Roman", serif'}); if (sel) { ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.strokeStyle = MAPCOL.sel; ctx.lineWidth = 2; ctx.stroke(); } return; }
      poiGlyph(ctx, m.kind, x, y, 6.5); ctx.fillStyle = plan ? '#fff' : '#f4ead1'; if (!NOFILL.has(m.kind)) ctx.fill(); ctx.strokeStyle = '#1f1a14'; ctx.lineWidth = 1.6; ctx.stroke();
      if (sel) { ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.strokeStyle = MAPCOL.sel; ctx.lineWidth = 2.2; ctx.stroke(); }
      skLabel(name, x + 11, y, {align: 'left', font: '600 14px Georgia, "Times New Roman", serif'});
    }
  });
  // the stroke being drawn
  if (skStroke && skStroke.pts.length > 1) {
    const t = skStroke.tool, pts = skStroke.pts.map(sp); ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (t === 'sk_land' || t === 'sk_sea') { ctx.closePath(); ctx.fillStyle = t === 'sk_land' ? 'rgba(244,234,209,.6)' : 'rgba(127,178,201,.45)'; ctx.fill(); ctx.setLineDash([6, 4]); }
    ctx.strokeStyle = t === 'sk_river' ? '#3f74a3' : t === 'sk_road' ? '#8a6a42' : SK_INK; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
  if (!overlay && !sketch.fromMap && !plan && !sketch.land.length && !sketch.marks.length && !sketch.lines.length) {
    const r = cv.getBoundingClientRect(); skLabel('Обведите сушу от руки — инструмент «Суша» (L)', r.width / 2, r.height / 2, {font: 'italic 600 20px Georgia, "Times New Roman", serif', color: 'rgba(75,64,52,.7)'});
  }
}

/* --- inspector --- */
function renderSketchBody(){
  const t = TOOLS.find(x => x.id === tool); $('toolTitle').textContent = t ? t.name : 'Эскиз';
  const body = $('toolBody'), parts = [], binds = []; const add = (r) => { parts.push(r.html); binds.push(r.bind); };
  const kmFmt = (v) => fmtLen(v * N * mppNow());
  const labelRow = (val, ph, on, onFocus) => { parts.push(`<div class="row"><label for="skLabel">Подпись</label><input id="skLabel" type="text" maxlength="40" placeholder="${ph}" value="${(val || '').replace(/"/g, '&quot;')}" class="span-rest"></div>`); binds.push(() => { $('skLabel').oninput = (e) => on(e.target.value); if (onFocus) $('skLabel').onfocus = onFocus; }); };
  if (tool === 'sk_land') parts.push('<p class="hint">Обведите сушу от руки, одним движением, контур замкнётся сам. Острова — отдельными обводками. Берег не нужно рисовать аккуратно: генератор сам сделает его изрезанным.</p>');
  if (tool === 'sk_sea') parts.push('<p class="hint">Обводка вырезает воду из суши: заливы, проливы, внутренние моря. Для небольших озёр удобнее метка «Озеро».</p>');
  if (tool === 'sk_ridge') {
    parts.push('<div class="swatches three" role="group" aria-label="Высота хребта">' + SK_RIDGE.map(h => `<button class="sw" data-rh="${h.id}" aria-pressed="${h.id === skBrush.ridgeH}"><span>${h.name}</span></button>`).join('') + '</div>');
    add(sliderRow('Ширина', 'skRW', 0.01, 0.2, 0.005, skBrush.ridgeW, kmFmt, v => skBrush.ridgeW = v));
    labelRow(skBrush.label, 'например, Драконий хребет', v => skBrush.label = v);
    parts.push('<p class="hint">Проведите линию хребта. Горы встанут вдоль неё, высокие — со снегом на гребне.</p>');
    binds.push(() => body.querySelectorAll('[data-rh]').forEach(b => b.onclick = () => { skBrush.ridgeH = b.dataset.rh; renderToolBody(); }));
  }
  if (tool === 'sk_valley' || tool === 'sk_gorge') {
    const v = tool === 'sk_valley';
    add(v ? sliderRow('Ширина', 'skVW', 0.015, 0.15, 0.005, skBrush.valleyW, kmFmt, x => skBrush.valleyW = x) : sliderRow('Ширина', 'skGW', 0.003, 0.04, 0.001, skBrush.gorgeW, kmFmt, x => skBrush.gorgeW = x));
    parts.push(`<label class="check"><input type="checkbox" id="skLR" ${skBrush.lineRiver ? 'checked' : ''}> Река по дну</label>`);
    labelRow(skBrush.label, v ? 'например, Алазанская долина' : 'например, Дарьяльское ущелье', x => skBrush.label = x);
    parts.push(v ? '<p class="hint">Широкая долина с ровным дном — между хребтами (как Алазанская) или поперёк гор. Дно опускается примерно до трети высоты окрестностей и понижается к нижнему концу линии, по нему течёт река.</p>'
      : '<p class="hint">Узкое глубокое ущелье с отвесными стенами — где река прорезает хребет (Дарьяльское, Боржомское), или каньон в плато (Мартвили, Окаце). Глубина — около половины высоты окрестных гор, на равнине — десятки метров. Дно понижается к нижнему концу.</p>');
    binds.push(() => { $('skLR').onchange = (e) => skBrush.lineRiver = e.target.checked; });
  }
  if (tool === 'sk_mark') {
    const sel = skSel >= 0 ? sketch.marks[skSel] : null, cur = sel ? sel.kind : skBrush.kind;
    parts.push('<div class="mono hint" style="margin:0">Области</div><div class="swatches two" role="group" aria-label="Область">' + SK_AREA.map(k => `<button class="sw" data-sk="${k.id}" aria-pressed="${k.id === cur}"><i style="background:${k.col}"></i><span>${k.name}</span></button>`).join('') + '</div>');
    parts.push('<div class="mono hint" style="margin:0">Места</div><div class="swatches two" role="group" aria-label="Место">' + SK_POINT.map(k => `<button class="sw" data-sk="${k.id}" aria-pressed="${k.id === cur}">${k.id === 'text' ? '<i style="background:none;font:italic 700 13px Georgia,serif;display:grid;place-items:center">Аа</i>' : `<canvas width="18" height="18" data-glyph="${k.id}" aria-hidden="true"></canvas>`}<span>${k.name}</span></button>`).join('') + '</div>');
    labelRow(sel ? sel.label : skBrush.label, skKind(cur).name, v => { if (sel) { sel.label = v; skChanged(true); scheduleSave(); } else skBrush.label = v; }, sel ? () => skPush() : null);
    if (skIsArea(cur)) add(sliderRow('Размер', 'skR', 0.01, 0.35, 0.005, sel ? sel.r / N : skBrush.r, kmFmt, v => { if (sel) { sel.r = +(v * N).toFixed(1); skChanged(true); scheduleSave(); } else skBrush.r = v; }));
    if (sel) parts.push('<div class="props-actions"><button class="btn" id="skDel">Удалить метку</button><button class="btn" id="skDesel">Новая метка</button></div>');
    parts.push(`<p class="hint">${sel ? 'Метка выбрана: тип, подпись и размер меняются здесь, перетаскивание двигает её.' : 'Щелчок ставит метку. Для областей протяните — так задаётся размер.'} Подпись необязательна: без неё на модели останется просто лес или горы, с ней — зона с этим названием.</p>`);
    binds.push(() => {
      body.querySelectorAll('[data-sk]').forEach(b => b.onclick = () => { const k = b.dataset.sk; if (sel) { skPush(); sel.kind = k; if (skIsArea(k) && !sel.r) sel.r = +(skBrush.r * N).toFixed(1); skChanged(); } else skBrush.kind = k; renderToolBody(); });
      body.querySelectorAll('canvas[data-glyph]').forEach(c => { const g = c.getContext('2d'); poiGlyph(g, c.dataset.glyph, 9, 9, 5.5); g.lineWidth = 1.4; g.strokeStyle = cssVar('--ink'); g.fillStyle = cssVar('--ink'); if (!NOFILL.has(c.dataset.glyph)) g.fill(); g.stroke(); });
      if (sel) { $('skDel').onclick = () => { skPush(); sketch.marks.splice(skSel, 1); skSel = -1; skChanged(); renderToolBody(); }; $('skDesel').onclick = () => { skSel = -1; renderToolBody(); needsDraw = true; }; }
    });
  }
  if (tool === 'sk_river') {
    add(sliderRow('Ширина', 'skRvW', 4, 400, 1, skBrush.riverW || skDefaultRiverW(), v => v + ' м', v => skBrush.riverW = v));
    parts.push('<p class="hint">Ведите от истока к устью или наоборот — направление определится по рельефу. Русло врежется в склоны и дойдёт до моря. Если рек нет совсем, генератор проложит их сам.</p>');
  }
  if (tool === 'sk_road') parts.push('<p class="hint">Дорога из эскиза попадёт на модель как есть. Без дорог можно обойтись — их удобнее вести по готовому рельефу во вкладке «Структуры».</p>');
  if (tool === 'sk_erase') parts.push('<p class="hint">Щелчок удаляет метку, линию или контур суши под курсором. Ctrl+Z возвращает.</p>');
  if (tool === 'hand') parts.push('<p class="hint">Перетаскивайте лист. Колесо — масштаб.</p>');
  // stage controls
  if (sketch.stage === 'sketch') {
    parts.push('<hr class="sep"><button class="btn primary w-full" id="skNext">Дальше: карта точек →</button><p class="hint">На карте точек видно, как генератор понял эскиз: цвета областей и все метки точками. Там же всё правится.</p>');
    binds.push(() => { $('skNext').onclick = () => setSkStage('points'); });
  } else {
    parts.push('<hr class="sep"><div class="mono hint" style="margin:0">Как читать эскиз</div>');
    add(sliderRow('Изрезанность берега', 'skRough', 0, 1, 0.05, sketch.opt.rough, v => Math.round(v * 100) + '%', v => { sketch.opt.rough = v; skCache.plan = null; needsDraw = true; scheduleSave(); }));
    add(sliderRow('Высота гор', 'skHM', 0.4, 2.5, 0.05, sketch.opt.hMul, v => '×' + v.toFixed(2), v => { sketch.opt.hMul = v; scheduleSave(); }));
    add(sliderRow('Ширина гор', 'skFoot', 0, 1, 0.05, sketch.opt.foot ?? 0.55, v => v < 0.2 ? 'узкий хребет' : v < 0.5 ? 'средняя' : v < 0.8 ? 'широкий массив' : 'горная страна', v => { sketch.opt.foot = v; skCache.plan = null; needsDraw = true; scheduleSave(); }));
    add(sliderRow('Густота рек', 'skRiv', 0, 1, 0.05, sketch.opt.rivers ?? 0.5, v => v < 0.25 ? 'только крупные' : v < 0.6 ? 'обычная' : v < 0.85 ? 'густая' : 'каждый ручей', v => { sketch.opt.rivers = v; scheduleSave(); }));
    add(sliderRow('Днища долин', 'skVal', 0, 1, 0.05, sketch.opt.valleys ?? 0.6, v => v < 0.2 ? 'узкие' : v < 0.5 ? 'средние' : v < 0.8 ? 'широкие' : 'очень широкие', v => { sketch.opt.valleys = v; scheduleSave(); }));
    parts.push('<button class="btn small" id="skCauc" title="Широкая горная страна, густая сеть долин с ровными днищами, острые гребни">Как Кавказ</button><p class="hint">Рельеф выращивают реки: каждый склон стекает в ручей, ручьи — в долины, между ними встают отроги и седловины, как на настоящей топокарте. «Ширина гор» — насколько далеко от гребня тянутся горы и как длинны долины (на карте точек — коричневатый ореол). «Днища долин» — ширина ровных полос вдоль рек, где встают сёла и поля. «Густота рек» — с какого размера бассейна ручей попадает на карту; нарисованные реки дают имя и ширину тем, по которым течёт вода.</p>');
    binds.push(() => { $('skCauc').onclick = () => { Object.assign(sketch.opt, {foot: 0.8, valleys: 0.9, rough: Math.max(sketch.opt.rough, 0.55), hMul: Math.max(sketch.opt.hMul, 1.1)}); skCache.plan = null; needsDraw = true; scheduleSave(); renderToolBody(); toast('Горы шире, днища долин шире, вершины чуть выше'); }; });
    parts.push(`<div class="row"><label for="skSeed">Сид</label><input id="skSeed" type="number" min="1" max="999999" value="${sketch.opt.seed}" class="span-rest"></div>`);
    binds.push(() => { $('skSeed').onchange = (e) => { sketch.opt.seed = clamp(+e.target.value || 1, 1, 999999); skCache.plan = null; needsDraw = true; scheduleSave(); }; });
    parts.push(`<div class="props-actions"><button class="btn" id="skPrev">← Эскиз</button><button class="btn primary" id="skBuild">Построить модель</button></div><p class="hint">Модель: рельеф с эрозией и речными долинами, реки, биомы, места и зоны с вашими подписями, около ${N > 512 ? 20 : 8} с. Эскиз сохранится, к нему можно вернуться и пересобрать.</p>`);
    binds.push(() => { $('skPrev').onclick = () => setSkStage('sketch'); $('skBuild').onclick = () => setSkStage('model'); });
  }
  parts.push(`<p class="hint mono" id="skCounts">${skCountText()}</p>`);
  body.innerHTML = parts.join(''); binds.forEach(f => f());
}

/* --- generation --- */
function* sketchGen(sk, opt){
  const n = opt.n, S = opt.S, w = 512, sc = n / opt.Nsk;
  const R = sketchRaster(sk, opt.Nsk, w, opt.seed, S);
  yield 'Эскиз прочитан';
  // heights and feature sizes follow the map size: a 100 km continent keeps the full range, a 10 km island gets hills and modest peaks
  const hs = clamp(Math.pow(S / 100000, 0.6), 0.16, 1) * (opt.hMul || 1), fs = clamp(Math.pow(S / 100000, 0.8), 0.1, 1);
  const foot = sk.opt.foot ?? 0.55, valleys = sk.opt.valleys ?? 0.6;
  const W = yield* worldFromClasses(R.cls, w, w, {n, S, seed: opt.seed, margin: 0, hScale: hs, fScale: fs, mtnBlur: 5 + Math.round(4 * foot), footAmp: 0.6 + 0.9 * foot, crest: 1, noErosion: true,
    fields: {hills: boxMeanWH(R.hills, w, w, 2), mtnAmp: boxMeanWH(R.amp, w, w, 4), swamp: boxMeanWH(R.swamp, w, w, 1), meadow: boxMeanWH(R.meadow, w, w, 1), foot: boxMeanWH(R.foot, w, w, 2), plat: boxMeanWH(R.plat, w, w, 2)}});
  N = n; meta.km = S / 1000;
  const toN = (p) => [p[0] * sc, p[1] * sc];
  // the picture gives the envelope; the rivers then grow the real relief inside it. Drawn valleys, rivers and gorges
  // steer the river network (the ground along them goes down and erodes easier), valleys also get wide floors
  const relLines = [], lineRivers = [];
  for (const l of sk.lines) { if (l.pts.length < 2) continue; const pts = l.pts.map(toN);
    if (l.kind === 'valley') { const hw = Math.max(1.5, (l.w || opt.Nsk * 0.05) * sc / 2); relLines.push({pts, hw, floor: hw * 0.3, depth: 0.5 + 0.4 * valleys}); if (l.river !== false) lineRivers.push({pts, w: l.rw || Math.round(clamp(S / 600, 10, 300)), snap: hw * 0.9}); }
    else if (l.kind === 'river') relLines.push({pts, hw: Math.max(2, n * 0.012), floor: 0, depth: 0.3});
    else if (l.kind === 'gorge') relLines.push({pts, hw: Math.max(1.5, (l.w || opt.Nsk * 0.012) * sc), floor: 0, depth: 0.3}); }
  W.H = yield* evolveRelief(W.H, n, W.mpp, {seed: opt.seed, resist: W.P.plat, sMass: 0.2 - 0.13 * foot, kW: 12 + 34 * valleys, lines: relLines});
  // the relief is capped at the editor's height limit (9 km) after the river pass
  for (let i = 0; i < W.H.length; i++) W.H[i] = clamp(W.H[i], -H_MAX, H_MAX);
  elev = W.H;
  const at = (x, y) => W.H[clamp(Math.round(y), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)];
  // gorges last, cut into the finished relief so their walls stay steep
  const gnT = gradNoise(opt.seed * 31 + 7);
  for (const l of sk.lines) if (l.kind === 'gorge' && l.pts.length >= 2) {
    const hw = Math.max(1.2, (l.w || opt.Nsk * 0.012) * sc / 2);
    const pts = carveTrench(W.H, n, l.pts.map(toN), {hw, fw: hw * 0.22, jag: 0.45, gn: gnT, floorAt: (h, lo) => Math.max(h - Math.max(50 * hs, 0.55 * Math.max(0, h - 0.5 * Math.max(0, lo))), Math.min(h, 2)), profile: (u) => stepProfile(u, 1)});
    if (l.river !== false) lineRivers.push({pts, w: l.rw || Math.round(clamp(S / 900, 6, 160))});
  }
  yield 'Реки';
  // the network the relief itself drains through: springs on the heights, tributaries, rivers to the lakes and the sea.
  // A drawn river that the network already follows names those reaches and sets their width; one drawn elsewhere is
  // kept as drawn, moved onto the nearest valley floor
  const net = riverNetwork(W.H, n, W.mpp, {dens: sk.opt.rivers ?? 0.5, seed: opt.seed});
  const Fm = n > 1024 ? n / 1024 : 1, mm = n / Fm;
  const distTo = (lines) => { const mask = new Uint8Array(mm * mm);
    for (const pts of lines) for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Fm));
      for (let t = 0; t <= L; t++) mask[clamp(Math.floor((ay + (by - ay) * t / L) / Fm), 0, mm - 1) * mm + clamp(Math.floor((ax + (bx - ax) * t / L) / Fm), 0, mm - 1)] = 1; }
    const d = distanceField(mask, mm); return (x, y) => d[clamp(Math.floor(y / Fm), 0, mm - 1) * mm + clamp(Math.floor(x / Fm), 0, mm - 1)] * Fm; };
  const netDist = net.length ? distTo(net.map(r => r.pts)) : () => Infinity;
  const rivers = [], riverLabels = [];
  const drawn = sk.lines.filter(l => l.kind === 'river' && l.pts.length >= 2).map(l => ({pts: l.pts.map(toN), w: l.w, snap: Math.max(2, n * 0.012), label: l.label, drawn: true})).concat(lineRivers);
  for (const l of drawn) {
    let pts = l.pts.slice(); if (l.snap) pts = snapToValley(W.H, n, pts, l.snap);
    const r = Math.max(3, (l.snap || 4) * 1.2), smp = [];
    for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2)); for (let t = 0; t < L; t++) smp.push([ax + (bx - ax) * t / L, ay + (by - ay) * t / L]); }
    const cover = smp.length ? smp.filter(([x, y]) => netDist(x, y) <= r).length / smp.length : 0;
    if (cover >= 0.6) {
      // the trunk is what drains the most along the line; side streams in the same valley stay as they are
      const dl = distTo([pts]), near = net.filter(rv => rv.pts.filter(([x, y]) => dl(x, y) <= r).length >= 0.6 * rv.pts.length);
      const Amax = near.reduce((a, rv) => Math.max(a, rv.km2), 1); let best = null, bestLen = 0;
      for (const rv of near) { if (rv.km2 < 0.2 * Amax) continue;
        if (l.drawn && l.w) { const w = Math.round(l.w * Math.sqrt(rv.km2 / Amax)); if (w > rv.width) { rv.width = w; rv.kind = riverKind(w, rv.slope, rv.km2, 0); } }
        if (l.label) rv.name = l.label; if (rv.pts.length > bestLen) { bestLen = rv.pts.length; best = rv; } }
      if (l.label && best) { const mid = best.pts[best.pts.length >> 1]; riverLabels.push({name: l.label, x: mid[0], y: mid[1]}); }
      continue;
    }
    if (at(...pts[0]) < at(...pts[pts.length - 1])) pts.reverse();
    // a stroke drawn on past the coast stops at the shore
    while (pts.length > 2 && at(...pts[pts.length - 1]) < 0 && at(...pts[pts.length - 2]) < 0) pts.pop();
    // a river that stops just short of the sea runs on to it
    const [ax, ay] = pts[pts.length - 2], [bx, by] = pts[pts.length - 1], len = Math.hypot(bx - ax, by - ay) || 1;
    if (at(bx, by) >= 0) { let x = bx, y = by; for (let q = 0; q < 30; q++) { x += (bx - ax) / len * 1.5; y += (by - ay) / len * 1.5; if (x < 0 || y < 0 || x >= n || y >= n) break; pts.push([x, y]); if (at(x, y) < 0) break; } }
    // a river drawn where the relief has no valley for it cuts its own: a gorge through a ridge in its way (like the
    // Kura at Borjomi), never flowing uphill; on a flat plain it meanders
    const rw = l.w || Math.round(clamp(S / 800, 8, 220)), hwG = Math.max(1.5, rw / W.mpp + 2.5);
    // a ruler-straight stroke gets the bends of a real river first, then meanders where the ground is flat
    pts = wigglePath(pts, Math.max(24, n * 0.04), opt.seed * 7 + rivers.length);
    { let Lm = 0; for (let k = 1; k < pts.length; k++) Lm += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) * W.mpp;
      const Sd = Lm > 0 ? Math.abs(at(...pts[0]) - at(...pts[pts.length - 1])) / Lm : 0; if (Sd < 0.004) pts = meanderize(chaikin(pts, 2), W.H, n, rw / W.mpp, rw, opt.seed * 7 + rivers.length); }
    pts = carveTrench(W.H, n, pts, {hw: hwG * 2.2, fw: hwG * 0.5, jag: 0.2, gn: gnT, floorAt: (h) => h - Math.min(8, 0.3 * Math.max(0, h)), profile: (u) => Math.pow(smooth(u), 0.8)});
    const rv = {pts: thinPts(chaikin(pts, 1), 1.5), width: rw, kind: 'river'};
    if (l.label) { rv.name = l.label; const mid = rv.pts[rv.pts.length >> 1]; riverLabels.push({name: l.label, x: mid[0], y: mid[1]}); }
    carveRiver(rv); rivers.push(rv);
  }
  for (const rv of net) { carveRiver(rv); rivers.push(rv); }
  yield 'Биомы и места';
  const B = biomesFromClasses(W, 2); greenRiverBanks(B, n, rivers.filter(r => r.kind !== 'stream'));
  let hMax = 1; for (let i = 0; i < n * n; i++) if (W.H[i] > hMax) hMax = W.H[i];
  // ice and alpine meadows by height (valleys inside a snowy range stay green); flat valley floors in the mountains
  // are meadows and fields — the places for villages
  const mppG = W.mpp;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, h = W.H[i]; if (h < 0) continue;
    const sn = W.P.snow[i], mt = W.P.mtn[i];
    if (sn > 0.15 && h > hMax * 0.6) { B[i] = 1; continue; }
    if ((sn > 0.15 && h > hMax * 0.45) || (mt > 0.5 && h > hMax * 0.62)) { B[i] = 12; continue; }
    if (mt > 0.25 && x > 0 && y > 0 && x < n - 1 && y < n - 1 && B[i] !== 8 && B[i] !== 6) {
      const gx = (W.H[i + 1] - W.H[i - 1]) / (2 * mppG), gy = (W.H[i + n] - W.H[i - n]) / (2 * mppG);
      if (gx * gx + gy * gy < 0.012) B[i] = 13; } }
  const circle = (x, y, r, k = 24) => { const o = []; for (let q = 0; q < k; q++) { const a = q / k * Math.PI * 2; o.push([+clamp(x + Math.cos(a) * r, 0, n).toFixed(2), +clamp(y + Math.sin(a) * r, 0, n).toFixed(2)]); } return o; };
  // swamps and meadows from the sketch, with the same ragged edges as on the map of points
  for (let i = 0; i < n * n; i++) { if (W.H[i] < 0 || B[i] === 1 || B[i] === 12) continue; if (W.P.swamp[i] > 0.5) B[i] = 11; else if ((W.P.meadow[i] > 0.5 || W.P.plat[i] > 0.6) && B[i] !== 8) B[i] = 13; }
  const pois = [], zones = [], roads = [], count = {};
  for (const lb of riverLabels) pois.push({type: 'label', name: lb.name, x: +lb.x.toFixed(2), y: +lb.y.toFixed(2)});
  const snapLand = (x, y, maxR) => { if (at(x, y) >= 0) return [x, y]; for (let r = 1; r <= maxR; r++) for (let q = 0; q < 16; q++) { const a = q / 16 * Math.PI * 2, xx = x + Math.cos(a) * r, yy = y + Math.sin(a) * r; if (xx >= 0 && yy >= 0 && xx < n && yy < n && at(xx, yy) >= 0) return [xx, yy]; } return [x, y]; };
  const peakNear = (x, y, R0) => { let bx = x, by = y, bh = -Infinity; for (let yy = Math.max(0, Math.floor(y - R0)); yy <= Math.min(n - 1, Math.ceil(y + R0)); yy++) for (let xx = Math.max(0, Math.floor(x - R0)); xx <= Math.min(n - 1, Math.ceil(x + R0)); xx++) { const h = W.H[yy * n + xx]; if (h > bh) { bh = h; bx = xx + 0.5; by = yy + 0.5; } } return [bx, by]; };
  const ZT = {mountains: 'highlands', highmtn: 'highlands', hills: 'highlands', snow: 'highlands', plateau: 'highlands', desert: 'desert', meadow: 'temperate', forest: 'temperate', swamp: 'custom', lake: 'custom'};
  for (const m of sk.marks) {
    const x = m.x * sc, y = m.y * sc;
    if (skIsArea(m.kind)) continue;
    if (m.kind === 'text') { pois.push({type: 'label', name: m.label || 'Подпись', x: +x.toFixed(2), y: +y.toFixed(2)}); continue; }
    const [px, py] = m.kind === 'peak' ? peakNear(x, y, 14 * sc) : snapLand(x, y, 30);
    count[m.kind] = (count[m.kind] || 0) + 1;
    pois.push(Object.assign({type: m.kind, name: m.label || `${skKind(m.kind).name} ${count[m.kind]}`, x: +px.toFixed(2), y: +py.toFixed(2)}, POI_DEFAULTS[m.kind] || {}));
  }
  for (const l of sk.lines) {
    if (l.kind === 'road' && l.pts.length >= 2) roads.push({pts: l.pts.map(toN).map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]), width: 6});
  }
  // a labelled area or ridge becomes a zone whose outline follows what was actually painted
  const kw = n / w, n2 = w + 2;
  for (const {m, l, mask} of R.masks) {
    const F2 = new Float32Array(n2 * n2); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) F2[(y + 1) * n2 + x + 1] = mask[y * w + x];
    const sm = boxMeanWH(F2, n2, n2, 1), loops = contourLines(sm, n2, 0.5, () => true).filter(L => L.length > 8).sort((a, b) => b.length - a.length);
    if (!loops.length) continue;
    const pts = thinPts(loops[0].map(([x, y]) => [(x - 0.5) * kw, (y - 0.5) * kw]), 3).map(p => [+clamp(p[0], 0, n).toFixed(2), +clamp(p[1], 0, n).toFixed(2)]);
    if (pts.length >= 4) zones.push({type: l ? 'highlands' : (ZT[m.kind] || 'custom'), name: (l || m).label, pts});
  }
  return {H: W.H, biome: B, rivers, roads, pois, zones};
}
async function buildFromSketch(){
  if (!sketch || eroding || genBusy) return;
  if ((isManual()||sketch.fromMap) && !confirm('Пересборка из эскиза заменит весь рельеф и сотрёт ручную доводку. Продолжить?')) return;
  if (!sketch.land.some(l => !l.cut) && !sketch.lines.some(l => l.kind === 'ridge') && !sketch.marks.some(m => m.kind === 'mountains' || m.kind === 'highmtn')) { toast('В эскизе нет суши'); return; }
  pushUndo(); genBusy = true; eroding = true; let o = null;
  try { o = await runGen(sketchGen(sketch, {n: N, Nsk: N, S: meta.km * 1000, seed: sketch.opt.seed, hMul: sketch.opt.hMul}), 'Модель по эскизу'); }
  catch (e) { if (e === GEN_STOP) toast('Остановлено. Эскиз остался как был.'); else { console.error(e); toast('Не получилось построить модель: ' + (e && e.message || e)); } }
  finally { genBusy = false; eroding = false; busyHide(); }
  if (!o) { undoStack.pop(); updUndo(); return; }
  elev = o.H; biome = o.biome; rivers = o.rivers; roads = o.roads; pois = o.pois; zones = o.zones; cliffs = []; canyons = []; plots = []; towns = []; proposals = [];
  sketch.stage = 'model'; sketch.fromMap=true; savedMode=null; skSel = -1;
  saveActive(); buildFields(); resetBase(); selectedPoi = -1; syncDocUI(); syncSketchUI(); updUndo(); scheduleSave(); toast('Модель построена');
  showBanner('Модель построена по эскизу. Рельеф выращен реками: хребты с отрогами и седловинами, долины с ровными днищами. Реки — сеть от ручьёв в горах до устьев у моря и озёр: горные бурные, спокойные, широкие судоходные (тип и ширина — в «Под курсором»). Биомы, места и зоны — с вашими подписями. Где ставить сёла и города — галочка «Ровные места» справа вверху (зелёное — до 6°). Дальше — как с любой картой: правьте кистями, открывайте регионы, смотрите в 3D. «✎ Вернуться к эскизу» над инструментами вернёт карту точек; пересборка заменит рельеф (Ctrl+Z отменяет).');
}
function newSketchWorld(size, km, seed, name){
  const W = newDoc('world'); Object.assign(W, {name, N: size, km, seed, latN: 50, latS: 35});
  W.elev = new Float32Array(size * size).fill(-60); W.biome = new Uint8Array(size * size);
  W.sketch = {stage: 'sketch', land: [], marks: [], lines: [], opt: {rough: 0.5, hMul: 1, seed, foot: 0.55, valleys: 0.6}};
  skUndoStack = []; skRedoStack = []; skSel = -1; lastTool.sketch = 'sk_land';
  docs.world = W; docs.regions = []; active = null; activate(W); $('banner').hidden = true; scheduleSave();
  showBanner('Эскиз: рисуйте как на салфетке. «Суша» (L) — обвести материк и острова, «Хребет» (G) — провести горы, «Метка» (M) — отметить лес, пустыню, болото, города, «Река» (R) — реку. Подписи — по желанию. Потом «Дальше: карта точек» и «Построить модель».');
}
/* A worked example: Georgia and its neighbours as a hand sketch (480 km, north up). Schematic, not a survey: the point is
   what the tools make of it — the Greater Caucasus wall with its gorges, Colchis and Kartli lowlands, the Likhi and
   Trialeti ranges, the Javakheti plateau with its lakes, the Alazani valley, the dry Vashlovani hills. */
function newGeorgiaSketch(){
  newSketchWorld(1024, 480, 7, 'Грузия — эскиз');
  const W = docs.world; W.latN = meta.latN = 43.9; W.latS = meta.latS = 39.6;
  const n = N, P = (a) => a.map(([u, v]) => [+(u * n).toFixed(1), +(v * n).toFixed(1)]);
  const ridge = (h, w, pts, label = '') => ({kind: 'ridge', h, w: +(w * n).toFixed(1), pts: P(pts), label});
  const trench = (kind, w, pts, river, label = '') => ({kind, w: +(w * n).toFixed(1), pts: P(pts), river, label});
  const river = (pts, label = '', w = 0) => ({kind: 'river', w: w || skDefaultRiverW(), pts: P(pts), label});
  const area = (kind, u, v, r, label = '') => ({kind, x: +(u * n).toFixed(1), y: +(v * n).toFixed(1), r: +(r * n).toFixed(1), label});
  const pt = (kind, u, v, label) => ({kind, x: +(u * n).toFixed(1), y: +(v * n).toFixed(1), r: 0, label});
  sketch.land = [{cut: false, pts: P([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0.70], [0.06, 0.66], [0.13, 0.62], [0.178, 0.579], [0.214, 0.52], [0.239, 0.481], [0.235, 0.44], [0.22, 0.405], [0.20, 0.35], [0.185, 0.30], [0.155, 0.255], [0.107, 0.208], [0.06, 0.17], [0.02, 0.135], [0, 0.12]])}];
  sketch.lines = [
    ridge('high', 0.1, [[0, 0.10], [0.035, 0.104], [0.19, 0.15], [0.346, 0.173], [0.469, 0.21], [0.62, 0.254], [0.712, 0.278], [0.795, 0.312], [0.916, 0.393], [1, 0.45]], 'Большой Кавказ'),
    ridge('mtn', 0.05, [[0.25, 0.20], [0.33, 0.215], [0.40, 0.225], [0.46, 0.25]], 'Сванетский хребет'),
    ridge('mtn', 0.05, [[0.43, 0.28], [0.50, 0.29], [0.58, 0.31], [0.66, 0.33]]),
    ridge('mtn', 0.045, [[0.79, 0.30], [0.86, 0.36], [0.93, 0.42]]),
    ridge('mtn', 0.05, [[0.55, 0.33], [0.535, 0.40], [0.50, 0.475]], 'Лихский хребет'),
    ridge('mtn', 0.07, [[0.25, 0.53], [0.33, 0.505], [0.42, 0.485], [0.50, 0.495]], 'Месхетский хребет'),
    ridge('mtn', 0.055, [[0.56, 0.50], [0.64, 0.495], [0.73, 0.515]], 'Триалетский хребет'),
    ridge('hills', 0.05, [[0.79, 0.43], [0.87, 0.48], [0.95, 0.54]], 'Гомборский хребет'),
    ridge('high', 0.075, [[0, 0.72], [0.12, 0.70], [0.24, 0.665], [0.34, 0.64]], 'Понтийские горы'),
    ridge('mtn', 0.05, [[0.36, 0.56], [0.40, 0.64], [0.42, 0.72]]),
    ridge('mtn', 0.035, [[0.57, 0.55], [0.585, 0.62], [0.595, 0.68]]),
    ridge('mtn', 0.06, [[0.60, 0.72], [0.72, 0.74], [0.84, 0.76]]),
    ridge('mtn', 0.06, [[0.86, 0.70], [1, 0.74]]),
    trench('valley', 0.05, [[0.80, 0.355], [0.86, 0.40], [0.93, 0.455], [1, 0.52]], true, 'Алазанская долина'),
    trench('valley', 0.06, [[0.55, 0.445], [0.64, 0.445], [0.745, 0.477]], false),
    trench('valley', 0.05, [[0.45, 0.355], [0.40, 0.37], [0.31, 0.385]], false),
    trench('valley', 0.07, [[0.80, 0.545], [0.90, 0.62], [1, 0.70]], false),
    trench('gorge', 0.01, [[0.73, 0.29], [0.732, 0.24], [0.738, 0.19]], false, 'Дарьяльское ущелье'),
    trench('gorge', 0.012, [[0.44, 0.53], [0.475, 0.50], [0.515, 0.477], [0.55, 0.45]], false, 'Боржомское ущелье'),
    trench('gorge', 0.012, [[0.40, 0.205], [0.35, 0.235], [0.29, 0.27]], false, 'Ингурское ущелье'),
    trench('gorge', 0.01, [[0.50, 0.26], [0.49, 0.30], [0.465, 0.335]], false),
    trench('gorge', 0.01, [[0.40, 0.665], [0.43, 0.60], [0.445, 0.54]], false),
    trench('gorge', 0.005, [[0.345, 0.30], [0.343, 0.34]], true, 'Мартвили'),
    trench('gorge', 0.004, [[0.372, 0.31], [0.375, 0.345]], true),
    trench('gorge', 0.006, [[0.60, 0.525], [0.63, 0.535], [0.66, 0.55]], true, 'Дашбаши'),
    trench('gorge', 0.01, [[0.70, 0.33], [0.735, 0.37]], false),
    river([[0.50, 0.255], [0.525, 0.30], [0.47, 0.335], [0.45, 0.355], [0.40, 0.37], [0.31, 0.385], [0.22, 0.405]], 'Риони'),
    river([[0.43, 0.205], [0.40, 0.20], [0.35, 0.235], [0.31, 0.255], [0.285, 0.275], [0.20, 0.35]], 'Ингури'),
    river([[0.26, 0.185], [0.20, 0.215], [0.155, 0.245], [0.13, 0.26]]),
    river([[0.40, 0.70], [0.42, 0.62], [0.446, 0.52], [0.475, 0.50], [0.515, 0.477], [0.553, 0.443], [0.64, 0.443], [0.745, 0.477], [0.76, 0.508], [0.795, 0.543], [0.88, 0.60], [0.965, 0.67], [1, 0.70]], 'Кура'),
    river([[0.70, 0.30], [0.70, 0.33], [0.735, 0.37], [0.755, 0.41], [0.745, 0.477]], 'Арагви'),
    river([[0.73, 0.29], [0.732, 0.24], [0.738, 0.19], [0.745, 0.09], [0.75, 0]], 'Терек'),
    river([[0.795, 0.37], [0.85, 0.45], [0.91, 0.53], [0.965, 0.58], [1, 0.62]], 'Иори'),
    river([[0.56, 0.56], [0.60, 0.525], [0.66, 0.55], [0.75, 0.56], [0.795, 0.543]]),
    river([[0.40, 0.73], [0.33, 0.66], [0.26, 0.58], [0.225, 0.535]], 'Чорохи'),
  ];
  sketch.marks = [
    area('swamp', 0.255, 0.39, 0.035, 'Колхидская низменность'), area('forest', 0.29, 0.32, 0.045), area('forest', 0.21, 0.45, 0.03), area('meadow', 0.33, 0.42, 0.03),
    area('hills', 0.43, 0.40, 0.045, 'Имеретия'), area('forest', 0.47, 0.42, 0.03), area('meadow', 0.62, 0.43, 0.05, 'Шида-Картли'), area('forest', 0.52, 0.52, 0.04),
    area('plateau', 0.555, 0.60, 0.065, 'Джавахетское нагорье'), area('lake', 0.59, 0.57, 0.012, 'Паравани'), area('lake', 0.555, 0.53, 0.008),
    area('plateau', 0.43, 0.79, 0.12, 'Карсское плато'), area('plateau', 0.72, 0.84, 0.12, 'Армянское нагорье'), area('lake', 0.80, 0.86, 0.03, 'Севан'),
    area('desert', 0.93, 0.62, 0.06, 'Вашловани'), area('hills', 0.86, 0.57, 0.045, 'Иорское плоскогорье'), area('forest', 0.86, 0.38, 0.035), area('meadow', 0.90, 0.46, 0.03),
    area('desert', 0.97, 0.78, 0.05), area('forest', 0.62, 0.33, 0.04), area('forest', 0.16, 0.30, 0.03),
    pt('city', 0.76, 0.508, 'Тбилиси'), pt('city', 0.40, 0.37, 'Кутаиси'), pt('port', 0.214, 0.52, 'Батуми'), pt('port', 0.222, 0.405, 'Поти'), pt('port', 0.107, 0.208, 'Сухуми'),
    pt('city', 0.64, 0.443, 'Гори'), pt('city', 0.875, 0.425, 'Телави'), pt('city', 0.254, 0.31, 'Зугдиди'), pt('village', 0.40, 0.20, 'Местиа'), pt('village', 0.45, 0.215, 'Ушгули'),
    pt('village', 0.73, 0.285, 'Степанцминда'), pt('village', 0.515, 0.477, 'Боржоми'), pt('village', 0.446, 0.52, 'Ахалцихе'), pt('temple', 0.745, 0.477, 'Мцхета'),
    pt('temple', 0.722, 0.275, 'Гергети'), pt('cave', 0.43, 0.60, 'Вардзия'), pt('ruins', 0.66, 0.445, 'Уплисцихе'), pt('castle', 0.955, 0.53, 'Сигнахи'), pt('castle', 0.745, 0.405, 'Ананури'),
    pt('peak', 0.712, 0.278, 'Казбек'), pt('peak', 0.469, 0.21, 'Шхара'), pt('peak', 0.39, 0.177, 'Ушба'), pt('peak', 0.353, 0.124, 'Эльбрус'), pt('text', 0.08, 0.42, 'Чёрное море'),
  ];
  sketch.opt = {rough: 0.55, hMul: 1.25, seed: 7, foot: 0.85, valleys: 0.85};
  skCache.land = null; skCache.coast = null; skCache.plan = null; saveActive(); syncSketchUI(); syncDocUI(); scheduleSave();
  showBanner('Пример эскиза: Грузия и соседи, 480 км. Хребты, долины (бледные полосы), ущелья (линии со штрихами), нагорья, реки и города — всё правится. «Дальше: карта точек» → «Построить модель». Предгорья и речные долины — ползунки на втором шаге.');
}
$('skSteps').querySelectorAll('button').forEach(b => b.onclick = () => setSkStage(b.dataset.step));
$('skBack').onclick = () => { if (!sketch) return; sketch.stage = 'points'; skSel = -1; skCache.plan = null; lastTool.sketch = lastTool.sketch || 'sk_mark'; syncSketchUI(); scheduleSave(); };

