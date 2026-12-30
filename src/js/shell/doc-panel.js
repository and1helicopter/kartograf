/* ================= Doc panel ================= */
function syncBlendUI(){ const el = $('blendM'); el.value = meta.blend ? meta.blend : ''; el.placeholder = 'авто ≈ ' + fmtLen(blendPx() * mppNow()); }
function setBlend(v){ if (!mayEditProject(syncBlendUI)) return; meta.blend = clamp(Math.round(+v || 0), 0, 20000); saveActive(); syncBlendUI(); markDirty(0, 0, N, N); scheduleSave(); if (isSceneShown()) build3D(true); }
$('blendM').onchange = (e) => setBlend(e.target.value);
$('upBtn').onclick = async () => {
  const {world} = docs;
  const doc = active;
  if (!(await askBox('Удвоить сетку?', `Карта станет ${N * 2} × ${N * 2} точек. Рельеф по всей карте получит мелкие детали и эрозию — в том числе там, где вы правили его вручную.`, 'Удвоить', 'Отменить это нельзя: шаги и ветки мира пропадут. Надёжнее сначала сохранить проект в файл.'))) return;
  if (docs.world !== world || active !== doc) return;
  $('upBtn').disabled = true;
  try {
    // another map may have been opened while the copy was being written
    if ((await backupBefore('Сетка ×2')) && docs.world === world && active === doc) await upscaleGrid();
  } finally {
    $('upBtn').disabled = false;
  }
};
function syncDocUI(){
  const reg = isRegion();
  $('backWorld').hidden = !reg; $('lvl').textContent = reg ? 'Регион' : 'Мир'; $('lvl').classList.toggle('region', reg);
  $('mapName').value = meta.name; $('docTitle').textContent = reg ? 'Регион' : 'Мир'; syncRefBtn();
  $('kmLabel').textContent = reg ? 'Ширина региона, км' : 'Ширина мира, км';
  $('worldKm').value = +meta.km.toFixed(3); $('worldKm').readOnly = reg; $('latN').readOnly = reg; $('latS').readOnly = reg;
  $('latN').value = +meta.latN.toFixed(2); $('latS').value = +meta.latS.toFixed(2); $('gridInfo').value = `${N} × ${N}`; syncBlendUI();
  const mpp = mppNow();
  if (reg) {
    const W = docs.world; const mppW = W.km * 1000 / W.N;
    $('cellInfo').textContent = `Пиксель ${fmtLen(mpp)}. Регион вырезан из мира «${W.name}»: смещение ${fmtLen(active.rect.x * mppW)} на восток и ${fmtLen(active.rect.y * mppW)} на юг от северо-западного угла. Размер и климат задаются миром. Регион — отдельная копия: более поздние правки мира сюда не попадают.`;
  } else $('cellInfo').textContent = `Один пиксель ≈ ${fmtLen(mpp)}. Широта задаёт климат для биома «Авто».`;
  $('mapSize').textContent = fmtLen(meta.km*1000) + ' × ' + fmtLen(meta.km*1000);
  renderRegionList();
  $('upRow').hidden = reg || N >= 4096; $('upBtn').textContent = `Сетка ×2: ${N * 2} × ${N * 2}`; $('upBtn').title = `Удвоить разрешение карты: ${fmtLen(mpp)} → ${fmtLen(mpp / 2)} на пиксель. Рельеф получит мелкие детали и эрозию, объекты останутся на местах.`;
}
let goneRegion = null; // the region deleted last: «Вернуть» brings it back until the project is replaced
/** The world and its regions: the tab «Области» of «Структура». */
function renderRegionList(){
  if (goneRegion && goneRegion.world !== docs.world) goneRegion = null;
  $('regHint').hidden = isRegion() || docs.regions.length > 0;
  fillRegionList($('placeList'));
}
function placeRow(name, isOpen, note) {
  const row = document.createElement('div');
  row.className = isOpen ? 'reg cur' : 'reg';
  row.innerHTML = `<b data-noi18n></b>${isOpen ? '<span class="hint">открыт</span>' : '<button class="btn small" data-open>Открыть</button>'}<small>${note}</small>`;
  row.querySelector('b').textContent = name;
  return row;
}
function fillRegionList(list) {
  const {world, regions} = docs;
  list.replaceChildren();
  const worldRow = placeRow(world.name, active === world, `Мир · ${fmtLen(world.km * 1000)}`);
  if (active !== world) worldRow.querySelector('[data-open]').onclick = () => openPlace(world);
  list.append(worldRow);
  regions.forEach((region, k) => {
    const note = `${fmtLen(region.km * 1000)} · ${region.N}² · ${fmtLen(region.km * 1000 / region.N)}/пикс`;
    const row = placeRow(region.name, region === active, note);
    list.append(row);
    if (region === active) return;
    row.querySelector('[data-open]').onclick = () => openPlace(region);
    row.querySelector('small').insertAdjacentHTML('beforebegin', '<button class="btn small danger" data-del>Удалить</button>');
    row.querySelector('[data-del]').onclick = (e) => deleteRegion(region, e.currentTarget);
  });
  if (!goneRegion) return;
  const row = document.createElement('div');
  row.className = 'reg gone';
  row.innerHTML = '<span class="hint"></span><button class="btn small" data-back>Вернуть</button>';
  row.querySelector('span').textContent = `Удалён: ${goneRegion.doc.name}`;
  row.querySelector('[data-back]').onclick = () => {
    if (isProjectBusy()) {
      mayEdit();
      return;
    }
    const {doc, k} = goneRegion;
    goneRegion = null;
    regions.splice(Math.min(k, regions.length), 0, doc);
    renderRegionList();
    needsDraw = true;
    scheduleSave();
  };
  list.append(row);
}
async function deleteRegion(region, button) {
  if (isProjectBusy()) {
    mayEdit();
    return;
  }
  const {world, regions} = docs;
  button.disabled = true;
  const mayGoOn = await backupBefore('Удаление региона');
  button.disabled = false;
  const k = regions.indexOf(region);
  // the project or the open region may have changed while the copy was being written
  if (!mayGoOn || docs.world !== world || k < 0 || region === active || isProjectBusy()) return;
  goneRegion = {doc: region, k, world};
  stopTasksOf(region);
  regions.splice(k, 1);
  renderRegionList();
  needsDraw = true;
  scheduleSave();
}
function openPlace(place) {
  closePopover();
  openDoc(place);
}
/** The project dialog repeats the name and the save marks of the header. */
function syncProjectDialog() {
  $('docName').value = meta.name;
  const marks = [MARK_TEXTS[saveMark()], copyMark()?.full].filter(Boolean);
  $('docSaved').textContent = marks.map(tr).join(' · ') || 'Правок ещё нет';
}
$('docName').oninput = () => {
  $('mapName').value = $('docName').value;
  $('mapName').dispatchEvent(new Event('input'));
};
$('docSave').onclick = async () => {
  await saveProject();
  syncProjectDialog();
};
$('mapName').oninput = (e) => { if (!mayEditProject(() => { $('mapName').value = $('docName').value = meta.name; })) return; meta.name = e.target.value || 'Без названия'; saveActive(); renderRegionList(); needsDraw = true; scheduleSave(); };
$('worldKm').onchange = (e) => { if (isRegion() || !mayEditProject(syncDocUI)) return; meta.km = clamp(+e.target.value || 40, 0.1, 5000); syncDocUI(); renderToolBody(); markDirty(0, 0, N, N); if(isSceneShown())build3D(true); scheduleSave(); };
$('latN').onchange = (e) => { if (isRegion() || !mayEditProject(syncDocUI)) return; meta.latN = clamp(+e.target.value, -89, 89); markDirty(0, 0, N, N); scheduleSave(); };
$('latS').onchange = (e) => { if (isRegion() || !mayEditProject(syncDocUI)) return; meta.latS = clamp(+e.target.value, -89, 89); markDirty(0, 0, N, N); scheduleSave(); };

