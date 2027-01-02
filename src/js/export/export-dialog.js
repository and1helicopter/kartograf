/* ================= Export (dialog) ================= */
const fmtMB = (b) =>
  b >= 1073741824
    ? (b / 1073741824).toFixed(1) + ' ГБ'
    : Math.max(1, Math.round(b / 1048576)) + ' МБ';
const fmtTime = (s) =>
  s < 90
    ? Math.max(5, Math.round(s / 5) * 5) + ' с'
    : s < 5400
      ? Math.round(s / 60) + ' мин'
      : (s / 3600).toFixed(1) + ' ч';
// eslint-disable-next-line prefer-const -- assigned in ground-textures.js, which shares this scope
let AMP_RATE = 1.6e6; // fine cells per second per worker, measured on the last run
/** Tile counts per side that the hi-res export offers for the open map, with their metres per point. */
function exportTileChoices(tileRes) {
  const size = meta.km * 1000,
    choices = [];
  for (let tiles = 1; tiles <= 24; tiles++) {
    const G = tiles * (tileRes - 1) + 1,
      mOut = size / (G - 1);
    if (mOut < 0.25 || G > 40000) break;
    // coarser than the map itself: pointless, unless nothing else is left
    if (mOut > mppNow() * 1.01 && tiles > 1) continue;
    choices.push({tiles, G, mOut});
  }
  return choices.length ? choices : [{tiles: 1, G: tileRes, mOut: size / (tileRes - 1)}];
}
/**
 * The grid of the hi-res export of the open map: what the dialog shows, or its default before the first opening.
 * Dialog, export and 3D all take it from here.
 * @returns {{tileRes: number, tiles: number, G: number, mOut: number}}
 */
function exportLattice() {
  const tileRes = +$('exTile').value,
    chosen = +$('exTiles').value,
    choices = exportTileChoices(tileRes);
  const kept = choices.find((c) => c.tiles === chosen);
  if (kept) return {tileRes, ...kept};
  // near a sixteenth of a map cell, within 2..8 m, in an archive of reasonable size
  const target = clamp(mppNow() / 16, 2, 8),
    fits = choices.filter((c) => c.G * c.G * 2 * 0.62 < 6.5e8 || c.tiles === 1),
    miss = (c) => Math.abs(Math.log(c.mOut / target));
  const best = (fits.length ? fits : choices).reduce((a, b) => (miss(b) < miss(a) ? b : a));
  return {tileRes, ...best};
}
function hiResOptions() {
  const {tileRes, tiles} = exportLattice();
  $('exTiles').innerHTML = exportTileChoices(tileRes)
    .map(
      (c) =>
        `<option value="${c.tiles}">${c.tiles} × ${c.tiles} — ${fmtLen(c.mOut)} на точку</option>`,
    )
    .join('');
  $('exTiles').value = String(tiles);
}
function updateHiInfo() {
  const on = packagesNow().includes('tiles');
  $('exHiBox').hidden = $('exHiInfo').hidden = !on;
  $('exRes').disabled = on;
  if (!on) return;
  const {tileRes: R, tiles: T, G, mOut: mo} = exportLattice(),
    fineCells = G * G + ampLevelCells(mo);
  const workers = AMP.ok === false ? 1 : clamp((navigator.hardwareConcurrency || 4) - 1, 1, 8),
    bytes = G * G * 2 * 0.62 + 40e6,
    secs = (fineCells * 1.42) / (AMP_RATE * workers) + (G * G) / 6e7;
  $('exHiInfo').textContent =
    `Итог ${G.toLocaleString('ru')} × ${G.toLocaleString('ru')} точек, ${fmtLen(mo)} на точку (в ${(mppNow() / mo).toFixed(1)} раза подробнее карты), ${T * T} ${plural(T * T, 'тайл', 'тайла', 'тайлов')} ${R}². Архив ≈ ${fmtMB(bytes)}, сборка ≈ ${fmtTime(secs)}.` +
    (bytes > 1.8e9 ? ' Архив больше 1,8 ГБ: распакуйте его и укажите импортёру папку.' : '') +
    ' Детали и эрозия видны в редакторе при сильном приближении — так же они лягут в экспорт.';
  $('exPx').value = tr(fmtLen(mo)); // a field's value is not translated with the page
}
/** Says so when the export does not carry the relief that the 3D view shows. */
function updateReliefNotice() {
  const {mOut} = exportLattice(),
    kinds = packagesNow(),
    isPlain = !kinds.includes('tiles'),
    hasRegions = territoryState().kind === 'world' && kinds.includes('separate');
  $('exRelief').hidden = !$('exEngine').checked || (!isPlain && !hasRegions);
  $('exReliefOn').hidden = !isPlain || $('exHi').checked || !!packageBlock('tiles');
  if ($('exRelief').hidden) return;
  const shown = `3D показывает рельеф ${fmtSpacing(mOut)} на точку.`,
    plain = fmtSpacing(packageSideM() / (+$('exRes').value - 1));
  const regionStep = () => {
    const steps = exportedRegions().map((region) => {
      const place = {isRegion: true, gridN: region.N};
      return (region.km * 1000) / (exportTargetResolution(exportTargetShown, place) - 1);
    });
    return fmtSpacing(Math.max(...steps));
  };
  const carried = isPlain
    ? `Этот экспорт — ${plain} на точку, сглаженный.`
    : `Регионы в этом архиве — до ${regionStep()} на точку, сглаженные.`;
  $('exReliefText').textContent = `${tr(shown)} ${tr(carried)}`;
}
let exHiUser = null;
$('exHi').onchange = () => {
  exHiUser = $('exHi').checked;
  updateExportInfo();
};
$('exReliefOn').onclick = () => $('exHi').click();
$('exTile').onchange = () => {
  hiResOptions();
  updateHiInfo();
  updateReliefNotice();
};
$('exTiles').onchange = () => {
  updateHiInfo();
  updateReliefNotice();
};
['exDet', 'exEro'].forEach(
  (id) =>
    ($(id).oninput = () => {
      const v = +$(id).value;
      $(id + '-o').textContent = '×' + v.toFixed(1);
      AMPSET[id === 'exDet' ? 'detail' : 'erosion'] = v;
      dpStop();
      DP.first = null;
      DP.ver = -1;
      needsDraw = true;
    }),
);
function updateExportInfo() {
  const M = +$('exRes').value;
  const model = +$('exModel').value;
  const cells = clamp(+$('exCells').value || 2, 2, 512);
  $('exPx').value = tr(fmtLen(packageSideM() / (M - 1)));
  updateHiInfo();
  updateReliefNotice();
  const px = cells * 256;
  $('exTDInfo').textContent =
    `Ячейка ≈ ${TD_CELL_KM[model]} км. На выходе ≈ ${px}×${px} px по ${model} м (≈ ${((px * model) / 1000).toFixed(0)} км). Для вашего мира реалистично ${tdCellsAuto(model)} ячеек.`;
}
/** Metres of the side of the square that one package covers; of the first one when there are several. */
function packageSideM(state = territoryState()) {
  if (isPartOfWorld(state) && !state.block) return squareAround(state.shapes).size * mppNow();
  return (state.regions[0]?.km ?? meta.km) * 1000;
}

