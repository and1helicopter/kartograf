/* ================= Doc panel ================= */
function syncBlendUI(){ const el = $('blendM'); el.value = meta.blend ? meta.blend : ''; el.placeholder = 'авто ≈ ' + fmtLen(blendPx() * mppNow()); }
function setBlend(v){ meta.blend = clamp(Math.round(+v || 0), 0, 20000); saveActive(); syncBlendUI(); markDirty(0, 0, N, N); scheduleSave(); if (view === '3d') build3D(true); }
$('blendM').onchange = (e) => setBlend(e.target.value);
$('upBtn').onclick = async () => {
  if (!(await askBox('Удвоить сетку?', `Карта станет ${N * 2} × ${N * 2} точек. Рельеф по всей карте получит мелкие детали и эрозию — в том числе там, где вы правили его вручную.`, 'Удвоить', 'Отменить это нельзя: история отмены мира очистится. Надёжнее сначала сохранить проект в файл.'))) return;
  $('upBtn').disabled = true; try { await upscaleGrid(); } finally { $('upBtn').disabled = false; }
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
/** The regions of the world stand in the switcher of places and beside the region tool. */
function renderRegionList(){
  if (goneRegion && goneRegion.world !== docs.world) goneRegion = null;
  $('regHint').hidden = isRegion() || docs.regions.length > 0;
  for (const list of [$('placeList'), $('regList')]) fillRegionList(list);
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
  if (list.id === 'placeList') {
    const row = placeRow(world.name, active === world, `Мир · ${fmtLen(world.km * 1000)}`);
    if (active !== world) row.querySelector('[data-open]').onclick = () => openPlace(world);
    list.append(row);
  }
  regions.forEach((region, k) => {
    const note = `${fmtLen(region.km * 1000)} · ${region.N}² · ${fmtLen(region.km * 1000 / region.N)}/пикс`;
    const row = placeRow(region.name, region === active, note);
    list.append(row);
    if (region === active) return;
    row.querySelector('[data-open]').onclick = () => openPlace(region);
    row.querySelector('small').insertAdjacentHTML('beforebegin', '<button class="btn small danger" data-del>Удалить</button>');
    row.querySelector('[data-del]').onclick = () => {
      goneRegion = {doc: region, k, world};
      regions.splice(k, 1);
      renderRegionList();
      needsDraw = true;
      scheduleSave();
    };
  });
  if (!goneRegion) return;
  const row = document.createElement('div');
  row.className = 'reg gone';
  row.innerHTML = '<span class="hint"></span><button class="btn small" data-back>Вернуть</button>';
  row.querySelector('span').textContent = `Удалён: ${goneRegion.doc.name}`;
  row.querySelector('[data-back]').onclick = () => {
    const {doc, k} = goneRegion;
    goneRegion = null;
    regions.splice(Math.min(k, regions.length), 0, doc);
    renderRegionList();
    needsDraw = true;
    scheduleSave();
  };
  list.append(row);
}
function openPlace(place) {
  closePopover();
  activate(place);
}
$('backWorld').onclick = () => activate(docs.world);
/** The project dialog repeats the name and the save marks of the header. */
function syncProjectDialog() {
  $('docName').value = meta.name;
  $('docSaved').textContent = [$('saveState'), $('fileState')].filter(mark => !mark.hidden).map(mark => mark.textContent).join(' · ') || 'Правок ещё нет';
}
$('docName').oninput = () => {
  $('mapName').value = $('docName').value;
  $('mapName').dispatchEvent(new Event('input'));
};
$('docSave').onclick = async () => {
  await saveProject();
  syncProjectDialog();
};
$('mapName').oninput = (e) => { meta.name = e.target.value || 'Без названия'; saveActive(); renderRegionList(); needsDraw = true; scheduleSave(); };
$('worldKm').onchange = (e) => { if (isRegion()) return; meta.km = clamp(+e.target.value || 40, 0.1, 5000); syncDocUI(); renderToolBody(); markDirty(0, 0, N, N); if(view==='3d')build3D(true); scheduleSave(); };
$('latN').onchange = (e) => { if (isRegion()) return; meta.latN = clamp(+e.target.value, -89, 89); markDirty(0, 0, N, N); scheduleSave(); };
$('latS').onchange = (e) => { if (isRegion()) return; meta.latS = clamp(+e.target.value, -89, 89); markDirty(0, 0, N, N); scheduleSave(); };

// 2D display modes and the ids of their buttons in the on-map switcher (#viewModes)
const MODE2D_BUTTONS = {map: 'vMap', relief: 'vRelief', height: 'vHeight', biome: 'vBiome'};
const MODE2D_KEY = 'kartograf.mode2d';

function isMode2d(value) {
  return Object.hasOwn(MODE2D_BUTTONS, value);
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

function syncViewButtons() {

  for (const [mode, id] of Object.entries(MODE2D_BUTTONS)) {
    $(id).setAttribute('aria-pressed', String(mode === mode2d));
  }
}

// Switches the view to a 2D mode (map | relief | height | biome) or '3d'; ignores other values.
function setView(nextView) {
  const is3d = nextView === '3d';
  if (!is3d && !isMode2d(nextView)) return;
  if (inSketch() && nextView !== 'map') {
    toast('Сначала постройте модель — шаг 3');
    return;
  }
  const previousView = view;
  view = nextView;
  if (!is3d) rememberMode2d(nextView);
  syncViewButtons();
  if (space==='scene'||space==='map') space=is3d?'scene':'map';
  if (nextView === 'height') updHRange();
  syncMapOpts();
  if (is3d) {
    if (previousView !== '3d') enter3D();
    syncStudio();
    return;
  }
  if (previousView === '3d') exit3D();
  syncStudio();
  markDirty(0, 0, N, N);
}
function syncMapOpts(){
  $('viewModes').hidden = space !== 'map'; syncLayers();
  $('dpOn').checked = CT.detail !== false; $('flatOn').checked = !!CT.flat; $('flatLeg').hidden = !CT.flat; $('ctOn').checked = CT.on; $('ctStep').value = String(CT.step); $('ctLbl').checked = CT.labels; $('ctLbl').disabled = !CT.on; $('hMode').value = CT.hmode;
  const hv = view === 'height' && space === 'map'; $('hLegend').hidden = !hv; if (hv) drawHLegend();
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
$('ctStep').onchange = (e) => { CT.step = +e.target.value; saveCT(); if (view === 'height') { markDirty(0, 0, N, N); drawHLegend(); } needsDraw = true; };
$('ctLbl').onchange = (e) => { CT.labels = e.target.checked; saveCT(); needsDraw = true; };
$('dpOn').onchange = (e) => { CT.detail = e.target.checked; saveCT(); DP.img = null; needsDraw = true; };
$('flatOn').onchange = (e) => { CT.flat = e.target.checked; saveCT(); syncMapOpts(); needsDraw = true; };
$('hMode').onchange = (e) => { CT.hmode = e.target.value; saveCT(); markDirty(0, 0, N, N); drawHLegend(); };
for (const [mode, id] of Object.entries(MODE2D_BUTTONS)) {
  $(id).onclick = () => setView(mode);
}
syncViewButtons();

