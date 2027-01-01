/* ================= Dialog «Связать с миром»: the rows of the kinds of data, with their differences and answers ================= */
// Only draws. What is chosen goes through `choose` into the plans of the dialog, see link-dialog.js.

/** What can be done with a kind of data that differs and has not been linked yet. */
const LINK_CHOICES = {
  local: 'Оставить местным',
  world: 'Взять из мира',
  region: 'Отправить в мир',
};
/** What can be done with the changes of one side of a linked kind. */
const SIDE_ANSWERS = {
  world: {later: 'Пока не переносить', carry: 'Взять из мира', apart: 'Оставить разными'},
  region: {later: 'Пока не переносить', carry: 'Отправить в мир', apart: 'Оставить разными'},
};
const CONFLICT_ANSWERS = {world: 'Как в мире', region: 'Как в регионе', apart: 'Оставить разными'};
const SIDE_NAMES = {world: 'Изменено в мире', region: 'Изменено в регионе'};
/** How the picture marks them: by keys of DIFFERENCE_COLOURS. */
const SIDE_COLOURS = {world: 'lower', region: 'biomes', conflict: 'higher'};
const MAX_LINK_NAMES = 3; // of objects, told one by one

/* ---------- words ---------- */

const linkKindName = (kind) =>
  ({heights: 'Высоты', biomes: 'Биомы'})[kind] || OBJECT_KINDS[kind].many;
const linkKindIcon = (kind) =>
  ({heights: 'relief', biomes: 'biome'})[kind] || OBJECT_KINDS[kind].icon;
const linkMetres = (value) => localNumber(Math.round(value * 10) / 10);
const userPiece = (text) => ({text, isUser: true});

const lineOf = (pieces) => {
  const line = document.createElement('p');
  line.className = 'linkfact';
  line.append(labelElement(pieces));
  return line;
};
const plainLine = (text) => lineOf([{text}]);

/** @returns {HTMLElement[]} what differs in the ground */
function groundFacts({kind, count, total, higher, lower, most}) {
  const lines = [plainLine(`Отличаются клетки: ${localNumber(count)} из ${localNumber(total)}`)];
  if (kind !== 'heights') return lines;
  const sides = [
    higher && differenceRow('higher', `В регионе выше: ${localNumber(higher)}`),
    lower && differenceRow('lower', `В регионе ниже: ${localNumber(lower)}`),
  ].filter(Boolean);
  const row = document.createElement('p');
  row.className = 'linkfact linksides';
  row.append(...sides);
  return [...lines, row, plainLine(`Наибольшая разница высот: ${linkMetres(most)} м`)];
}

/** Names of some objects and the number of the others. @param {{list: string, record: object, doc: object}[]} found */
function namesLine(title, found) {
  const names = found.slice(0, MAX_LINK_NAMES).map(({list, record, doc}, k, shown) => {
    const name = recordName(list, record, doc[list].indexOf(record));
    return userPiece(k < shown.length - 1 ? `${name},` : name);
  });
  const more = found.length - names.length;
  return lineOf([
    {text: `${tr(title)}: ${found.length}`},
    {text: '—'},
    ...names,
    ...(more ? [{text: `и ещё ${more}`}] : []),
  ]);
}

/** @returns {HTMLElement[]} what differs in the objects of a kind */
function objectFacts({pairs}, {world, region}) {
  const groups = [
    ['Только в мире', pairs.filter((pair) => !pair.region), 'world'],
    ['Только в регионе', pairs.filter((pair) => !pair.world), 'region'],
    ['Отличаются', pairs.filter((pair) => pair.fields.length), 'region'],
  ];
  const docOf = {world, region};
  return groups
    .filter(([, found]) => found.length)
    .map(([title, found, side]) =>
      namesLine(
        title,
        found.map((pair) => ({list: pair.list, record: pair[side], doc: docOf[side]})),
      ),
    );
}

/* ---------- a kind of data ---------- */

