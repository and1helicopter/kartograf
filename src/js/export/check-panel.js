/* ================= «Проверка мира»: one list for 2D, 3D and the export; «Пересечения» is the same list with a filter ================= */
const MOST_CHECK_ROWS = 60;
const MOST_COLLIDERS = 200;
const ALL_TROUBLES = 'objects'; // the filter of «Пересечения»
let isCheckOpen = false;
/** @type {?CheckEntry} */
let checkEntry = null;
/**
 * @type {{type: string, severity: number, area: string, state: 'open'|'ignored', group: 'type'|'area', chosen: Set<string>,
 *   shown: string, place: 'export'|'project', way: string, hasColliders: boolean, isBuildAsked: boolean, sceneError: string}}
 */
const checkView = {
  ...{type: '', severity: 0, area: '', state: 'open', group: 'type', chosen: new Set()},
  ...{shown: '', place: 'export', way: '', hasColliders: false, isBuildAsked: false},
  sceneError: '',
};
const isCheckShown = () => isCheckOpen && isHome();

/* ---------- opening and leaving ---------- */

/** @param {{from?: 'view'|'export', type?: string, isScene?: boolean, isBuildAsked?: boolean}} [options] */
function openWorldCheck({from = 'view', type = '', isScene = true, isBuildAsked = false} = {}) {
  readyExportFields();
  if (!isCheckOpen) checkEntry = takeCheckEntry(from);
  else if (from === 'export') checkEntry = {...checkEntry, from};
  if (from === 'export') closeModals();
  isCheckOpen = true;
  Object.assign(checkView, {type, severity: 0, area: '', state: 'open', shown: '', way: '', isBuildAsked, sceneError: ''}); // prettier-ignore
  checkView.chosen.clear();
  if (isScene && space !== 'scene') switchSpace('scene');
  else if (!isHome()) switchSpace('map');
  propsTab = 'tool';
  openProps();
  renderToolBody();
  followObjectFrame();
  if (!isCheckFresh()) runWorldCheck();
}
/** 3D cannot be opened here: the list goes on over the 2D map. */
function leaveBrokenScene(message) {
  if (!isCheckOpen) return;
  checkView.sceneError = message;
  // the error comes from the middle of a change of views, which has to be finished first
  setTimeout(() => {
    if (isCheckShown()) switchSpace('map');
    renderToolBody();
  });
}
/** «Пересечения» on the ribbon. */
function openOverlaps() {
  if (isCheckShown() && checkView.type === ALL_TROUBLES && propsTab === 'tool') {
    returnFromCheck();
    return;
  }
  openWorldCheck({type: ALL_TROUBLES, isScene: false});
}
/** «Вернуться» and Esc: to the view or the dialog that the check was opened from. */
function returnFromCheck() {
  const entry = checkEntry;
  isCheckOpen = false;
  checkEntry = null;
  checkView.chosen.clear();
  checkView.shown = '';
  if (entry) goBackTo(entry);
  else renderToolBody();
}

/* ---------- the list ---------- */

const passesTypeFilter = ({type}) =>
  !checkView.type ||
  (checkView.type === ALL_TROUBLES ? Object.hasOwn(TROUBLE_TYPES, type) : type === checkView.type);
function isInCheckArea({at, doc}) {
  const {area} = checkView;
  if (!area) return true;
  if (!at || doc !== active) return false;
  const [x, y] = at;
  if (area === 'view') {
    const [x0, y0, x1, y1] = shownMapBox();
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }
  const zone = zones[+area];
  return !!zone && isInArea(x, y, zone);
}
/** What the strictness lets through, the ignored ones apart. */
function issuesByState(state = checkView.state) {
  const ignored = ignoredIssues();
  return (checkResult?.issues || []).filter(
    (issue) => isListedIssue(issue) && ignored.has(issue.id) === (state === 'ignored'),
  );
}
const areaOfIssue = ({at, doc}) => {
  if (doc !== active) return doc.name;
  return (at && zones.find((zone) => isInArea(...at, zone))?.name) || tr('Вне областей');
};
const groupOfIssue = (issue) =>
  checkView.group === 'area' ? areaOfIssue(issue) : CHECK_TYPES[issue.type];
