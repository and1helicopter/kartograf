/* ================= «Пересечения»: the list of what stands in the way, with fixes ================= */
const MOST_TROUBLE_ROWS = 60;
const MOST_COLLIDERS = 200;
let isOverlapsOpen = false;
/** @type {{type: string, severity: number, area: string, chosen: Set<string>, shown: string, hasColliders: boolean}} */
const overlapView = {
  ...{type: '', severity: 0, area: '', chosen: new Set(), shown: '', hasColliders: false},
  /** @type {Trouble[]} */
  found: [],
};

/** «Пересечения» on the ribbon. */
function openOverlaps() {
  if (isOverlapsOpen && propsTab === 'tool') {
    closeOverlaps();
    return;
  }
  isOverlapsOpen = true;
  propsTab = 'tool';
  openProps();
  renderToolBody();
  followObjectFrame();
}
function closeOverlaps() {
  isOverlapsOpen = false;
  overlapView.chosen.clear();
  overlapView.shown = '';
  renderToolBody();
}
const areOverlapsShown = () => isOverlapsOpen && isHome();

/* ---------- the list ---------- */

function isInTroubleArea({at: [x, y]}) {
  const {area} = overlapView;
  if (!area) return true;
  if (area === 'view') {
    const [x0, y0, x1, y1] = shownMapBox();
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }
  const zone = zones[+area];
  return !!zone && pointInPoly(x, y, zone.pts);
}
const troublesInList = () =>
  overlapView.found.filter(
    (one) =>
      (!overlapView.type || one.type === overlapView.type) &&
      one.severity >= overlapView.severity &&
      isInTroubleArea(one),
  );
const chosenTroubles = () => troublesInList().filter(({id}) => overlapView.chosen.has(id));

const sideName = ({list, record, part}) => {
  if (part !== undefined) return `${record.name || tr('Поселение')}, ${tr('здание')} ${part + 1}`;
  return record.name || tr(recordKind(list, record));
};

/** Goes to a place without giving up the list. */
function goToTrouble(trouble) {
  overlapView.shown = trouble.id;
  const points = trouble.sides.flatMap(({list, record, part}) => {
    if (part !== undefined) return record.buildings[part].pts;
    return list === 'placed' ? placedOutline(record) : [trouble.at];
  });
  const outline = cornersAround([...points, trouble.at], 20);
  if (space === 'scene') inspectScene(outline);
  else frameFeature(outline);
  selectSides([trouble]);
}
function selectSides(troubles) {
  const records = new Map();
  for (const {sides} of troubles)
    for (const {list, record} of sides) if (list === 'placed') records.set(record, {list, record});
  if (records.size) putSelection([...records.values()]);
  objectsChanged();
  propsTab = 'tool';
  renderToolBody();
  followObjectFrame();
}

function troubleRow(trouble, k) {
  const {id, type, severity, sides, text, fix} = trouble;
  const row = makeElement('div', 'objectrow troublerow');
  row.dataset.severity = severity;
  const check = checkRow(`trouble${k}`, '', overlapView.chosen.has(id), (isOn) => {
    overlapView.chosen[isOn ? 'add' : 'delete'](id);
    renderOverlaps();
  });
  check.append(makeElement('b', '', TROUBLE_TYPES[type]));
  const detail = makeElement('small', '');
  detail.append(
    makeElement('span', '', SEVERITIES[severity]),
    ' · ',
    userText('span', '', sides.map(sideName).join(' — ')),
    ' · ',
    makeElement('span', '', text),
  );
  const show = () => {
    overlapView.shown = overlapView.shown === id ? '' : id;
    renderOverlaps();
    followObjectFrame();
  };
  const isShown = overlapView.shown === id;
  row.append(
    check,
    detail,
    buttonRow(
      cardButton(`troubleGo${k}`, 'Перейти', () => goToTrouble(trouble)),
      ...(fix
        ? [
            cardButton(`troubleShow${k}`, 'Показать исправление', show, {isOn: isShown}),
            cardButton(`troubleFix${k}`, 'Исправить', () => fixFromList([trouble])),
          ]
        : []),
    ),
  );
  return row;
}
function fixFromList(troubles) {
  fixTroubles(troubles);
  overlapView.shown = '';
  overlapView.chosen.clear();
  renderToolBody();
}