const linkPart = (tag, className, ...inner) => {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...inner);
  return element;
};

function linkKindHead(kind, ...more) {
  const icon = linkPart('span', 'linkicon');
  icon.innerHTML = ribbonIcon(linkKindIcon(kind));
  const name = linkPart('h4', '', linkKindName(kind));
  name.id = `linkName-${kind}`;
  return linkPart('header', '', icon, name, ...more);
}

/**
 * One of several answers.
 * @param {{name: string, label: string, answers: Record<string, string>, chosen: string, choose: (value: string) => void}} options
 *   `label`: ids of the elements that name the question
 */
function linkChoice({name, label, answers, chosen, choose}) {
  const box = linkPart('div', 'choice');
  box.setAttribute('role', 'radiogroup');
  box.setAttribute('aria-labelledby', label);
  for (const [value, text] of Object.entries(answers)) {
    const input = document.createElement('input');
    Object.assign(input, {type: 'radio', name, value, checked: value === chosen});
    input.onchange = () => choose(value);
    box.append(linkPart('label', '', input, text));
  }
  return box;
}

/** A tick that says whether a kind is linked. @param {(isOn: boolean) => void} choose */
function linkTick(kind, text, isOn, choose) {
  const input = document.createElement('input');
  Object.assign(input, {type: 'checkbox', checked: isOn, name: `linked-${kind}`});
  input.onchange = () => choose(input.checked);
  return linkPart('label', 'linktick', input, text);
}

const linkKindSection = (kind, ...inner) => {
  const section = linkPart('section', 'linkkind', ...inner);
  section.dataset.kind = kind;
  section.setAttribute('aria-labelledby', `linkName-${kind}`);
  return section;
};

/** A kind that is not linked yet: how the two maps differ and whose state both get. */
function newKindRow(found, comparison, {plan, choose}) {
  const {kind} = found;
  const facts = found.pairs ? objectFacts(found, comparison) : groundFacts(found);
  const choice = linkChoice({
    ...{name: `link-${kind}`, label: `linkName-${kind}`, answers: LINK_CHOICES},
    ...{chosen: plan.answer, choose: (answer) => choose({answer, isLinked: answer !== 'local'})},
  });
  return linkKindSection(kind, linkKindHead(kind), ...facts, choice, effectsBox(kind));
}

/* ---------- a linked kind: changes of each side and conflicts ---------- */

/** What one side has done with its objects, by names. */
function changedObjects(items, side, comparison) {
  const was = ({entry}) => entry?.[side];
  const groups = [
    ['Добавлено', items.filter((item) => !was(item)), side],
    ['Удалено', items.filter((item) => was(item) && !item[side]), otherSide(side)],
    ['Изменено', items.filter((item) => was(item) && item[side]), side],
  ];
  return groups
    .map(([title, found, shown]) => [title, found.filter((item) => item[shown]), shown])
    .filter(([, found]) => found.length)
    .map(([title, found, shown]) =>
      namesLine(
        title,
        found.map((item) => ({list: item.list, record: item[shown], doc: comparison[shown]})),
      ),
    );
}

function sideRow(change, side, comparison, {plan, choose}) {
  const {kind, items} = change;
  const count = localNumber(change[side]);
  const title = linkPart('p', 'linkfact linkside-title');
  title.id = `linkSide-${kind}-${side}`;
  const text = items ? SIDE_NAMES[side] : `${tr(SIDE_NAMES[side])}, ${tr('клеток')}: ${count}`;
  title.append(differenceRow(SIDE_COLOURS[side], text));
  const own = (items || []).filter(({state}) => state === LINK_STATES[side]);
  const row = linkPart('div', 'linkpart', title, ...changedObjects(own, side, comparison));
  row.dataset.side = side;
  row.append(
    linkChoice({
      ...{name: `link-${kind}-${side}`, label: `linkName-${kind} ${title.id}`},
      ...{answers: SIDE_ANSWERS[side], chosen: plan.sides[side]},
      choose: (answer) => choose({sides: {...plan.sides, [side]: answer}}),
    }),
  );
  return row;
}

