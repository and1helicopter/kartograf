// Workspace navigation and tool selection. Camera, history and document are shared.
const studio = document.querySelector('.app');
const glyphs = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  undo: 'M8 4L3 9l5 5M3 9h11a6 6 0 010 12h-4',
  redo: 'M16 4l5 5-5 5m5-5H10a6 6 0 000 12h4',
  search: 'M10.5 3a7.5 7.5 0 100 15 7.5 7.5 0 000-15M16 16l5 5',
  pair: 'M3 4h18v16H3zM12 4v16',
  grip: 'M9 5v.01M15 5v.01M9 12v.01M15 12v.01M9 19v.01M15 19v.01',
  dots: 'M5 12v.01M12 12v.01M19 12v.01',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  pin: 'M9 3h6l-1 7 3 3v2H7v-2l3-3zM12 15v6',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  eye: 'M2 12q10-14 20 0-10 14-20 0M12 9a3 3 0 100 6 3 3 0 000-6',
  top: 'M4 6l8-3 8 3v12l-8 3-8-3zM12 3v18M4 12h16',
  reset: 'M4 4v6h6M5 10a8 8 0 111 7',
  walk: 'M13 4a1 1 0 100 .1M12 8l-3 3-2 1m5-4l3 4 3 1m-6-5l-1 6 3 3 1 5m-4-8l-3 7',
  check: 'M4 12l5 5L20 6',
  sliders:
    'M3 7h11m4 0h3M3 17h3m4 0h11M14 7a2 2 0 104 0 2 2 0 10-4 0M6 17a2 2 0 104 0 2 2 0 10-4 0',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  cube: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  pen: 'M4 16L17 3q1-1 2 0l2 2q1 1 0 2L8 20l-6 2zM14 6l4 4M4 16l4 4',
  scroll:
    'M5 3h14q2 0 2 3v2h-4M5 3q-2 0-2 3v11m14-11q0-3 2-3m-2 3v12q0 3-3 3H5q-3 0-3-4h10q0 4 3 4M7 8h6m-6 4h4',
  cave: 'M2 19l4-11 7-5 6 5 3 11h-7v-5l-3-3-3 3v5zM5 19l2-6',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  folder: 'M3 18V5q0-1 1-1h6l2 3h7q1 0 1 1v2M3 19l3-9h16l-3 9z',
  save: 'M4 3h12l5 5v13H3V3zM7 3v6h9V3M7 21v-8h10v8',
  export: 'M12 16V3M7 8l5-5 5 5M4 14v6h16v-6',
  mountain: 'M2 20 9 6l4 7 3-6 6 13zM6 12l3 2 2-2',
  water: 'M2 7q2.5 2.5 5 0t5 0 5 0 5 0M2 12q2.5 2.5 5 0t5 0 5 0 5 0M2 17q2.5 2.5 5 0t5 0 5 0 5 0',
  tree: 'M9 2 4 9h2l-4 6h2l-2 3h14l-3-4h2l-4-5h3zM9 18v4m7-16 4 6h-2l4 6h-3m-1 0v3',
  town: 'M3 21V5h3v3h3V5h2v3h3V5h3v16M1 21h21M8 21v-5a2 2 0 014 0v5m5-9h4v9',
  region: 'M3 7V3h4m4 0h3m4 0h3v4m0 4v3m0 4v3h-4m-4 0h-3m-4 0H3v-4m0-4v-3M8 8h8v8H8z',
  panel: 'M3 4h18v16H3zM9 4v16',
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  globe: 'M22 12a10 10 0 11-20 0 10 10 0 0120 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  select: 'M5 3l14 8-6 2-3 6z',
  hand: 'M6 13V6a1.5 1.5 0 013 0v5-7a1.5 1.5 0 013 0v7-6a1.5 1.5 0 013 0v6-4a1.5 1.5 0 013 0v8q0 7-6 7-4 0-6-4l-4-6q0-3 4 1z',
};
function studioIcon(key) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    glyphs[key] +
    '"/></svg>'
  );
}
document.querySelectorAll('[data-icon]').forEach((b) => {
  b.insertAdjacentHTML('afterbegin', studioIcon(b.dataset.icon));
  if (!b.textContent.trim()) b.setAttribute('aria-label', b.title);
});
let space = 'map',
  savedMode = null;

function openProjectDialog() {
  syncProjectDialog();
  openModal('projectModal', $('worldKm'));
}

/** The parts of the page that belong to the open workspace. */
function syncStudio() {
  overlayCanvas = null;
  studio.dataset.space = space;
  $('atlasCanvas').hidden = space !== 'atlas';
  $('zoomBar').hidden = view === '3d';
  syncLayers();
  renderProps();
  if (space === 'atlas') renderAtlasPanel();
  if (space === 'caves') renderCavePanel();
  syncInspector();
  syncRibbon();
  needsDraw = true;
}
function switchSpace(next) {
  if (!active || genBusy || eroding || stroke || (next === 'sketch' && isRegion())) return;
  if (next === space) return;
  closePopover();
  isPaused = false;
  if (space === 'map') clearSelection();
  if (draft) finishDraft();
  $('banner').hidden = true;
  leaveWalk();
  if (space === 'atlas') closeAtlas();
  if (space === 'caves') endCaveEdit();
  if (inSketch()) {
    sketch.stage = 'model';
    skStroke = null;
    skDrag = null;
    skSel = -1;
    if (savedMode) mode2d = savedMode;
    savedMode = null;
  }
  space = next;
  v3.edit = false; // 3D and the caves begin with the camera on the left button
  if (next === 'sketch') {
    savedMode = mode2d;
    if (!sketch)
      sketch = {
        fromMap: true,
        land: [],
        lines: [],
        marks: [],
        opt: {rough: 0.5, hMul: 1, seed: meta.seed, foot: 0.55, valleys: 0.6},
      };
    sketch.stage = 'sketch';
    saveActive();
  }
  syncSketchUI();
  const target = next === 'scene' || next === 'caves' ? '3d' : next === 'sketch' ? 'map' : mode2d;
  if (next === 'caves' && view === '3d' && built?.window) build3D();
  setView(target);
  if (view === '3d' && $('load3d').hidden) drawCaves3D();
  syncRibbon();
}
$('waterOn').onchange = () => {
  for (const lake of lakes) lakeDirty(lake);
  needsDraw = true;
};
$('wetOn').onchange =
  $('townsOn').onchange =
  $('pathsOn').onchange =
  $('namesOn').onchange =
  $('skOverlay').onchange =
  $('trace').onchange =
  $('overlayOn').onchange =
    () => {
      needsDraw = true;
      syncLayers();
    };
function resetStudio() {
  leaveWalk();
  closeAtlas();
  endCaveEdit();
  isPaused = false; // another map opens with its tool ready
  savedMode = null;
  skUndoStack = [];
  skRedoStack = [];
  space = inSketch() ? 'sketch' : view === '3d' ? 'scene' : 'map';
  $('skOverlay').checked = $('overlayOn').checked = false;
  syncStudio();
}
