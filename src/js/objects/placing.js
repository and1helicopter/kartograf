/* ================= «Разместить»: a sign, or a model that stands on the ground ================= */
// The tool works on the 2D map and on the 3D ground. Before the click the map shows what would stand there and how.

const isModelPlaced = () => brush.placeKind === 'model';
/** The tools of the 3D view that are no brushes. */
const isPlacerOf3D = (id) => id === 'poi';

/** @returns {?ObjectComponent} the series whose instances are being placed */
const placedSeries = () => (brush.placeSeries ? componentById(brush.placeSeries) : null);

/** A new object as the settings of the tool have it. @returns {PlacedObject} without a name */
function newPlaced(x, y) {
  const series = placedSeries();
  const model = MODELS[brush.placeModel] ? brush.placeModel : 'house';
  const what = series
    ? {component: series.id, version: series.version}
    : {model, size: [...MODELS[model].size]};
  const place = {x: +x.toFixed(SNAPPED_DIGITS), y: +y.toFixed(SNAPPED_DIGITS)};
  const standing = {axis: series ? 'upright' : MODELS[model].axis, isOnSurface: true, lift: 0};
  const record = {
    ...{id: newStructureId(), name: '', ...what, ...place},
    ...{turn: brush.placeTurn, scale: 1, ...standing},
  };
  if (!brush.placeSurface) setOnSurface(record, false);
  return record;
}
/** A name that no other object has. @param {string} kind in the language of the page */
function freePlacedName(kind) {
  const base = kind.slice(0, MAX_STRUCTURE_NAME - 6);
  const names = new Set(active.placed.map(({name}) => name));
  let number = active.placed.length + 1;
  while (names.has(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}

/** Whether more objects fit into the document; says so when they do not. */
function hasRoomForPlaced(count) {
  const {most, over} = ID_LISTS.placed;
  if (active.placed.length + count <= most) return true;
  showBlock(null, {reason: `${tr(over)}: ${active.placed.length + count} / ${most}`});
  return false;
}

/** Puts a model on the map. @param {number[]} place in cells */
function placeModel([x, y]) {
  if (!mayEdit() || !mayAddTo('placed') || !hasRoomForPlaced(1)) return;
  const edge = N - POI_EDGE;
  const record = newPlaced(clamp(x, 0, edge), clamp(y, 0, edge));
  record.name = freePlacedName(tr(placedKind(record)));
  pushUndo();
  active.placed.push(record);
  placedChanged();
}

/** Everything that shows placed objects follows a change of them. */
function placedChanged() {
  saveActive();
  objectsChanged();
  followPlaced3D();
}

/** The press of the tool on the 3D ground. */
function placeInScene(e) {
  const at = terrainHit3D(e.clientX, e.clientY);
  if (!at) return;
  const spot = isSnapping() ? findSnap(sceneLens(at, [e.clientX, e.clientY]), at) : null;
  const place = spot ? [spot.x, spot.y] : at;
  if (isModelPlaced()) placeModel(place);
  else if (mayEdit('scene')) {
    placePoi(...place.map((v) => Math.min(v, N - POI_EDGE)), SNAPPED_DIGITS);
    placePois3D();
  }
}

/* ---------- «Свойства» ---------- */

const modelItems = () =>
  Object.entries(MODELS).map(([id, {name, icon, size}]) => ({
    ...{id, name, sign: `<i class="modelsign">${ribbonIcon(icon)}</i>`},
    value: `${size[0]} × ${size[2]} × ${size[1]} м`,
  }));
function choosePlacedModel(id) {
  brush.placeModel = id;
  brush.placeSeries = '';
}
function choosePlaceKind(kind) {
  brush.placeKind = kind;
  renderToolBody();
  needsDraw = true;
}

/** The settings of «Разместить» under the choice of the model. @returns {HTMLElement} */
function placingPanel() {
  const box = makeElement('div', 'objectpanel');
  const isModel = isModelPlaced();
  const kinds = makeElement('div', 'seg');
  kinds.setAttribute('role', 'group');
  kinds.setAttribute('aria-label', tr('Что разместить'));
  for (const [kind, name] of [
    ['sign', 'Знак'],
    ['model', 'Модель'],
  ]) {
    const button = makeElement('button', '', name);
    button.type = 'button';
    button.id = `placeKind-${kind}`;
    button.setAttribute('aria-pressed', String(kind === brush.placeKind));
    button.onclick = () => choosePlaceKind(kind);
    kinds.append(button);
  }
  box.append(kinds);
  if (isModel) box.append(...modelSettings());
  else
    box.append(
      hintLine(
        'Знак отмечает место на карте. Щелчок по знаку выбирает его, перетаскивание двигает.',
      ),
    );
  return box;
}
function modelSettings() {
  const series = document.createElement('select');
  series.add(areaOption('', 'Нет: отдельный объект'));
  for (const {id, name} of active.components) series.add(areaOption(id, name, true));
  series.value = placedSeries()?.id || '';
  series.onchange = () => {
    brush.placeSeries = series.value;
    renderToolBody();
  };
  return [
    hintLine(
      'Щелчок ставит модель на землю. Контур под курсором показывает место, точки — касание с землёй. Двигать и поворачивать готовый объект — инструментом «Выбор».',
    ),
    active.components.length ? labelledField('placeSeries', 'Экземпляр серии', series) : null,
    sumRow('placeTurn', 'Поворот, °', brush.placeTurn, (turn) => {
      brush.placeTurn = ((turn % 360) + 360) % 360;
      renderToolBody();
    }),
    checkRow(
      'placeSurface',
      'По поверхности: высота следует за землёй',
      brush.placeSurface,
      (isOn) => {
        brush.placeSurface = isOn;
      },
    ),
  ].filter(Boolean);
}
