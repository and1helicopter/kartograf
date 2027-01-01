/* ================= «Структура», tab «Рельеф»: the layers of heights and biomes ================= */
// The marked row of each kind takes the edits of the brushes. «В карте» belongs to the finished map and to the game: it is
// a button with a mountain, apart from the eyes of «Слои» that only say what a view shows.

const TERRAIN_GROUPS = {height: 'Высоты', biome: 'Биомы'};
let shownTerrainKind = 'height'; // whose active layer has its settings open
let shownOpsLayer = ''; // a layer of operations has its settings open; the brushes stay with their own layer
let drawnTerrain = ''; // what the panel was drawn from
let drawnLists = []; // the lists of that moment
let terrainFrame = 0;

function layerModeText({kind, mode}) {
  if (kind === 'biome') return 'Заменить';
  return mode === OPS_MODE ? 'Слой операций' : HEIGHT_MODES[mode].name;
}
/** The layer that an edit of a tool goes into. @returns {?{kind: TerrainKind, layer: ?TerrainLayer}} */
function brushLayer(id = armedTool()) {
  if (!hasTerrainLayers() || id === 'mask') return null;
  const isRelief = id !== 'biome' && (RELIEF_TOOLS.includes(id) || BRUSH_TOOLS.includes(id));
  if (!isRelief && id !== 'biome') return null;
  const kind = isRelief ? 'height' : 'biome';
  return {kind, layer: activeTerrainLayer(kind)};
}
/** What the brush works on, for the map, the settings of the tool and the status bar; the name is shown as it is. */
function brushTargetText(id = armedTool()) {
  if (id === 'mask') {
    const mask = chosenMask();
    return mask ? `${tr('Маска')}: ${mask.name}` : tr('Маска не выбрана');
  }
  const target = brushLayer(id);
  if (!target) return '';
  return `${tr('Слой')}: ${target.layer ? target.layer.name : tr('Основа')}`;
}
/** The line in the settings of a tool. @param {HTMLElement} line */
function showBrushTarget(line) {
  line.dataset.noi18n = '';
  setText(line, brushTargetText(tool));
  setHidden(line, !line.textContent);
}
/** The same name beside the cursor on the 2D map. */
function drawBrushTarget() {
  if (!hover) return;
  const text = brushTargetText();
  if (!text) return;
  const [x, y] = toScreen(...hover);
  const reach = BRUSH_TOOLS.includes(tool) ? (brush.size / 2) * cam.zoom : 0;
  const offset = (reach + 12) * 0.72;
  ctx.save();
  ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace';
  const width = ctx.measureText(text).width + 12;
  ctx.fillStyle = 'rgba(20,28,32,.82)';
  ctx.beginPath();
  ctx.roundRect(x + offset, y + offset + 23, width, 20, 5);
  ctx.fill();
  ctx.fillStyle = tool === 'mask' ? '#ffb3dc' : '#ffd98a';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + offset + 6, y + offset + 33.5);
  ctx.restore();
}

/* ---------- drawing ---------- */

function renderTerrainSoon() {
  if (terrainFrame) return;
  terrainFrame = requestAnimationFrame(() => {
    terrainFrame = 0;
    renderTerrain();
  });
}

/** Everything that the panel shows, so that it is drawn anew only after a change. */
const terrainSignature = () =>
  JSON.stringify([
    ...[active.id, active.terrainLayers, active.terrainMasks, active.terrainActive, lang()],
    ...[
      shownTerrainKind,
      terrainBytes(active),
      maskView.isShown,
      armedTool() === 'mask',
      maskBrush,
    ],
    ...[active.terrainMasks.map(maskStatus), zones.map(({uid, name}) => [uid, name])],
    opsSignature(),
  ]);

