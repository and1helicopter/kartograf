/* ================= «Свойства»: live cuts of an object ================= */
/** What the next cut will be. @type {{cutter: string, kind: string}} */
const cutDraft = {cutter: '', kind: 'minus'};
const MOST_CUT_CHOICES = 30;

/** Objects whose ground an object shares, the ones that it may be cut by. */
function cutNeighbours(record) {
  const known = new Set((record.cuts || []).map(({cutter}) => cutter));
  return active.placed
    .filter((one) => one !== record && !known.has(one.id) && hullMeeting(record, one))
    .slice(0, MOST_CUT_CHOICES);
}
const userText = (tag, className, text) => {
  const element = makeElement(tag, className, text);
  element.dataset.noi18n = '';
  return element;
};
function cutStatus({cut, cutter, block, isTouching}) {
  if (!cutter) return 'Второго объекта больше нет';
  if (!cut.isEnabled) return 'Выключен: объекты просто перекрываются';
  if (block) return block;
  return isTouching ? 'Считается по текущим местам объектов' : 'Сейчас объекты не пересекаются';
}

function cutRow(target, report, k) {
  const {cut, cutter} = report;
  const row = makeElement('div', 'objectrow');
  const isOn = checkRow(`cutOn${k}`, '', cut.isEnabled, (isEnabled) =>
    changeCut(target, cut.id, 'Изменить срез', (one) => ({...one, isEnabled})),
  );
  isOn.append(userText('b', '', `${tr(CUT_NAMES[cut.kind || 'minus'])}: ${cutter?.name || '—'}`));
  row.append(
    isOn,
    makeElement('small', '', cutStatus(report)),
    buttonRow(
      cardButton(`cutGo${k}`, 'Перейти', () => goToPlaced(cutter), {
        blocked: cutter ? '' : 'Второго объекта больше нет',
      }),
      cardButton(`cutFix${k}`, 'Зафиксировать геометрию', () => fixCut(target, report), {
        title: 'Вырез останется в объекте и перестанет следовать за вторым объектом',
      }),
      cardButton(`cutDrop${k}`, 'Удалить срез', () =>
        changeCut(target, cut.id, 'Удалить срез', () => null),
      ),
    ),
  );
  return row;
}
function openingRow(target, group, k) {
  const row = makeElement('div', 'objectrow');
  row.append(
    makeElement('b', '', `Зафиксированный вырез ${k + 1}`),
    buttonRow(cardButton(`openingDrop${k}`, 'Закрыть вырез', () => dropOpening(target, group))),
  );
  return row;
}

/** What an object cuts, and what follows from it. */
function cuttingRows(record) {
  const targets = targetsOf(record);
  if (!targets.length) return [];
  const isHeld = targets.some((one) => isRecordLocked('placed', one));
  return [
    makeElement('p', 'hint', 'Этот объект режет другие. Если его удалить, вырезы у них закроются.'),
    isHeld &&
      hintLine(
        'Среди них есть заблокированные: замок бережёт их данные, но живой вырез всё равно следует за этим объектом. Чтобы вырез не менялся, зафиксируйте геометрию.',
      ),
    ...targets.slice(0, 20).map((one, k) => {
      const row = makeElement('div', 'objectrow');
      const go = cardButton(`cutTarget${k}`, 'Перейти', () => goToPlaced(one));
      row.append(userText('b', '', one.name), go);
      return row;
    }),
  ];
}

const kindRow = () =>
  choiceRow('cutKind', 'Как резать', Object.entries(CUT_NAMES), cutDraft.kind, (kind) => {
    cutDraft.kind = kind;
    renderToolBody();
  });
const CUT_HINTS = {
  minus:
    'Второй объект вынимает своё место из этого. Крыша второго объекта режет как короб до конька.',
  common: 'От этого объекта останется только место внутри второго.',
  half: 'Плоскость проходит через середину второго объекта вдоль его ширины и убирает одну сторону. Поверните второй объект на 180°, чтобы убрать другую.',
};

function oneCutRows(record) {
  const near = cutNeighbours(record);
  if (!near.some(({id}) => id === cutDraft.cutter)) cutDraft.cutter = near[0]?.id || '';
  const {reports} = solidStateOf(record);
  const groups = [...new Set((record.openings || []).map(({group}) => group))];
  const select = document.createElement('select');
  for (const {id, name} of near) select.add(areaOption(id, name, true));
  select.value = cutDraft.cutter;
  select.onchange = () => (cutDraft.cutter = select.value);
  return [
    ...reports.map((report, k) => cutRow(record, report, k)),
    ...groups.map((group, k) => openingRow(record, group, k)),
    ...(near.length
      ? [
          labelledField('cutCutter', 'Чем резать', select),
          kindRow(),
          hintLine(CUT_HINTS[cutDraft.kind]),
          buttonRow(
            cardButton('cutAdd', 'Добавить срез', () =>
              addCut(record, placedById(cutDraft.cutter), cutDraft.kind),
            ),
          ),
        ]
      : [hintLine('Подвиньте другой объект так, чтобы он пересёк этот: он появится здесь.')]),
    ...cuttingRows(record),
  ];
}
/** Two objects: which of them cuts the other. */
function twoCutRows([a, b]) {
  const button = (target, cutter, id) => {
    const text = `${tr('Резать')} «${target.name}» ${tr('объектом')} «${cutter.name}»`;
    const made = cardButton(id, text, () => addCut(target, cutter, cutDraft.kind), {
      blocked: target.cuts?.some((cut) => cut.cutter === cutter.id) ? 'Такой срез уже есть' : '',
    });
    made.dataset.noi18n = '';
    return made;
  };
  return [
    kindRow(),
    hintLine(CUT_HINTS[cutDraft.kind]),
    buttonRow(button(a, b, 'cutFirst'), button(b, a, 'cutSecond')),
  ];
}
/** @param {Ref[]} refs placed ones */
function cutsSection(refs) {
  if (refs.length > 2) return [];
  const records = refs.map(({record}) => record);
  return [
    objectSection('objectCuts', 'Срезы', () =>
      records.length === 1 ? oneCutRows(records[0]) : twoCutRows(records),
    ),
  ];
}

/** «Срез» on the ribbon. */
function openCuts() {
  moreOpen.objectCuts = true;
  propsTab = 'selection';
  openProps();
  renderToolBody();
  document.querySelector('[data-more="objectCuts"]')?.scrollIntoView({block: 'nearest'});
}
function blockOfCuts() {
  const placed = selectedRefs().filter(({list}) => list === 'placed');
  return [1, 2].includes(placed.length)
    ? null
    : {reason: 'Выделите размещённый объект, который надо резать, или два объекта сразу'};
}