/** The list in the order in which it is shown. @returns {CheckIssue[]} */
function listedIssues() {
  const listed = issuesByState().filter(
    (issue) =>
      passesTypeFilter(issue) && issue.severity >= checkView.severity && isInCheckArea(issue),
  );
  const groups = new Map();
  for (const issue of listed) {
    const name = groupOfIssue(issue);
    groups.set(name, [...(groups.get(name) || []), issue]);
  }
  return [...groups.values()].flat();
}
const chosenIssues = () => listedIssues().filter(({id}) => checkView.chosen.has(id));

const nameOfSide = ({list, record, part}) => {
  if (part !== undefined) return `${record.name || tr('Поселение')}, ${tr('здание')} ${part + 1}`;
  return record.name || tr(recordKind(list, record));
};

/** Goes to a place without giving up the list. @param {CheckIssue} issue */
function goToIssue(issue) {
  checkView.shown = issue.id;
  if (issue.doc !== active) {
    openDoc(issue.doc);
    return;
  }
  if (!issue.at) {
    renderCheck();
    return;
  }
  const points = issue.sides.flatMap(({list, record, part}) => {
    if (part !== undefined) return record.buildings[part].pts;
    return list === 'placed' ? placedOutline(record) : [issue.at];
  });
  const places = issue.bridge ? issue.bridge.span.pts : [...points, issue.at];
  const outline = cornersAround(places, 20);
  if (space === 'scene') inspectScene(outline);
  else frameFeature(outline);
  revealRecords(issue.sides.map(({list, record}) => ({list, record})));
  selectSides([issue]);
}
function selectSides(issues) {
  const records = new Map();
  for (const {sides, doc} of issues)
    for (const {list, record} of sides)
      if (list === 'placed' && doc === active) records.set(record, {list, record});
  if (records.size) putSelection([...records.values()]);
  syncRibbon();
  propsTab = 'tool';
  renderToolBody();
  followObjectFrame();
  needsDraw = true;
}
/** The neighbour in the list as it is filtered now. @param {1|-1} step */
function stepIssue(step) {
  const listed = listedIssues();
  if (!listed.length) return;
  const at = listed.findIndex(({id}) => id === checkView.shown);
  const next = at < 0 ? (step > 0 ? 0 : listed.length - 1) : (at + step + listed.length) % listed.length; // prettier-ignore
  goToIssue(listed[next]);
}

/* ---------- the parts of the card ---------- */

