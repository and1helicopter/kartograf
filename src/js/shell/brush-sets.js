/* ================= Sets of the height brush: personal, kept in the browser, without the masks of a map ================= */
const BRUSH_SETS_KEY = 'kartograf.brushSets';
const MAX_BRUSH_SETS = 60;
const BRUSH_SET_FLAGS = ['isLowering', 'isFirstTouch', 'limitsHeight', 'limitsSlope'];
const BRUSH_SET_RANGES = {
  strength: [0.05, 1],
  scatter: [0, 1],
  heightFrom: [-H_MAX, H_MAX],
  heightTo: [-H_MAX, H_MAX],
  slopeFrom: [0, 90],
  slopeTo: [0, 90],
};

/** @returns {?{id: string, name: string, tool: string, metres: number, values: object}} */
function readBrushSet(raw) {
  const {id, name, tool: of, metres, values: given} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name) || !HEIGHT_TOOLS.includes(of) || of === 'peak')
    return null;
  if (!(metres > 0)) return null;
  const values = {};
  for (const flag of BRUSH_SET_FLAGS) values[flag] = asObject(given)[flag] === true;
  for (const [key, [least, most]] of Object.entries(BRUSH_SET_RANGES)) {
    const value = asObject(given)[key];
    if (!Number.isFinite(value)) return null;
    values[key] = clamp(value, least, most);
  }
  return {id, name, tool: of, metres, values};
}
function readBrushSets() {
  try {
    const stored = JSON.parse(localStorage.getItem(BRUSH_SETS_KEY));
    return Array.isArray(stored)
      ? stored.map(readBrushSet).filter(Boolean).slice(0, MAX_BRUSH_SETS)
      : [];
  } catch {
    return []; // storage is optional, and a damaged list is no list
  }
}
let brushSets = readBrushSets();
/** @returns {boolean} whether the browser has kept them */
function putBrushSets(list) {
  brushSets = list;
  let isStored = true;
  try {
    localStorage.setItem(BRUSH_SETS_KEY, JSON.stringify(list));
  } catch {
    isStored = false;
    toast('Браузер не дал сохранить наборы кисти: они останутся до закрытия страницы');
  }
  renderToolBody();
  libraryChanged();
  return isStored;
}

/** The brush as it is now. The size is kept in metres, so a set means the same on a map of another scale. */
function brushSetValues() {
  const keys = [...BRUSH_SET_FLAGS, ...Object.keys(BRUSH_SET_RANGES)];
  return {
    ...{tool, metres: brush.size * mppNow()},
    values: Object.fromEntries(keys.map((key) => [key, brush[key]])),
  };
}
async function saveBrushSet() {
  if (brushSets.length >= MAX_BRUSH_SETS) {
    toast(`Наборов кисти не больше ${MAX_BRUSH_SETS}`);
    return;
  }
  const settings = brushSetValues();
  const name = await askName({
    ...{title: 'Название набора кисти', goText: 'Сохранить', maxLength: MAX_STRUCTURE_NAME},
    value: freeTerrainName(tr('Кисть'), brushSets),
  });
  if (name) putBrushSets([...brushSets, {id: newStructureId(), name, ...settings}]);
}
function useBrushSet({tool: of, metres, values}) {
  armTool(of);
  if (tool !== of) {
    runCommand(of); // tells why it does not work in this view
    return;
  }
  Object.assign(brush, values, {size: clamp(Math.round(metres / mppNow()), 2, 220)});
  renderToolBody();
  syncRibbon();
  needsDraw = true;
}
async function renameBrushSet(set) {
  const name = await askName({
    ...{title: 'Название набора кисти', goText: 'Переименовать', value: set.name},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name) putBrushSets(brushSets.map((one) => (one.id === set.id ? {...one, name} : one)));
}
async function replaceBrushSet(set) {
  const settings = brushSetValues();
  const text = `Набор «${set.name}» получит нынешние настройки кисти. Отменить это нельзя.`;
  if (await askBox('Заменить набор кисти?', text, 'Заменить'))
    putBrushSets(brushSets.map((one) => (one.id === set.id ? {...one, ...settings} : one)));
}
async function deleteBrushSet({id, name}) {
  const text = `«${name}» исчезнет из наборов этого браузера. Отменить удаление нельзя.`;
  if (await askBox('Удалить набор кисти?', text, 'Удалить'))
    putBrushSets(brushSets.filter((one) => one.id !== id));
}

/** @param {HTMLElement} box */
function fillBrushSets(box) {
  const rows = brushSets.map((set) => {
    const row = makeElement('div', 'setrow');
    const use = makeElement('button', 'linkbtn', set.name);
    use.type = 'button';
    use.dataset.noi18n = '';
    use.title = tr('Взять кисть с этими настройками');
    use.onclick = () => useBrushSet(set);
    const more = iconButton('setmenu', 'dots', 'Действия с набором');
    more.setAttribute('aria-haspopup', 'menu');
    more.onclick = () =>
      toggleMenu(more, [
        {label: 'Переименовать…', run: () => renameBrushSet(set)},
        {label: 'Заменить нынешней кистью…', run: () => replaceBrushSet(set)},
        {label: 'Удалить…', run: () => deleteBrushSet(set)},
      ]);
    row.append(use, more);
    return row;
  });
  box.replaceChildren(
    hintLine(
      'Набор помнит форму, размер, силу, разброс и пределы. Масок в нём нет: они у каждой карты свои.',
    ),
    ...rows,
    cardButton('brushSetSave', 'Сохранить эту кисть', saveBrushSet),
    cardButton('brushSetLibrary', 'Библиотека ресурсов', () => openLibrary('brush')),
  );
}
