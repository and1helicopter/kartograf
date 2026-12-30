/* ================= Status bar: what the pointer does now, and the last edit ================= */
/** These brushes work the other way round while the key is held. */
const REVERSED_TOOLS = ['raise', 'ridge', 'rock'];
/** What a press on the map does with a tool that is not a brush. */
const TOOL_HINTS = {
  select: 'Щелчок — выбрать',
  erase: 'Щелчок — удалить',
  peak: 'Щелчок — поставить вершину',
  runoff: 'Щёлкните по истоку реки',
  falls: 'Щёлкните по крутому спуску реки',
  poi: 'Щелчок — поставить или выбрать, перетаскивание — переместить',
  town: 'Щёлкните по суше, участку или значку города',
  region: 'Протяните квадрат по карте мира — откроется его детальная карта',
  materials: 'Стиль и материалы земли — в «Свойствах»',
  sk_land: 'Обведите сушу одним движением',
  sk_sea: 'Обведите воду внутри суши',
  sk_road: 'Проведите дорогу между местами',
  sk_mark: 'Щелчок — поставить метку, перетаскивание — переместить',
  sk_erase: 'Щёлкните по метке, линии или контуру',
  hand: 'Перетаскивайте лист',
};

function toolStatus() {
  const id = armedTool();
  const context = space === 'scene' || space === 'sketch' ? space : 'map';
  const own = LINE_TOOLS.includes(id)
    ? 'Щелчки — точки, Enter — завершить, Esc — отменить'
    : TOOL_HINTS[id] || (inSketch() ? 'Проведите линию одним движением' : '');
  const reverse = REVERSED_TOOLS.includes(id) ? `${reverseName()} — ${tr('наоборот')}` : '';
  const work = tr(BRUSH_TOOLS.includes(id) ? 'Левая кнопка — кисть' : own);
  return {
    icon: id,
    name: toolLabel(toolById(id)),
    hint: [work, reverse, cameraHint(context)].filter(Boolean).join(', '),
  };
}

/** @returns {{icon: string, name: string, hint: string}} */
function statusNow() {
  if (isWalkMoving()) return {icon: 'walk', name: 'Прогулка', hint: 'Esc — закончить прогулку'};
  if (space === 'atlas')
    return {
      icon: `mark_${markType}`,
      name: markTypes[markType],
      hint: `${tr('Щелчок — поставить знак, перетаскивание — переместить')}, ${cameraHint('atlas')}`,
    };
  if (space === 'caves')
    return {
      icon: 'caves',
      name: 'Пещеры',
      hint: `${tr('Щелчок — точка, перетаскивание — поворот')}, ${cameraHint('scene')}`,
    };
  return toolStatus();
}

function syncStatus() {
  const {icon, name, hint} = statusNow();
  const paused = isDrawingPaused();
  const key = `${icon}:${frameLayout.options.icons}`;
  if ($('statusIcon').dataset.shown !== key) {
    $('statusIcon').dataset.shown = key;
    $('statusIcon').innerHTML = ribbonIcon(icon);
  }
  $('statusTool').classList.toggle('paused', paused);
  setText($('statusName'), isPairShown() ? `${tr(VIEW_NAMES[space])}: ${tr(name)}` : name);
  setText($('hudHint'), paused ? 'Рисование на паузе, Esc — продолжить' : hint);
}

/* ---------- the last edit ---------- */

let lastEditEntry = null; // the undo entry of the stroke the text is about

/** Names the finished stroke until it is undone or another edit follows. */
function showLastEdit({undoEntry}) {
  lastEditEntry = undoEntry;
  setText($('lastEdit'), `Правка: ${toolById(tool).name}`);
  $('lastEdit').hidden = false;
}

function syncLastEdit() {
  if (lastEditEntry && undoStack.at(-1) === lastEditEntry) return;
  lastEditEntry = null;
  $('lastEdit').hidden = true;
}
