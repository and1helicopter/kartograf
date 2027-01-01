/* ================= «Структура», tab «Рельеф»: the masks that limit the layers ================= */
// A mask may belong to several layers. Every control that changes it goes through `mayChangeMask`, which names them first.

/** @type {Map<string, object>} what is typed into the rules of a mask before «Рассчитать» */
const maskDrafts = new Map();
const openMaskParts = new Set();
let softenMetres = 200;
let joinChoice = {id: '', how: 'join'};

/** @returns {string} where a mask comes from, who uses it and whether the map has changed since */
function maskStatus(mask) {
  const isBare = !tilePlaces(active, mask.id).length;
  const bare = mask.fill ? 'вся карта' : 'пустая';
  const made = mask.rules ? 'по правилам' : 'нарисована';
  const parts = [isBare ? bare : made];
  if (mask.isTouched) parts.push('изменена вручную');
  if (mask.isAuto)
    parts.push(isMaskStale(mask) ? 'следит за картой, ждёт пересчёта' : 'следит за картой');
  const {length: uses} = layersWithMask(mask);
  if (isMaskInLook(mask.id)) parts.push('красит местность');
  if (uses || !isMaskInLook(mask.id))
    parts.push(uses > 1 ? `общая, слоёв: ${uses}` : uses ? 'у одного слоя' : 'не используется');
  const source = calculatedFrom.get(mask.id);
  if (mask.rules && !mask.isAuto && source !== undefined && source !== editVer)
    parts.push('карта изменилась после расчёта');
  return parts.join(' · ');
}

function maskSection() {
  const head = makeElement('div', 'terrainhead');
  const add = cardButton('addMask', 'Новая маска', addTerrainMask);
  add.insertAdjacentHTML('afterbegin', studioIcon('plus'));
  head.append(makeElement('h3', '', 'Маски'), add);
  if (!active.terrainMasks.length)
    return [head, hintLine('Маска решает, где слой действует. Одну маску могут делить слои.')];
  const list = makeElement('div', 'terrainlist');
  list.id = 'maskList';
  list.setAttribute('role', 'grid');
  list.setAttribute('aria-label', 'Маски');
  list.onkeydown = pressMaskKey;
  const mask = chosenMask();
  list.append(...active.terrainMasks.map((one) => maskRow(one, mask)));
  return mask ? [head, list, maskSettings(mask)] : [head, list];
}

