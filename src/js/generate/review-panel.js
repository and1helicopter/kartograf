/* ================= «Генерация», parts «Предложенные изменения», «Защита» and «Правила принятия» ================= */
const MAX_REVIEW_ROWS = 60; // of one category
const CHANGE_NAMES = {new: 'Новое', changed: 'Изменится', removed: 'Исчезнет', ground: 'Вся сетка'};
const openCategories = new Set();

/** Names of the types that a rule may ask for. */
const RULE_TYPES = {
  rivers: {
    ...{river: 'Река', stream: 'Ручей'},
    ...{mountain: 'Горная река', navigable: 'Судоходная река'},
  },
  places: Object.fromEntries(POI_TYPES.map(({id, name}) => [id, name])),
  zones: Object.fromEntries(ZONE_TYPES.map(({id, name}) => [id, name])),
  plots: Object.fromEntries(PLOT_TYPES.map(({id, name}) => [id, name])),
};
const typeName = ({category, type}) => RULE_TYPES[category]?.[type] || '';

function reviewPart() {
  const {items, guarded} = openReview();
  if (!items.length && !guarded.length)
    return [partHint('Предложений нет. Посчитайте вариант или отправьте элемент из эскиза.')];
  const parts = [viewChoice(), reviewLegend()];
  if (isReviewStale()) parts.push(staleNote());
  parts.push(
    countsLine(items),
    buildPart(
      'div',
      {className: 'props-actions'},
      partButton('Принять всё', () => decideWholeReview('yes')),
      partButton('Отклонить всё', () => decideWholeReview('no')),
      partButton('Сбросить решения', () => decideWholeReview('none')),
    ),
  );
  for (const category of GEN_CATEGORIES) {
    const own = items.filter((item) => item.category === category.id);
    const kept = guarded.filter((one) => one.category === category.id);
    if (own.length || kept.length || sourceOf(category.id)?.done.has(category.id))
      parts.push(categoryPart(category, own, kept));
  }
  return [...parts, ...applyPart()];
}

const staleNote = () =>
  buildPart(
    'div',
    {className: 'genbusy warn', role: 'status'},
    buildPart('span', {
      textContent: 'Карта изменилась после расчёта, поэтому применить вариант нельзя.',
    }),
    partButton('Сопоставить заново', reviewAgain),
  );

function viewChoice() {
  const box = buildPart('div', {className: 'seg small', role: 'group', aria: {label: 'Земля'}});
  for (const [id, name] of Object.entries(REVIEW_VIEWS)) {
    const isOn = id === reviewView;
    const button = buildPart('button', {textContent: name, aria: {pressed: String(isOn)}});
    button.onclick = () => {
      reviewView = id;
      decisionsChanged();
    };
    box.append(button);
  }
  return box;
}
function reviewLegend() {
  const names = {new: 'новое', changed: 'изменится', removed: 'исчезнет', guarded: 'защищено'};
  const rows = Object.entries(names).map(([id, name]) => {
    const line = buildPart('i', {className: id});
    line.style.borderColor = REVIEW_COLOURS[id];
    return buildPart('span', {}, line, buildPart('span', {textContent: name}));
  });
  if (reviewView === 'difference')
    rows.push(
      buildPart('span', {textContent: 'оранжевое — выше, синее — ниже, лиловое — другой биом'}),
    );
  return buildPart('div', {className: 'genlegend'}, ...rows);
}

const countText = (items) => {
  const {yes, no, none, guarded} = countDecisions(items);
  return `Принято ${yes}, отклонено ${no}, не решено ${none}, защищено ${guarded}`;
};
const countsLine = (items) =>
  buildPart('p', {className: 'gencounts', textContent: countText(items), role: 'status'});

/* ---------- a category ---------- */

