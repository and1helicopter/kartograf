/* ================= «Свойства» of a grove: composition, density, rules, presets, work inside ================= */
/** Ready settings. `zone`: fields of the record itself, `rules`: its `placement`. */
const GROVE_PRESETS = {
  dense: {
    name: 'Густой хвойный лес',
    zone: {perHa: 320, share: [0.9, 0.1, 0, 0], grass: 0.3, bush: 0.25},
    rules: {clump: 0.3, fade: 15},
  },
  park: {
    name: 'Парк с полянами',
    zone: {perHa: 60, share: [0.1, 0.9, 0, 0], grass: 0.9, bush: 0.1},
    rules: {spacing: 9, clump: 0.5, setback: 4},
  },
  orchard: {
    name: 'Сад',
    zone: {perHa: 150, share: [0, 1, 0, 0], grass: 0.9, bush: 0, sMin: 0.35, sMax: 0.45},
    rules: {spacing: 6, clump: 0, slopeTo: 20},
  },
  edge: {
    name: 'Редкая опушка',
    zone: {perHa: 90, share: [0.4, 0.6, 0, 0], grass: 0.8, bush: 0.6},
    rules: {clump: 0.8, fade: 40},
  },
  stones: {
    name: 'Каменная россыпь',
    zone: {perHa: 0, share: [1, 0, 0, 0], grass: 0.2, bush: 0.1},
    rules: {clump: 0.7, fill: {model: 'rock', perHa: 60, spread: 0.6}},
  },
};
const ZONE_RULES = ['perHa', 'share', 'grass', 'bush', 'sMin', 'sMax'];

/** One step for the settings of a zone. @param {(zone: object) => void} change */
function changeGrove(zone, change) {
  const changed = changeRefs([{list: 'vegZones', record: zone}], {
    ...{action: 'grove', label: 'Изменить рощу', done: 'Изменено'},
    apply: () => change(zone),
  });
  if (changed.length) groveChanged();
  else renderToolBody();
}
const setGroveRules = (zone, rules) =>
  changeGrove(zone, () => {
    const next = {...zone.placement, ...rules};
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    if (Object.keys(next).length) zone.placement = next;
    else delete zone.placement;
  });

function usePreset(zone, choice) {
  const preset = GROVE_PRESETS[choice] || active.grovePresets.find(({id}) => id === choice);
  if (!preset) return;
  changeGrove(zone, () => {
    for (const key of ZONE_RULES) {
      const value = preset.zone[key];
      if (value !== undefined) zone[key] = structuredClone(value);
      else if (['sMin', 'sMax'].includes(key)) delete zone[key];
    }
    const {exclude, seed} = zone.placement || {};
    zone.placement = structuredClone({
      ...readGroveRules(preset.rules),
      ...(exclude && {exclude}),
      ...(seed && {seed}),
    });
  });
}
function savePreset(zone) {
  if (!mayEdit()) return;
  if (active.grovePresets.length >= ID_LISTS.grovePresets.most) {
    showBlock(null, {reason: ID_LISTS.grovePresets.over});
    return;
  }
  const {exclude: _, seed: __, ...rules} = readGroveRules(zone.placement) || {};
  const own = Object.fromEntries(
    ZONE_RULES.filter((key) => zone[key] !== undefined).map((key) => [key, zone[key]]),
  );
  const names = active.grovePresets.map(({name}) => name);
  pushUndo();
  const name = freeStructureWord(zone.name, names);
  active.grovePresets.push(structuredClone({id: newStructureId(), name, zone: own, rules}));
  groveChanged();
  toast('Настройки рощи сохранены: они появились в списке готовых');
}

/* ---------- fields ---------- */

