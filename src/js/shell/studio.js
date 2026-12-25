// Workspace navigation and tool selection. Camera, history and document are shared.
const studio = document.querySelector('.app');
const glyphs = {
  down: 'M6 9l6 6 6-6',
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
const spaces = {map: 'v2d', scene: 'v3d', sketch: 'vSketch', atlas: 'vAtlas', caves: 'vCaves'};
const categories = {
  tabNature: [
    'Рельеф',
    'terrain',
    'raise',
    'smooth',
    'flatten',
    'peak',
    'ridge',
    'rock',
    'rough',
    'erode',
    'terrace',
    'cliff',
    'canyon',
  ],
  tabWater: ['Вода', 'river', 'lake', 'runoff', 'falls', 'erase'],
  tabCover: ['Биомы', 'biome', 'materials', 'veg', 'zone', 'poi', 'erase'],
  tabStruct: ['Объекты', 'poi', 'town', 'road', 'plot', 'erase'],
  tabRegions: ['Регионы', 'region', 'select'],
  sketch: [
    'Эскиз',
    'sk_land',
    'sk_sea',
    'sk_ridge',
    'sk_valley',
    'sk_gorge',
    'sk_mark',
    'sk_river',
    'sk_road',
    'sk_erase',
    'hand',
  ],
};
let category = 'tabNature',
  space = 'map',
  savedMode = null;
const narrowPanel = matchMedia('(max-width: 760px)');
function panelOpen(open) {
  studio.classList.toggle('folded', !open);
  $('railToggle').setAttribute('aria-expanded', String(open));
}
panelOpen(!narrowPanel.matches);
narrowPanel.onchange = () => panelOpen(!narrowPanel.matches);
$('railToggle').onclick = () => panelOpen(studio.classList.contains('folded'));
$('projectBtn').onclick = $('sizeBtn').onclick = () => {
  openModal('projectModal');
  $('worldKm').focus();
};
$('closeProject').onclick = closeModals;

// Small choices about the panels outlive the page.
function rememberFlag(key, isOn) {
  try {
    localStorage.setItem(key, isOn ? '1' : '0');
  } catch {
    // storage is optional: the choice then lasts until the page closes
  }
}
/** @returns {boolean|null} null when nothing was remembered */
function rememberedFlag(key) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? null : value === '1';
  } catch {
    return null; // storage is optional
  }
}

const LAYERS_KEY = 'kartograf.layers';
const narrowLayers = matchMedia('(max-width: 1059px)');
function layersOpen(open) {
  $('mapOpts').classList.toggle('collapsed', !open);
  $('layersToggle').setAttribute('aria-expanded', String(open));
}
$('layersToggle').onclick = () => {
  const open = $('mapOpts').classList.contains('collapsed');
  layersOpen(open);
  rememberFlag(LAYERS_KEY, open);
};
layersOpen(rememberedFlag(LAYERS_KEY) ?? !narrowLayers.matches);
// a window that becomes narrow folds the panel, and a wide one brings the remembered state back
narrowLayers.onchange = () =>
  layersOpen(!narrowLayers.matches && (rememberedFlag(LAYERS_KEY) ?? true));