/* ---------- opening ---------- */

// The fields belong to one map. Coming back to it, from the check or from another map, finds them as they were left.
let fieldsOwner = '';
/** @type {Map<string, {target: string, composition: object}>} */
const keptFields = new Map();

/** Brings the fields in line with the open map; what has been set for it is not touched. */
function readyExportFields() {
  const key = `${docs.world.id}/${active.id}/${N}`;
  const target = currentExportTarget();
  if (key === fieldsOwner) {
    if (target !== exportTargetShown) applyExportTargetPreset(target);
    return;
  }
  if (fieldsOwner)
    keptFields.set(fieldsOwner, {target: exportTargetShown, composition: compositionNow()});
  const isSameProject = fieldsOwner.startsWith(`${docs.world.id}/`);
  fieldsOwner = key;
  if (!isSameProject) exHiUser = null; // the choice of another project
  $('exCells').value = tdCellsAuto(+$('exModel').value);
  applyExportTargetPreset(target);
  const kept = keptFields.get(key);
  if (kept?.target === target) {
    putComposition(kept.composition);
    syncExportTargetControls(target);
  }
}
/** Shows the dialog with what stands in it. */
function showExportDialog(focus) {
  dropPickedStyle(); // the game gets the style of the project, not one that is tried on
  hideExportReturn();
  if (!isRegion()) keepWorldPicture();
  readyExportFields();
  const isOfRegion = isRegion();
  $('tdSet').hidden = isOfRegion;
  $('tdRegionNote').hidden = !isOfRegion;
  $('exRegionsRow').hidden = isOfRegion || !exportedRegions().length;
  $('expTitle').textContent = isOfRegion ? `Экспорт региона «${meta.name}»` : 'Экспорт мира';
  syncExportTargetControls(currentExportTarget());
  openModal('exportModal', focus);
  if (!isCheckFresh() && !checkTask) runWorldCheck();
}
function openExport() {
  $('exProgress').textContent = '';
  // the first question of the dialog is the target
  showExportDialog(exportTargetRadio(currentExportTarget()));
}

['exRes', 'exCells'].forEach((id) => $(id).addEventListener('input', updateExportInfo));
$('exModel').onchange = () => {
  $('exCells').value = tdCellsAuto(+$('exModel').value);
  updateExportInfo();
};
function parseSnr(s) {
  const p = s.split(',').map((x) => +x.trim());
  if (p.length !== 5 || p.some((v) => !isFinite(v) || v <= 0)) return null;
  return p.join(',');
}
let exportCancel = false;
$('exImpGet').onclick = () =>
  offerFile(UNITY_PKG_NAME, new Blob([unityPackage()], {type: 'application/octet-stream'}));
$('exPng').onclick = () => {
  closeModals();
  openImageDialog();
};
// Terrain Diffusion strictness: five sliders write the comma-separated value its scripts take
{
  const names = ['Рельеф', 'Температура', 'Сезонность температуры', 'Осадки', 'Сезонность осадков'],
    vals = $('exSnr').value.split(',').map(Number);
  const rows = names.map((nm, k) =>
    sliderRow(
      nm,
      'exSnr' + k,
      0.2,
      3,
      0.1,
      vals[k],
      (v) => v.toFixed(1),
      (v) => {
        vals[k] = v;
        $('exSnr').value = vals.map((x) => x.toFixed(1)).join(',');
      },
    ),
  );
  $('exSnrRows').innerHTML = rows.map((r) => r.html).join('');
  rows.forEach((r) => r.bind());
}
$('exStop').onclick = () => {
  exportCancel = true;
  // the export works at priority 0; the preview and 3D go on, also with tiles that it shared
  ampCancel((job) => job.priority === 0, true);
  $('exProgress').textContent = 'Останавливаю…';
};
