/* ================= Export dialog: territory, packages and the edge ================= */
const MAP_SIDE = 480; // pixels of the picture of the world
const MOST_LOST_NAMES = 5;
let isTerritoryMapWide = false;

/** Everything of the dialog that is made by the code; called with each change in it. */
function syncExportParts() {
  putKeepingFocus($('exProfiles'), profileParts());
  putKeepingFocus($('exTerritory'), territoryPart());
  putKeepingFocus($('exPackages'), packagesPart());
  putKeepingFocus($('exEdge'), edgePart());
  putKeepingFocus($('exNeeds'), dependencyLines());
  syncStyleLine();
  syncGoButton();
}
/** A change of the draft that no field of the page tells about. */
function exportDraftChanged() {
  updateExportInfo();
  syncExportSummary();
}

/* ---------- the territory ---------- */

function changeTerritory(changes) {
  exportDraft().territory = {...exportDraft().territory, ...changes};
  exportDraftChanged();
}
function territoryPart() {
  const title = makeElement('h4', '', 'Территория');
  const state = territoryState();
  if (state.kind === 'open')
    return [title, hintLine('Открыт регион: выгружается он целиком. Другую территорию выбирают в мире.')]; // prettier-ignore
  const {kind} = state;
  const kinds = makeElement('div', 'seg small');
  kinds.setAttribute('role', 'group');
  kinds.setAttribute('aria-label', 'Что выгружать');
  const setKind = (next) => () => next !== kind && changeTerritory({...wholeWorld(), kind: next});
  for (const [id, name] of Object.entries(TERRITORY_KINDS))
    kinds.append(cardButton(`exKind-${id}`, name, setKind(id), {isOn: id === kind}));
  const parts = [title, kinds];
  if (kind === 'world') return parts;
  if (state.lost.length) parts.push(lostTerritory(state.lost));
  parts.push(kind === 'outline' ? outlineLine(state) : territoryList(kind));
  parts.push(territoryMap(state));
  const wideText = isTerritoryMapWide ? 'Уменьшить карту' : 'Увеличить карту';
  parts.push(
    buttonRow(
      cardButton('exPick', 'Выделить на карте', startTerritoryPick),
      cardButton('exMapWide', wideText, () => {
        isTerritoryMapWide = !isTerritoryMapWide;
        syncExportParts();
      }),
    ),
  );
  if (state.block) parts.push(makeElement('p', 'hint blockedtext', state.block));
  if (isPartOfWorld(state))
    parts.push(hintLine('Карта высот квадратная, поэтому пакет займёт наименьший квадрат вокруг территории. Объекты берутся только с неё, рельеф — со всего квадрата.')); // prettier-ignore
  return parts;
}
const outlineLine = ({shapes: [{pts}]}) =>
  hintLine(pts.length ? `Точек в контуре: ${pts.length}` : 'Нарисуйте контур: «Выделить на карте»');
/** What a profile or the draft named and the project has no more. */
function lostTerritory(lost) {
  const note = makeElement('div', 'notice');
  note.append(
    makeElement('b', '', 'Этих мест в проекте больше нет'),
    userText('span', '', lost.join(', ')),
    buttonRow(cardButton('exDropLost', 'Убрать их из выбора', dropLostTerritory)),
  );
  return note;
}
function dropLostTerritory() {
  const {kind, keys, names} = exportDraft().territory;
  const isThere = (key) =>
    kind === 'regions' ? docs.regions.some(({id}) => id === key) : !!recordByKey('zones', key);
  const kept = keys.map(isThere);
  changeTerritory({keys: keys.filter((_, k) => kept[k]), names: names.filter((_, k) => kept[k])});
}
function territoryList(kind) {
  const {keys} = exportDraft().territory;
  const places =
    kind === 'regions'
      ? docs.regions.map(({id, name}) => ({name, keyOf: () => id}))
      : zones.map((zone, k) => ({
          name: zone.name || `№ ${k + 1}`,
          isChosen: keys.includes(exportKey('zones', zone)),
          keyOf: () => keyOfZone(zone),
        }));
  if (!places.length)
    return hintLine(kind === 'regions' ? 'В мире нет регионов.' : 'На карте нет областей.');
  const box = makeElement('div', 'placelist');
  places.forEach(({name, keyOf, isChosen = keys.includes(keyOf())}, k) => {
    const label = makeElement('label', 'check');
    const tick = buildPart('input', {type: 'checkbox', checked: isChosen, id: `exPlace${k}`});
    tick.onchange = () =>
      changeTerritory(toggleTerritoryKey(exportDraft().territory, {key: keyOf(), name}));
    label.append(tick, userText('span', '', name));
    box.append(label);
  });
  return box;
}

