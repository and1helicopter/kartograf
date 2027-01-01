/* ================= «Свойства» of areas: hierarchy, parameters, outline, heights and numbers ================= */
// The sections stand in the card of the selection and are built anew after every change; what was open and where the focus
// was is kept. Names of areas and hierarchies are typed by a person and are never translated.

const AREA_SECTIONS = {
  hierarchy: 'Иерархия',
  rules: 'Параметры',
  contours: 'Контур и граница',
  heights: 'Диапазон высот',
  numbers: 'Сведения',
};
const openAreaSections = new Set(['hierarchy', 'contours']);
let linkHierarchy = 'geo'; // where «Добавить связь» adds

/* ---------- parts ---------- */

/** An option; `isUserText`: the name was typed by a person. */
function areaOption(value, text, isUserText = false) {
  const option = new Option(text, value);
  if (isUserText) option.dataset.noi18n = '';
  return option;
}
function labelledField(id, label, control, isUserText = false) {
  const field = makeElement('div', 'field');
  const title = makeElement('label', '', label);
  title.htmlFor = control.id = id;
  if (isUserText) title.dataset.noi18n = '';
  field.append(title, control);
  return field;
}
function choiceRow(id, label, choices, value, change) {
  const select = document.createElement('select');
  for (const [key, text] of choices) select.add(areaOption(key, text));
  select.value = value;
  select.onchange = () => change(select.value);
  return labelledField(id, label, select);
}
function numberRow(id, label, value, change) {
  const input = document.createElement('input');
  Object.assign(input, {type: 'number', step: 'any', value});
  input.onchange = () => {
    const number = parseFloat(input.value);
    if (Number.isFinite(number)) change(number);
    else renderToolBody();
  };
  input.onkeydown = (e) => e.key === 'Enter' && input.blur();
  return labelledField(id, label, input);
}
/** @param {string} [blocked] why it cannot be done: the button then tells the reason */
function cardButton(id, text, run, {blocked = '', isOn = null, title = ''} = {}) {
  const button = makeElement('button', 'btn small', text);
  button.type = 'button';
  button.id = id;
  if (title || blocked) button.title = blocked || title;
  if (isOn !== null) {
    button.setAttribute('aria-pressed', String(isOn));
    button.classList.toggle('on', isOn);
  }
  if (blocked) button.setAttribute('aria-disabled', 'true');
  button.onclick = () => (blocked ? showBlock(null, {reason: blocked}) : run());
  return button;
}
const buttonRow = (...buttons) => {
  const row = makeElement('div', 'areabuttons');
  row.append(...buttons.filter(Boolean));
  return row;
};
const hintLine = (text) => makeElement('p', 'hint', text);

function areaSection(key, build) {
  const section = makeElement('details', 'more areasection');
  section.dataset.section = key;
  const title = makeElement('summary', '', AREA_SECTIONS[key]);
  title.id = `areaSection-${key}`;
  section.append(title);
  const fill = () => {
    const body = makeElement('div', 'morebody');
    body.append(...build().filter(Boolean));
    section.append(body);
  };
  section.open = openAreaSections.has(key);
  if (section.open) fill();
  section.addEventListener('toggle', () => {
    openAreaSections[section.open ? 'add' : 'delete'](key);
    if (section.open && !section.querySelector('.morebody')) fill(); // numbers are counted only when they are wanted
  });
  return section;
}

/** Opens «Свойства» at a section. @param {string} key of AREA_SECTIONS */
function openAreaSection(key) {
  openAreaSections.add(key);
  propsTab = 'selection';
  openProps();
  renderToolBody();
  const title = $(`areaSection-${key}`);
  title?.scrollIntoView({block: 'start'});
  title?.focus({preventScroll: true});
}

/* ---------- hierarchy ---------- */

