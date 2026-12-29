/* ================= Status bar: what the pointer does now, and the last edit ================= */
const CAMERA_HINT_2D = 'Колёсико — масштаб, пробел + мышь — сдвиг';
const CAMERA_HINT_3D = 'Перетаскивание — вращать, Shift — сдвигать, колёсико — масштаб';
/** What a press on the map does with a tool that is not a brush. */
const TOOL_HINTS = {
  select: 'Щелчок — выбрать, перетаскивание — сдвинуть карту',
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
  const isBrush = BRUSH_TOOLS.includes(id);
  const own = LINE_TOOLS.includes(id)
    ? 'Щелчки — точки, Enter — завершить, Esc — отменить'
    : TOOL_HINTS[id] || (inSketch() ? 'Проведите линию одним движением' : '');
  if (space === 'scene') {
    return {
      icon: id,
      name: toolLabel(toolById(id)),
      hint: isBrush
        ? 'Левая кнопка — кисть, Ctrl — наоборот, Alt + мышь — вращать'
        : CAMERA_HINT_3D,
    };
  }
  const brushHint = 'Левая кнопка — кисть, правая — наоборот, колёсико — масштаб';
  return {
    icon: id,
    name: toolLabel(toolById(id)),
    hint: isBrush ? brushHint : own || CAMERA_HINT_2D,
  };
}

/** @returns {{icon: string, name: string, hint: string}} */
function statusNow() {
  if (WALK.isOn) return {icon: 'walk', name: 'Прогулка', hint: 'Esc — вернуться к виду сверху'};
  if (space === 'atlas')
    return {
      icon: `mark_${markType}`,
      name: markTypes[markType],
      hint: 'Щелчок — поставить знак, перетаскивание — переместить',
    };
  if (space === 'caves')
    return {icon: 'caves', name: 'Пещеры', hint: 'Щелчок — точка, перетаскивание — поворот'};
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
  setText($('statusName'), name);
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
