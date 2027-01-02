/* ================= 3D inspection window ================= */
let pending3D;

function updateGridInfo3D() {
  if (!built) return;
  const {G, cols, rows, x, y, minH, maxH, window: selection} = built;
  const width = fmtLen(meta.km * 1000);
  const spacing = Number(((meta.km * 1000) / (G - 1)).toPrecision(4));
  let mode = G < N ? 'Обзор' : 'Вся сетка';
  if (selection) mode = `Исходные точки X ${x}–${x + cols - 1}, Y ${y}–${y + rows - 1}`;
  const range = `${width} × ${width}, высоты ${Math.round(minH)}…${Math.round(maxH)} м, сетка ${N}×${N}.`;
  if (CHUNKS.root) {
    // `mode` tells maps whose every sample does not fit into one picture
    const near = `Вблизи шаг ${fmtSpacing(SURF.mOut)}, как в экспорте высокого разрешения.`;
    const parts = [range, `${mode}.`, near, `Вертикальный масштаб ${vExag()}×.`];
    if (refineShown3D < 100) parts.push(`Уточняю рельеф: ${refineShown3D} %.`);
    $('v3Info').textContent = parts.map(tr).join(' ');
  } else {
    const details = `Шаг ${spacing} м, вертикальный масштаб ${vExag()}×.`;
    $('v3Info').textContent = `${tr(range)} ${tr(mode)} (${cols}×${rows}). ${tr(details)}`;
  }
  $('v3Window').hidden = $('v3Borders').hidden = N <= MAX_GRID_3D;
  $('v3NativeHelp').hidden = N <= MAX_GRID_3D;
  $('v3Overview').disabled = !selection;
  $('v3TextureLimit').hidden = N <= T3.renderer.capabilities.maxTextureSize || !!selection;
}

let refineShown3D = 100; // percent in the text

/** Progress in steps of ten, so that the text does not flicker. */
function updateRefineInfo3D(isDone) {
  const percent = isDone ? 100 : Math.min(90, Math.floor(refineProgress() * 10) * 10);
  if (percent === refineShown3D) return;
  refineShown3D = percent;
  updateGridInfo3D();
}

/** The export dialog chose another grid or another relief: 3D shows it too. */
function followExportGrid3D() {
  if (isSceneShown() && CHUNKS.root && $('load3d').hidden) build3D(true);
}
for (const id of ['exTile', 'exTiles', 'exDet', 'exEro'])
  $(id).addEventListener('change', followExportGrid3D);

// Listen after Settings has applied the document scale.
$('setVscale').addEventListener('change', () => {
  if (isSceneShown()) updateGridInfo3D();
});
i18nHooks.push(() => {
  if (isSceneShown()) updateGridInfo3D();
});

function syncWindow3D() {
  updateGridInfo3D();
  const {cols, rows, x, y} = built;
  $('v3WinX').value = x;
  $('v3WinY').value = y;
  $('v3WinW').value = cols;
  $('v3WinH').value = rows;
}

// Only a change of area can reuse full-document textures. Entering the scene
// or changing the look must always reflect the latest colour and height data.
function scheduleView3D({keepView = false, selection = null, changeArea = false} = {}) {
  clearTimeout(pending3D);
  const doc = active;
  $('load3d').hidden = false;
  $('load3d').textContent = 'Строю 3D…';
  pending3D = setTimeout(() => {
    if (active !== doc || !isSceneShown()) {
      $('load3d').hidden = true;
      return;
    }
    try {
      build3D(keepView && space !== 'caves', selection, changeArea && space !== 'caves');
      $('load3d').hidden = true;
    } catch (error) {
      showError3D(error);
    }
  }, 30);
}

function showError3D(error) {
  $('load3d').hidden = false;
  $('load3d').textContent =
    'Не удалось открыть 3D: ' + (error?.message || error) + '. Проверьте поддержку WebGL.';
  leaveBrokenScene(error?.message || String(error));
}

function windowAxis3D(start, count) {
  const origin = clamp(Math.round(start), 0, N - 2);
  return [origin, clamp(Math.round(count), 2, Math.min(MAX_GRID_3D, N - origin))];
}

$('v3WinApply').onclick = () => {
  const [x, cols] = windowAxis3D(+$('v3WinX').value, +$('v3WinW').value);
  const [y, rows] = windowAxis3D(+$('v3WinY').value, +$('v3WinH').value);
  scheduleView3D({selection: {x, y, cols, rows}, changeArea: true});
};
$('v3Native').onclick = () => {
  const size = Math.min(MAX_GRID_3D, N);
  const start = (target) =>
    clamp(Math.round((target / 1000 + 0.5) * (N - 1) - (size - 1) / 2), 0, N - size);
  scheduleView3D({
    selection: {x: start(orbit.tx), y: start(orbit.tz), cols: size, rows: size},
    changeArea: true,
  });
};
$('v3Overview').onclick = () => scheduleView3D({changeArea: true});
$('v3Look').onchange = (e) => setScenePicture(e.target.value === 'natural' ? 'natural' : 'map');
