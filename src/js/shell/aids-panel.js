/* ================= The panel «Сетка и привязки»: the one editor of the grid and of snapping ================= */
// The fields of the grid belong to grid.js, which writes them and the field in the strip from one state.

function snapTargetRow([id, {name, note}]) {
  const row = document.createElement('label');
  row.className = 'check snaptarget';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.id = `snap-${id}`;
  box.onchange = () => setSnapping({targets: {[id]: box.checked}});
  const text = document.createElement('span');
  const hint = document.createElement('small');
  hint.textContent = note;
  text.append(name, hint);
  row.append(box, text);
  return row;
}
$('snapTargets').append(...Object.entries(SNAP_TARGETS).map(snapTargetRow));

$('snapOn').onchange = ({target}) => setSnapping({isOn: target.checked});
$('snapRadius').onchange = ({target}) =>
  setSnapping({radius: snapRadius(target.value === '' ? NaN : Number(target.value))});

/** The panel shows the state of snapping and whether the grid is seen in the active view. */
function syncAids() {
  syncGuideList();
  $('snapOn').checked = snapping.isOn;
  $('snapRadius').value = snapping.radius;
  for (const id of Object.keys(SNAP_TARGETS)) $(`snap-${id}`).checked = snapping.targets[id];
  $('snapTargets').classList.toggle('off', !snapping.isOn);
  const isSeen = isLayerShown('gridOn', layerView());
  setText(
    $('gridSight'),
    isSeen
      ? 'Сетка показана. Скрыть её можно в «Отображении» или клавишами Shift+G.'
      : 'Сетка скрыта, но привязка к ней работает. Показать её можно в «Отображении» или клавишами Shift+G.',
  );
}

/** @param {string} [field] to go to; the panel keeps its place when it is open already */
function openAids(field = 'gridStep') {
  openPanel('aids');
  focusField(field);
}
$('gridSettings').onclick = () => openAids();
$('setAids').onclick = () => {
  closeTopModal();
  openAids();
};

/** «Привязки»: on or off, and what it works with now. */
function toggleSnapping() {
  setSnapping({isOn: !snapping.isOn});
  if (!snapping.isOn) {
    toast('Привязка выключена');
    return;
  }
  const names = Object.entries(SNAP_TARGETS)
    .filter(([id]) => snapping.targets[id])
    .map(([, {name}]) => tr(name).toLowerCase());
  if (names.length) toast(`${tr('Привязка включена')}: ${names.join(', ')}`);
  else toast('Привязка включена, но не выбрано, к чему привязывать');
}

/** The step in the strip: the same setting as in the panel, with no way to it through the map. */
function gridStepField() {
  const label = document.createElement('label');
  label.className = 'stripfield';
  const name = document.createElement('span');
  name.textContent = 'Шаг сетки, м';
  const field = document.createElement('input');
  Object.assign(field, {
    ...{type: 'number', id: 'stripStep', min: GRID_STEP_MIN, max: GRID_STEP_MAX, step: 'any'},
    ...{placeholder: 'Авто', value: mapGrid.step ?? ''},
    title: 'Расстояние между главными линиями. Пустое поле — шаг подбирается по масштабу',
  });
  field.onchange = () => {
    endPause(); // like the other commands of the strip: the tool in hand goes on with the new step
    setMapGrid({step: mapGridStep(field.value)});
  };
  label.append(name, field);
  return label;
}
