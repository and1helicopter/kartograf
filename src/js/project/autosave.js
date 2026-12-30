/* ================= Autosave (IndexedDB) ================= */
let saveTimer = 0;
// fileDirty: the project has edits that are in no project file yet. saveState drives the mark beside the map name.
// saveBroken: the last write was refused; the mark stays on «Не сохранено» and the message is shown once, not on every edit.
let fileDirty = false, saveState = '', saveBroken = false;
const SAVE_TEXT = {pending: 'Сохраняю в браузере…', saved: 'Сохранено в браузере', failed: 'Не сохранено в браузере'};
const SAVE_TIP = {pending: 'Карта записывается в память браузера', saved: 'Карта сохранена в этом браузере и откроется при следующем запуске. Это не файл: чтобы скачать проект, нажмите Ctrl+S.', failed: 'Браузер не дал сохранить карту: нет места или хранение запрещено. Скачайте проект файлом (Ctrl+S).'};
function setSaveState(s){
  const el = $('saveState'); saveState = s;
  el.hidden = !s; el.textContent = SAVE_TEXT[s] || ''; el.title = SAVE_TIP[s] || ''; el.classList.toggle('bad', s === 'failed');
  // edits that are in no downloaded file; the untouched example has none
  $('fileState').hidden = !s || !fileDirty;
  if (!$('projectModal').hidden) syncProjectDialog();
}
function idbOpen(){ return new Promise((res, rej) => { const r = indexedDB.open('kartograf', 1); r.onupgradeneeded = () => r.result.createObjectStore('maps'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
// resolves only when the write is committed, so a failed write (no space, storage blocked) is seen
function idbPut(key, val){ return idbOpen().then(db => new Promise((res, rej) => { const t = db.transaction('maps', 'readwrite'); t.objectStore('maps').put(val, key); t.oncomplete = () => { db.close(); res(); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; })); }
function idbGet(key){ return idbOpen().then(db => new Promise((res, rej) => { const r = db.transaction('maps').objectStore('maps').get(key); r.onsuccess = () => { db.close(); res(r.result); }; r.onerror = () => { db.close(); rej(r.error); }; })); }
// `isOfWorld` is false for records that are not drawn in the world: 3D has nothing to rebuild then
function scheduleSave(isOfWorld = true){
  fileDirty = true;
  if (isOfWorld) noteEdit();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(autosave, 1200);
  setSaveState(saveBroken ? 'failed' : 'pending');
}
const plainDoc = (d) => ({kind: d.kind, id: d.id, name: d.name, vscale: d.vscale || 1, manual: !!d.manual, exportTarget: d.exportTarget || 'unity', style: d.style || null, N: d.N, km: d.km, latN: d.latN, latS: d.latS, seed: d.seed, blend: d.blend || 0, rect: d.rect, detailAmp: d.detailAmp, elev: d.elev, biome: d.biome, rivers: d.rivers, roads: d.roads, pois: d.pois, cliffs: d.cliffs, canyons: d.canyons || [], plots: d.plots, zones: d.zones || [], lakes: d.lakes || [], vegZones: d.vegZones || [], vegBiome: d.vegBiome || {}, towns: d.towns || [], proposals: d.proposals || [], atlas:d.atlas,caves:d.caves,sketch: d.sketch || null, ref: d.ref || null, savedViews: d.savedViews || []});
function projectRecord(){ saveActive(); return {v: 2, dirty: fileDirty, world: plainDoc(docs.world), regions: docs.regions.map(plainDoc), active: isRegion() ? docs.regions.indexOf(active) : -1}; }
async function autosave(){
  clearTimeout(saveTimer); saveTimer = 0; if (!docs.world) return;
  try { await idbPut('current', projectRecord()); saveBroken = false; if (!saveTimer) setSaveState('saved'); }
  catch {
    if (!saveBroken) toast('Не удалось сохранить карту в браузере. Скачайте проект файлом (Ctrl+S), чтобы не потерять работу.');
    saveBroken = true; setSaveState('failed');
  }
}
// an edit made just before the tab is hidden or closed is written at once instead of waiting for the timer
function flushSave(){ if (saveTimer) autosave(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
window.addEventListener('pagehide', flushSave);
window.addEventListener('beforeunload', (e) => { if (saveState === 'failed' && fileDirty) { e.preventDefault(); e.returnValue = ''; } });
async function readRecord(key){
  try {
    const rec = await idbGet(key);
    if (!rec) return null;
    const fix = (d, kind) => { const o = Object.assign(newDoc(kind), d, {exportTarget: normalizeExportTarget(d.exportTarget)}); o.kind = kind; o.savedViews = readSavedViews(d.savedViews); o.cliffs = o.cliffs || []; o.canyons = o.canyons || []; o.plots = o.plots || []; o.zones = o.zones || []; o.lakes = o.lakes || []; o.vegZones = o.vegZones || []; o.vegBiome = o.vegBiome || {}; o.towns = o.towns || []; o.proposals = o.proposals || []; o.sketch = o.sketch || null; return (o.elev && o.elev.length === o.N * o.N) ? o : null; };
    if (rec.v === 2) { const W = fix(rec.world, 'world'); if (!W) return null; return {world: W, regions: (rec.regions || []).map(r => fix(r, 'region')).filter(Boolean), active: rec.active, dirty: rec.dirty !== false}; }
    if (rec.v === 1 && rec.elev) { const W = newDoc('world'); Object.assign(W, rec.world, {N: rec.N, elev: rec.elev, biome: rec.biome, rivers: rec.rivers || [], roads: rec.roads || [], pois: rec.pois || []}); W.kind = 'world'; return {world: W, regions: [], active: -1, dirty: true}; }
    return null;
  } catch { return null; }
}
function loadAutosave(){ return readRecord('current'); }
// The way back for «Новая карта» and «Открыть»: a project about to be replaced is kept in the browser. The list
// `kept-index` holds the newest first, KEPT_MAX at most; each entry names the key of its record.
const KEPT_MAX = 5;
function idbDel(key){ return idbOpen().then(db => new Promise((res, rej) => { const t = db.transaction('maps', 'readwrite'); t.objectStore('maps').delete(key); t.oncomplete = () => { db.close(); res(); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; })); }
async function keptList(){
  try {
    let list = await idbGet('kept-index');
    if (!list) { const m = await idbGet('previous-meta'); list = m ? [{key: 'previous', name: m.name, at: m.at}] : []; } // the single slot of the earlier version
    return list;
  } catch { return []; }
}
async function keepPrevious(){
  try {
    const key = 'kept:' + Date.now(), list = await keptList();
    await idbPut(key, projectRecord());
    list.unshift({key, name: docs.world.name, at: Date.now(), N: docs.world.N, regions: docs.regions.length});
    for (const old of list.splice(KEPT_MAX)) await idbDel(old.key).catch(() => {});
    await idbPut('kept-index', list); return true;
  } catch { return false; }
}
async function dropKept(key){ try { const list = (await keptList()).filter(e => e.key !== key); await idbDel(key); await idbPut('kept-index', list); } catch {} }
async function openKept(key){
  const rec = await readRecord(key);
  if (!rec) { toast('Прошлая карта не найдена'); await dropKept(key); return false; }
  await dropKept(key); await keepPrevious(); // the open map takes its place in the list, so this step can be taken back too
  docs.world = rec.world; docs.regions = rec.regions; active = null; activate(rec.active >= 0 && rec.regions[rec.active] ? rec.regions[rec.active] : rec.world);
  $('banner').hidden = true; scheduleSave(); fileDirty = rec.dirty; toast('Прошлая карта возвращена'); return true;
}

