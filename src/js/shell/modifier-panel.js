/* ================= «Структура», tab «Рельеф»: the operations of a layer, their sets and what depends on what ================= */
// The operations stand in the order in which they act. Each row can do everything from the keyboard, like the rows of the
// layers. Names of operations follow the language, names of layers, masks and sets are shown as they were typed.

let chosenOp = ''; // the operation whose numbers are open
const openOpParts = new Set();

/** The layer whose settings are open. @returns {?TerrainLayer} */
function shownLayer() {
  const layer = shownTerrainKind === 'height' ? terrainLayerById(shownOpsLayer) : null;
  return isOpsLayer(layer) ? layer : activeTerrainLayer(shownTerrainKind);
}
/** What the panel shows of the operations beside the lists of the map. */
const opsSignature = () => [
  ...[chosenOp, shownOpsLayer, !!recalc.job, opSets()],
  active.terrainMasks.map(isMaskStale),
];

/** @returns {string[]} */
function opStatus(op) {
  const parts = [];
  if (op.isHidden) parts.push('не в карте');
  if (op.isFrozen) parts.push(op.isStale ? 'заморожена, земля под ней изменилась' : 'заморожена');
  else if (!op.isStale) parts.push('рассчитана');
  else if (!op.isHidden) parts.push(recalc.job ? 'считается…' : 'ждёт пересчёта');
  return parts;
}

/* ---------- the list ---------- */

/** @returns {HTMLElement[]} */
function opsSection(layer) {
  const head = makeElement('div', 'terrainhead');
  const add = cardButton('addOp', 'Добавить операцию', () => toggleMenu(add, addOpItems(layer)), {
    blocked: layer.isLocked ? 'Слой заблокирован' : '',
  });
  add.setAttribute('aria-haspopup', 'menu');
  add.insertAdjacentHTML('afterbegin', studioIcon('plus'));
  head.append(makeElement('h3', '', 'Операции'), add);
  const ops = opsOf(layer);
  const parts = [head];
  if (ops.length) {
    const list = makeElement('div', 'terrainlist');
    list.id = 'opList';
    list.setAttribute('role', 'grid');
    list.setAttribute('aria-label', 'Операции слоя');
    list.onkeydown = pressOpKey;
    const chosen = ops.find(({id}) => id === chosenOp) || ops[0];
    list.append(...ops.map((op) => opRow(op, op === chosen)));
    parts.push(list, opSettings(layer, chosen));
  } else
    parts.push(
      hintLine(
        isOpsLayer(layer)
          ? 'Этот слой хранит только операции и меняет всё, что лежит ниже.'
          : 'Операция меняет нарисованное в этом слое, но не стирает его: её можно настроить, скрыть или убрать.',
      ),
    );
  return [...parts, recalcRow()];
}
const addOpItems = (layer) =>
  Object.entries(TERRAIN_OPS).map(([op, {name, hint, isLine}]) => ({
    ...{label: name, note: hint},
    run: () =>
      isLine
        ? startCrest(op === 'ridgeLine' ? 'ridge' : 'valley', isOpsLayer(layer) ? layer.id : '')
        : chooseLayerOp(addLayerOp(layer.id, op)),
  }));

/** Says whether anything waits, and starts the calculation. */
function recalcRow() {
  const row = makeElement('div', 'terrainrecalc');
  const isWaiting = needsRecalc();
  const text = recalc.job
    ? 'Операции пересчитываются. Карту можно править.'
    : isWaiting
      ? 'Есть устаревшие результаты. На карте пока прежний вид.'
      : 'Всё рассчитано. После правок карты пересчёт начнётся сам.';
  const line = hintLine(text);
  line.id = 'recalcState';
  line.setAttribute('role', 'status');
  const button = recalc.job
    ? cardButton('recalcStop', 'Остановить', () => recalc.job?.task.stop())
    : cardButton('recalcGo', 'Пересчитать', askRecalc, {
        blocked: isWaiting ? '' : 'Все операции уже рассчитаны',
      });
  row.append(line, button);
  return row;
}