function renderTerrain() {
  if (!active || !isStructureShown('terrainPane')) return;
  const signature = terrainSignature();
  // an undo may bring equal records as new objects: the buttons have to hold the living ones
  const lists = [active.terrainLayers, active.terrainMasks];
  const isSame = signature === drawnTerrain && lists.every((list, k) => list === drawnLists[k]);
  if (isSame) return;
  drawnTerrain = signature;
  drawnLists = lists;
  const pane = $('terrainPane');
  const at = pane.contains(document.activeElement) ? document.activeElement : null;
  const [id, key] = [at?.id, at?.closest('.terrainrow')?.dataset.terrain];
  const layer = shownLayer();
  pane.replaceChildren(
    layerListHead(),
    layerGrid(),
    ...(layer ? [layerSettings(layer)] : [hintLine(groundHint())]),
    ...maskSection(),
    ...dependencySection(),
    opSetSection(),
    memoryLine(),
  );
  if (!at) return;
  const again = id ? $(id) : pane.querySelector(`[data-terrain="${key}"]`);
  (again || pane.querySelector('.terrainrow.active'))?.focus({preventScroll: true});
}
const groundHint = () =>
  hasTerrainLayers()
    ? 'Выбрана основа: кисти меняют её, слои остаются поверх.'
    : 'Слой хранит правки отдельно от основы: его можно ослабить, ограничить маской или убрать из карты.';

function layerListHead() {
  const row = makeElement('div', 'terrainhead');
  row.append(
    cardButton('addHeightLayer', 'Слой высот', () => addLayerOf('height'), {
      title: 'Добавить слой высот над остальными',
    }),
    cardButton('addBiomeLayer', 'Слой биомов', () => addLayerOf('biome'), {
      title: 'Добавить слой биомов над остальными',
    }),
    cardButton('addOpsLayer', 'Слой операций', addShownOpsLayer, {
      title: 'Добавить слой, который меняет всё ниже: сглаживание, террасы, эрозия',
    }),
  );
  for (const button of row.children) button.insertAdjacentHTML('afterbegin', studioIcon('plus'));
  return row;
}
function addLayerOf(kind) {
  const layer = addTerrainLayer(kind);
  if (layer) chooseTerrainRow(kind, layer.id);
}

function addShownOpsLayer() {
  const id = addOpsLayer();
  if (id) chooseTerrainRow('height', id);
}

function memoryLine() {
  const used = (terrainBytes(active) / MEGABYTE).toFixed(1);
  const limit = TERRAIN_MEMORY_LIMIT / MEGABYTE;
  const line = hintLine(`Слои и маски занимают ${used} МБ из ${limit} МБ`);
  line.id = 'terrainMemory';
  return line;
}

/** The upper layer stands first, as it lies on the map; the ground closes each group. */
function layerGrid() {
  const grid = makeElement('div', 'terrainlist');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Слои рельефа');
  grid.onkeydown = pressTerrainKey;
  for (const [kind, name] of Object.entries(TERRAIN_GROUPS)) {
    const title = makeElement('div', 'terraingroup', name);
    title.setAttribute('role', 'presentation');
    grid.append(title, ...layersOfKind(kind).reverse().map(terrainLayerRow), groundRow(kind));
  }
  return grid;
}

function terrainRow(kind, id, isActive) {
  const row = makeElement('div', `terrainrow${isActive ? ' active' : ''}`);
  row.dataset.terrain = `${kind}:${id}`;
  row.setAttribute('role', 'row');
  row.setAttribute('aria-selected', String(isActive));
  const isShown = kind === shownTerrainKind && id === (shownLayer()?.id || '');
  row.classList.toggle('shown', isShown);
  row.tabIndex = isShown ? 0 : -1;
  const pen = makeElement('span', 'terrainpen');
  pen.setAttribute('role', 'gridcell');
  if (isActive) {
    pen.innerHTML = studioIcon('pen');
    pen.title = 'Сюда ложатся правки кистей';
    pen.setAttribute('aria-label', 'Сюда ложатся правки');
  }
  row.append(pen);
  row.onclick = (e) => {
    if (!e.target.closest('button')) chooseTerrainRow(kind, id);
  };
  return row;
}
function rowText(name, note, isUserText) {
  const cell = makeElement('span', 'terrainname');
  cell.setAttribute('role', 'rowheader');
  const title = makeElement('span', 'terraintitle', name);
  if (isUserText) title.dataset.noi18n = title.title = isUserText ? name : '';
  cell.append(title);
  if (note) cell.append(makeElement('small', '', note));
  return cell;
}
function groundRow(kind) {
  const row = terrainRow(kind, '', !activeTerrainLayer(kind));
  row.classList.add('ground');
  row.append(rowText('Основа', '', false));
  return row;
}

