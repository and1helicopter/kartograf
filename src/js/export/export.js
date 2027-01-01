/* ================= Export ================= */
function slug(s){ return (s || 'world').toLowerCase().replace(/[^a-z0-9а-яё_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'world'; }
function resampleHeights(M){
  const out = new Float32Array(M * M); const k = (N - 1) / (M - 1);
  for (let y = 0; y < M; y++) { const fy = y * k; const y0 = Math.floor(fy), y1 = Math.min(N - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < M; x++) { const fx = x * k; const x0 = Math.floor(fx), x1 = Math.min(N - 1, x0 + 1), wx = fx - x0;
      out[y * M + x] = (elev[y0 * N + x0] * (1 - wx) + elev[y0 * N + x1] * wx) * (1 - wy) + (elev[y1 * N + x0] * (1 - wx) + elev[y1 * N + x1] * wx) * wy; } }
  return out;
}
function rasterPaths(M, fn){
  const c = document.createElement('canvas'); c.width = M; c.height = M; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, M, M); g.lineCap = 'round'; g.lineJoin = 'round'; fn(g, M / N, world_mppOut(M));
  const d = g.getImageData(0, 0, M, M).data; const out = new Uint8Array(M * M); for (let i = 0; i < M * M; i++) out[i] = d[i * 4]; return out;
}
function world_mppOut(M){ return meta.km * 1000 / M; }
function rasterLines(list, M){ return rasterPaths(M, (g, s, mpp) => { g.strokeStyle = '#fff'; for (const ln of list) { const widths = widthsOf(ln); if (widths) { g.fillStyle = '#fff'; traceRibbon(g, ln.pts.map((p) => [p[0] * s, p[1] * s]), widths.map((width) => Math.max(1, width / mpp))); g.fill(); continue; } g.lineWidth = Math.max(1, ln.width / mpp); g.beginPath(); ln.pts.forEach((p, k) => k ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.stroke(); } }); }
/** Each area holds its number in the given list, from one. The numbers mean nothing without that list. */
function rasterAreas(areas, M) {
  return rasterPaths(M, (context, scale) => {
    areas.forEach((area, k) => {
      if (area.outline) return; // the frame of a planned region covers no ground
      context.fillStyle = `rgb(${k + 1},${k + 1},${k + 1})`;
      traceArea(context, area, scale);
      context.fill('evenodd');
    });
  });
}
// parameters of large objects in engine terms (metres, degrees)
function poiParams(p){
  if (STRUCT.has(p.type)) return {diameter_m: p.d, thickness_m: p.t, azimuth_deg: p.az, tilt_deg: p.tilt, intact_arc_deg: p.arc, buried_pct: p.bury, note: 'ring plane runs along azimuth (0 = north-south); intact arc is centred on the top'};
  if (p.type === 'skyisle') return {diameter_m: p.d, altitude_m: p.alt, top: p.top, waterfall: !!p.fall};
  if (p.d) return {footprint_m: p.d};
  return {};
}
function rasterPlots(list, M){
  return rasterPaths(M, (g, s) => { list.forEach(pl => { const idx = PLOT_TYPES.findIndex(t => t.id === pl.type) + 1; g.fillStyle = `rgb(${idx},${idx},${idx})`; g.beginPath(); pl.pts.forEach((p, k) => k ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.closePath(); g.fill(); }); g.imageSmoothingEnabled = false; });
}
function tdCellsAuto(model){ return Math.max(2, Math.round(meta.km / TD_CELL_KM[model])); }
function buildTD(cells){
  const names = ['heightmap', 'temperature', 'temperature_std', 'precipitation', 'precipitation_cv'];
  const acc = names.map(() => new Float64Array(cells * cells)); const cnt = new Uint32Array(cells * cells);
  for (let y = 0; y < N; y++) { const cy = Math.min(cells - 1, Math.floor((y + 0.5) / N * cells));
    for (let x = 0; x < N; x++) { const cx = Math.min(cells - 1, Math.floor((x + 0.5) / N * cells)); const c = cy * cells + cx; const i = y * N + x; const cl = climateAt(i);
      acc[0][c] += elev[i]; acc[1][c] += cl[0]; acc[2][c] += cl[1]; acc[3][c] += cl[2]; acc[4][c] += cl[3]; cnt[c]++; } }
  return names.map((n, k) => { const f = new Float32Array(cells * cells); for (let c = 0; c < f.length; c++) f[c] = cnt[c] ? acc[k][c] / cnt[c] : 0; return {name: n, data: f}; });
}
function serDoc(d){
  const ground = groundToSave(d);
  const q = new Int16Array(d.N * d.N); for (let i = 0; i < q.length; i++) q[i] = clamp(Math.round(ground.elev[i] * 2), -32768, 32767);
  return {kind: d.kind, id: d.id, name: d.name, style: d.kind === 'world' ? d.style || null : undefined, size: d.N, km: d.km, latN: d.latN, latS: d.latS, seed: d.seed, blend: d.blend ?? undefined, rect: d.rect, detailAmp: d.detailAmp,
    elevation_q05_int16_b64: b64(new Uint8Array(q.buffer)), vscale: d.vscale || 1, manual: !!d.manual,
    exportTarget: normalizeExportTarget(d.exportTarget), biome_u8_b64: b64(ground.biome), rivers: d.rivers, roads: d.roads, pois: d.pois, cliffs: d.cliffs, canyons: d.canyons || [], plots: d.plots, zones: d.zones || [], lakes: d.lakes || [], vegZones: d.vegZones || [], vegBiome: d.vegBiome || {}, towns: d.towns || [], proposals: d.proposals || [], atlas:d.atlas,caves:d.caves,sketch: d.sketch || null, ref: d.ref || null, savedViews: d.savedViews || [], folders: d.folders || [], sightSets: d.sightSets || [], mapLooks: d.mapLooks || [], operationSets: d.operationSets?.length ? d.operationSets : undefined, heightSets: d.heightSets?.length ? d.heightSets : undefined, ...natureFieldsOf(d), ...objectFieldsOf(d), guideGroups: d.guideGroups || [], guides: d.guides || [], hierarchies: d.hierarchies || [], ...terrainOfFile(d), isExcluded: !!d.isExcluded || undefined, link: d.link || undefined};
}
function deDoc(o){
  const n = o.size | 0; if (!(n >= 64 && n <= 4096)) throw new Error('Неподдерживаемый размер сетки');
  const eb = unb64(o.elevation_q05_int16_b64 || ''), bb = unb64(o.biome_u8_b64 || ''); if (eb.length !== n * n * 2 || bb.length !== n * n) throw new Error('Файл повреждён');
  const q = new Int16Array(eb.buffer, eb.byteOffset, n * n); const e = new Float32Array(n * n); for (let i = 0; i < q.length; i++) e[i] = q[i] / 2;
  const d = newDoc(o.kind === 'region' ? 'region' : 'world');
  if (o.id) d.id = String(o.id);
  Object.assign(d, {vscale: +o.vscale > 0 ? +o.vscale : 1, manual: !!o.manual, exportTarget: normalizeExportTarget(o.exportTarget), style: o.style || null, name: o.name || 'Без названия', N: n, km: o.km || 40, latN: o.latN ?? 55, latS: o.latS ?? 40, seed: o.seed || 7, blend: readBlend(o.blend, o.kind), rect: o.rect || null, detailAmp: o.detailAmp || 0,
    elev: e, biome: new Uint8Array(bb), rivers: o.rivers || [], roads: o.roads || [], pois: o.pois || [], cliffs: o.cliffs || [], canyons: o.canyons || [], plots: o.plots || [], zones: o.zones || [], lakes: o.lakes || [], vegZones: o.vegZones || [], vegBiome: o.vegBiome || {}, towns: o.towns || [], proposals: o.proposals || [], atlas:o.atlas,caves:o.caves,sketch: readSketch(o.sketch), ref: o.ref || null, savedViews: readSavedViews(o.savedViews), ...readIdLists(o), isExcluded: o.isExcluded === true, link: o.link});
  readNatureFields(d, o);
  return cleanLink(cleanArrangement(readTerrain(d, o)));
}
/** The format of the editor's own project; the files for a game have a format of theirs. */
const PROJECT_FORMAT = 'kartograf/3';
function serializeProject() {
  saveActive();
  return {
    format: PROJECT_FORMAT,
    world: serDoc(docs.world),
    regions: docs.regions.map(serDoc),
    savedAt: new Date().toISOString(),
  };
}
/** Fails before anything of the open project is touched. @throws {Error} with a text for the person */
function parseProject(raw) {
  const {format, world, regions, history} = asObject(raw);
  if (format !== PROJECT_FORMAT) {
    const isOfKartograf = typeof format === 'string' && /^kartograf\/\d+$/.test(format);
    throw new Error(
      isOfKartograf
        ? `Проект записан в формате ${format}, а эта версия Картографа открывает только ${PROJECT_FORMAT}. Открытая карта и сам файл не изменились`
        : 'Это не файл проекта Картографа',
    );
  }
  return {
    world: deDoc(asObject(world)),
    regions: Array.isArray(regions) ? regions.map(deDoc) : [],
    history: history || null,
  };
}
/** @returns {string} what could not be opened, empty when everything was */
function openProject(p) {
  active = null;
  docs.world = p.world;
  docs.regions = p.regions;
  activate(p.world);
  return joinProblems(installHistory(p), leftOutText());
}
const joinProblems = (...problems) => problems.filter(Boolean).map(tr).join('. ').replaceAll('.. ', '. ');
function loadProject(o){ openProject(parseProject(o)); }