function categoryPart(category, items, guarded) {
  const {id, name} = category;
  const decision = genSession().categories[id];
  const isOpen = openCategories.has(id);
  const toggle = buildPart(
    'button',
    {className: 'gencategory', aria: {expanded: String(isOpen)}},
    buildPart('b', {textContent: name}),
    buildPart('small', {textContent: countText(items)}),
  );
  toggle.onclick = () => {
    if (!openCategories.delete(id)) openCategories.add(id);
    renderGeneration();
  };
  const head = buildPart(
    'div',
    {className: 'genrow'},
    toggle,
    ...decisionButtons(decision, name, (state) => decideCategory(id, state)),
  );
  const part = buildPart('section', {className: 'genset', aria: {label: name}}, head);
  if (!isOpen) return part;
  part.append(...variantField(category));
  part.append(
    buildPart('ul', {className: 'genitems'}, ...items.slice(0, MAX_REVIEW_ROWS).map(itemRow)),
  );
  if (items.length > MAX_REVIEW_ROWS)
    part.append(
      partHint(`И ещё ${items.length - MAX_REVIEW_ROWS}: решение по категории действует и на них.`),
    );
  if (guarded.length) part.append(guardedList(guarded));
  return part;
}

function decisionButtons(state, name, decide) {
  const choices = [
    ['yes', '✓', 'Принять'],
    ['no', '✕', 'Отклонить'],
  ];
  return choices.map(([id, sign, text]) => {
    const button = buildPart('button', {
      ...{className: `gendecide ${id}`, textContent: sign, title: text},
      aria: {pressed: String(state === id), label: `${tr(text)}: ${tr(name)}`},
    });
    button.onclick = () => decide(id);
    return button;
  });
}

/** A category may come from another variant than the rest. */
function variantField({id}) {
  const fitting = genSession().variants.filter((variant) => variant.done.has(id));
  if (fitting.length < 2) return [];
  const options = fitting.map((variant) => [variant.id, variantNote(variant.id)?.name || '']);
  const select = partSelect(
    'Взять из варианта',
    sourceOf(id)?.id,
    options,
    (variant) => takeFromVariant(id, variant),
    {hasUserText: true},
  );
  return [genField('Взять из варианта', select)];
}

function itemTitle(item) {
  const {category, record, old, change} = item;
  if (change === 'ground') return buildPart('b', {textContent: genCategory(category).name});
  const name = (record || old).name;
  return name
    ? namePart(name, 'b')
    : buildPart('b', {textContent: typeName(item) || genCategory(category).name});
}
function itemNote(item, {by, rule}) {
  const texts = [tr(CHANGE_NAMES[item.change])];
  if (item.proposal) texts.push(tr('разметил прежний генератор'));
  if (item.transfer) texts.push(tr('из эскиза'));
  if (item.guard) texts.push(tr(item.guard));
  if (by === 'rule') texts.push(`${tr('правило')}: ${ruleText(rule)}`);
  if (by === 'category') texts.push(tr('решение категории'));
  return texts.join(' · ');
}
function itemRow(item) {
  const decision = decisionOf(item);
  const title = itemTitle(item);
  const go = buildPart(
    'button',
    {className: 'gencategory', title: item.change === 'ground' ? '' : 'Показать на 2D-карте'},
    title,
    buildPart('small', {textContent: itemNote(item, decision), data: {noi18n: ''}}),
  );
  go.onclick = () => goToItem(item);
  const row = buildPart('li', {className: `genrow ${decision.state}`}, go);
  if (!item.guard)
    row.append(
      ...decisionButtons(decision.state, title.textContent, (state) => decideItem(item, state)),
    );
  const point = (key) => {
    if (pointedItem === key) return;
    pointedItem = key;
    needsDraw = true;
  };
  row.onpointerenter = () => point(item.key);
  row.onpointerleave = () => point('');
  row.onfocusin = () => point(item.key);
  return row;
}
/** What stays because it is protected, with the reason of each. */
function guardedList(guarded) {
  const rows = guarded.slice(0, MAX_REVIEW_ROWS).map(({category, list, record, reason}) => {
    const row = buildPart(
      'button',
      {className: 'gencategory', title: 'Показать на 2D-карте'},
      namePart(recordName(list, record), 'b'),
      buildPart('small', {textContent: reason}),
    );
    row.onclick = () => goToItem({category, record});
    return buildPart('li', {className: 'genrow guarded'}, row);
  });
  return buildPart(
    'details',
    {className: 'more'},
    buildPart('summary', {textContent: `Останется как есть: ${guarded.length}`}),
    buildPart('ul', {className: 'genitems'}, ...rows),
  );
}

/* ---------- «Применить» ---------- */