function terrainLayerRow(layer) {
  const {id, kind, name, isHidden, isLocked} = layer;
  const row = terrainRow(kind, id, activeTerrainLayer(kind) === layer);
  row.classList.toggle('out', !!isHidden);
  if (isOpsLayer(layer)) {
    row.setAttribute('aria-selected', String(row.classList.contains('shown')));
    const sign = row.querySelector('.terrainpen');
    sign.innerHTML = studioIcon('sliders');
    sign.title = 'Слой операций: кисти в него не рисуют';
  }
  const mask = terrainMaskById(layer.mask);
  const parts = [layerModeText(layer), `${Math.round(layer.opacity * 100)}%`];
  if (isHidden) parts.push('не в карте');
  const {length: count} = opsOf(layer);
  if (count) parts.push(`операций: ${count}`);
  if (!isHidden && opsOf(layer).some((op) => op.isStale && mayOpRun(layer, op)))
    parts.push('ждёт пересчёта');
  const text = rowText(name, parts.join(' · '), true);
  if (mask) {
    const sign = makeElement('small', 'terrainmask', mask.name);
    sign.dataset.noi18n = '';
    sign.title = `${tr('Маска')}: ${mask.name}`;
    text.append(sign);
  }
  const lock = terrainButton('lock', 'Заблокировать слой', !!isLocked, () =>
    changeTerrainLayer(layer, {isLocked: !isLocked}),
  );
  const inMap = terrainButton('mountain', 'Входит в карту и в игру', !isHidden, () =>
    changeTerrainLayer(layer, {isHidden: !isHidden}),
  );
  inMap.classList.add('inmap');
  const more = iconButton('terrainmenu', 'dots', 'Действия со слоем');
  more.setAttribute('aria-haspopup', 'menu');
  more.onclick = () => toggleMenu(more, terrainLayerItems(layer));
  row.append(text, lock, inMap, more);
  row.oncontextmenu = (e) => {
    e.preventDefault();
    openMenu(more, terrainLayerItems(layer), {at: [e.clientX, e.clientY]});
  };
  return row;
}
function terrainButton(icon, title, isOn, run) {
  const button = iconButton(`terrain${icon}`, icon, title);
  button.setAttribute('aria-pressed', String(isOn));
  button.onclick = run;
  return button;
}

/* ---------- choosing, the menu and the keyboard ---------- */

function chooseTerrainRow(kind, id) {
  shownTerrainKind = kind;
  // a layer of operations is only looked at: the brushes keep the layer that they had
  shownOpsLayer = isOpsLayer(terrainLayerById(id)) ? id : '';
  if (!shownOpsLayer) setActiveTerrain(kind, id);
  renderTerrain();
  $('terrainPane').querySelector(`[data-terrain="${kind}:${id}"]`)?.focus({preventScroll: true});
}