/** What of an object a side has changed, for a person who has to choose between two. */
function changedWords({entry, fields, ...pair}, side) {
  const sideText = side === 'world' ? 'В мире' : 'В регионе';
  if (!pair[side]) return `${tr(sideText)}: ${tr('удалён')}`;
  if (!entry?.[side]) return `${tr(sideText)}: ${tr('добавлен')}`;
  const isPlace = (field) => STANDING_KEYS.includes(field);
  const words = [
    fields[side].some(isPlace) && 'место или форма',
    fields[side].includes('name') && 'название',
    fields[side].some((field) => field !== 'name' && !isPlace(field)) && 'свойства',
  ].filter(Boolean);
  return `${tr(sideText)}: ${words.map(tr).join(', ')}`;
}
function conflictFacts({item, cells, places}, comparison) {
  if (places > 1) {
    const counts = [
      `Остальные места: ${localNumber(places)}`,
      `клеток: ${localNumber(cells.length)}`,
    ];
    return [plainLine(`${counts.map(tr).join(', ')}. ${tr('Ответ один на все')}`)];
  }
  if (cells) return [plainLine(`Изменено в обеих картах, клеток: ${localNumber(cells.length)}`)];
  const side = item.world ? 'world' : 'region';
  const {[side]: doc} = comparison;
  const name = recordName(item.list, item[side], doc[item.list].indexOf(item[side]));
  const [world, region] = ['world', 'region'].map((one) => plainLine(changedWords(item, one)));
  return [lineOf([userPiece(name)]), world, region];
}
function conflictRow(kind, conflict, comparison, {plan, choose}) {
  const {id, number} = conflict;
  const title = linkPart('p', 'linkfact linkside-title');
  title.id = `linkConflict-${id}`;
  title.append(differenceRow(SIDE_COLOURS.conflict, `Конфликт ${number}`));
  const row = linkPart('div', 'linkpart', title, ...conflictFacts(conflict, comparison));
  row.dataset.conflict = id;
  row.append(
    linkChoice({
      ...{name: `link-${id}`, label: `linkName-${kind} ${title.id}`, answers: CONFLICT_ANSWERS},
      chosen: plan.conflicts.get(id),
      choose: (answer) => choose({conflicts: new Map(plan.conflicts).set(id, answer)}),
    }),
  );
  return row;
}

/** What both maps have changed alike asks for no answer; the link takes it in with the next synchronization. */
function agreedLine({agreed, items}) {
  const count = localNumber(agreed);
  return plainLine(
    items
      ? `Одинаково изменено в обеих картах: ${count}. Переносить нечего, связь это запомнит`
      : `Одинаково изменено в обеих картах, клеток: ${count}. Переносить нечего, связь это запомнит`,
  );
}

/** A linked kind with changes. Without its tick it becomes local, and the changes stay where they are. */
function linkedKindRow(change, comparison, control) {
  const {kind, conflicts, agreed} = change;
  const {plan, choose} = control;
  const tick = linkTick(kind, 'Связан', plan.isLinked, (isLinked) =>
    choose({isLinked}, {isRedrawn: true}),
  );
  const head = linkKindHead(kind, tick);
  if (!plan.isLinked)
    return linkKindSection(kind, head, plainLine('Станет местным: обе карты останутся как есть'));
  return linkKindSection(
    kind,
    head,
    ...conflicts.map((conflict) => conflictRow(kind, conflict, comparison, control)),
    ...['world', 'region']
      .filter((side) => change[side])
      .map((side) => sideRow(change, side, comparison, control)),
    ...(agreed ? [agreedLine(change)] : []),
    effectsBox(kind),
  );
}