function opRow(op, isChosen) {
  const row = makeElement('div', `terrainrow oprow${isChosen ? ' active' : ''}`);
  row.classList.toggle('out', !!op.isHidden);
  row.dataset.terrain = `op:${op.id}`;
  row.setAttribute('role', 'row');
  row.setAttribute('aria-selected', String(isChosen));
  row.tabIndex = isChosen ? 0 : -1;
  const frozen = terrainButton('pause', 'Заморозить результат', !!op.isFrozen, () =>
    changeLayerOp(op.id, {isFrozen: !op.isFrozen}),
  );
  const inMap = terrainButton('mountain', 'Операция входит в карту', !op.isHidden, () =>
    changeLayerOp(op.id, {isHidden: !op.isHidden}),
  );
  inMap.classList.add('inmap');
  const more = iconButton('terrainmenu', 'dots', 'Действия с операцией');
  more.setAttribute('aria-haspopup', 'menu');
  more.onclick = () => toggleMenu(more, opItems(op));
  const name = rowText(TERRAIN_OPS[op.op].name, '', false);
  const note = makeElement('small', '');
  note.dataset.noi18n = '';
  const mask = terrainMaskById(op.mask);
  note.textContent = [
    ...(op.strength < 1 ? [`${Math.round(op.strength * 100)}%`] : []),
    ...opStatus(op).map((text) => tr(text)),
    ...(mask ? [mask.name] : []),
  ].join(' · ');
  name.append(note);
  row.append(name, frozen, inMap, more);
  row.onclick = (e) => {
    if (!e.target.closest('button')) chooseLayerOp(op.id);
  };
  row.oncontextmenu = (e) => {
    e.preventDefault();
    openMenu(more, opItems(op), {at: [e.clientX, e.clientY]});
  };
  return row;
}
function chooseLayerOp(id) {
  if (!id) return;
  chosenOp = id;
  renderTerrain();
  $('terrainPane').querySelector(`[data-terrain="op:${id}"]`)?.focus({preventScroll: true});
}

/** @returns {MenuItem[]} */
function opItems(op) {
  const layer = layerOfOp(op.id);
  if (!layer) return [];
  const at = opsOf(layer).findIndex(({id}) => id === op.id);
  const locked = layer.isLocked ? 'Слой заблокирован' : '';
  const isLast = at === layer.mods.length - 1;
  return [
    {
      ...{label: 'Раньше', key: 'Alt+↑', blocked: locked || (at ? '' : 'Эта операция первая')},
      run: () => moveLayerOp(op.id, -1),
    },
    {
      ...{
        label: 'Позже',
        key: 'Alt+↓',
        blocked: locked || (isLast ? 'Эта операция последняя' : ''),
      },
      run: () => moveLayerOp(op.id, 1),
    },
    '',
    {
      ...{label: 'Входит в карту', isChecked: !op.isHidden, isToggle: true, blocked: locked},
      run: () => changeLayerOp(op.id, {isHidden: !op.isHidden}),
    },
    {
      ...{label: 'Заморожена', isChecked: !!op.isFrozen, isToggle: true, blocked: locked},
      note: 'Результат не меняется, что бы ни было под ним',
      run: () => changeLayerOp(op.id, {isFrozen: !op.isFrozen}),
    },
    '',
    {
      ...{label: 'Применить навсегда', blocked: applyOpBlock(op.id)},
      note: 'Вместе с операциями перед ней. Карта не изменится',
      run: () => applyLayerOp(op.id),
    },
    {label: 'Удалить', key: 'Delete', blocked: locked, run: () => deleteLayerOp(op.id)},
  ];
}

/** The same keys as in the list of layers; the first operation stands first. */
function pressOpKey(e) {
  const row = e.target.closest('.terrainrow');
  if (!row || e.target !== row) return;
  const rows = [...e.currentTarget.querySelectorAll('.terrainrow')];
  const op = opById(row.dataset.terrain.split(':')[1]);
  if (!op) return;
  const step = {ArrowUp: -1, ArrowDown: 1}[e.key];
  const next = rowForKey(rows, row, e.key);
  if (e.altKey && step) moveLayerOp(op.id, step);
  else if (next) {
    for (const one of rows) one.tabIndex = one === next ? 0 : -1;
    next.focus();
  } else if (e.key === 'Enter' || e.key === ' ') chooseLayerOp(op.id);
  else if (e.key === 'Delete') deleteLayerOp(op.id);
  else if (isMenuKey(e)) openMenu(row.querySelector('.terrainmenu'), opItems(op));
  else return;
  e.preventDefault();
  e.stopPropagation();
}

/* ---------- the numbers of the chosen operation ---------- */

function opSettings(layer, op) {
  const box = makeElement('section', 'terrainsettings opsettings');
  const {name, hint, params} = TERRAIN_OPS[op.op];
  box.setAttribute('aria-label', name);
  box.append(hintLine(hint));
  for (const [key, param] of Object.entries(params)) {
    const change = (value) =>
      changeLayerOp(op.id, {params: {...opById(op.id)?.params, [key]: value}});
    box.append(opParamRow(`op-${key}`, param, op.params[key], change));
  }
  if (op.line)
    box.append(buttonRow(cardButton('opLine', 'Править точки на карте', () => editCrest(op.id))));
  const share = {name: 'Сила, %', least: 0, most: 100, usual: 100};
  box.append(
    opParamRow('op-strength', share, Math.round(op.strength * 100), (value) =>
      changeLayerOp(op.id, {strength: value / 100}),
    ),
    maskSelect('op-mask', op.mask, (mask) => changeLayerOp(op.id, {mask})),
  );
  if (layer.isLocked)
    for (const control of box.querySelectorAll('select, input')) control.disabled = true;
  return box;
}
/** One number or choice of an operation. @param {OpParam} param @param {(value: number|string) => void} change */
function opParamRow(id, param, value, change) {
  const {name, choices, least, most, isWhole} = param;
  if (choices) return choiceRow(id, name, Object.entries(choices), value, change);
  const input = document.createElement('input');
  Object.assign(input, {type: 'number', min: least, max: most, step: isWhole ? 1 : 'any', value});
  input.onchange = () => {
    const number = input.value.trim() ? readOpParam(param, +input.value) : null;
    input.value = number ?? value; // what cannot be a number leaves the old one
    if (number !== null && number !== value) change(number);
  };
  input.onkeydown = (e) => e.key === 'Enter' && input.blur();
  const field = labelledField(id, name, input);
  field.title = `От ${least} до ${most}`;
  return field;
}