function revealPanel() {
  const panel = document.querySelector('.inspector');
  panel.scrollTop = 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  window.anime.remove(panel);
  window.anime({
    targets: panel,
    opacity: [0.75, 1],
    translateX: [-5, 0],
    duration: 180,
    easing: 'easeOutQuad',
  });
}
// Relief has twelve tools. The frequent ones are always in view, the rest wait under «Ещё».
const MORE_KEY = 'kartograf.moreTools';
const RARE_TOOLS = ['rock', 'rough', 'erode', 'terrace', 'cliff', 'canyon'];
let areRareToolsShown = rememberedFlag(MORE_KEY) ?? false;
function moreToolsButton() {
  const b = document.createElement('button');
  b.className = 'tool more-tools';
  b.id = 'moreTools';
  b.title = 'Остальные инструменты рельефа';
  b.setAttribute('aria-expanded', String(areRareToolsShown));
  b.innerHTML = `${studioIcon('down')}<span class="n">${areRareToolsShown ? 'Свернуть' : 'Ещё'}</span>`;
  b.onclick = () => {
    areRareToolsShown = !areRareToolsShown;
    rememberFlag(MORE_KEY, areRareToolsShown);
    renderRail();
  };
  return b;
}
/** Draws the tools of the open category; the keyboard focus stays on the button it was on. */
function renderRail() {
  const focusedId = document.activeElement?.closest('#rail') && document.activeElement.id;
  fillRail();
  if (focusedId) $(focusedId)?.focus();
}
function fillRail() {
  if (inSketch()) category = 'sketch';
  else if (tab === 'struct') category = 'tabStruct';
  else if (
    category === 'sketch' ||
    category === 'tabStruct' ||
    (tool !== 'select' && !categories[category].includes(tool))
  )
    category =
      (tool !== 'select' && Object.keys(categories).find((k) => categories[k].includes(tool))) ||
      'tabNature';
  const [name, ...ids] = categories[category];
  const rail = $('rail');
  rail.replaceChildren();
  const head = document.createElement('h2');
  head.className = 'railcap';
  head.textContent = name;
  rail.append(head);
  const isUsable = (id) =>
    availTools().some((t) => t.id === id) && (view !== '3d' || BRUSH_TOOLS.includes(id));
  const usable = ids.filter(isUsable);
  const isFolded = (id) => !areRareToolsShown && RARE_TOOLS.includes(id) && id !== tool;
  for (const id of usable.filter((item) => !isFolded(item))) {
    const t = TOOLS.find((item) => item.id === id);
    const b = document.createElement('button');
    b.className = 'tool';
    b.id = 'tool-' + id;
    b.title = tr(t.desc) + (t.key ? ' (' + t.key + ')' : '');
    b.setAttribute('aria-label', t.name);
    b.setAttribute('aria-pressed', String(id === tool));
    const label =
      {raise: 'Высота', veg: 'Растения', sk_gorge: 'Ущелье', hand: 'Сдвиг'}[id] ||
      t.short ||
      t.name;
    b.innerHTML = ICONS[id] + '<span class="n">' + label + '</span>';
    b.onclick = () => setTool(id);
    rail.append(b);
  }
  if (usable.some((id) => RARE_TOOLS.includes(id))) rail.append(moreToolsButton());
  for (const b of $('tabsRow').children) b.setAttribute('aria-pressed', String(b.id === category));
  $('regionsCard').hidden = category !== 'tabRegions';
  $('selectBtn').setAttribute('aria-pressed', String(tool === 'select'));
}
for (const button of $('tabsRow').children) {
  button.onclick = () => {
    category = button.id;
    setTab(category === 'tabStruct' ? 'struct' : 'nature');
    category = button.id;
    // looking through the tools arms none of them
    setTool(categories[category].includes(tool) ? tool : 'select');
    panelOpen(true);
    revealPanel();
  };
}
function syncStudio() {
  overlayCanvas = null;
  studio.dataset.space = space;
  for (const [k, id] of Object.entries(spaces))
    $(id).setAttribute('aria-pressed', String(k === space));
  $('vSketch').disabled = !!isRegion();
  $('traceRow').hidden = !inSketch();
  $('skOverlayRow').hidden = !(sketch?.land.length || sketch?.lines.length || sketch?.marks.length);
  $('workspacePanel').hidden = !['atlas', 'caves'].includes(space);
  $('atlasCanvas').hidden = space !== 'atlas';
  $('toolPane').hidden = space === 'atlas' || space === 'caves' || (space === 'scene' && !v3.edit);
  $('tabsRow').hidden = $('toolPane').hidden || inSketch();
  $('panel3d').hidden = space !== 'scene';
  $('mapOpts').hidden = space !== 'map';
  $('selectBtn').hidden = view === '3d' || space !== 'map';
  syncToolBadge();
  $('overlayRow').hidden = !active?.atlas?.marks.length;
  $('xrayRow').hidden = !active?.caves?.length;
  $('pathsRow').hidden = !active?.caves?.length;
  $('hudHint').textContent =
    space === 'atlas'
      ? 'Щелчок — поставить знак, перетаскивание — переместить'
      : space === 'caves'
        ? 'Щелчок — точка, перетаскивание — поворот'
        : view === '3d'
          ? v3.edit
            ? 'Левая кнопка — кисть, Alt + мышь — вращать'
            : 'Перетаскивание — вращать, колёсико — масштаб'
          : 'Колёсико — масштаб, пробел + мышь — сдвиг';
  if (space === 'atlas') renderAtlasPanel();
  if (space === 'caves') renderCavePanel();
  needsDraw = true;
}
function switchSpace(next) {
  if (!active || genBusy || eroding || stroke || !spaces[next] || (next === 'sketch' && isRegion()))
    return;
  if (next === space) {
    panelOpen(true);
    return;
  }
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
  dropBrush3D();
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
  if (next === 'scene' && v3.edit) armBrush3D();
  renderRail();
  panelOpen(!narrowPanel.matches || next !== 'map');
  revealPanel();
}
Object.entries(spaces).forEach(([name, id], i) => {
  const b = $(id);
  b.onclick = () => switchSpace(name);
  b.setAttribute('aria-keyshortcuts', String(i + 1));
});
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
    };