/** The world with the chosen ground and the square around it. */
function territoryMap(state) {
  const canvas = makeElement('canvas', 'territorymap');
  canvas.id = 'exMap';
  canvas.width = canvas.height = MAP_SIDE;
  canvas.classList.toggle('wide', isTerritoryMapWide);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Карта мира с выбранной территорией');
  drawTerritoryMap(canvas.getContext('2d'), state);
  const {kind} = state;
  canvas.onclick = (e) => {
    if (kind === 'outline') return;
    const {left, top, width} = canvas.getBoundingClientRect();
    const place = [e.clientX - left, e.clientY - top].map((v) => (v / width) * N);
    const found = territoryAt(kind, place);
    if (found) changeTerritory(toggleTerritoryKey(exportDraft().territory, found));
  };
  return canvas;
}
function drawTerritoryMap(pen, state) {
  const scale = MAP_SIDE / N;
  const trace = (rings) => {
    pen.beginPath();
    for (const ring of rings) {
      ring.forEach(([x, y], k) => pen[k ? 'lineTo' : 'moveTo'](x * scale, y * scale));
      pen.closePath();
    }
  };
  const stroke = (colour, width, dash = []) => {
    pen.setLineDash(dash);
    pen.strokeStyle = colour;
    pen.lineWidth = width;
    pen.stroke();
  };
  pen.drawImage(worldPicture(), 0, 0, MAP_SIDE, MAP_SIDE);
  const offered =
    state.kind === 'regions' ? docs.regions.map(({rect}) => ringOfRect(rect)) : zones.map(({pts}) => pts); // prettier-ignore
  if (state.kind !== 'outline') {
    trace(offered);
    stroke('rgba(20,20,20,.55)', 1);
  }
  const chosen =
    state.kind === 'regions'
      ? state.regions.map(({rect}) => ringOfRect(rect))
      : state.shapes.flatMap(({pts, holes}) => [pts, ...holes]);
  trace(chosen);
  pen.fillStyle = 'rgba(255,255,255,.28)';
  pen.fill('evenodd');
  stroke('#fff', 5);
  stroke(MAPCOL.sel, 2.5);
  if (!isPartOfWorld(state) || state.block) return;
  trace(packageSquares(state));
  stroke('#fff', 3);
  stroke('#222', 1.5, [6, 4]);
}
/** The squares of the packages. */
const packageSquares = ({shapes}) =>
  (packagesNow().includes('separate') ? shapes.map((shape) => [shape]) : [shapes]).map((group) =>
    ringOfRect(squareAround(group)),
  );

/* ---------- packages ---------- */

function packagesPart() {
  const state = territoryState();
  const now = packagesNow(state);
  const row = makeElement('div', 'seg small');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Пакеты');
  const reasons = [];
  for (const [kind, name] of Object.entries(PACKAGE_KINDS)) {
    const blocked = packageBlock(kind, state);
    if (blocked) reasons.push([name, blocked]);
    const options = {blocked, isOn: now.includes(kind)};
    row.append(cardButton(`exPackage-${kind}`, name, () => choosePackages(kind, state), options));
  }
  const lines = reasons.map(([name, reason]) => hintLine(`${tr(name)}: ${tr(reason)}`));
  return [makeElement('h4', '', 'Пакеты'), row, ...lines];
}
/** The world keeps its two boxes, so its tiles and its regions may go together; a part of it has one kind. */
function choosePackages(kind, {kind: ground}) {
  if (ground !== 'world' && ground !== 'open') {
    exportDraft().packages = kind;
  } else if (kind === 'single') {
    $('exHi').checked = $('exRegions').checked = false;
    exHiUser = false;
  } else if (kind === 'tiles') {
    $('exHi').checked = !$('exHi').checked;
    exHiUser = $('exHi').checked;
  } else $('exRegions').checked = !$('exRegions').checked;
  exportDraftChanged();
}

