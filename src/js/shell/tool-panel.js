/* ================= «Свойства», tab «Инструмент»: the armed tool and its settings ================= */
// The parts stay the same elements while the tool stays the same: a slider being dragged is never replaced.
const toolRows = new Map(); // id → {row, box, input, field}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
const setHidden = (element, isHidden) => {
  if (element.hidden !== isHidden) element.hidden = isHidden;
};

/* ---------- sliders with a typed value ---------- */

/** Reads a typed length, share or count in the unit the field shows; NaN for anything else. */
function readTyped(text, shown) {
  const match = /^\s*[×≈]?\s*([-+]?\d+(?:[.,]\d+)?)\s*(км|km|м|m|%)?\s*$/i.exec(text);
  if (!match) return NaN;
  const isKm = match[2] ? /км|km/i.test(match[2]) : /\d\s*(км|km)/i.test(shown);
  return parseFloat(match[1].replace(',', '.')) * (isKm ? 1000 : 1);
}

function showRowValue({row, input, field}) {
  const text = tr(row.fmt(+input.value));
  input.setAttribute('aria-valuetext', text);
  const share = (input.value - input.min) / (input.max - input.min);
  input.style.setProperty('--filled', `${share * 100}%`);
  if (field.tagName === 'OUTPUT') setText(field, text);
  else if (document.activeElement !== field) field.value = text;
}

function applyRowValue(part) {
  part.row.on(+part.input.value);
  showRowValue(part);
}

function applyTyped(part) {
  const {row, input, field} = part;
  const typed = readTyped(field.value, row.fmt(+input.value));
  if (Number.isFinite(typed)) {
    input.value = TYPED_ROWS[row.id](typed); // the slider limits it to its range
    applyRowValue(part);
    input.dispatchEvent(new Event('change', {bubbles: true}));
  }
  field.value = tr(row.fmt(+input.value));
}

function bindTypedField(part) {
  const {field} = part;
  let textBefore = ''; // rounded: only a changed text is applied, or a visit would change the value
  field.onfocus = () => {
    textBefore = field.value;
    field.select();
  };
  field.onblur = () => {
    if (field.value !== textBefore) applyTyped(part);
  };
  field.onkeydown = (e) => {
    if (e.key === 'Escape') field.value = textBefore;
    if (e.key === 'Escape' || e.key === 'Enter') field.blur();
  };
}

function makeToolRow(row) {
  const box = document.createElement('div');
  box.className = 'toolrow';
  const isTyped = Object.hasOwn(TYPED_ROWS, row.id);
  const value = isTyped
    ? `<input type="text" inputmode="decimal" class="value" id="${row.id}-v" aria-label="${row.label}: значение" autocomplete="off">`
    : `<output class="value" for="${row.id}" id="${row.id}-v"></output>`;
  box.innerHTML = `<label for="${row.id}" title="${row.label}">${ROW_LABELS[row.id] || row.label}</label>${value}<input type="range" id="${row.id}">`;
  const part = {
    row,
    box,
    input: box.querySelector('[type=range]'),
    field: box.querySelector('.value'),
  };
  part.input.oninput = () => applyRowValue(part);
  if (isTyped) bindTypedField(part);
  return part;
}

/** Takes the rows of renderToolBody: known ones are brought up to date in place. */
function fillToolRows(rows) {
  const ids = rows.map((row) => row.id);
  for (const [id, part] of toolRows)
    if (!ids.includes(id)) {
      part.box.remove();
      toolRows.delete(id);
    }
  for (const row of rows) {
    if (!toolRows.has(row.id)) {
      const part = makeToolRow(row);
      toolRows.set(row.id, part);
      $('toolRows').append(part.box);
    }
    const part = toolRows.get(row.id);
    part.row = row;
    for (const name of ['min', 'max', 'step']) {
      if (part.input[name] !== String(row[name])) part.input[name] = row[name];
    }
    if (+part.input.value !== row.value) part.input.value = row.value;
    if (row.tip) part.box.title = row.tip;
    showRowValue(part);
  }
}

/* ---------- target: chips and menu ---------- */

const CHIP_TOOLS = ['erase', 'town', 'drafting']; // the few targets of these stand side by side, without a menu