function checkFilters() {
  const put = (key) => (value) => {
    checkView[key] = key === 'severity' ? +value : value;
    checkView.chosen.clear();
    renderCheck();
  };
  const counted = issuesByState();
  const types = Object.keys(CHECK_TYPES)
    .map((key) => [key, counted.filter(({type}) => type === key).length])
    .filter(([key, count]) => count > 0 || key === checkView.type)
    .map(([key, count]) => [key, `${tr(CHECK_TYPES[key])}: ${count}`]);
  const where = document.createElement('select');
  where.add(areaOption('', 'Вся карта'));
  where.add(areaOption('view', 'Видно на 2D-карте'));
  zones.forEach(({name}, k) => where.add(areaOption(String(k), name || `№ ${k + 1}`, true)));
  where.value = checkView.area;
  where.onchange = () => put('area')(where.value);
  const ignoredCount = issuesByState('ignored').length;
  const severities = SEVERITIES.map((name, level) => [String(level), level ? `${tr('Не ниже')}: ${tr(name)}` : 'Любая']); // prettier-ignore
  const states = [['open', 'Не игнорируются'], ['ignored', `Игнорируются: ${ignoredCount}`]]; // prettier-ignore
  return [
    gridOf([
      choiceRow('checkType', 'Что показать', [['', 'Всё'], [ALL_TROUBLES, 'Пересечения объектов'], ...types], checkView.type, put('type')), // prettier-ignore
      choiceRow('checkSeverity', 'Важность', severities, String(checkView.severity), put('severity')), // prettier-ignore
      labelledField('checkArea', 'Где', where),
      choiceRow('checkState', 'Состояние', states, checkView.state, put('state')),
      choiceRow('checkGroup', 'Собрать', [['type', 'По типам'], ['area', 'По областям']], checkView.group, put('group')), // prettier-ignore
    ]),
  ];
}
function checkActions(listed) {
  const chosen = chosenIssues();
  const need = chosen.length ? '' : 'Отметьте строки в списке';
  const isIgnored = checkView.state === 'ignored';
  const pairs = chosen.filter(({sides}) => sides[0]?.list === 'placed');
  const row = buttonRow(
    cardButton('issuePrevious', '← Предыдущее', () => stepIssue(-1)),
    cardButton('issueNext', 'Следующее →', () => stepIssue(1)),
    cardButton('issuesAll', chosen.length ? 'Снять отметки' : 'Отметить все', () => {
      checkView.chosen = new Set(chosen.length ? [] : listed.map(({id}) => id));
      renderCheck();
    }),
    cardButton(
      'issuesIgnore',
      `${tr(isIgnored ? 'Вернуть в список' : 'Игнорировать')}: ${chosen.filter(canIgnore).length}`,
      () => setIgnored(chosen, !isIgnored),
      {blocked: need || (chosen.some(canIgnore) ? '' : 'Критичное нельзя игнорировать')},
    ),
    cardButton('troublesAccept', `Намеренно: ${pairs.length}`, () => acceptFromList(pairs), {
      blocked: pairs.length ? '' : 'Отметьте строки об объектах',
      title: 'Больше не показывать эти пары, пока у одного из объектов не сменится модель',
    }),
    cardButton('troublesSelect', 'Выделить объекты', () => selectSides(chosen), {blocked: need}),
  );
  const isMany = chosen.length > 0 && chosen.some(hasAnyWay);
  return [row, isMany && chosenFixPart(chosen)];
}
function chosenFixPart(chosen) {
  const part = makeElement('div', 'chosenfix');
  const isOn = checkView.way === 'mend';
  part.append(
    makeElement('b', '', `Исправить отмеченные: ${chosen.length}`),
    fixPart(chosen, 'Many'),
  );
  if (chosen.some(({fix}) => fix))
    part.append(
      cardButton('issuesPreview', 'Показать новые места на карте', () => {
        checkView.way = isOn ? '' : 'mend';
        renderCheck();
        followObjectFrame();
      }, {isOn}), // prettier-ignore
    );
  return part;
}
function acceptFromList(issues) {
  acceptTroubles(issues);
  checkView.chosen.clear();
  runWorldCheck();
}

/** Whether the list can be trusted, in words. */
function checkStatePart() {
  const again = (text) => buttonRow(cardButton('checkAgain', text, runWorldCheck));
  if (checkTask) return [hintLine('Проверяю…')];
  if (!checkResult) return [hintLine('Проверки ещё не было.'), again('Проверить')];
  const reason = staleReason();
  const note = makeElement('div', 'notice');
  if (reason)
    note.append(makeElement('b', '', 'Проверка устарела'), makeElement('span', '', `${tr('Причина')}: ${tr(reason)}.`)); // prettier-ignore
  else if (!checkResult.isWhole)
    note.append(makeElement('b', '', 'Проверка не закончена: это только часть замечаний'));
  else return [];
  note.append(again('Проверить снова'));
  return [note];
}
/** The corrections that only the archive has. */
function exportFixList(key = '') {
  const {fixes, decisions} = exportDraft();
  const names = {leave: 'Не выгружать', ground: 'Поставить на землю', move: 'Отодвинуть'};
  const drop = (change) => () => {
    change();
    runWorldCheck();
  };
  const rows = fixes.map((fix, k) => {
    const row = makeElement('div', 'objectrow');
    const about = makeElement('span', '');
    about.append(userText('b', '', fix.name), ' · ', makeElement('span', '', names[fix.kind]));
    row.append(
      about,
      cardButton(
        `dropFix${key}${k}`,
        'Убрать',
        drop(() => dropExportFix(fix)),
      ),
    );
    return row;
  });
  const count = Object.keys(decisions).length;
  if (count)
    rows.push(
      buttonRow(
        cardButton(`dropDecisions${key}`, `Забыть решения для границы: ${count}`, drop(() => (exportDraft().decisions = {}))), // prettier-ignore
      ),
    );
  return rows;
}