/** A list of the areas of the open map to choose one of. */
function areaSelect(except, first) {
  const select = document.createElement('select');
  select.add(areaOption('', first));
  zones.forEach((zone, k) => {
    if (!except.includes(zone)) select.add(areaOption(String(k), areaName(zone), true));
  });
  return select;
}
function parentField(records, hierarchy) {
  const parents = new Set(records.map((record) => parentOfArea(record, hierarchy.id)));
  const select = areaSelect(records, 'Нет родителя');
  if (parents.size > 1) {
    select.prepend(areaOption('mixed', 'Разные'));
    select.options[0].disabled = true;
  }
  const [parent] = parents;
  const at = parents.size > 1 ? 'mixed' : parent ? String(zones.indexOf(parent)) : '';
  select.value = at;
  select.onchange = () =>
    setAreaParent(records, hierarchy.id, select.value ? zones[+select.value] : null);
  const label = hierarchyName(hierarchy);
  return labelledField(`parent-${hierarchy.id}`, label, select, hierarchy.isOwn);
}

function hierarchyPart(records) {
  const all = hierarchiesOf();
  const [record] = records;
  const isSingle = records.length === 1;
  const outgrown = isSingle ? outgrownParents(record) : [];
  return [
    hintLine(
      'Главный родитель в каждой иерархии один. Контуры, земля и объекты от связи не меняются.',
    ),
    ...all.map((hierarchy) => parentField(records, hierarchy)),
    ...outgrown.map(({parent}) => {
      const text = `Выходит за границы родителя: «${areaName(parent)}»`;
      return makeElement('p', 'hint scale warn', text);
    }),
    ...(isSingle ? linksPart(record, all) : []),
    buttonRow(cardButton('newHierarchy', 'Новая иерархия…', askNewHierarchy)),
  ];
}
function linksPart(record, all) {
  if (!all.some(({id}) => id === linkHierarchy)) linkHierarchy = 'geo';
  const list = makeElement('ul', 'arealinks');
  for (const hierarchy of all)
    for (const other of linkedAreas(record, hierarchy.id)) {
      const row = makeElement('li', '');
      const name = makeElement('span', '', `${areaName(other)} · ${hierarchyName(hierarchy)}`);
      name.dataset.noi18n = '';
      const drop = iconButton('arealinkdrop', 'close', 'Убрать связь');
      drop.tabIndex = 0;
      drop.onclick = () => setAreaLink(record, hierarchy.id, other, false);
      row.append(name, drop);
      list.append(row);
    }
  const where = document.createElement('select');
  for (const one of all) where.add(areaOption(one.id, one.name, one.isOwn));
  where.value = linkHierarchy;
  where.onchange = () => (linkHierarchy = where.value);
  const other = areaSelect([record], 'Выберите область');
  other.onchange = () =>
    other.value && setAreaLink(record, linkHierarchy, zones[+other.value], true);
  const pair = makeElement('div', 'grid2');
  pair.append(
    labelledField('linkHierarchy', 'Дополнительная связь в', where),
    labelledField('linkArea', 'С областью', other),
  );
  return [list.children.length ? list : null, pair];
}

/* ---------- parameters ---------- */

function sourceText({source, giver, hierarchy, from}) {
  const where = hierarchiesOf().find(({id}) => id === hierarchy);
  const above = giver ? `«${areaName(giver)}» (${hierarchyName(where)})` : '';
  if (source === 'inherited') return `${tr('Унаследовано от')} ${above}`;
  if (source === 'frozen')
    return from ? `${tr('Заморожено, взято у')} «${from}»` : tr('Заморожено');
  if (source === 'apart') return tr('Исключение: у родителей не берётся');
  if (source === 'own') return above ? `${tr('Своё, заменяет')} ${above}` : tr('Своё значение');
  return tr('По умолчанию');
}