function maskRow(mask, chosen) {
  const isActive = mask === chosen;
  const row = makeElement('div', `terrainrow maskrow${isActive ? ' active' : ''}`);
  row.dataset.terrain = `mask:${mask.id}`;
  row.setAttribute('role', 'row');
  row.setAttribute('aria-selected', String(isActive));
  row.tabIndex = isActive || (!chosen && mask === active.terrainMasks[0]) ? 0 : -1;
  const more = iconButton('terrainmenu', 'dots', 'Действия с маской');
  more.setAttribute('aria-haspopup', 'menu');
  more.onclick = () => toggleMenu(more, maskItems(mask));
  row.append(rowText(mask.name, maskStatus(mask), true), more);
  row.onclick = (e) => {
    if (!e.target.closest('button')) chooseMaskRow(mask);
  };
  row.oncontextmenu = (e) => {
    e.preventDefault();
    openMenu(more, maskItems(mask), {at: [e.clientX, e.clientY]});
  };
  return row;
}
function chooseMaskRow({id}) {
  setActiveTerrain('mask', id);
  renderTerrain();
  $('terrainPane').querySelector(`[data-terrain="mask:${id}"]`)?.focus({preventScroll: true});
}
async function askMaskName(mask) {
  const name = await askName({
    ...{title: 'Название маски', value: mask.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name) renameTerrainMask(mask, name);
}
/** @returns {MenuItem[]} */
const maskItems = (mask) => [
  {label: 'Переименовать…', key: 'F2', run: () => askMaskName(mask)},
  {label: 'Сделать копию', run: () => copyTerrainMask(mask)},
  '',
  {label: 'Обратить', run: () => invertMask(mask)},
  {label: 'На всю карту', run: () => fillMask(mask, 255)},
  {label: 'Очистить маску', run: () => fillMask(mask, 0)},
  '',
  {label: 'Удалить', key: 'Delete', run: () => deleteTerrainMask(mask)},
];

function pressMaskKey(e) {
  const row = e.target.closest('.terrainrow');
  if (!row || e.target !== row) return;
  const rows = [...e.currentTarget.querySelectorAll('.terrainrow')];
  const mask = terrainMaskById(row.dataset.terrain.split(':')[1]);
  const next = rowForKey(rows, row, e.key);
  if (!mask) return;
  if (next) {
    for (const one of rows) one.tabIndex = one === next ? 0 : -1;
    next.focus();
  } else if (e.key === 'Enter' || e.key === ' ') chooseMaskRow(mask);
  else if (e.key === 'F2') askMaskName(mask);
  else if (e.key === 'Delete') deleteTerrainMask(mask);
  else if (isMenuKey(e)) openMenu(row.querySelector('.terrainmenu'), maskItems(mask));
  else return;
  e.preventDefault();
  e.stopPropagation();
}

/* ---------- the settings of the chosen mask ---------- */

function maskSettings(mask) {
  const box = makeElement('section', 'terrainsettings');
  const isPainting = armedTool() === 'mask';
  const paint = (shape) => () => {
    maskBrush.shape = shape;
    paintMask(mask);
  };
  box.append(
    buttonRow(
      cardButton('maskPaint', 'Рисовать кистью', paint('brush'), {
        isOn: isPainting && maskBrush.shape === 'brush',
      }),
      cardButton('maskOutline', 'Обвести и залить', paint('fill'), {
        isOn: isPainting && maskBrush.shape === 'fill',
      }),
      cardButton('maskShow', 'Показать на карте', toggleMaskShown, {isOn: maskView.isShown}),
    ),
    maskPart('rules', 'По правилам', () => ruleControls(mask)),
    maskPart('change', 'Изменить и сложить', () => changeControls(mask)),
  );
  return box;
}
function toggleMaskShown() {
  maskView.isShown = !maskView.isShown;
  needsDraw = true;
  renderTerrainSoon();
}
function maskPart(key, name, build) {
  const part = makeElement('details', 'more');
  part.id = `maskPart-${key}`;
  const title = makeElement('summary', '', name);
  title.id = `maskTitle-${key}`;
  const body = makeElement('div', 'morebody');
  body.append(...build());
  part.append(title, body);
  part.open = openMaskParts.has(key);
  part.ontoggle = () => (part.open ? openMaskParts.add(key) : openMaskParts.delete(key));
  return part;
}

/* ---------- rules ---------- */

/** The rules as they stand in the fields; they stay there until the mask is calculated. */
function draftOf({id, rules}) {
  if (!maskDrafts.has(id)) {
    const text = (value) => (value === undefined ? '' : String(value));
    const {height = [], slope = [], biomes = [], area = ''} = rules || {};
    const isOpen = {height: [-H_MAX, H_MAX], slope: [0, 90]};
    const ends = (key, range) =>
      range.map((value, k) => (value === isOpen[key][k] ? '' : text(value)));
    maskDrafts.set(id, {
      height: ends('height', height),
      slope: ends('slope', slope),
      ...{biomes: new Set(biomes), area},
    });
  }
  return maskDrafts.get(id);
}
/** @returns {MaskRules} an empty end of a range leaves it open */
function rulesOfDraft({height, slope, biomes, area}) {
  const rangeOf = ([from, to], [least, most]) => {
    if (!from && !to) return null;
    return [from ? +from : least, to ? +to : most];
  };
  const [heights, slopes] = [rangeOf(height, [-H_MAX, H_MAX]), rangeOf(slope, [0, 90])];
  return {
    ...(heights && {height: heights}),
    ...(slopes && {slope: slopes}),
    ...(biomes.size && {biomes: [...biomes].sort((a, b) => a - b)}),
    ...(area && {area}),
  };
}

function rangeField(draft, key, label) {
  const field = makeElement('div', 'terrainrange');
  field.setAttribute('role', 'group');
  field.setAttribute('aria-label', label);
  field.append(makeElement('span', '', label));
  for (const [k, name] of ['от', 'до'].entries()) {
    const input = document.createElement('input');
    Object.assign(input, {
      type: 'number',
      step: 'any',
      placeholder: name,
      value: draft[key][k] || '',
    });
    input.id = `mask-${key}-${k}`;
    input.setAttribute('aria-label', `${tr(label)}: ${tr(name)}`);
    input.oninput = () => {
      draft[key][k] = input.value;
    };
    field.append(input);
  }
  return field;
}
function biomeField(draft) {
  const box = makeElement('fieldset', 'terrainbiomes');
  box.append(makeElement('legend', '', 'Биомы'));
  BIOMES.forEach(({name}, index) => {
    if (!index) return; // «Авто» is no biome: the rule looks at what the climate has made of it
    const label = makeElement('label', 'check');
    const input = document.createElement('input');
    Object.assign(input, {type: 'checkbox', id: `mask-biome-${index}`});
    input.checked = draft.biomes.has(index);
    input.onchange = () => (input.checked ? draft.biomes.add(index) : draft.biomes.delete(index));
    label.append(input, makeElement('span', '', name));
    box.append(label);
  });
  return box;
}
function areaField(draft) {
  const select = document.createElement('select');
  select.add(areaOption('', 'Любое место'));
  zones.forEach((zone, k) => select.add(areaOption(String(k), areaName(zone), !!zone.name)));
  const chosen = draft.area ? zones.findIndex(({uid}) => uid === draft.area) : -1;
  select.value = chosen < 0 ? '' : String(chosen);
  select.onchange = () => {
    draft.area = select.value && giveUid(zones[+select.value]);
  };
  return labelledField('maskArea', 'Внутри области', select);
}
function ruleControls(mask) {
  const draft = draftOf(mask);
  const make = () => makeMaskByRules(mask, rulesOfDraft(draft));
  return [
    hintLine('Маска откроет места, где верны все условия. Пустое поле ничего не ограничивает.'),
    rangeField(draft, 'height', 'Высота, м'),
    rangeField(draft, 'slope', 'Склон, °'),
    biomeField(draft),
    areaField(draft),
    buttonRow(cardButton('maskMake', mask.rules ? 'Рассчитать заново' : 'Рассчитать', make)),
    followField(mask),
    hintLine(
      mask.isAuto
        ? 'Маска следит за картой: считается заново после правок, по земле под самым нижним своим слоем.'
        : 'Маска заморожена: она посчитана один раз. После правок карты рассчитайте её заново или включите слежение.',
    ),
  ];
}
function followField(mask) {
  const label = makeElement('label', 'check');
  const input = document.createElement('input');
  Object.assign(input, {type: 'checkbox', id: 'maskFollow', checked: !!mask.isAuto});
  input.onchange = () => {
    const isAuto = input.checked;
    input.checked = !!mask.isAuto; // the mark follows the record: a question or a reason may come first
    setMaskFollow(mask, isAuto);
  };
  label.append(input, makeElement('span', '', 'Следить за картой'));
  return label;
}

/* ---------- changing and joining ---------- */

function changeControls(mask) {
  const width = document.createElement('input');
  Object.assign(width, {type: 'number', min: 1, step: 'any', value: softenMetres});
  width.onchange = () => {
    softenMetres = Math.max(1, +width.value || softenMetres);
  };
  const soften = cardButton('maskSoften', 'Растушевать', () => softenMask(mask, softenMetres));
  const others = active.terrainMasks.filter((one) => one !== mask);
  const parts = [
    buttonRow(cardButton('maskInvert', 'Обратить', () => invertMask(mask))),
    labelledField('maskSoftWidth', 'Ширина края, м', width),
    buttonRow(soften),
  ];
  if (!others.length) return [...parts, hintLine('Чтобы сложить маски, нужна ещё одна.')];
  if (!others.some(({id}) => id === joinChoice.id)) joinChoice.id = others[0].id;
  const other = document.createElement('select');
  for (const {id, name} of others) other.add(areaOption(id, name, true));
  other.value = joinChoice.id;
  other.onchange = () => {
    joinChoice = {...joinChoice, id: other.value};
  };
  const ways = Object.entries(MASK_JOINS).map(([how, {name}]) => [how, name]);
  const setWay = (how) => {
    joinChoice = {...joinChoice, how};
  };
  return [
    ...parts,
    labelledField('maskOther', 'Другая маска', other),
    choiceRow('maskHow', 'Действие', ways, joinChoice.how, setWay),
    buttonRow(
      cardButton('maskJoin', 'Применить к этой маске', () =>
        joinMasks(mask, joinChoice.id, joinChoice.how),
      ),
    ),
  ];
}

/* ---------- the settings of the tool «Маска» ---------- */

/** @param {HTMLElement} box */
function fillMaskTool(box) {
  const choose = (changes) => () => {
    Object.assign(maskBrush, changes);
    renderToolBody();
    renderTerrainSoon();
    needsDraw = true;
  };
  const {shape, isErasing} = maskBrush;
  const mask = chosenMask();
  const isOn = (claim) => ({isOn: claim});
  box.append(
    buttonRow(
      cardButton('maskByBrush', 'Кисть', choose({shape: 'brush'}), isOn(shape === 'brush')),
      cardButton('maskByLine', 'Обвести и залить', choose({shape: 'fill'}), isOn(shape === 'fill')),
    ),
    buttonRow(
      cardButton('maskAdd', 'Открыть', choose({isErasing: false}), isOn(!isErasing)),
      cardButton('maskErase', 'Закрыть', choose({isErasing: true}), isOn(isErasing)),
    ),
  );
  const names = mask ? quotedNames(layersWithMask(mask)) : '';
  if (names) {
    const line = hintLine(`${tr('Слои маски')}: ${names}`);
    line.dataset.noi18n = '';
    box.append(line);
  }
  box.append(
    buttonRow(cardButton('maskToPanel', 'Слои и маски', () => openStructure('terrainPane'))),
  );
}
