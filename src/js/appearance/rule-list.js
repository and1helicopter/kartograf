/* ================= Appearance: the list of local rules and the conditions of each ================= */

let chosenRule = '';

function lookRulesPart() {
  const rules = lookRules();
  const add = partButton('Новое правило', addRuleHere, {
    className: 'btn small primary',
    block: editBlock()?.reason,
  });
  const head = partHint(
    'Правило меняет оформление части карты. Верхнее сильнее. Своё значение объекта сильнее любого правила.',
  );
  if (!rules.length) return [head, add, partHint('Правил пока нет: везде действует стиль мира.')];
  const list = buildPart('div', {className: 'looklist', role: 'list'}, ...rules.map(lookRuleRow));
  const rule = ruleById(chosenRule);
  return [head, add, list, ...(rule ? [ruleCard(rule)] : [])];
}
/** A new rule starts from the scope that is open in «Свойства». */
function addRuleHere() {
  const isLocal = !['world', 'selection'].includes(lookScope.kind) && isScopeChosen(lookScope);
  const rule = addLookRule(isLocal ? {...lookScope} : {kind: 'map'});
  if (rule) chosenRule = rule.id;
}

function lookRuleRow(rule, k, rules) {
  const {id, name, isOn} = rule;
  const check = buildPart('input', {type: 'checkbox', checked: isOn, title: 'Действует'});
  check.setAttribute('aria-label', `${tr('Действует')}: ${name}`);
  check.onchange = () => changeLookRule(id, {isOn: check.checked}, 'Включить правило');
  const trouble = ruleTrouble(rule);
  const open = buildPart(
    'button',
    {className: 'looklistname', aria: {pressed: id === chosenRule}},
    namePart(name, 'b'),
    trouble ? buildPart('small', {textContent: trouble}) : namePart(scopeName(rule.scope), 'small'),
  );
  open.onclick = () => {
    chosenRule = id === chosenRule ? '' : id;
    renderAppearance();
  };
  const step = (by, icon, title) => {
    const button = buildPart('button', {className: 'btn small icon', title, aria: {label: title}});
    button.textContent = icon;
    button.disabled = by < 0 ? !k : k === rules.length - 1;
    button.onclick = () => moveLookRule(id, by);
    return button;
  };
  return buildPart(
    'div',
    {className: 'looklistrow', role: 'listitem'},
    ...[check, open, step(-1, '↑', 'Выше: сильнее'), step(1, '↓', 'Ниже: слабее')],
  );
}

function ruleCard(rule) {
  const {id, name, scope, soft, preset} = rule;
  const input = buildPart('input', {value: name, maxLength: 80});
  input.onchange = () =>
    changeLookRule(id, {name: input.value.trim() || scopeName(scope)}, 'Переименовать правило');
  const edge = partSlider({min: 0, max: 1, step: 0.05, value: soft});
  edge.onchange = () => changeLookRule(id, {soft: +edge.value});
  const openValues = () => {
    lookScope = {...scope};
    openAppearance('values');
  };
  const isPlain = ruleOfScope(scope)?.id === id;
  const body = [
    genField('Название', input),
    ...ruleScopeFields(rule),
    genField('Мягкость края', edge, 'Для местности. У объектов правило действует целиком.'),
    ...conditionFields(rule),
    buildPart('h3', {textContent: 'Значения'}),
    ...ruleValueRows(rule),
    ...(preset ? [presetRow(rule)] : []),
    buildPart(
      'div',
      {className: 'props-actions'},
      ...(isPlain ? [partButton('Открыть в «Свойствах»', openValues)] : []),
      ...ruleKeepers(rule),
      partButton('Удалить правило', () => dropLookRule(id), {className: 'btn small danger'}),
    ),
  ];
  return buildPart('section', {className: 'stack lookcard', aria: {label: 'Правило'}}, ...body);
}

/* ---------- scope and conditions ---------- */

function ruleScopeFields({id, scope}) {
  const kinds = Object.entries(LOOK_SCOPES).filter(([k]) => !['world', 'selection'].includes(k));
  const kind = partSelect('Где действует', scope.kind, kinds, (next) => {
    const [first] = scopeTargets(next);
    if (!first && next !== 'map') {
      toast('На карте нет ничего такого');
      renderAppearance();
      return;
    }
    const target = next === 'biome' ? {biome: 1} : next === 'map' ? {} : {id: first[0]};
    changeLookRule(id, {scope: {kind: next, ...target}});
  });
  const fields = [genField('Где действует', kind)];
  const targets = scopeTargets(scope.kind);
  if (!targets.length) return fields;
  const value = scope.kind === 'biome' ? String(scope.biome) : scope.id;
  const target = partSelect(
    LOOK_SCOPES[scope.kind],
    value,
    targets,
    (next) =>
      changeLookRule(id, {
        scope: scope.kind === 'biome' ? {kind: 'biome', biome: +next} : {...scope, id: next},
      }),
    {hasUserText: true},
  );
  return [...fields, genField(LOOK_SCOPES[scope.kind], target)];
}

