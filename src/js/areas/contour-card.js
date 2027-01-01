/* ================= «Свойства» of areas: the section of the outline and the border ================= */
/* ---------- outline ---------- */

function operationButtons(areas, refs) {
  const hasLine = refs.some(({list}) => LINES_THAT_CUT.includes(list));
  const needSecond = 'Выберите с Ctrl вторую область';
  return buttonRow(
    ...Object.entries(CONTOUR_OPS).map(([op, {name, note}]) => {
      const isCut = op === 'split' && areas.length === 1;
      const isTooMany = ['split', 'hole'].includes(op) && areas.length > 2;
      const blocked = isTooMany
        ? 'Для этого выберите две области'
        : areas.length < 2 && !isCut
          ? needSecond
          : '';
      const run = () => (isCut && !hasLine ? setContourMode('cut') : planContours(op, refs));
      return cardButton(`contour-${op}`, name, run, {blocked, title: note});
    }),
  );
}

/** What an operation would do, with the two answers. */
function planBox() {
  const box = makeElement('div', 'areaplan');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Предпросмотр');
  const text = makeElement('p', '', contourPlan.text);
  text.id = 'contourPlanText';
  text.dataset.noi18n = '';
  const apply = cardButton('contourApply', 'Применить', applyContourPlan);
  apply.classList.add('primary');
  box.append(
    makeElement('b', '', CONTOUR_OPS[contourPlan.op]?.name || 'Новая область'),
    text,
    buttonRow(apply, cardButton('contourCancel', 'Отменить', cancelContourPlan)),
  );
  return box;
}

function contoursPart(areas, refs) {
  const plan = livingPlan();
  const [main] = areas;
  const isSingle = refs.length === 1;
  const hasBelow = areasBelow(areas).length > 0;
  const title =
    areas.length > 1 ? makeElement('p', 'hint', `Главная область: «${areaName(main)}»`) : null;
  return [
    title,
    operationButtons(areas, refs),
    checkRow(
      'keepSources',
      'Оставить исходные области, результат сделать новым',
      contourChoice.keepsSources,
      (isOn) => {
        contourChoice.keepsSources = isOn;
        if (contourPlan && contourPlan.op !== 'similar')
          planContours(contourPlan.op, refs, contourPlan.line);
      },
    ),
    hasBelow
      ? choiceRow(
          'childChoice',
          'Дочерние области',
          Object.entries(CHILD_CHOICES),
          contourChoice.children,
          (choice) => {
            contourChoice.children = choice;
          },
        )
      : null,
    plan && plan.op !== 'similar' ? planBox() : null,
    ...(isSingle ? borderPart(main) : []),
    copyPart(areas),
  ];
}
function cutHint() {
  const box = makeElement('div', 'areaplan');
  box.append(
    makeElement(
      'p',
      '',
      'Щёлкайте по карте, чтобы провести разрез. Двойной щелчок или Enter закончит линию, Delete уберёт точку',
    ),
    buttonRow(
      cardButton('cutFinish', 'Показать результат', finishCut, {
        blocked: contourWork.line.length < 2 ? 'Поставьте хотя бы две точки линии разреза' : '',
      }),
      cardButton('cutCancel', 'Отменить', () => setContourMode('')),
    ),
  );
  return box;
}

function borderPart(record) {
  const isCutting = contourWork.mode === 'cut';
  const isEditing = contourWork.mode === 'points';
  return [
    isCutting ? cutHint() : null,
    buttonRow(
      cardButton('editPoints', 'Править точки', () => setContourMode(isEditing ? '' : 'points'), {
        isOn: isEditing,
      }),
      record.holes ? cardButton('dropHoles', 'Убрать отверстия', () => dropHoles(record)) : '',
    ),
    isEditing ? pointPart(record) : null,
    checkRow('borderLocked', 'Граница заблокирована', !!record.isBorderLocked, (isOn) =>
      setBorderLocked([record], isOn),
    ),
    checkRow(
      'borderShared',
      'Общая граница со всеми соседями',
      record.border === 'shared',
      (isOn) => setBorderShared(record, isOn),
    ),
  ];
}

/** The chosen point by numbers: the same can be done without the mouse. */
function pointPart(record) {
  const box = makeElement('div', 'areaplan');
  const vertices = allVertices(record);
  const point = chosenPoint(record);
  const at = point ? vertices.findIndex(({ring, k}) => ring === point.ring && k === point.k) : -1;
  const choose = (step) => {
    const {ring, k} =
      vertices[(Math.max(at, step > 0 ? -1 : 0) + step + vertices.length) % vertices.length];
    contourWork.point = {ring, k};
    needsDraw = true;
    renderToolBody();
  };
  box.append(
    makeElement(
      'p',
      '',
      point
        ? `Точка ${at + 1} из ${vertices.length}`
        : `Точек: ${vertices.length}. Тяните их по карте; кружок на линии добавляет точку, крестик двигает всю область`,
    ),
    buttonRow(
      cardButton('pointBefore', 'Предыдущая', () => choose(-1)),
      cardButton('pointNext', 'Следующая', () => choose(1)),
    ),
  );
  if (point) box.append(...chosenPointPart(record, point));
  box.append(
    numberRow('areaScale', 'Размер всей области, %', 100, (percent) => scaleArea(record, percent)),
  );
  return box;
}
function chosenPointPart(record, point) {
  const place = ringAt(record, point.ring)[point.k];
  const mpp = mppNow();
  const axisField = (axis, label) =>
    numberRow(`point-${'xy'[axis]}`, label, +(place[axis] * mpp).toFixed(1), (metres) => {
      const next = [...place];
      next[axis] = clamp(metres / mpp, 0, N);
      placeContourPoint(record, point, next);
    });
  const pair = makeElement('div', 'grid2');
  pair.append(axisField(0, 'От левого края, м'), axisField(1, 'От верхнего края, м'));
  return [
    pair,
    buttonRow(
      cardButton('pointAdd', 'Добавить после', () => addContourPoint(record, point)),
      cardButton('pointDrop', 'Удалить точку', () => removeContourPoint(record, point)),
      cardButton('pointLink', 'Связать отрезок с соседом', () => toggleEdgeLink(record, point), {
        isOn: isEdgeLinked(record, point),
        title: 'Отрезок до следующей точки будет двигаться в обеих областях',
      }),
    ),
  ];
}

function copyPart(areas) {
  const maps = otherMaps();
  if (!maps.length) return null;
  const select = document.createElement('select');
  select.add(areaOption('', 'Выберите карту'));
  maps.forEach((doc, k) => select.add(areaOption(String(k), docName(doc), true)));
  select.onchange = () => {
    const doc = maps[+select.value];
    if (select.value === '') return;
    select.value = '';
    copyAreasTo(areas, doc);
  };
  return labelledField('copyAreas', 'Скопировать на другую карту', select);
}