/** The settings of the check; they belong to the project. */
function limitRows() {
  const limits = objectLimits();
  const names = {
    gap: 'Зазор больше, м',
    sink: 'Заглубление больше, м',
    near: 'Между объектами меньше, м',
    road: 'До дороги меньше, м',
    slope: 'Склон круче, °',
  };
  const put = (key) => (value) => {
    if (!mayEdit()) return;
    pushUndo();
    active.objectLimits = {...active.objectLimits, [key]: clamp(value, ...LIMIT_RANGES[key])};
    saveActive();
    objectsChanged();
  };
  return [
    hintLine('Что считать ошибкой в этом проекте.'),
    gridOf(
      Object.keys(names).map((key) => sumRow(`limit-${key}`, names[key], limits[key], put(key))),
    ),
  ];
}
function overlapFilters() {
  const {type, severity, area} = overlapView;
  const put = (key) => (value) => {
    overlapView[key] = key === 'severity' ? +value : value;
    renderOverlaps();
  };
  const types = Object.entries(TROUBLE_TYPES).map(([key, name]) => [
    key,
    `${tr(name)}: ${overlapView.found.filter((one) => one.type === key).length}`,
  ]);
  const where = document.createElement('select');
  where.add(areaOption('', 'Вся карта'));
  where.add(areaOption('view', 'Видно на 2D-карте'));
  zones.forEach(({name}, k) => where.add(areaOption(String(k), name || `№ ${k + 1}`, true)));
  where.value = area;
  where.onchange = () => put('area')(where.value);
  return [
    choiceRow('troubleType', 'Что показать', [['', 'Всё'], ...types], type, put('type')),
    gridOf([
      choiceRow(
        ...['troubleSeverity', 'Важность'],
        [
          ['0', 'Любая'],
          ['1', 'Проверить и исправить'],
          ['2', 'Только исправить'],
        ],
        ...[String(severity), put('severity')],
      ),
      labelledField('troubleArea', 'Где', where),
    ]),
  ];
}
function overlapActions(listed) {
  const chosen = chosenTroubles();
  const fixable = chosen.filter(({fix}) => fix);
  const need = chosen.length ? '' : 'Отметьте строки в списке';
  return buttonRow(
    cardButton(
      'troublesAll',
      chosen.length ? 'Снять отметки' : 'Отметить все',
      () => {
        overlapView.chosen = new Set(chosen.length ? [] : listed.map(({id}) => id));
        renderOverlaps();
      },
      {isOn: null},
    ),
    cardButton('troublesFix', `Исправить: ${fixable.length}`, () => fixFromList(chosen), {
      blocked: need || (fixable.length ? '' : 'Отмеченное можно исправить только вручную'),
    }),
    cardButton('troublesAccept', `Намеренно: ${chosen.length}`, () => acceptTroubles(chosen), {
      blocked: need,
      title: 'Больше не показывать эти пары, пока у одного из объектов не сменится модель',
    }),
    cardButton('troublesSelect', 'Выделить объекты', () => selectSides(chosen), {blocked: need}),
  );
}

/** Fills the card; called with every change of «Свойства». */
function renderOverlaps() {
  const card = $('overlapCard');
  card.hidden = !areOverlapsShown();
  if (card.hidden) return;
  overlapView.found = findTroubles();
  const listed = troublesInList();
  const title = makeElement('div', 'cardtitle');
  title.append(
    makeElement('h2', '', `Пересечения: ${listed.length}`),
    cardButton('overlapsClose', 'Закрыть', closeOverlaps),
  );
  const parts = [
    title,
    hintLine(
      'Пересечения не мешают сохранять карту. Список пересчитывается после каждой правки; деревья рощи сами обходят здания, поэтому здесь только посаженные вручную и камни.',
    ),
    ...overlapFilters(),
    overlapActions(listed),
    ...listed.slice(0, MOST_TROUBLE_ROWS).map(troubleRow),
    listed.length > MOST_TROUBLE_ROWS &&
      hintLine(`И ещё: ${listed.length - MOST_TROUBLE_ROWS}. Сузьте список фильтрами.`),
    !listed.length &&
      hintLine(overlapView.found.length ? 'Под фильтры ничего не подходит.' : 'Всё в порядке.'),
    checkRow(
      ...['colliders', 'Показать контуры столкновений', overlapView.hasColliders],
      (isOn) => {
        overlapView.hasColliders = isOn;
        followObjectFrame();
      },
    ),
    objectSection('objectLimits', 'Пороги проверки', limitRows),
    active.accepted.length > 0 &&
      buttonRow(
        cardButton(
          'acceptedClear',
          `Снова показать намеренные: ${active.accepted.length}`,
          showAcceptedAgain,
        ),
      ),
  ];
  putKeepingFocus(card, parts.filter(Boolean));
}
function showAcceptedAgain() {
  if (!mayEdit()) return;
  pushUndo();
  active.accepted = [];
  saveActive();
  objectsChanged();
}

/* ---------- over the view ---------- */

/** The fix that is looked at and the outlines of collisions. */
function overlapMarks(project) {
  if (!areOverlapsShown()) return [];
  const marks = [];
  if (overlapView.hasColliders) {
    const isShown = recordSight(layerView());
    const shown = active.placed.filter((record) => isShown('placed', record));
    marks.push(
      ...shown.slice(0, MOST_COLLIDERS).map((record) => outlineMark(record, project, 'collider')),
    );
  }
  const trouble = overlapView.found.find(({id}) => id === overlapView.shown);
  if (!trouble) return marks;
  for (const {list, record, part} of trouble.sides)
    if (list === 'placed') marks.push(outlineMark(record, project, 'trouble'));
    else if (part !== undefined) {
      const ring = record.buildings[part].pts.map((at) => project(at, shownGroundAt(...at)));
      marks.push(frameMark('trouble', pathOf(ring)));
    }
  const {fix} = trouble;
  if (fix?.kind === 'plant') {
    const at = project([fix.plant.x, fix.plant.y], shownGroundAt(fix.plant.x, fix.plant.y));
    if (at) marks.push(frameMark('sunk', 'M-7 -7L7 7M7 -7L-7 7', at));
  } else if (fix) marks.push(outlineMark(afterFix(fix), project, 'mended'));
  return marks;
}

/* ---------- a short note at one object ---------- */

/** @param {PlacedObject} record */
function troubleNote(record) {
  const found = findTroubles([record]);
  if (!found.length) return [];
  const {type, text, sides} = found[0];
  const line = makeElement('p', `hint troubletext`);
  const other = sides.find((side) => side.record !== record);
  line.append(
    makeElement('span', '', TROUBLE_TYPES[type]),
    other ? userText('span', '', ` — ${sideName(other)}`) : '',
    ' · ',
    makeElement('span', '', text),
  );
  return [
    line,
    buttonRow(
      cardButton('troublesOfOne', `Все замечания: ${found.length}`, () => {
        isOverlapsOpen = true;
        propsTab = 'tool';
        renderToolBody();
      }),
    ),
  ];
}
