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

/** «Рамка» is named while it is on, and which way it is drawn while the button is held. */
function selectStatus(context) {
  const camera = cameraHint(context);
  const name = toolLabel(toolById('select'));
  if (marquee)
    return {
      icon: 'marquee',
      name: 'Рамка',
      hint: isTouchingFrame()
        ? 'Справа налево: всё, чего коснётся рамка. Esc — отменить'
        : 'Слева направо: только то, что целиком внутри. Esc — отменить',
    };
  if (isFraming)
    return {
      icon: 'marquee',
      name: 'Рамка',
      // in 3D Shift belongs to the camera when the press begins, so it counts only at the end of the frame
      hint: `${tr(
        context === 'scene'
          ? 'Протяните рамку. Shift, нажатый уже во время рамки, добавляет, Ctrl добавляет или убирает'
          : 'Протяните рамку: Shift добавляет, Ctrl добавляет или убирает',
      )}, ${camera}`,
    };
  const isShiftFree =
    context === 'map' &&
    !mouseChoices('map', 'pan').some((it) => isSameChoice(it, {button: 'left', modifier: 'shift'}));
  const frame = isShiftFree ? tr('с Shift — рамка') : '';
  const hint = [tr(TOOL_HINTS.select), frame, camera].filter(Boolean).join(', ');
  return {icon: 'select', name, hint};
}

function toolStatus() {
  const id = armedTool();
  const context = space === 'scene' || space === 'sketch' ? space : 'map';
  if (id === 'select' && isHome()) return selectStatus(context);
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

let lastEditStep = null; // the step of the stroke the text is about

/** Names the finished stroke until it is undone or another edit follows. */
function showLastEdit({step}) {
  lastEditStep = step;
  setText($('lastEdit'), `Правка: ${toolById(tool).name}`);
  $('lastEdit').hidden = false;
}

function syncLastEdit() {
  if (isStillNewest(lastEditStep)) return;
  lastEditStep = null;
  $('lastEdit').hidden = true;
}