function presetRows(zone) {
  const select = document.createElement('select');
  select.add(areaOption('', 'Выберите'));
  for (const [id, {name}] of Object.entries(GROVE_PRESETS)) select.add(areaOption(id, name));
  for (const {id, name} of active.grovePresets) select.add(areaOption(id, name, true));
  select.onchange = () => select.value && usePreset(zone, select.value);
  return [
    labelledField('grovePreset', 'Готовые настройки', select),
    buttonRow(
      cardButton('grovePresetSave', 'Сохранить свои', () => savePreset(zone)),
      cardButton('groveLibrary', 'Библиотека', () => openLibrary('grove')),
    ),
  ];
}
function compositionRows(zone) {
  const put = (key) => (value) => changeGrove(zone, () => (zone[key] = value));
  const share = (k) => (percent) =>
    changeGrove(zone, () => {
      const next = zone.share.map((v, i) => (i === k ? clamp(percent / 100, 0, 1) : v));
      zone.share = next.some((v) => v > 0) ? next : zone.share;
    });
  const part = (key, name) =>
    sumRow(`grove-${key}`, name, (zone[key] || 0) * 100, (v) => put(key)(clamp(v / 100, 0, 1)));
  const size = (key, name, usual) =>
    sumRow(`grove-${key}`, name, zone[key] ?? usual, (v) => put(key)(clamp(v, 0.1, 5)));
  return [
    gridOf([
      sumRow('grove-perHa', 'Деревьев на га', zone.perHa, (v) => put('perHa')(clamp(v, 0, 1200))),
      ...TREE_NAMES.map((name, k) =>
        sumRow(`grove-share${k}`, `${tr(name)}, %`, zone.share[k] * 100, share(k)),
      ),
      part('grass', 'Трава, %'),
      part('bush', 'Кусты, %'),
      size('sMin', 'Наименьший размер, ×', 0.75),
      size('sMax', 'Наибольший размер, ×', 1.15),
    ]),
  ];
}
function ruleRows(zone) {
  const rules = groveOf(zone)?.rules || {};
  const fields = Object.entries(GROVE_NUMBERS)
    .filter(([, {name}]) => name)
    .map(([key, {name, least, most, usual, factor = 1}]) => {
      const value = rules[key] ?? usual;
      const row = sumRow(
        `grove-${key}`,
        name,
        value === null ? null : value * factor,
        (v) => setGroveRules(zone, {[key]: clamp(v / factor, least, most)}),
        'без ограничения',
      );
      const input = row.querySelector('input');
      const change = input.onchange;
      input.onchange = () =>
        input.value.trim() ? change() : setGroveRules(zone, {[key]: undefined});
      return row;
    });
  return [hintLine('Пустое поле снимает ограничение.'), gridOf(fields)];
}
function excludeRows(zone) {
  const rings = groveOf(zone)?.rules.exclude || [];
  const lists = objectLists();
  const outlines = ['plots', 'zones', 'lakes'].flatMap((list) =>
    lists[list].map((record) => ({name: recordName(list, record), pts: record.pts})),
  );
  const select = document.createElement('select');
  select.add(areaOption('', 'Выберите участок или область'));
  outlines.forEach(({name}, k) => select.add(areaOption(String(k), name, true)));
  select.onchange = () => {
    const ring = outlines[+select.value]?.pts.map(([x, y]) => [x, y]);
    if (select.value && ring) setGroveRules(zone, {exclude: [...rings, ring]});
  };
  return [
    labelledField('groveExclude', 'Не сажать внутри', select),
    rings.length > 0 &&
      buttonRow(
        makeElement('small', '', `${tr('Исключено контуров')}: ${rings.length}`),
        cardButton('groveExcludeDrop', 'Убрать последний', () =>
          setGroveRules(zone, {exclude: rings.length > 1 ? rings.slice(0, -1) : undefined}),
        ),
      ),
  ].filter(Boolean);
}
function fillRows(zone) {
  const fill = groveOf(zone)?.rules.fill;
  const select = document.createElement('select');
  select.add(areaOption('', 'Только растения'));
  for (const [id, {name}] of Object.entries(MODELS)) select.add(areaOption(`model:${id}`, name));
  for (const {id, name} of active.components) select.add(areaOption(`series:${id}`, name, true));
  select.value = fill ? (fill.model ? `model:${fill.model}` : `series:${fill.component}`) : '';
  select.onchange = () => {
    const [kind, id] = select.value.split(':');
    const what = kind === 'model' ? {model: id} : {component: id};
    const numbers = {perHa: fill?.perHa ?? 20, spread: fill?.spread ?? 0.3};
    setGroveRules(zone, {fill: select.value ? {...what, ...numbers} : undefined});
  };
  const rows = [labelledField('groveFill', 'Ещё в зоне', select)];
  if (!fill) return rows;
  const put = (change) => setGroveRules(zone, {fill: {...fill, ...change}});
  rows.push(
    gridOf([
      sumRow('groveFillHa', 'Штук на га', fill.perHa, (v) => put({perHa: clamp(v, 0, 400)})),
      sumRow('groveFillSpread', 'Разброс размера, %', fill.spread * 100, (v) =>
        put({spread: clamp(v / 100, 0, 0.9)}),
      ),
    ]),
    hintLine(`Одна зона показывает не больше ${MOST_FILLED} таких объектов.`),
  );
  return rows;
}

/* ---------- again, and inside ---------- */