/** Rows of the page of the list on which the shown issue stands. */
function issueRows(listed) {
  const isIgnored = checkView.state === 'ignored';
  const at = Math.max(
    0,
    listed.findIndex(({id}) => id === checkView.shown),
  );
  const from = Math.floor(at / MOST_CHECK_ROWS) * MOST_CHECK_ROWS;
  const rows = [];
  let group = '';
  listed.slice(from, from + MOST_CHECK_ROWS).forEach((issue, k) => {
    const name = groupOfIssue(issue);
    if (name !== group) {
      const count = listed.filter((one) => groupOfIssue(one) === name).length;
      const title = makeElement('h3', 'checkgroup');
      const isUserName = checkView.group === 'area';
      title.append(isUserName ? userText('span', '', name) : makeElement('span', '', name), ` · ${count}`); // prettier-ignore
      rows.push(title);
      group = name;
    }
    rows.push(issueRow(issue, k, isIgnored));
  });
  if (listed.length > MOST_CHECK_ROWS)
    rows.push(hintLine(`Показаны ${from + 1}–${Math.min(listed.length, from + MOST_CHECK_ROWS)} из ${listed.length}. Дальше ведут «Предыдущее» и «Следующее»`)); // prettier-ignore
  return rows;
}

/** Fills the card; called with every change of «Свойства». */
function renderCheck() {
  const card = $('overlapCard');
  card.hidden = !isCheckShown();
  if (card.hidden) return;
  const listed = listedIssues();
  const isSettled = !checkTask && !!checkResult;
  if (isSettled && !staleReason()) for (const {id} of listed) reviewedIssues.add(id);
  const title = makeElement('div', 'cardtitle');
  const name = checkView.type === ALL_TROUBLES ? 'Пересечения' : 'Проверка мира';
  title.append(
    makeElement('h2', '', `${tr(name)}: ${listed.length}`),
    cardButton('checkBack', checkEntry?.from === 'export' ? 'Вернуться к экспорту' : 'Вернуться', returnFromCheck), // prettier-ignore
  );
  const isFree = strictnessNow() === 'free';
  const parts = [
    title,
    checkView.sceneError &&
      hintLine(`${tr('3D не открылся, поэтому места показаны на 2D-карте. Причина')}: ${checkView.sceneError}`), // prettier-ignore
    ...checkStatePart(),
    checkView.isBuildAsked &&
      buttonRow(cardButton('buildAnyway', 'Всё равно собрать', buildAnyway, {title: 'Предупреждения просмотрены'})), // prettier-ignore
    ...checkFilters(),
    ...checkActions(listed),
    isFree && hintLine('Строгость «Свободная»: советы скрыты. Меняется в «Параметрах проекта».'),
    ...issueRows(listed),
    isSettled &&
      !listed.length &&
      hintLine(issuesByState().length ? 'Под фильтры ничего не подходит.' : 'Замечаний нет.'),
    checkRow('colliders', 'Показать контуры столкновений', checkView.hasColliders, (isOn) => {
      checkView.hasColliders = isOn;
      followObjectFrame();
    }),
    exportFixList().length > 0 &&
      objectSection('exportFixes', 'Исправления только в экспорте', () => exportFixList()),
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
  runWorldCheck();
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
    runWorldCheck();
  };
  return [
    hintLine('Что считать ошибкой в этом проекте.'),
    gridOf(
      Object.keys(names).map((key) => sumRow(`limit-${key}`, names[key], limits[key], put(key))),
    ),
  ];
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
    other ? userText('span', '', ` — ${nameOfSide(other)}`) : '',
    ' · ',
    makeElement('span', '', text),
  );
  const openAll = () => openWorldCheck({type: ALL_TROUBLES, isScene: false});
  return [line, buttonRow(cardButton('troublesOfOne', `Все замечания: ${found.length}`, openAll))];
}