/** Kinds with nothing to decide: a tick for each. @param {[string, KindPlan, Function][]} kinds */
function quietKindsRow(title, kinds) {
  const heading = linkPart('p', 'linkfact', title);
  heading.id = 'linkQuiet';
  const ticks = kinds.map(([kind, plan, choose]) =>
    linkTick(kind, linkKindName(kind), plan.isLinked, (isLinked) => choose({isLinked})),
  );
  const box = linkPart('div', 'linkticks', ...ticks);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-labelledby', heading.id);
  return linkPart('div', 'linkquiet', heading, box);
}

/* ---------- beside the picture ---------- */

function linkLegend({kinds}) {
  const [heights, biomes, ...objects] = kinds;
  const rows = [
    heights.higher && differenceRow('higher', 'В регионе выше'),
    heights.lower && differenceRow('lower', 'В регионе ниже'),
    biomes.count && differenceRow('biomes', 'Другой биом'),
    objects.some(({count}) => count) && differenceRow('objects', 'Другие объекты'),
  ].filter(Boolean);
  return rows.length ? rows : [plainLine('Отличий нет')];
}
/** A row for a kind without a common past in a linked region, as `LOCAL_COLOURS` marks it. */
function localRow(key, text) {
  const row = differenceRow(key, text);
  const lean = key === 'biomes' ? 45 : -45; // as in the picture
  const colour = LOCAL_COLOURS[key];
  const swatch = row.querySelector('i');
  swatch.style.background =
    key === 'objects'
      ? colour
      : `repeating-linear-gradient(${lean}deg, ${colour} 0 2px, #b4b8b9 2px 4px)`;
  return row;
}
/** The kinds that stay local and differ: nobody knows which map has changed. @param {KindComparison[]} kinds */
function localLegend(kinds) {
  const found = kinds.filter(({count}) => count);
  if (!found.length) return [];
  const [heights, biomes] = LINK_GROUND.map((kind) => found.find((one) => one.kind === kind));
  const rows = [
    heights?.higher && localRow('higher', 'В регионе выше'),
    heights?.lower && localRow('lower', 'В регионе ниже'),
    biomes && localRow('biomes', 'Другой биом'),
    found.some(({pairs}) => pairs) && localRow('objects', 'Другие объекты'),
  ].filter(Boolean);
  return [plainLine('Не связано. Карты отличаются, но какую меняли, неизвестно:'), ...rows];
}
const localKinds = ({kinds}, changes) => kinds.filter(({kind}) => !changes.has(kind));

/** @param {Map<string, KindChanges>} changes */
function changesLegend(changes, comparison) {
  const all = [...changes.values()];
  const rows = [
    all.some(({conflicts}) => conflicts.length) &&
      differenceRow(SIDE_COLOURS.conflict, 'Конфликт, с номером'),
    all.some(({world}) => world) && differenceRow(SIDE_COLOURS.world, SIDE_NAMES.world),
    all.some(({region}) => region) && differenceRow(SIDE_COLOURS.region, SIDE_NAMES.region),
    all.some(({items}) => items?.some(({state}) => isOneSided(state) || isDisputed(state))) &&
      differenceRow('objects', 'Объекты с изменениями'),
  ].filter(Boolean);
  rows.push(...localLegend(localKinds(comparison, changes)));
  return rows.length ? rows : [plainLine('Переносить нечего')];
}
const isDisputed = (state) => state === LINK_STATES.conflict;
const isOneSided = (state) => state === LINK_STATES.world || state === LINK_STATES.region;

