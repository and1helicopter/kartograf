/* ================= Structures: visibility and the generators' proposals ================= */
let showStruct = true, showProps = true, propHover = null;
try { showStruct = localStorage.getItem('kartograf-struct') !== '0'; } catch {}
const curPoiType = () => { const list = tabPoiTypes(); const t = brush.poiT[tab]; return list.some(q => q.id === t) ? t : list[0].id; };
// Russian has three forms; another language takes the singular for one and the «many» form otherwise (both get translated)
const plural = (n, a, b, c) => { if (I18N.lang !== 'ru') return Math.abs(n) === 1 ? a : c; const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
function propSummary(list){
  const np = list.filter(q => q.kind === 'poi').length, nr = list.filter(q => q.kind === 'road').length, nl = list.filter(q => q.kind === 'plot').length; const out = [];
  if (np) out.push(`${np} ${plural(np, 'объект', 'объекта', 'объектов')}`); if (nl) out.push(`${nl} ${plural(nl, 'участок', 'участка', 'участков')}`); if (nr) out.push(`${nr} ${plural(nr, 'дорога', 'дороги', 'дорог')}`);
  return out.join(' · ');
}
function propGroups(){ const m = new Map(); for (const pr of proposals) { const g = propGroup(pr); if (!m.has(g)) m.set(g, []); m.get(g).push(pr); } return m; }
function renderProps(){
  const n = proposals.length, b = $('propBadge'); b.hidden = !n; b.textContent = n;
  $('tabStruct').setAttribute('aria-label', n ? `Структуры, предложений: ${n}` : 'Структуры');
  const note = $('propNote'); note.hidden = !(n && tab === 'nature');
  note.textContent = `Генератор предложил ${n} ${plural(n, 'структуру', 'структуры', 'структур')}: города, дороги и прочие постройки ждут во вкладке «Структуры» и на карту пока не поставлены.`;
  $('propCard').hidden = !(n && tab === 'struct'); const list = $('propList'); list.innerHTML = '';
  if (!n || tab !== 'struct') return;
  for (const [name, items] of propGroups()) {
    const el = document.createElement('div'); el.className = 'prop';
    const names = items.filter(q => q.kind === 'poi' && q.item.name).map(q => q.item.name);
    el.innerHTML = `<button class="prop-main" data-show title="Показать на карте"><b></b><small></small></button><button class="btn small" data-add>Добавить</button>`;
    el.querySelector('b').textContent = name;
    el.querySelector('small').textContent = propSummary(items) + (names.length ? ': ' + names.slice(0, 4).join(', ') + (names.length > 4 ? '…' : '') : '');
    el.querySelector('[data-show]').onclick = () => focusItems(items);
    el.querySelector('[data-add]').onclick = () => { const k = addProposals(pr => items.includes(pr)); toast(`${name}: на карте`); return k; };
    el.onmouseenter = () => { propHover = name; needsDraw = true; }; el.onmouseleave = () => { propHover = null; needsDraw = true; };
    list.appendChild(el);
  }
}
function itemPts(pr){ return pr.kind === 'poi' ? [[pr.item.x, pr.item.y]] : pr.item.pts; }
function focusItems(items){
  if (view === '3d') setView(mode2d);
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const pr of items) for (const [x, y] of itemPts(pr)) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const r = cv.getBoundingClientRect(), pad = Math.max(12, (c - a + d - b) * 0.15);
  const z = clamp(Math.min(r.width / (c - a + pad * 2), r.height / (d - b + pad * 2)), 0.1, 60);
  cam.zoom = Math.min(z, Math.max(cam.zoom, z * 0.25)); cam.x = r.width / 2 - (a + c) / 2 * cam.zoom; cam.y = r.height / 2 - (b + d) / 2 * cam.zoom;
  propHover = propGroup(items[0]); setTimeout(() => { if (propHover === propGroup(items[0])) { propHover = null; needsDraw = true; } }, 1800);
  needsDraw = true; updateZoomHud();
}
function paintPolyBiome(pts, bi){
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
  const x0 = clamp(Math.floor(a), 0, N - 1), x1 = clamp(Math.ceil(c), 0, N - 1), y0 = clamp(Math.floor(b), 0, N - 1), y1 = clamp(Math.ceil(d), 0, N - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * N + x; if (elev[i] > 0 && pointInPoly(x + 0.5, y + 0.5, pts)) biome[i] = bi; }
  markDirty(x0, y0, x1 + 1, y1 + 1);
}
// puts proposals on the map: plots level the ground first, then road beds are cut, then the objects are placed
function addProposals(filter){
  const order = {plot: 0, road: 1, poi: 2};
  const take = proposals.filter(filter).sort((p, q) => order[p.kind] - order[q.kind]); if (!take.length) return 0;
  pushUndo();
  for (const pr of take) {
    const it = pr.item;
    if (pr.kind === 'plot') { applyPlot(it); plots.push(it); if (it.type === 'field') paintPolyBiome(it.pts, 6); }
    else if (pr.kind === 'road') { roads.push(it); if (pr.bed && mppNow() <= 12) carveRoadBed(it); }
    else pois.push(it);
  }
  const set = new Set(take); proposals = proposals.filter(pr => !set.has(pr));
  if (!showStruct) { showStruct = true; $('showStruct').checked = true; try { localStorage.setItem('kartograf-struct', '1'); } catch {} }
  propHover = null; saveActive(); renderProps(); renderToolBody(); needsDraw = true; scheduleSave();
  if (view === '3d' && T3) build3D(true);
  return take.length;
}
function hitProposalPoi(mx, my){ const tol = 11 / cam.zoom; for (let k = proposals.length - 1; k >= 0; k--) { const q = proposals[k]; if (q.kind === 'poi' && Math.hypot(q.item.x - mx, q.item.y - my) <= tol) return q; } return null; }
// proposals as a dashed preview: where things would go, without touching the map
function drawProposals(){
  const mpp = mppNow(); ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const stroke = (pts, close) => { ctx.beginPath(); pts.forEach((p, k) => { const [sx, sy] = toScreen(p[0], p[1]); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); if (close) ctx.closePath(); };
  ctx.save(); ctx.beginPath(); ctx.rect(cam.x, cam.y, N * cam.zoom, N * cam.zoom); ctx.clip();
  for (const pr of proposals) {
    if (pr.kind === 'poi') continue; const hot = propHover === propGroup(pr);
    if (pr.kind === 'road') { // a dotted «planned route», unlike the dashed zone borders
      stroke(pr.item.pts, false); ctx.setLineDash([0.1, 7]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = hot ? 6 : 5; ctx.stroke();
      ctx.strokeStyle = hot ? MAPCOL.sel : 'rgba(110,74,38,.9)'; ctx.lineWidth = hot ? 3.6 : 3; ctx.stroke(); }
    else { const t = PLOT_TYPES.find(q => q.id === pr.item.type) || PLOT_TYPES[0]; stroke(pr.item.pts, true); ctx.setLineDash([]); ctx.globalAlpha = hot ? 0.3 : 0.14; ctx.fillStyle = t.color; ctx.fill(); ctx.globalAlpha = 1;
      ctx.setLineDash([4, 3]); ctx.strokeStyle = hot ? MAPCOL.sel : t.color; ctx.lineWidth = hot ? 2.2 : 1.4; ctx.stroke(); }
  }
  ctx.restore(); ctx.setLineDash([]); ctx.font = 'italic 600 12.5px "Barlow Condensed", "Arial Narrow", sans-serif'; ctx.textBaseline = 'middle';
  const boxes = [];
  for (const pr of proposals) {
    if (pr.kind !== 'poi') continue; const p = pr.item, hot = propHover === propGroup(pr), [sx, sy] = toScreen(p.x, p.y), s = 5.5, col = hot ? MAPCOL.sel : 'rgba(36,49,58,.8)';
    const dpx = (p.d || 0) / mpp * cam.zoom; if (dpx > 16) { ctx.beginPath(); ctx.arc(sx, sy, dpx / 2, 0, Math.PI * 2); ctx.setLineDash([3, 4]); ctx.strokeStyle = hot ? MAPCOL.sel : 'rgba(36,49,58,.35)'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
    ctx.beginPath(); ctx.arc(sx, sy, 11, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fill(); ctx.setLineDash([2.5, 2.5]); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
    poiGlyph(ctx, p.type, sx, sy, s); ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
    const tier = POI_TIER[p.type] || 3; if (!p.name || (!hot && cam.zoom * N <= TIER_ZOOM[tier])) continue;
    const w = ctx.measureText(p.name).width, bx = [sx + 13, sy - 8, sx + 17 + w, sy + 8]; if (!hot && boxes.some(q => bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1])) continue; boxes.push(bx);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.strokeText(p.name, sx + 15, sy); ctx.fillStyle = hot ? '#8a5a12' : 'rgba(27,40,44,.78)'; ctx.fillText(p.name, sx + 15, sy);
  }
  ctx.restore();
}
$('tabNature').onclick = () => setTab('nature'); $('tabStruct').onclick = () => setTab('struct');
$('tabNature').parentElement.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const tb = tab === 'nature' ? 'struct' : 'nature'; setTab(tb); $(tb === 'nature' ? 'tabNature' : 'tabStruct').focus(); } });
$('showStruct').checked = showStruct;
$('showStruct').onchange = (e) => { showStruct = e.target.checked; try { localStorage.setItem('kartograf-struct', showStruct ? '1' : '0'); } catch {} if (!showStruct && selectedPoi >= 0 && pois[selectedPoi] && isStructPoi(pois[selectedPoi])) selectedPoi = -1; needsDraw = true; renderToolBody(); if (view === '3d' && T3) build3D(true); };
$('showProps').onchange = (e) => { showProps = e.target.checked; needsDraw = true; renderToolBody(); };
$('propAll').onclick = () => { const k = addProposals(() => true); toast(`На карте: ${k} ${plural(k, 'структура', 'структуры', 'структур')}`); };
$('propDrop').onclick = () => { if (!proposals.length) return; pushUndo(); proposals = []; saveActive(); renderProps(); renderToolBody(); needsDraw = true; scheduleSave(); toast('Предложения убраны. Вернуть — Ctrl+Z'); };
// Magna Urbis world JSON → a town layer of this map (units: metres, origin top-left, y down — the same as here)
const MU_LANDMARK = [[/church|cathedral|katholikon|chapel|mosque|temple|monaster|shrine|pagoda|basilica/, 'temple'], [/castle|keep|kastro|citadel|fort|kremlin|palace|alcazar|kasbah/, 'castle'], [/market|bazaar|souk|agora|forum/, 'special'], [/port|harbo|quay/, 'port'], [/tower/, 'tower']];
const MU_NAMES = {market: 'Рынок', church: 'Церковь', 'byzantine-church': 'Церковь', 'metropolis-church': 'Собор', katholikon: 'Кафоликон', keep: 'Донжон', castle: 'Замок', kastro: 'Кастро', cistern: 'Цистерна', mosque: 'Мечеть', 'friday-mosque': 'Соборная мечеть', kasbah: 'Касба', souk: 'Сук', madrasa: 'Медресе', palace: 'Дворец', cathedral: 'Собор', monastery: 'Монастырь', temple: 'Храм'};
function importMagnaUrbis(doc){
  const W = doc.world; if (!W) throw new Error('В файле нет мира Magna Urbis');
  const size = W.mapSize || (W.options && W.options.mapSize) || meta.km * 1000, mpp = mppNow(), docM = meta.km * 1000;
  // generated on this map's own relief → the same extent; otherwise keep true scale and centre it
  const same = Math.abs(size - docM) / docM < 0.03, k = same ? docM / size : 1, off = same ? 0 : (docM - size) / 2;
  const P = (p) => [+((p.x * k + off) / mpp).toFixed(2), +((p.y * k + off) / mpp).toFixed(2)];
  const layers = (W.settlements || []).filter(st => st.urban).map(st => ({st, u: st.urban}));
  if (!layers.length && W.urban) layers.push({st: (W.settlements || [])[0] || {name: 'Город'}, u: W.urban});
  if (!layers.length) throw new Error('В файле нет плана города');
  pushUndo(); let nb = 0;
  for (const {st, u} of layers) {
    const t = {source: 'magna-urbis', name: st.name || 'Город', culture: st.culture || u.culture || '', population: st.population || u.population || 0, buildings: [], streets: [], walls: []};
    for (const b of u.buildings || []) { if (!b.poly || b.poly.length < 3) continue; const storeys = b.storeys || 1; t.buildings.push({pts: b.poly.map(P), kind: b.kind || 'house', storeys, h: +(b.height || (b.kind === 'landmark' ? 14 : storeys * 3.2 + 1.5)).toFixed(1), roof: b.roof || 'flat', material: b.material || ''}); }
    for (const sr of u.streets || []) if (sr.path && sr.path.length > 1) t.streets.push({pts: sr.path.map(P), width: +(sr.width || 4).toFixed(1), rank: sr.rank ?? 2});
    for (const w of u.walls || []) if (w.path && w.path.length > 1) t.walls.push({pts: w.path.map(P), closed: !!w.closed, thick: w.thickness || 2.5, square: w.towerShape === 'square', towers: (w.towers || []).map((q, j) => [...P(q), (w.towerScale || [])[j] || 1])});
    for (const lm of u.landmarks || []) { const kind = String(lm.kind || ''); const m = MU_LANDMARK.find(([re]) => re.test(kind)); if (!m || !lm.poly || !lm.poly.length) continue;
      let cx = 0, cy = 0; for (const q of lm.poly) { cx += q.x; cy += q.y; } const c = P({x: cx / lm.poly.length, y: cy / lm.poly.length});
      pois.push({type: m[1], name: lm.name || MU_NAMES[kind] || kind, x: c[0], y: c[1]}); }
    if (st.center) { const c = P(st.center); pois.push(Object.assign({type: st.population >= 3000 ? 'city' : 'village', name: t.name, x: c[0], y: c[1]})); }
    nb += t.buildings.length; towns.push(t);
  }
  for (const r of W.roads || []) if (r.path && r.path.length > 1) roads.push({pts: thinPts(r.path.map(P), 2), width: 6});
  saveActive(); markDirty(0, 0, N, N); renderToolBody(); scheduleSave(); if (view === '3d' && T3) placePois3D();
  return {towns: layers.length, buildings: nb, scaled: !same, size};
}
function drawRegions(){
  ctx.save();
  for (const rg of docs.regions) {
    const [sx, sy] = toScreen(rg.rect.x, rg.rect.y); const w = rg.rect.size * cam.zoom;
    ctx.fillStyle = 'rgba(224,164,71,.10)'; ctx.fillRect(sx, sy, w, w);
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 3; ctx.strokeRect(sx, sy, w, w);
    ctx.strokeStyle = MAPCOL.sel; ctx.lineWidth = 1.6; ctx.setLineDash([6, 4]); ctx.strokeRect(sx, sy, w, w); ctx.setLineDash([]);
    ctx.font = '700 12px "Barlow Condensed", "Arial Narrow", sans-serif'; ctx.textBaseline = 'top';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(rg.name, sx + 4, sy + 4); ctx.fillStyle = '#fff3dc'; ctx.fillText(rg.name, sx + 4, sy + 4);
  }
  ctx.restore();
}
function loop(){ if (needsDraw && view !== '3d' && !genBusy) { needsDraw = false; resizeCanvas(); draw(); } requestAnimationFrame(loop); }