/* ---------- the edge ---------- */

function edgePart() {
  // the world has an edge only for its regions
  if (territoryState().kind === 'world' && !packagesNow().includes('separate')) return [];
  const {rules, decisions, fixes} = exportDraft();
  const rows = Object.entries(BOUNDARY_TYPES).map(([type, {name, rules: allowed}]) => {
    const choices = allowed.map((rule) => [rule, BOUNDARY_RULES[rule]]);
    return choiceRow(`exRule-${type}`, name, choices, rules[type] || 'keep', (rule) => {
      exportDraft().rules = {...exportDraft().rules, [type]: rule};
      exportDraftChanged();
    });
  });
  const notes = [...new Set(Object.values(BOUNDARY_TYPES).map(({note}) => note))].filter(Boolean);
  const isOpen = Object.keys(rules).length + Object.keys(decisions).length + fixes.length > 0;
  if (isOpen) moreOpen.exportEdge ??= true;
  return [
    objectSection('exportEdge', 'Что делать с объектами на границе', () => [
      gridOf(rows),
      ...notes.map(hintLine),
      hintLine('Для отдельного объекта или моста решение выбирают в «Проверке мира».'),
    ]),
  ];
}

/* ---------- facts beside the fields ---------- */

/** What is ticked and cannot go, and what is named and is not there. */
function dependencyLines() {
  const isOn = (id) => $(id).checked;
  const hasEngine = isOn('exEngine');
  const hasImporter = EXPORT_TARGETS[exportTargetShown].importer;
  const lost = packedMaps(exportOptionsNow()).flatMap(({lists, doc}) =>
    lists.placed.filter((record) => hasLostSeries(record, doc)),
  );
  const names = new Set(lost.map((record) => nameOfSide({list: 'placed', record})));
  const gone = [...names].slice(0, MOST_LOST_NAMES);
  return [
    !hasEngine && isOn('exHi') && hintLine('Тайлы собираются только вместе с файлами для движка.'),
    !hasEngine && hasImporter && isOn('exImporter') && hintLine('Импортёр кладётся только вместе с файлами для движка.'), // prettier-ignore
    !hasImporter && hintLine('Импортёр есть только для Unity. Для этой цели шаги импорта описаны в README архива.'), // prettier-ignore
    gone.length > 0 && hintLine(`${tr('Серий этих объектов нет в проекте, вместо них будет яркий куб')}: ${gone.join(', ')}`), // prettier-ignore
  ].filter(Boolean);
}
/** The style is only named here: it is chosen in 3D. */
function syncStyleLine() {
  const pins = worldLook().pins || [];
  const pinned = STYLE_CATEGORIES.filter(({id}) => pins.includes(id)).map(({name}) => tr(name));
  $('exStyle').replaceChildren(
    `${tr('Стиль игры')}: `,
    namePart(styleName(STYLE), 'b'),
    `. ${tr('Это стиль 3D-мира: земля, растения, постройки, вода, небо и свет')}. `,
    ...(pinned.length ? [`${tr('Закреплено')}: ${pinned.join(', ')}. `] : []),
    partButton('Открыть 3D', showStyleInScene, {className: 'linkbtn'}),
  );
}

/* ---------- to the style and back ---------- */

/** @type {?CheckEntry} */
let styleEntry = null;
/** From the export to the place where its style is seen and chosen. */
function showStyleInScene() {
  styleEntry = takeCheckEntry('export');
  closeTopModal();
  switchSpace('scene');
  openAppearance('style');
  $('exportReturn').hidden = false;
}
function hideExportReturn() {
  styleEntry = null;
  $('exportReturn').hidden = true;
}
/** @returns {boolean} whether there was a dialog to go back to */
function returnToExport() {
  const entry = styleEntry;
  if (!entry) return false;
  hideExportReturn();
  goBackTo(entry);
  return true;
}
$('exportReturnGo').onclick = returnToExport;
$('exportReturnHide').onclick = hideExportReturn;