function chipButton(target, {id, name, sign, value}) {
  const chip = document.createElement('button');
  chip.className = 'chip';
  chip.setAttribute(target.attribute, id);
  chip.innerHTML = `${sign || ''}<b>${name}</b>${value ? `<small>${value}</small>` : ''}`;
  chip.onclick = () => chooseTarget(id);
  return chip;
}

function syncChips(target, items, current) {
  const box = $('toolChips');
  const key = `${tool}:${items.length}`;
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    box.replaceChildren(...items.map((item) => chipButton(target, item)));
    box.setAttribute('aria-label', target.label);
  }
  for (const chip of box.children) {
    const isChosen = chip.getAttribute(target.attribute) === String(current);
    chip.setAttribute('aria-pressed', String(isChosen));
  }
}

function syncToolTarget() {
  const target = toolTarget();
  const hasChips = !!target && CHIP_TOOLS.includes(tool);
  setHidden($('toolChips'), !hasChips);
  setHidden($('toolTarget'), !target || hasChips);
  if (!target) return;
  const items = target.items();
  const current = target.current();
  if (hasChips) {
    syncChips(target, items, current);
    return;
  }
  const item = items.find(({id}) => id === current) || items[0];
  const button = $('toolTarget');
  button.title = target.label;
  const key = `${tool}:${current}:${lang()}`;
  if (button.dataset.shown === key) return;
  button.dataset.shown = key;
  $('toolTargetSign').innerHTML = item.sign || '';
  paintGlyphs($('toolTargetSign'));
  setText($('toolTargetName'), item.name);
  setText($('toolTargetValue'), item.value || '');
}

function chooseTarget(id) {
  toolTarget().choose(id);
  renderToolBody();
  needsDraw = true;
}

function fillTargetMenu() {
  const {label, attribute, items, current} = toolTarget();
  const menu = $('targetMenu');
  const chosen = String(current());
  let group = '';
  menu.innerHTML = items()
    .map((item) => {
      const title = item.group && item.group !== group ? `<h3>${item.group}</h3>` : '';
      group = item.group || '';
      return `${title}<button class="sw" role="menuitemradio" ${attribute}="${item.id}" aria-checked="${String(item.id) === chosen}">${item.sign || ''}<span>${item.name}</span>${item.value ? `<small>${item.value}</small>` : ''}</button>`;
    })
    .join('');
  paintGlyphs(menu);
  menu.classList.toggle('wide', items().length > 8);
  menu.setAttribute('aria-label', label);
  for (const button of menu.querySelectorAll('button'))
    button.onclick = () => {
      closePopover(true);
      chooseTarget(button.getAttribute(attribute));
    };
  return {focus: menu.querySelector('[aria-checked="true"]')};
}
$('toolTarget').onclick = () => {
  if (isPopoverOpen($('targetMenu'))) {
    closePopover(true);
    return;
  }
  const {focus} = fillTargetMenu();
  showPopover($('targetMenu'), $('toolTarget'), {focus});
};

/* ---------- the parts that are always in the page ---------- */

function syncFlattenHeight() {
  const isFlatten = armedTool() === 'flatten';
  setHidden($('flattenHeight'), !isFlatten);
  if (document.activeElement !== $('fH')) $('fH').value = Math.round(brush.flatH);
  $('fPick').setAttribute('aria-pressed', String(pickArmed));
  $('firstTouch').checked = brush.isFirstTouch;
}
/** A typed height holds for the next strokes, whatever they touch first. */
function takeFlatHeight(metres) {
  brush.flatH = clamp(metres, -H_MAX, H_MAX);
  brush.isFirstTouch = false;
  $('firstTouch').checked = false;
  needsDraw = true;
}
$('fH').onchange = () => {
  if ($('fH').value === String(Math.round(brush.flatH))) return; // the rounded value itself is not a new one
  const typed = parseFloat($('fH').value);
  if (Number.isFinite(typed)) takeFlatHeight(typed);
  $('fH').value = Math.round(brush.flatH);
};
$('fH').oninput = () => {
  const typed = parseFloat($('fH').value);
  if (Number.isFinite(typed)) takeFlatHeight(typed);
};
let heightBeforeTyping = 0;
$('fH').onfocus = () => (heightBeforeTyping = brush.flatH);
$('fH').onkeydown = (e) => {
  if (e.key === 'Escape') {
    brush.flatH = heightBeforeTyping;
    $('fH').value = Math.round(brush.flatH);
    needsDraw = true;
  }
  if (e.key === 'Escape' || e.key === 'Enter') $('fH').blur();
};
$('fPick').onclick = () => {
  pickArmed = !pickArmed;
  syncFlattenHeight();
  if (pickArmed) toast('Щёлкните по карте — возьму высоту этой точки');
};