const MODES_2D = ['map', 'relief', 'height', 'biome'];
const MODE2D_KEY = 'kartograf.mode2d';

function isMode2d(value) {
  return MODES_2D.includes(value);
}

function storedMode2d() {
  let stored = null;
  try {
    stored = localStorage.getItem(MODE2D_KEY);
  } catch {
    // storage is optional: without it the page starts in the normal mode
  }
  return isMode2d(stored) ? stored : 'map';
}

// The last 2D mode: the 2D view button returns to it after 3D; it survives a reload.
let mode2d = storedMode2d();
view = mode2d;

function rememberMode2d(mode) {
  mode2d = mode;
  // The top navigation restores the previous mode when leaving the sketch.
  if (inSketch()) return;
  try {
    localStorage.setItem(MODE2D_KEY, mode);
  } catch {
    // storage is optional: the mode is then remembered until the page closes
  }
}

// Shows the 2D map in a mode (map | relief | height | biome), or the 3D view for '3d'; ignores other values.
function setView(nextView) {
  if (nextView === '3d') {
    switchSpace('scene');
    return;
  }
  if (!isMode2d(nextView)) return;
  if (inSketch() && nextView !== 'map') {
    toast('Сначала постройте модель — шаг 3');
    return;
  }
  if (view === '3d') switchSpace('map');
  if (view === '3d') return; // a long job is running
  view = nextView;
  rememberMode2d(nextView);
  if (nextView === 'height') updHRange();
  syncMapOpts();
  syncStudio();
  markDirty(0, 0, N, N);
}
function syncMapOpts(){
  syncLayers();
  $('dpOn').checked = CT.detail !== false; $('flatOn').checked = !!CT.flat; $('flatLeg').hidden = !CT.flat; $('ctOn').checked = CT.on; $('ctStep').value = String(CT.step); $('ctLbl').checked = CT.labels; $('ctLbl').disabled = !CT.on; $('hMode').value = CT.hmode;
  const hv = mode2d === 'height' && isFlatShown() && isHome(); $('hLegend').hidden = !hv; if (hv) drawHLegend();
}
function drawHLegend(){
  const c = $('hLegCv'), g = c.getContext('2d'), W = c.width, Hh = c.height; g.clearRect(0, 0, W, Hh);
  if (CT.hmode === 'grey') { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#0a0a0a'); gr.addColorStop(1, '#f5f5f5'); g.fillStyle = gr; g.fillRect(0, 4, W, 22); return; }
  const sea = W * 0.22, land = W - sea;
  for (let x = 0; x < W; x++) { let h = x < sea ? -HR.deep * (1 - x / sea) : (x - sea) / land * HR.top; if (CT.hmode === 'bands') h = (Math.floor(h / CT.step) + 0.5) * CT.step; const o = hypsoAt(h); g.fillStyle = `rgb(${HB[o]},${HB[o + 1]},${HB[o + 2]})`; g.fillRect(x, 4, 1, 22); }
  g.fillStyle = getComputedStyle(document.body).color; g.font = '500 18px "JetBrains Mono", monospace'; g.textBaseline = 'top';
  const lbl = (x, t, al) => { g.textAlign = al; g.fillText(t, x, 34); g.fillRect(Math.min(W - 2, Math.max(0, x - 1)), 22, 2, 8); };
  lbl(2, '−' + HR.deep, 'left'); lbl(sea, '0', 'center'); lbl(sea + land / 2, String(HR.top / 2), 'center'); lbl(W - 2, HR.top + ' м', 'right');
}
$('ctOn').onchange = (e) => { CT.on = e.target.checked; saveCT(); syncMapOpts(); needsDraw = true; };
$('ctStep').onchange = (e) => { CT.step = +e.target.value; saveCT(); if (mode2d === 'height') { markDirty(0, 0, N, N); drawHLegend(); } needsDraw = true; };
$('ctLbl').onchange = (e) => { CT.labels = e.target.checked; saveCT(); needsDraw = true; };
$('dpOn').onchange = (e) => { CT.detail = e.target.checked; saveCT(); DP.img = null; needsDraw = true; };
$('flatOn').onchange = (e) => { CT.flat = e.target.checked; saveCT(); syncMapOpts(); needsDraw = true; };
$('hMode').onchange = (e) => { CT.hmode = e.target.value; saveCT(); markDirty(0, 0, N, N); drawHLegend(); };