/** The field that sets an own value. */
function ruleControl(record, key, value) {
  const set = (next) => setAreaRule([record], key, next);
  if (key === 'colour') {
    const input = document.createElement('input');
    Object.assign(input, {type: 'color', value: value.toLowerCase()});
    input.onchange = () => set(input.value);
    return input;
  }
  const select = document.createElement('select');
  const words = key === 'outline' ? OUTLINE_LOOKS : AREA_RULES[key].words;
  for (const [id, text] of Object.entries(words)) select.add(areaOption(id, text));
  select.value = String(value);
  select.onchange = () => set(key === 'outline' ? select.value : select.value === 'true');
  return select;
}
function kindChecks(record, value) {
  const box = makeElement('div', 'areakinds');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', AREA_RULES.kinds.name);
  const allowed = value || KINDS_IN_AREAS;
  for (const list of KINDS_IN_AREAS)
    box.append(
      checkRow(`kind-${list}`, OBJECT_KINDS[list].many, allowed.includes(list), (isOn) => {
        const next = KINDS_IN_AREAS.filter((one) => (one === list ? isOn : allowed.includes(one)));
        setAreaRule([record], 'kinds', next);
      }),
    );
  return box;
}

/** What else can be done with a parameter. @returns {MenuItem[]} */
function ruleItems(record, key, {source}) {
  const rule = record.rules?.[key];
  const hasValue = rule?.value !== undefined;
  const inherited = inheritedRule(record, key);
  const noParent = 'Ни один родитель не задаёт этот параметр';
  return [
    {
      label: 'Заморозить текущее значение',
      blocked: source === 'inherited' ? '' : 'Заморозить можно только унаследованное значение',
      run: () => freezeRule([record], key),
    },
    {
      label: 'Исключение: не брать у родителей',
      isToggle: true,
      isChecked: source === 'apart',
      blocked: source === 'apart' || inherited ? '' : noParent,
      run: () => (source === 'apart' ? inheritAgain : setApart)([record], key),
    },
    '',
    {
      label: 'Передавать всем дочерним областям',
      isToggle: true,
      isChecked: hasValue && !rule.when,
      blocked: hasValue ? '' : 'Сначала задайте своё значение',
      run: () => setRuleCondition([record], key, ''),
    },
    ...ZONE_TYPES.map(({id, name}) => ({
      label: `Передавать только виду: ${tr(name)}`,
      isToggle: true,
      isChecked: hasValue && rule.when === id,
      blocked: hasValue ? '' : 'Сначала задайте своё значение',
      run: () => setRuleCondition([record], key, id),
    })),
  ];
}

function ruleRow(record, key) {
  const rule = resolvedRule(record, key);
  const row = makeElement('div', 'arearule');
  row.dataset.rule = key;
  row.append(
    key === 'kinds'
      ? makeElement('b', 'arearulename', AREA_RULES[key].name)
      : labelledField(`rule-${key}`, AREA_RULES[key].name, ruleControl(record, key, rule.value)),
  );
  const more = iconButton('arearulemenu', 'dots', 'Другие действия с параметром');
  more.tabIndex = 0;
  more.id = `ruleMenu-${key}`;
  more.onclick = () => toggleMenu(more, ruleItems(record, key, rule));
  row.append(more);
  if (key === 'kinds') row.append(kindChecks(record, rule.value), ...conflictRows(record));
  const source = makeElement('p', 'hint arearulesource', sourceText(rule));
  source.dataset.noi18n = '';
  source.dataset.source = rule.source;
  row.append(source);
  const when = record.rules?.[key]?.when;
  if (when) {
    const type = ZONE_TYPES.find(({id}) => id === when);
    row.append(hintLine(`Передаётся только виду: ${tr(type.name)}`));
  }
  if (record.rules?.[key])
    row.append(
      cardButton(`inherit-${key}`, 'Вернуть наследование', () => inheritAgain([record], key)),
    );
  return row;
}
const MAX_CONFLICTS_SHOWN = 8;
function conflictRows(record) {
  const conflicts = forbiddenIn(record);
  if (!conflicts.length) return [];
  const title = makeElement(
    'p',
    'hint scale warn',
    `Не допускаются, но уже стоят здесь: ${conflicts.length}`,
  );
  const list = makeElement('div', 'areaconflicts');
  for (const ref of conflicts.slice(0, MAX_CONFLICTS_SHOWN)) {
    const button = makeElement(
      'button',
      'linkbtn',
      recordName(ref.list, ref.record, objectLists()[ref.list].indexOf(ref.record)),
    );
    button.type = 'button';
    button.dataset.noi18n = '';
    button.onclick = () => selectRefs([ref]);
    list.append(button);
  }
  return [title, list];
}