async function regrowGrove(zone, dropsEdits) {
  const count = groveEditCount(zone);
  const text = count
    ? dropsEdits
      ? `Ручные правки будут сброшены: ${count}`
      : `Ручные правки останутся: ${count}`
    : 'Ручных правок в этой роще нет';
  const isSure = await askBox(
    'Сгенерировать рощу заново?',
    text,
    'Сгенерировать',
    'Одна отмена вернёт всё как было',
  );
  if (!isSure || !vegZones.includes(zone)) return;
  changeGrove(zone, () => {
    zone.placement = {...zone.placement, seed: (groveOf(zone)?.seed || 0) + 1};
    if (dropsEdits) delete zone.edits;
  });
}
function regrowRows(zone) {
  const drop = checkRow('groveDrop', 'Сбросить и ручные правки', false, () => {});
  return [
    drop,
    buttonRow(
      cardButton('groveAgain', 'Сгенерировать заново…', () =>
        regrowGrove(zone, drop.firstElementChild.checked),
      ),
    ),
  ];
}
function memberRows() {
  const {member} = groveWork;
  if (!member) return [hintLine('Щёлкните дерево или камень, чтобы выбрать.')];
  const name =
    member.kind === 'fill' ? 'Объект зоны' : PLANT_NAMES[Math.floor(member.kind / PLANT_VARIANTS)];
  return [
    makeElement(
      'p',
      'hint mono',
      `${tr(name)}${member.added ? ` · ${tr('поставлено вручную')}` : ''}`,
    ),
    gridOf([
      sumRow('memberTurn', 'Поворот, °', roundTurn(member.turn), (turn) => changeMember({turn})),
      sumRow('memberSize', 'Размер, ×', member.size, (size) => changeMember({size})),
    ]),
    buttonRow(cardButton('memberDrop', 'Убрать', removeMember)),
  ];
}
const PLANT_NAMES = ['Хвойное дерево', 'Лиственное дерево', 'Пальма', 'Акация', 'Куст'];
function insideRows(zone) {
  if (groveInWork() !== zone)
    return [
      hintLine(
        'Двойной щелчок по роще на карте тоже открывает правку внутри. Щелчок с Alt сразу выбирает дерево.',
      ),
      buttonRow(cardButton('groveEnter', 'Править внутри', () => enterGrove(zone))),
    ];
  const {mode, glade} = groveWork;
  const kinds = PLANT_NAMES.map((name, k) => [String(k * PLANT_VARIANTS), name]);
  if (groveOf(zone)?.rules.fill) kinds.push(['fill', 'Объект зоны']);
  return [
    buttonRow(
      cardButton('memberAdd', 'Посадить', () => setGroveMode('add'), {isOn: mode === 'add'}),
      cardButton('gladeDraw', 'Поляна', () => setGroveMode('glade'), {isOn: mode === 'glade'}),
      cardButton('groveLeave', 'Готово', leaveGrove),
    ),
    ...(mode === 'add'
      ? [
          hintLine('Каждый щелчок сажает одно растение.'),
          choiceRow('memberKind', 'Что посадить', kinds, String(groveWork.kind), (kind) => {
            groveWork.kind = kind === 'fill' ? kind : +kind;
          }),
        ]
      : []),
    ...(mode === 'glade'
      ? [
          hintLine('Обведите поляну щелчками или протяжкой, затем Enter или «Расчистить».'),
          buttonRow(
            cardButton('gladeDone', 'Расчистить', finishGlade, {
              blocked: glade.length ? '' : 'Сначала обведите поляну на карте',
            }),
          ),
        ]
      : []),
    ...(mode ? [] : memberRows()),
    ...editsRows(zone),
  ];
}
function editsRows(zone) {
  const {removed, added, glades} = groveOf(zone)?.edits || noEdits;
  if (!removed.length && !added.length && !glades.length) return [];
  return [
    makeElement(
      'p',
      'hint mono',
      `${tr('Убрано')}: ${removed.length} · ${tr('поставлено')}: ${added.length} · ${tr('полян')}: ${glades.length}`,
    ),
    glades.length > 0 &&
      buttonRow(
        cardButton('gladeDrop', 'Вернуть деревья на последней поляне', () =>
          changeGroveEdits(zone, (edits) => ({...edits, glades: edits.glades.slice(0, -1)})),
        ),
      ),
  ].filter(Boolean);
}

/** @param {Ref[]} refs @returns {HTMLElement[]} */
function groveSections(refs) {
  const [{list, record: zone}] = refs;
  if (refs.length !== 1 || list !== 'vegZones') return [];
  return [
    objectSection('groveInside', 'Править внутри', () => insideRows(zone)),
    objectSection('groveMix', 'Состав и густота', () => [
      ...presetRows(zone),
      ...compositionRows(zone),
    ]),
    objectSection('groveRules', 'Правила расстановки', () => [
      ...ruleRows(zone),
      ...excludeRows(zone),
      ...fillRows(zone),
    ]),
    objectSection('groveAgain', 'Сгенерировать заново', () => regrowRows(zone)),
  ];
}
/** «Зоны расстановки» on the ribbon: the rules of the selected zone, or the tool that draws one. */
function openPlacement() {
  const [ref] = selectedRefs();
  if (ref?.list !== 'vegZones') {
    armTool('veg');
    toast('Обведите зону на карте. Потом выделите её: правила расстановки — в «Свойствах»');
    return;
  }
  moreOpen.groveMix = moreOpen.groveRules = true;
  propsTab = 'selection';
  openProps();
  renderToolBody();
}
