/* ================= Autosave (IndexedDB) ================= */
let saveTimer = 0;
function idbOpen(){ return new Promise((res, rej) => { const r = indexedDB.open('kartograf', 1); r.onupgradeneeded = () => r.result.createObjectStore('maps'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function scheduleSave(){ clearTimeout(saveTimer); saveTimer = setTimeout(autosave, 1200); }
const plainDoc = (d) => ({kind: d.kind, name: d.name, style: d.style || null, N: d.N, km: d.km, latN: d.latN, latS: d.latS, seed: d.seed, blend: d.blend || 0, rect: d.rect, detailAmp: d.detailAmp, elev: d.elev, biome: d.biome, rivers: d.rivers, roads: d.roads, pois: d.pois, cliffs: d.cliffs, canyons: d.canyons || [], plots: d.plots, zones: d.zones || [], towns: d.towns || [], proposals: d.proposals || [], sketch: d.sketch || null, ref: d.ref || null});
async function autosave(){
  try { saveActive(); const db = await idbOpen(); db.transaction('maps', 'readwrite').objectStore('maps').put({v: 2, world: plainDoc(docs.world), regions: docs.regions.map(plainDoc), active: isRegion() ? docs.regions.indexOf(active) : -1}, 'current'); } catch {}
}
async function loadAutosave(){
  try {
    const db = await idbOpen();
    const rec = await new Promise((res, rej) => { const r = db.transaction('maps').objectStore('maps').get('current'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (!rec) return null;
    const fix = (d, kind) => { const o = Object.assign(newDoc(kind), d); o.kind = kind; o.cliffs = o.cliffs || []; o.canyons = o.canyons || []; o.plots = o.plots || []; o.zones = o.zones || []; o.towns = o.towns || []; o.proposals = o.proposals || []; o.sketch = o.sketch || null; return (o.elev && o.elev.length === o.N * o.N) ? o : null; };
    if (rec.v === 2) { const W = fix(rec.world, 'world'); if (!W) return null; return {world: W, regions: (rec.regions || []).map(r => fix(r, 'region')).filter(Boolean), active: rec.active}; }
    if (rec.v === 1 && rec.elev) { const W = newDoc('world'); Object.assign(W, rec.world, {N: rec.N, elev: rec.elev, biome: rec.biome, rivers: rec.rivers || [], roads: rec.roads || [], pois: rec.pois || []}); W.kind = 'world'; return {world: W, regions: [], active: -1}; }
    return null;
  } catch { return null; }
}