function conditionFields(rule) {
  const {id, when} = rule;
  const put = (key, value) => {
    const next = {...when, [key]: value};
    if (value === undefined) delete next[key];
    changeLookRule(id, {when: next}, 'Условие правила');
  };
  const ranges = Object.entries(RULE_RANGES).map(([key, range]) => rangeRow(key, range, when, put));
  return [
    lookPart('when', 'Условия', () => [
      partHint('Пустое поле условия не ограничивает.'),
      ...ranges,
      biomeCondition(when, put),
      propCondition(when, put),
    ]),
  ];
}
function rangeRow(key, {name, least, most}, when, put) {
  const range = when[key];
  const ends = [least, most].map((end, k) => {
    const input = buildPart('input', {
      type: 'number',
      value: range && range[k] !== end ? range[k] : '',
      placeholder: k ? 'до' : 'от',
    });
    input.setAttribute('aria-label', `${tr(name)}: ${tr(k ? 'до' : 'от')}`);
    input.onchange = () => {
      const [from, to] = ends.map(({value}, j) => (value === '' ? [least, most][j] : +value));
      if (from > to) {
        toast('Число «от» больше числа «до»');
        return;
      }
      put(key, from === least && to === most ? undefined : [from, to]);
    };
    return input;
  });
  return buildPart(
    'div',
    {className: 'lookrange', role: 'group'},
    buildPart('span', {textContent: name}),
    ...ends,
  );
}
function biomeCondition(when, put) {
  const chosen = new Set(when.biomes || []);
  const checks = BIOMES.slice(1).map(({name}, k) =>
    partCheck(name, chosen.has(k + 1), (isOn) => {
      if (isOn) chosen.add(k + 1);
      else chosen.delete(k + 1);
      put('biomes', chosen.size ? [...chosen] : undefined);
    }),
  );
  return buildPart(
    'details',
    {className: 'more', open: chosen.size > 0},
    buildPart('summary', {textContent: 'Биомы'}),
    buildPart('div', {className: 'lookchecks'}, ...checks),
  );
}
/** Properties that the objects of the open map have, except places and links. */
const PROP_NAMES = {
  name: 'Название',
  type: 'Тип',
  d: 'Поперечник, м',
  h: 'Высота, м',
  scale: 'Размер',
};
const HIDDEN_PROPS = new Set(['id', 'uid', 'ownSign', 'x', 'y', 'folder', 'seed', 'slot', 'array']);
function knownProps() {
  const keys = new Set(Object.keys(PROP_NAMES));
  for (const list of OBJECT_LISTS)
    for (const record of objectLists()[list].slice(0, 200))
      for (const [key, value] of Object.entries(record))
        if (typeof value !== 'object' && !HIDDEN_PROPS.has(key)) keys.add(key);
  return [...keys];
}
function propCondition(when, put) {
  const {key = '', test = 'is', value = ''} = when.prop || {};
  const keys = [
    ['', 'Любое свойство'],
    ...knownProps().map((one) => [one, PROP_NAMES[one] || one]),
  ];
  const change = (next) =>
    put('prop', next.key ? {key, test, value, ...next} : next.key === '' ? undefined : when.prop);
  const text = buildPart('input', {value, maxLength: 80, aria: {label: 'С чем сравнить'}});
  text.onchange = () => change({key, value: text.value});
  const row = [
    partSelect('Свойство объекта', key, keys, (one) => change({key: one})),
    partSelect('Сравнение', test, Object.entries(PROP_TESTS), (one) => change({key, test: one})),
    text,
  ];
  if (!key) row.length = 1;
  return genField('Свойство объекта', buildPart('div', {className: 'lookprop'}, ...row));
}

/* ---------- values ---------- */

function ruleValueRows(rule) {
  const {id, values, scope} = rule;
  const fields = fieldsOfScope(scope);
  const rows = fields
    .filter(({path}) => path in values)
    .map((field) => {
      const control = lookControl(field, values[field.path], {
        change: (next) => {
          noteColour(next);
          changeLookRule(id, {values: {...values, [field.path]: next}});
        },
      });
      const without = {...values};
      delete without[field.path];
      return buildPart(
        'div',
        {className: 'lookrow own'},
        buildPart('span', {className: 'lookname', textContent: lookFieldName(field)}),
        control,
        partButton('Убрать', () => changeLookRule(id, {values: without}), {
          className: 'btn small ghost',
        }),
      );
    });
  const free = fields.filter(({path}) => !(path in values));
  const add = partSelect(
    'Добавить значение',
    '',
    [
      ['', 'Добавить значение…'],
      ...free.map((field) => [
        field.path,
        `${tr(styleCategory(field.category).name)}: ${tr(lookFieldName(field))}`,
      ]),
    ],
    (path) => {
      const {usual} = free.find((field) => field.path === path);
      const value = usual ?? getPath(committedStyle(), path);
      changeLookRule(id, {values: {...values, [path]: value}});
    },
  );
  return [...rows, add];
}
/** A look of the library that the rule follows. */
function presetRow(rule) {
  const {id, preset, values} = rule;
  return buildPart(
    'div',
    {className: 'props-actions'},
    buildPart('span', {textContent: 'Вид из библиотеки:'}),
    namePart(preset.name, 'b'),
    partButton('Отвязать', () =>
      changeLookRule(id, {preset: undefined, values: {...preset.values, ...values}}),
    ),
  );
}
