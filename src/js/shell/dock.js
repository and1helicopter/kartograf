/* ================= Dock: the armed tool and its main controls ================= */
// The parts stay the same elements while the tool stays the same: a slider being dragged is never replaced.
const dockRows = new Map(); // id → {row, box, input, field}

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

function makeDockRow(row) {
  const box = document.createElement('div');
  box.className = 'dockrow';
  const isTyped = Object.hasOwn(TYPED_ROWS, row.id);
  const value = isTyped
    ? `<input type="text" inputmode="decimal" class="value" id="${row.id}-v" aria-label="${row.label}: значение" autocomplete="off">`
    : `<output class="value" for="${row.id}" id="${row.id}-v"></output>`;
  box.innerHTML = `<label for="${row.id}" title="${row.label}">${DOCK_LABELS[row.id] || row.label}</label>${value}<input type="range" id="${row.id}">`;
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
function fillDockRows(rows) {
  const ids = rows.map((row) => row.id);
  for (const [id, part] of dockRows)
    if (!ids.includes(id)) {
      part.box.remove();
      dockRows.delete(id);
    }
  for (const row of rows) {
    if (!dockRows.has(row.id)) {
      const part = makeDockRow(row);
      dockRows.set(row.id, part);
      $('dockRows').append(part.box);
    }
    const part = dockRows.get(row.id);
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

// Terrain types stand in a row where the dock has room for them: without the quick tools, which Studio keeps in its
// palette, a narrower dock is enough.
const CHIP_SPACE = {map: 1180, studio: 660, modes: 180};
const areChipsShown = () =>
  tool === 'terrain' &&
  $('dockWrap').clientWidth >=
    (isPaletteShown() ? CHIP_SPACE.studio : CHIP_SPACE.map) +
      (isSculpting() ? CHIP_SPACE.modes : 0);

function syncDockTarget() {
  const target = dockTarget();
  const hasChips = !!target && areChipsShown();
  setHidden($('dockChips'), !hasChips);
  setHidden($('dockTarget'), !target);
  if (!target) return;
  const items = target.items();
  const current = target.current();
  const item = items.find(({id}) => id === current) || items[0];
  const button = $('dockTarget');
  button.classList.toggle('plain-name', hasChips);
  button.title = target.label;
  const key = `${tool}:${current}:${lang()}`;
  if (button.dataset.shown !== key) {
    button.dataset.shown = key;
    $('dockTargetSign').innerHTML = item.sign || '';
    paintGlyphs($('dockTargetSign'));
    setText($('dockTargetName'), item.name);
    setText($('dockTargetValue'), item.value || '');
  }
  if (!hasChips) return;
  if (!$('dockChips').children.length)
    $('dockChips').innerHTML = items
      .map(
        ({id, name, sign, value}) =>
          `<button class="chip" ${target.attribute}="${id}" title="${name}, ${value}" aria-label="${name}, ${value}">${sign}</button>`,
      )
      .join('');
  for (const chip of $('dockChips').children)
    chip.setAttribute(
      'aria-pressed',
      String(chip.getAttribute(target.attribute) === String(current)),
    );
}

function chooseTarget(id) {
  dockTarget().choose(id);
  renderToolBody();
  needsDraw = true;
}
$('dockChips').onclick = ({target}) => {
  const chip = target.closest('.chip');
  if (chip) chooseTarget(chip.getAttribute(DOCK_TARGETS.terrain.attribute));
};

function fillTargetMenu() {
  const {label, attribute, items, current} = dockTarget();
  const menu = $('dockMenu');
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
$('dockTarget').onclick = () => {
  if (isPopoverOpen($('dockMenu'))) {
    closePopover(true);
    return;
  }
  const {focus} = fillTargetMenu();
  showPopover($('dockMenu'), $('dockTarget'), {focus});
};

/* ---------- the parts that are always in the page ---------- */

function syncDockHeight() {
  const isFlatten = hasTools() && tool === 'flatten';
  setHidden($('dockHeight'), !isFlatten);
  if (document.activeElement !== $('fH')) $('fH').value = Math.round(brush.flatH);
  $('fPick').setAttribute('aria-pressed', String(pickArmed));
}
$('fH').onchange = () => {
  if ($('fH').value === String(Math.round(brush.flatH))) return; // the rounded value itself is not a new one
  const typed = parseFloat($('fH').value);
  if (Number.isFinite(typed)) brush.flatH = clamp(typed, -H_MAX, H_MAX);
  $('fH').value = Math.round(brush.flatH);
  needsDraw = true;
};
$('fH').oninput = () => {
  const typed = parseFloat($('fH').value);
  if (!Number.isFinite(typed)) return;
  brush.flatH = clamp(typed, -H_MAX, H_MAX);
  needsDraw = true;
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
  syncDockHeight();
  if (pickArmed) toast('Щёлкните по карте — возьму высоту этой точки');
};

for (const [id, side] of [
  ['cL', 1],
  ['cRt', -1],
])
  $(id).onclick = () => {
    brush.cliffSide = side;
    needsDraw = true;
    syncDock();
  };

/** «Завершить» and «Отменить линию» stand in the dock while a line or an outline is being drawn. */
function syncDraftActions() {
  const isDrawing = !!draft && space === 'map';
  if ($('dockDraft').hidden === !isDrawing) return;
  $('dockDraft').hidden = !isDrawing;
  $('dock').classList.toggle('drawing', isDrawing);
}
$('draftDone').onclick = () => {
  finishDraft();
  syncDraftActions();
};
$('draftDrop').onclick = () => {
  draft = null;
  needsDraw = true;
  syncDraftActions();
};

$('skNext').onclick = () => setSkStage('points');
$('skBuild').onclick = () => setSkStage('model');

$('dockAction').onclick = () => {
  const {source} = DOCK_ACTIONS[tool];
  $(source).click();
};

/* ---------- the whole dock ---------- */

function syncDock() {
  if (!active) return; // the page is still starting
  const isWalking = WALK.isOn || WALK.isAiming;
  setHidden($('dockWrap'), WALK.isOn);
  if (isWalking && openPopover) closePopover();
  const isArmed = hasTools();
  const note = isArmed ? dockNote() : '';
  const action = isArmed && DOCK_ACTIONS[tool];
  $('dock').dataset.tool = isArmed ? tool : '';
  setHidden($('dockTools'), !isArmed);
  setHidden($('dockParams'), !isArmed || ['select', 'hand'].includes(tool));
  setHidden($('dockSide'), !isArmed || tool !== 'cliff');
  $('cL').setAttribute('aria-pressed', String(brush.cliffSide === 1));
  $('cRt').setAttribute('aria-pressed', String(brush.cliffSide === -1));
  setHidden($('dockNote'), !note);
  setText($('dockNote'), note);
  setHidden($('dockAction'), !action);
  if (action) setText($('dockAction'), action.label);
  setHidden($('dockScene'), space !== 'scene');
  setHidden($('dockOrbit'), isSculpting());
  setHidden($('dockSketch'), !inSketch());
  setHidden($('skNext'), sketch?.stage !== 'sketch');
  setHidden($('skBuild'), sketch?.stage !== 'points');
  setHidden($('dockAtlas'), space !== 'atlas');
  setHidden($('dockCaves'), space !== 'caves');
  syncDockHeight();
  syncDockTarget();
  syncDraftActions();
  syncBarSpace(!WALK.isOn);
}

// Enter and Space press a button of the dock that the keyboard has reached. After a click of the mouse they belong to
// the map again: Space moves it and Enter finishes a line.
$('dockWrap').addEventListener('keydown', (e) => {
  if (e.target.tagName !== 'BUTTON' || !['Enter', ' '].includes(e.key)) return;
  const isOwnKey = e.key === ' ' || !draft || $('dockDraft').contains(e.target);
  if (isOwnKey && e.target.matches(':focus-visible')) e.stopPropagation();
});