async function askLayerName(layer) {
  const name = await askName({
    ...{title: 'Название слоя', value: layer.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name) changeTerrainLayer(layer, {name});
}

/** @returns {MenuItem[]} */
function terrainLayerItems(layer) {
  const {isLocked, isHidden} = layer;
  const below = layerBeside(layer, -1);
  const mask = terrainMaskById(layer.mask);
  const isShared = !!mask && layersWithMask(mask).length > 1;
  const locked = isLocked ? 'Слой заблокирован' : '';
  return [
    {label: 'Переименовать…', key: 'F2', blocked: locked, run: () => askLayerName(layer)},
    {label: 'Сделать копию', run: () => duplicateTerrainLayer(layer)},
    {
      ...{label: 'Выше', key: 'Alt+↑', blocked: layerBeside(layer, 1) ? '' : 'Это верхний слой'},
      run: () => moveTerrainLayer(layer, 1),
    },
    {
      ...{label: 'Ниже', key: 'Alt+↓', blocked: below ? '' : 'Ниже только основа'},
      run: () => moveTerrainLayer(layer, -1),
    },
    '',
    {
      ...{label: 'Входит в карту', isChecked: !isHidden, isToggle: true, blocked: locked},
      run: () => changeTerrainLayer(layer, {isHidden: !isHidden}),
    },
    {
      ...{label: 'Заблокирован', isChecked: !!isLocked, isToggle: true},
      run: () => changeTerrainLayer(layer, {isLocked: !isLocked}),
    },
    {
      label: 'Отдельная копия маски',
      blocked: locked || (isShared ? '' : 'Маску слоя больше никто не использует'),
      run: () => copyTerrainMask(mask, layer),
    },
    '',
    {
      label: below ? 'Объединить с нижним' : 'Влить в основу',
      blocked: mergeBlock(layer),
      run: () => mergeTerrainLayer(layer),
    },
    {
      label: 'Очистить слой',
      blocked: locked || (isOpsLayer(layer) ? 'В слое операций ничего не нарисовано' : ''),
      run: () => clearTerrainLayer(layer),
    },
    {label: 'Удалить', key: 'Delete', blocked: locked, run: () => deleteTerrainLayer(layer)},
  ];
}

/** Arrows walk over the rows, Enter and Space choose, the rest acts on the row in focus. */
function pressTerrainKey(e) {
  const row = e.target.closest('.terrainrow');
  if (!row || e.target !== row) return;
  const rows = [...e.currentTarget.querySelectorAll('.terrainrow')];
  const [kind, id] = row.dataset.terrain.split(':');
  const layer = terrainLayerById(id);
  const step = {ArrowUp: 1, ArrowDown: -1}[e.key];
  const next = rowForKey(rows, row, e.key);
  if (e.altKey && step) {
    if (layer) moveTerrainLayer(layer, step);
  } else if (next) {
    for (const one of rows) one.tabIndex = one === next ? 0 : -1;
    next.focus();
  } else if (e.key === 'Enter' || e.key === ' ') chooseTerrainRow(kind, id);
  else if (!layer) return;
  else if (e.key === 'F2') askLayerName(layer);
  else if (e.key === 'Delete') deleteTerrainLayer(layer);
  else if (isMenuKey(e)) openMenu(row.querySelector('.terrainmenu'), terrainLayerItems(layer));
  else return;
  e.preventDefault();
  e.stopPropagation();
}

/* ---------- the settings of the chosen layer ---------- */

function layerSettings(layer) {
  const box = makeElement('section', 'terrainsettings');
  const title = makeElement('h3', '', layer.name);
  title.dataset.noi18n = '';
  box.append(title);
  if (layer.kind === 'height' && !isOpsLayer(layer)) {
    const modes = Object.entries(HEIGHT_MODES).map(([mode, {name}]) => [mode, name]);
    const change = (mode) => changeTerrainLayer(layer, {mode});
    box.append(choiceRow('terrainMode', 'Режим', modes, layer.mode, change));
    box.append(hintLine(MODE_HINTS[layer.mode]));
  }
  box.append(opacityRow(layer), maskChoice(layer));
  if (layer.isLocked)
    for (const control of box.querySelectorAll('select, input')) control.disabled = true;
  if (layer.kind === 'height') box.append(...opsSection(layer));
  return box;
}
const MODE_HINTS = {
  add: 'Высоты слоя прибавляются к тому, что ниже.',
  subtract: 'Высоты слоя вычитаются из того, что ниже.',
  replace: 'Там, где слой нарисован, остаются только его высоты.',
  max: 'Остаётся та высота, что больше: слой не опускает землю.',
  min: 'Остаётся та высота, что меньше: слой не поднимает землю.',
  blend: 'Среднее между слоем и тем, что ниже.',
};

function opacityRow(layer) {
  const input = document.createElement('input');
  Object.assign(input, {type: 'range', min: 0, max: 100, step: 5, value: layer.opacity * 100});
  input.style.setProperty('--filled', `${input.value}%`);
  const field = labelledField('terrainOpacity', 'Непрозрачность', input);
  field.classList.add('terrainopacity');
  const output = makeElement('output', '', `${input.value}%`);
  input.oninput = () => {
    output.textContent = `${input.value}%`;
  };
  input.onchange = () => changeTerrainLayer(layer, {opacity: input.value / 100}); // one step for a whole drag
  field.append(output);
  if (layer.kind === 'biome') field.title = 'Доля клеток, которые занимает слой';
  return field;
}

function maskChoice(layer) {
  return maskSelect('terrainMaskOf', layer.mask, (mask) => changeTerrainLayer(layer, {mask}));
}
/** A list of the masks of the map. @param {string|undefined} id of the chosen one @param {(id: string) => void} change */
function maskSelect(fieldId, id, change) {
  const select = document.createElement('select');
  select.add(areaOption('', 'Без маски: вся карта'));
  for (const mask of active.terrainMasks) select.add(areaOption(mask.id, mask.name, true));
  select.value = id || '';
  select.onchange = () => {
    change(select.value);
    if (select.value) setActiveTerrain('mask', select.value);
  };
  return labelledField(fieldId, 'Маска', select);
}
i18nHooks.push(renderTerrainSoon);