function resetStudio() {
  leaveWalk();
  closeAtlas();
  endCaveEdit();
  savedMode = null;
  skUndoStack = [];
  skRedoStack = [];
  space = inSketch() ? 'sketch' : view === '3d' ? 'scene' : 'map';
  $('skOverlay').checked = $('overlayOn').checked = false;
  syncStudio();
}
function layerKey(e, key, cmd) {
  if (!['atlas', 'caves'].includes(space)) return false;
  if (space === 'atlas' && e.key === ' ') {
    spaceDown = true;
    e.preventDefault();
    return true;
  }
  if (cmd && ['z', 'y'].includes(key)) {
    e.preventDefault();
    if (key === 'y' || e.shiftKey) redo();
    else undo();
  }
  if (e.key === 'Escape' || (e.key === 'Enter' && e.target.tagName !== 'BUTTON')) {
    if (space === 'atlas') deselectMark();
    else endCaveEdit();
    syncStudio();
    drawCaves3D();
  }
  if (e.key === 'Delete') {
    if (space === 'atlas') $('dropMark')?.click();
    else $('dropCave')?.click();
  }
  return true;
}

// Downsample the active height field once per document. Cover only the area visible in a thumbnail.
function thumbnails() {
  const palettes = [
    ['#164054', '#388792', '#9ab877', '#c5ab7c', '#fff8e2'],
    ['#263f4a', '#486d74', '#617356', '#9b8f78', '#dbddd6'],
    ['#286799', '#79babb', '#8fbc71', '#edc071', '#ad6142'],
    ['#4886b2', '#4886b2', '#7dba70', '#447846', '#e5c579'],
  ];
  document.querySelectorAll('#viewModes button').forEach((b, k) => {
    const c = b.querySelector('canvas') || document.createElement('canvas');
    c.width = 160;
    c.height = 80;
    b.prepend(c);
    const g = c.getContext('2d');
    for (let x = 0; x < 160; x++)
      for (let y = 0; y < 80; y++) {
        const i = Math.floor(((y + 40) * N) / 160) * N + Math.floor((x * N) / 160);
        const h = elev[i];
        const idx = h < -650 ? 0 : h < 0 ? 1 : h < 370 ? 2 : h < 1600 ? 3 : 4;
        g.fillStyle = palettes[k][idx];
        g.fillRect(x, y, 1, 1);
        const shade = clamp(((elev[i - N] - h) / mppNow()) * 0.5, -0.38, 0.42);
        g.fillStyle = shade > 0 ? 'rgba(0,0,0,' + shade + ')' : 'rgba(255,255,255,' + -shade + ')';
        g.fillRect(x, y, 1, 1);
      }
  });
}