function applyPart() {
  const items = acceptedItems();
  const block = applyBlock();
  const apply = buildPart('button', {
    className: 'btn primary',
    textContent: `Применить принятое: ${items.length}`,
    title: block?.reason || 'Один шаг истории: его можно отменить целиком',
  });
  if (block) apply.setAttribute('aria-disabled', 'true');
  apply.onclick = applyReview;
  return [...applyNotes(items).map(partHint), apply, ...(block ? [partHint(block.reason)] : [])];
}

/* ---------- protection ---------- */

function guardsPart() {
  const {allow} = genSession();
  const parts = [
    partHint(
      baselineOf()
        ? 'Сделанное вручную защищено. Менять можно только то, что оставил генератор и никто не правил.'
        : 'Эта карта целиком считается сделанной вручную, поэтому всё защищено.',
    ),
    buildPart('b', {textContent: 'Разрешить менять ручное в этом предложении'}),
  ];
  for (const {id, name} of GEN_CATEGORIES.filter(({id: one}) => one !== 'plots'))
    parts.push(partCheck(name, !!allow[id], (isOn) => setAllowed(id, isOn)));
  parts.push(
    partHint('После «Применить» разрешение снимается. Замки слоёв и объектов действуют всегда.'),
    buildPart('b', {textContent: 'Области, которые нельзя трогать'}),
  );
  const areas = zones.filter(({uid}) => uid);
  if (!areas.length) parts.push(partHint('На карте нет областей.'));
  const {shields} = generationOf();
  for (const zone of areas) {
    const check = partCheck('', shields.includes(zone.uid), (isOn) => setShield(zone.uid, isOn));
    check.lastChild.replaceWith(namePart(recordName('zones', zone)));
    parts.push(check);
  }
  return parts;
}
function setShield(uid, isOn) {
  const others = generationOf().shields.filter((id) => id !== uid);
  setGeneration({shields: isOn ? [...others, uid].slice(-MAX_SHIELDS) : others});
  genSession().review = null;
  reviewChanged();
}

/* ---------- rules ---------- */

const ruleText = (rule) =>
  [tr(genCategory(rule.category).name), rule.type && tr(typeName(rule))].filter(Boolean).join(', ');
function changeRules(rules) {
  setGeneration({rules});
  decisionsChanged();
}

let newRule = {category: 'rivers', type: ''};
function acceptRulesPart() {
  const {rules} = generationOf();
  const rows = rules.map((rule) => {
    const check = partCheck('', rule.isOn, (isOn) =>
      changeRules(rules.map((one) => (one === rule ? {...one, isOn} : one))),
    );
    check.lastChild.replaceWith(namePart(ruleText(rule)));
    const remove = buildPart('button', {
      ...{className: 'panebtn', textContent: '×', title: 'Удалить правило'},
      aria: {label: 'Удалить правило'},
    });
    remove.onclick = () => changeRules(rules.filter((one) => one !== rule));
    return buildPart('li', {className: 'genrow'}, check, remove);
  });
  const kinds = partSelect(
    'Категория правила',
    newRule.category,
    GEN_CATEGORIES.map(({id, name}) => [id, name]),
    (category) => {
      newRule = {category, type: ''};
      renderGeneration();
    },
  );
  const types = partSelect(
    'Вид',
    newRule.type,
    [['', 'Любой вид'], ...Object.entries(RULE_TYPES[newRule.category] || {})],
    (type) => (newRule = {...newRule, type}),
  );
  return [
    partHint(
      'Включённое правило само принимает подходящие предложения, но не применяет их. Защищённое правила не трогают.',
    ),
    ...(rows.length ? [buildPart('ul', {className: 'genitems'}, ...rows)] : []),
    buildPart('div', {className: 'grid2'}, genField('Категория', kinds), genField('Вид', types)),
    partButton('Добавить правило', addRule, {
      block: rules.length < MAX_RULES ? '' : 'Правил уже слишком много',
    }),
  ];
}
/** A new rule is off: it starts to work when the person turns it on. */
function addRule() {
  const {rules} = generationOf();
  const isKnown = rules.some(
    ({category, type}) => category === newRule.category && type === newRule.type,
  );
  if (isKnown) toast('Такое правило уже есть');
  else changeRules([...rules, {id: newStructureId(), ...newRule, isOn: false}]);
}
