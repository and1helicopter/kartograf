// Workspace navigation and tool selection. Camera, history and document are shared.
const studio = document.querySelector('.app');
const glyphs = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  undo: 'M8 4L3 9l5 5M3 9h11a6 6 0 010 12h-4',
  redo: 'M16 4l5 5-5 5m5-5H10a6 6 0 000 12h4',
  search: 'M10.5 3a7.5 7.5 0 100 15 7.5 7.5 0 000-15M16 16l5 5',
  pair: 'M3 4h18v16H3zM12 4v16',
  link: 'M10 14l4-4M8 11l-3 3a4 4 0 005 5l3-3M16 13l3-3a4 4 0 00-5-5l-3 3',
  conflict: 'M12 3L2 20h20zM12 9v5M12 17v.01',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  cross: 'M3 8h13M12 4l4 4-4 4M21 16H8M12 12l-4 4 4 4',
  window: 'M3 5h12v10H3zM9 15v5h12V9h-6',
  back: 'M9 6l-6 6 6 6M3 12h18',
  ahead: 'M15 6l6 6-6 6M21 12H3',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 4v16M16 4v16',
  stop: 'M6 6h12v12H6z',
  up: 'M6 15l6-6 6 6',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18M12 7v5l3 2',
  cursor: 'M5 3l14 8-6 2-3 6z',
  star: 'M12 3l2.700 5.600 6.100.8-4.500 4.300 1.100 6.100L12 16.900 6.600 19.800l1.100-6.100L3.200 9.400l6.100-.8z',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  lasso: 'M12 4C6 4 3 7 3 10s4 5 9 5 9-2 9-5-3-6-9-6M8 15c-2 0-3 2-1 3s3-1 1-3M7 18c0 2-1 3-3 3',
  frame: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M10 4h4M10 20h4M4 10v4M20 10v4',
  hiddeneye: 'M4 4l16 16M9 6q7-2 13 6l-3 3M6 8l-4 4q6 8 13 6',
  target: 'M12 3v5m0 8v5M3 12h5m8 0h5M12 7a5 5 0 100 10 5 5 0 000-10',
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
  newFolder: 'M3 18V5q0-1 1-1h6l2 3h8q1 0 1 1v10q0 1-1 1H4q-1 0-1-1M12 10v6M9 13h6',
  noExport: 'M12 16V9M7 8l5-5 5 5M4 14v6h16v-6M3 3l18 18',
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
  syncPanes();
  layersChanged();
  renderProps();
  if (space === 'atlas') renderAtlasPanel();
  if (space === 'caves') renderCavePanel();
  syncInspector();
  syncRibbon();
  needsDraw = true;
}
$('trace').onchange = () => (needsDraw = true);
function resetStudio() {
  leaveWalk();
  forgetViews();
  closeAtlas();
  endCaveEdit();
  isPaused = false; // another map opens with its tool ready
  savedMode = null;
  skUndoStack = [];
  skRedoStack = [];
  space = inSketch() ? 'sketch' : view === '3d' ? 'scene' : 'map';
  if (isHome()) homeSpace = space;
  else view = mode2d;
  // another map opens in 3D with the camera on the left button
  if (space === 'scene') Object.assign(v3, {edit: false});
  for (const id of ['skOverlay', 'overlayOn']) chooseLayer(id, 'map', false);
  syncStudio();
}