/** @returns {DifferenceMarks} what has changed since the maps were linked last, and what differs in the kinds that are local */
function marksOfChanges(changes, comparison) {
  const {region, grid, samePlaces} = comparison;
  const local = localKinds(comparison, changes);
  const [heights, biomes] = LINK_GROUND.map((kind) => local.find((one) => one.kind === kind));
  const grounds = LINK_GROUND.map((kind) => changes.get(kind)).filter(Boolean);
  const isIn = (cell, ...states) => grounds.some((change) => states.includes(change.states[cell]));
  const {toWorld} = frameMoves(region);
  const cellOf = ({item, cells}) => {
    if (cells) return cells[Math.floor(cells.length / 2)];
    const record = item.world || item.region;
    const [point] = pointsOfObject(item.list, record);
    const [x, y] = item.world ? point : toWorld(point);
    const place = (at, from, count) => clamp(Math.floor((at - from) / grid.step), 0, count - 1);
    return place(y, grid.y, grid.rows) * grid.cols + place(x, grid.x, grid.cols);
  };
  return {
    colourOf(cell) {
      if (isIn(cell, LINK_STATES.conflict)) return SIDE_COLOURS.conflict;
      if (isIn(cell, LINK_STATES.world)) return SIDE_COLOURS.world;
      return isIn(cell, LINK_STATES.region) ? SIDE_COLOURS.region : null;
    },
    hatches: [
      (cell) => (heights?.cells[cell] ? (samePlaces.rises[cell] > 0 ? 'higher' : 'lower') : null),
      (cell) => (biomes?.cells[cell] ? 'biomes' : null),
    ],
    objects: [
      ...local.flatMap(({pairs = []}) =>
        pairs.filter(isPairDifferent).map((pair) => ({...pair, isLocal: true})),
      ),
      ...[...changes.values()].flatMap(({items = []}) =>
        items.filter(({state}) => isOneSided(state) || isDisputed(state)),
      ),
    ],
    labels: [...changes.values()]
      .flatMap(({conflicts}) => conflicts)
      .filter(({item}) => !item || item.world || item.region)
      .map((conflict) => ({text: String(conflict.number), cell: cellOf(conflict)})),
  };
}

/**
 * How the two maps were compared: without it the numbers say little.
 * @param {Map<string, KindChanges>} changes of the kinds that have a common past
 */
function linkMethod({world, grid, tolerance}, changes) {
  const isLinked = changes.size > 0;
  const isGroundNew = LINK_GROUND.some((kind) => !changes.has(kind));
  const cell = fmtLen(docCell(world) * grid.step);
  const own = changes.has('heights') ? HEIGHT_TOLERANCE : tolerance;
  const isRelief = own > HEIGHT_TOLERANCE;
  const reason = isRelief
    ? 'это мелкий рельеф, заданный при создании региона'
    : 'высоты хранятся с таким шагом';
  const texts = [
    `Сравнение идёт по клеткам мира, одна клетка — ${cell}. Мелкий рельеф региона внутри клетки усреднён.`,
    isGroundNew &&
      'Без общей точки отсчёта земля обеих карт берётся в одних и тех же точках, поэтому сам по себе склон отличием не считается.',
    `Разница высот до ${linkMetres(own)} м не считается отличием: ${reason}.`,
    isRelief &&
      'В горах и у рек рельеф и русла, добавленные при создании региона, бывают больше. Такие клетки показаны как отличия, даже если их потом никто не правил.',
    !changes.has('biomes') &&
      'Биом клетки мира сравнивается с теми местами региона, которые взяты из неё при создании. Если из клетки не взято ничего, она не сравнивается и не меняется.',
    isLinked
      ? 'Каждая карта сравнивается с тем, какой она сама была при прошлой связи. Переносится только изменение, поэтому мелкий рельеф остаётся.'
      : `Граница биома, сдвинутая не больше чем на ${BIOME_SLACK} клетки мира, и объект, сдвинутый меньше чем на полклетки, тоже считаются одинаковыми.`,
    !isLinked &&
      'Один ли это объект, видно по месту, а если место другое — по названию и виду. Объект, которого нет на другой карте, при первой связи не удаляется.',
    'Пещеры, схема, эскиз, папки, построения и настройки растений биомов не сравниваются: они у каждой карты свои.',
  ];
  return texts.filter(Boolean).map((text) => linkPart('p', 'hint', text));
}