for (const [id, side] of [
  ['cL', 1],
  ['cRt', -1],
])
  $(id).onclick = () => {
    brush.cliffSide = side;
    needsDraw = true;
    syncToolPanel();
  };

/* ---------- the actions of a started line, on the map ---------- */

const isTrailDrawn = () => space === 'atlas' && drawingTrail;

/** «Завершить» and «Отменить линию» stand on the map while a line or an outline is being drawn. */
function syncLineActions() {
  const isLineDrawn = isHome() && isFlatShown() && !!flatDraft();
  setHidden($('lineActions'), !isLineDrawn && !isTrailDrawn());
  syncWaitingDrafts();
}
/**
 * The line belongs to the 2D map, which a walk leaves its camera only.
 * @returns {boolean} false after the reason has been given
 */
function takeFlatDraft(button) {
  if (!flatDraft() || activateView('map')) return true;
  if (isWalkMoving())
    showBlock(null, {
      reason: 'Линия ждёт на 2D-карте, пока идёт прогулка',
      fixLabel: 'Закончить прогулку',
      fix() {
        leaveWalk();
        button.click();
      },
    });
  return false;
}
$('draftDone').onclick = (e) => {
  if (!takeFlatDraft(e.currentTarget)) return;
  endPause();
  if (isTrailDrawn()) {
    deselectMark();
    renderAtlasPanel();
  } else finishDraft();
  syncLineActions();
};
$('draftDrop').onclick = (e) => {
  if (!takeFlatDraft(e.currentTarget)) return;
  if (isTrailDrawn()) dropMark();
  draft = null;
  needsDraw = true;
  syncLineActions();
};

/* ---------- the whole tab ---------- */

/** Whether the open view and the tool have anything to set. */
function hasToolSettings() {
  if (space === 'atlas' || space === 'caves' || space === 'sketch') return true;
  return (
    armedTool() !== 'select' ||
    !$('propCard').hidden ||
    isCheckShown() ||
    isPickingTerritory() ||
    arePickSetsShown()
  );
}

function toolTitleText() {
  if (space === 'atlas') return 'Схема';
  if (space === 'caves') return 'Пещеры и туннели';
  const id = armedTool();
  if (id === 'select') {
    if (isPickingTerritory()) return 'Территория экспорта';
    if (isCheckShown()) return checkView.type === ALL_TROUBLES ? 'Пересечения' : 'Проверка мира';
    if (arePickSetsShown()) return 'Сохранённые выделения';
    return $('propCard').hidden ? 'Свойства' : 'Поселения';
  }
  const name = HEIGHT_TOOLS.includes(id) ? 'Высота' : toolLabel(toolById(id));
  return `${groupById(COMMANDS.get(id).group).name} · ${name}`;
}

function syncToolPanel() {
  if (!active) return; // the page is still starting
  const armed = armedTool();
  const hasTool = !!armed && armed !== 'select';
  setHidden($('toolParams'), !hasTool);
  setHidden($('toolCard'), !hasTool);
  setHidden($('cliffSide'), armed !== 'cliff');
  $('cL').setAttribute('aria-pressed', String(brush.cliffSide === 1));
  $('cRt').setAttribute('aria-pressed', String(brush.cliffSide === -1));
  setHidden($('markPanel'), space !== 'atlas');
  setHidden($('cavePanel'), space !== 'caves');
  renderCheck();
  renderTerritoryPick();
  renderPickSets();
  syncHeightTool();
  syncFlattenHeight();
  syncToolTarget();
  syncLineActions();
}