/* ---------- what depends on what ---------- */

function dependencySection() {
  const rows = terrainDependencies();
  if (!rows.length) return [];
  return [
    opPart('depends', 'Что от чего зависит', () => [
      hintLine('Меняется то, что после стрелки, — пересчитывается то, что перед ней.'),
      dependencyList(rows),
    ]),
  ];
}
function dependencyList(rows) {
  const list = makeElement('ul', 'terraindeps');
  for (const {id, name, isMask, isWaiting, from} of rows) {
    const row = makeElement('li', '');
    const button = makeElement('button', 'linkbtn', name);
    button.type = 'button';
    button.dataset.noi18n = '';
    button.title = isMask ? tr('Показать маску') : tr('Показать слой');
    button.onclick = () => showDependent(id, isMask);
    const sources = makeElement('span', '');
    sources.dataset.noi18n = '';
    const names = from.map((one) => (one.isUser ? `«${one.name}»` : tr(one.name)));
    sources.textContent = `← ${names.join(', ')}${isWaiting ? ` · ${tr('ждёт пересчёта')}` : ''}`;
    row.append(button, sources);
    list.append(row);
  }
  return list;
}
function showDependent(id, isMask) {
  const mask = isMask && terrainMaskById(id);
  if (mask) chooseMaskRow(mask);
  else if (!isMask && terrainLayerById(id)) chooseTerrainRow('height', id);
}
/** A part of the panel that remembers whether it is open. */
function opPart(key, name, build) {
  const part = makeElement('details', 'more');
  const title = makeElement('summary', '', name);
  title.id = `opTitle-${key}`;
  const body = makeElement('div', 'morebody');
  body.append(...build());
  part.append(title, body);
  part.open = openOpParts.has(key);
  part.ontoggle = () => (part.open ? openOpParts.add(key) : openOpParts.delete(key));
  return part;
}

/* ---------- sets ---------- */

function opSetSection() {
  const layer = shownLayer();
  const target = layer?.kind === 'height' ? layer : null;
  return opPart('sets', 'Наборы операций', () => {
    const save = cardButton('opSetSave', 'Сохранить операции слоя', () => saveOpSet(target?.id), {
      blocked: target && opsOf(target).length ? '' : 'Выберите слой, в котором есть операции',
    });
    const load = cardButton('opSetLoad', 'Из файла…', () => $('opSetFile').click());
    const all = cardButton('opSetExport', 'Все в файл', () => exportOpSets(opSets()), {
      blocked: opSets().length ? '' : 'В проекте нет наборов',
    });
    const parts = [
      hintLine('Набор помнит операции, их числа и порядок. Он годится для любой карты проекта.'),
      buttonRow(save, load, all),
    ];
    if (!opSets().length) return parts;
    const list = makeElement('ul', 'terraindeps');
    list.id = 'opSetList';
    list.append(...opSets().map((set) => opSetRow(set, target)));
    return [...parts, list];
  });
}
function opSetRow(set, target) {
  const row = makeElement('li', 'opset');
  const more = makeElement('button', 'linkbtn', set.name);
  more.type = 'button';
  more.id = `opSet-${set.id}`;
  more.dataset.noi18n = '';
  more.setAttribute('aria-haspopup', 'menu');
  more.onclick = () => toggleMenu(more, opSetItems(set, target));
  const content = makeElement('span', '');
  content.dataset.noi18n = '';
  content.textContent = set.ops.map(({op}) => tr(TERRAIN_OPS[op].name)).join(' → ');
  row.append(more, content);
  return row;
}
/** @returns {MenuItem[]} */
function opSetItems({id}, target) {
  const noLayer = target ? '' : 'Выберите слой высот';
  const noOps = target && opsOf(target).length ? '' : 'В выбранном слое нет операций';
  return [
    {label: 'Добавить в выбранный слой', blocked: noLayer, run: () => useOpSet(id, target.id)},
    {label: 'Новый слой операций из набора', run: () => useOpSetAsLayer(id)},
    '',
    {label: 'Переименовать…', run: () => renameOpSet(id)},
    {
      ...{label: 'Заменить операциями слоя…', blocked: noOps},
      run: () => updateOpSet(id, target.id),
    },
    {label: 'Сохранить в файл', run: () => exportOpSets([opSetById(id)].filter(Boolean))},
    '',
    {label: 'Удалить…', run: () => deleteOpSet(id)},
  ];
}