function rulesPart(record) {
  const above = hierarchiesOf().filter(({id}) => parentOfArea(record, id));
  const first = ruleHierarchies(record)[0];
  const parts = [
    hintLine('Сначала берётся своё значение, затем от ближайшего родителя, затем от вида области.'),
  ];
  if (above.length > 1) {
    const select = document.createElement('select');
    for (const one of hierarchiesOf()) select.add(areaOption(one.id, one.name, one.isOwn));
    select.value = first;
    select.onchange = () =>
      changeRefs([areaRef(record)], {
        ...{action: 'rulesFrom', value: select.value, label: 'Изменить', done: 'Изменено'},
        ...{isForLocked: true, isHarmless: true},
        apply() {
          record.rulesFrom = select.value;
        },
      });
    parts.push(labelledField('rulesFrom', 'При споре главнее иерархия', select));
  }
  return [...parts, ...Object.keys(AREA_RULES).map((key) => ruleRow(record, key))];
}

/* ---------- heights and numbers ---------- */

function heightsPart(record) {
  const {range} = record;
  const {least, most, count} = numbersOfArea(record);
  const ground = [Math.floor(least), Math.ceil(most)];
  if (ground[0] === ground[1]) ground[1]++;
  const [low, high] = range || ground;
  const pair = makeElement('div', 'grid2');
  pair.append(
    numberRow('rangeLow', 'От, м', low, (value) => setAreaRange([record], [value, high])),
    numberRow('rangeHigh', 'До, м', high, (value) => setAreaRange([record], [low, value])),
  );
  return [
    hintLine(
      'На карте заштрихованы места области в этих высотах, в 3D вдоль границы стоят прозрачные стены.',
    ),
    pair,
    buttonRow(
      cardButton(
        'rangeGround',
        range ? 'Взять по рельефу' : 'Включить по рельефу',
        () => setAreaRange([record], ground),
        {
          blocked: count ? '' : 'Область слишком мала или лежит вне карты',
        },
      ),
      range ? cardButton('rangeOff', 'Убрать диапазон', () => setAreaRange([record], null)) : '',
    ),
  ];
}
function numbersPart(record) {
  const list = makeElement('dl', 'facts areanumbers');
  list.append(...areaFactsInNumbers(record).map(factRow));
  return [list];
}

/* ---------- all of them ---------- */

/** @param {Ref[]} refs selected, the main one first @returns {HTMLElement[]} */
function areaSections(refs) {
  const areas = refs.filter(({list}) => list === 'zones').map(({record}) => record);
  if (!areas.length) return [];
  const isSingle = refs.length === 1;
  const isOnlyAreas = areas.length === refs.length;
  return [
    isOnlyAreas && areaSection('hierarchy', () => hierarchyPart(areas)),
    isSingle && areaSection('rules', () => rulesPart(areas[0])),
    areaSection('contours', () => contoursPart(areas, refs)),
    isSingle && areaSection('heights', () => heightsPart(areas[0])),
    isSingle && areaSection('numbers', () => numbersPart(areas[0])),
  ].filter(Boolean);
}

/** The card is built anew after a change: the field that was in hand gets the focus back. */
function putKeepingFocus(box, parts) {
  const {activeElement} = document;
  const id = box.contains(activeElement) ? activeElement.id : '';
  box.replaceChildren(...parts);
  if (id) $(id)?.focus({preventScroll: true});
}

// Names of areas stand inside some texts of the card, so those are put together anew for another language.
i18nHooks.push(() => {
  if (active && selectedRefs().some(({list}) => list === 'zones')) renderToolBody();
});
