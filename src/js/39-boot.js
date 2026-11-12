/* ================= Boot ================= */
async function boot(){
  { let l = null; try { l = localStorage.getItem(LANG_KEY); } catch {} if (!l) l = 'ru'; setLang(l); }
  styleFx();
  const rec = await loadAutosave();
  if (rec) { docs.world = rec.world; docs.regions = rec.regions; active = null; activate(rec.active >= 0 && rec.regions[rec.active] ? rec.regions[rec.active] : rec.world); }
  else {
    makeSample(); active = null; activate(docs.world);
    let seen = false; try { seen = localStorage.getItem('kartograf-banner') === '1'; } catch {}
    if (!seen) showBanner('Это пример острова. Рисуйте поверх или начните новую карту. Вкладка «Природа» — рельеф, реки, биомы; «Структуры» — города, дороги, участки (там же места, которые предложил генератор). Для скал и городских кварталов выделите регион инструментом «Регион» (M) — откроется детальная карта участка. Готовый детальный остров для игры: «Новая карта» → «Детальный остров».');
  }
  syncMapOpts();
  requestAnimationFrame(() => { resizeCanvas(); fit(); });
  window.addEventListener('resize', () => { needsDraw = true; });
  new ResizeObserver(() => { needsDraw = true; }).observe($('stage'));
  loop();
}
window.__kartograf = {
  setStyle: (st) => applyStyle(typeof st === 'string' ? {id: st} : st), style: () => STYLE, setLang: (l) => setLang(l), styleFiles: () => styleFiles(() => {}).then(r => r.files.map(f => [f.name, f.data.length])), openGuide: (s) => openGuide(s), openSettings: () => openSettings(),
  buildExport, serializeProject, loadProject, createRegion, activate, erodeAll, setTool, build3D: () => build3D(),
  world: () => docs.world, regions: () => docs.regions,
  state: () => ({N, kind: active && active.kind, name: meta.name, km: meta.km, pois: pois.length, rivers: rivers.length, roads: roads.length, cliffs: cliffs.length, plots: plots.length, zones: zones.length, towns: towns.length, buildings: towns.reduce((a, t) => a + t.buildings.length, 0), proposals: proposals.length, tab}),
  addPoi: (type, x, y, params) => { pois.push(Object.assign({type, name: (POI_TYPES.find(t => t.id === type) || {}).name || type, x, y}, POI_DEFAULTS[type] || {}, params || {})); saveActive(); needsDraw = true; return pois.length - 1; },
  addZone: (type, pts, paint) => { const t = ZONE_TYPES.find(z => z.id === type) || ZONE_TYPES[0]; const z = {type: t.id, name: t.name, pts}; if (paint) paintZoneBiome(z); zones.push(z); saveActive(); needsDraw = true; },
  selectPoi: (k) => { const p = pois[k]; if (p) setTab(isStructPoi(p) ? 'struct' : 'nature'); selectedPoi = k; setTool('poi'); renderToolBody(); },
  proposals: () => proposals,
  prof: () => { const t = []; let t0 = performance.now(); bioUpdate(0, 0, N, N); t.push(['bio', performance.now() - t0]); t0 = performance.now(); for (let y = 0; y < N; y += 256) biomeBlendRect(0, y, N, Math.min(N, y + 256), blendMap); t.push(['blend', performance.now() - t0]); t0 = performance.now(); recolor(0, 0, N, N, new Uint8ClampedArray(N * N * 4), 'height'); t.push(['recolorHeight', performance.now() - t0]); t0 = performance.now(); recolor(0, 0, N, N, new Uint8ClampedArray(N * N * 4), 'map'); t.push(['recolorMap', performance.now() - t0]); return t; },
  amp: () => ({ok: ampInit(), workers: AMP.workers.length, rate: AMP_RATE}), dp: () => ({img: !!DP.img, cur: !!DP.img && DP.ver === editVer, view: DP.view, rect: DP.rect}), upscale: () => upscaleGrid(),
  elevAt: (x, y) => elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)], brush: () => brush, ero: () => ero, riversN: () => rivers.length, undo: () => undo(), N: () => N,
  screenOf: (x, y) => { const r = cv.getBoundingClientRect(); const [sx, sy] = toScreen(x, y); return [r.left + sx, r.top + sy]; },
  sketch: () => sketch, setSketch: (o) => { Object.assign(sketch, o); skChanged(); renderToolBody(); }, skStage: (s) => setSkStage(s), newSketch: (size, km, seed, name) => newSketchWorld(size, km, seed, name), inSketch: () => inSketch(),
  heightStats: (pts) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } let s1 = 0, s2 = 0, n = 0;
    for (let y = Math.max(0, Math.floor(b)); y <= Math.min(N - 1, Math.ceil(d)); y++) for (let x = Math.max(0, Math.floor(a)); x <= Math.min(N - 1, Math.ceil(c)); x++) if (pointInPoly(x + 0.5, y + 0.5, pts)) { const v = elev[y * N + x]; s1 += v; s2 += v * v; n++; }
    const m = s1 / n; return {n, mean: +m.toFixed(2), sd: +Math.sqrt(Math.max(0, s2 / n - m * m)).toFixed(3)}; },
  setTab, addProposals: (g) => addProposals(g ? (pr) => propGroup(pr) === g : () => true), propGroups: () => [...propGroups()].map(([g, l]) => [g, l.length]),
  setShowStruct: (v) => { $('showStruct').checked = v; $('showStruct').onchange({target: $('showStruct')}); },
  focusPoi: (k, r, theta, phi) => { const p = pois[k]; if (!p || !built) return; const h = elev[clamp(Math.floor(p.y), 0, N - 1) * N + clamp(Math.floor(p.x), 0, N - 1)]; const {baseH, upm} = built;
    let y = (Math.max(h, 0) - baseH) * upm; if (p.type === 'skyisle') y += (p.alt || 300) * upm; else if (STRUCT.has(p.type)) y += (p.d || 900) * upm * 0.35 / v3.exag;
    Object.assign(orbit, {tx: (p.x / N - 0.5) * 1000, tz: (p.y / N - 0.5) * 1000, ty: y, r, theta, phi}); applyOrbit(); },
  dabAt: (x, y, t) => { const prev = tool; tool = t; dab(x, y, 1); tool = prev; },
  peakAt: (x, y, o) => { Object.assign(brush, o || {}); return placePeak(x, y); },
  elevRef: () => elev,
  evo: (Ht, n, mpp, opt) => { const it = evolveRelief(Ht, n, mpp, opt); let r; while (!(r = it.next()).done); return r.value; },
  addCliff: (pts, opts) => { const cl = Object.assign({pts, height: brush.cliffH, slope: brush.cliffSlope, reach: brush.cliffReach, jag: brush.cliffJag, side: brush.cliffSide}, opts || {}); applyCliff(cl); cliffs.push(cl); saveActive(); },
  addPlot: (pts, opts) => { const pl = Object.assign({type: 'district', name: 'Квартал', pts, flatten: true, margin: 12, wall: false, level: null}, opts || {}); applyPlot(pl); plots.push(pl); saveActive(); return pl.level; },
  heightAt: (x, y) => elev[Math.floor(y) * N + Math.floor(x)],
  runIslandDemo, runRingsWorld, refToggle: () => { refOn = !refOn; syncRefBtn(); needsDraw = true; }, setView: (v) => setView(v), orbit: (o) => { Object.assign(orbit, o); applyOrbit(); }, look: (l) => { v3.look = l; build3D(); },
  envelope: () => { const n = N, S = meta.km * 1000, w = 512, R = sketchRaster(sketch, N, w, sketch.opt.seed, S), foot = sketch.opt.foot ?? 0.55;
    const hs = clamp(Math.pow(S / 100000, 0.6), 0.16, 1) * (sketch.opt.hMul || 1), fs = clamp(Math.pow(S / 100000, 0.8), 0.1, 1);
    const it = worldFromClasses(R.cls, w, w, {n, S, seed: sketch.opt.seed, margin: 0, hScale: hs, fScale: fs, mtnBlur: 5 + Math.round(4 * foot), footAmp: 0.6 + 0.9 * foot, crest: 1, noErosion: true,
      fields: {hills: boxMeanWH(R.hills, w, w, 2), mtnAmp: boxMeanWH(R.amp, w, w, 4), swamp: boxMeanWH(R.swamp, w, w, 1), meadow: boxMeanWH(R.meadow, w, w, 1), foot: boxMeanWH(R.foot, w, w, 2), plat: boxMeanWH(R.plat, w, w, 2)}});
    let r; while (!(r = it.next()).done); const W = r.value; const b64 = (a) => { const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    return {n, S, H: b64(W.H), plat: b64(W.P.plat), mtn: b64(W.P.mtn), lines: sketch.lines.map(l => ({kind: l.kind, w: l.w, pts: l.pts, river: l.river}))}; },
  mapElev: (f) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; elev[i] = f(x, y, elev[i]); } markDirty(0, 0, N, N); saveActive(); },
  lineTool: (kind, pts, over) => { Object.assign(brush, over || {}); tool = kind; draft = {kind, pts: pts.map(p => p.slice())}; finishDraft(); saveActive(); },
  riverList: () => rivers.map(r => ({kind: r.kind || '', w: r.width, km2: r.km2 || 0, name: r.name || '', n: r.pts.length, a: r.pts[0], b: r.pts[r.pts.length - 1]})),
  mapImage: () => { const c = document.createElement('canvas'); c.width = N; c.height = N; const img = new ImageData(N, N); recolor(0, 0, N, N, img.data, 'map'); c.getContext('2d').putImageData(img, 0, 0); return c.toDataURL('image/png'); },
};
boot();
