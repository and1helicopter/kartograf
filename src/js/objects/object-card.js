/* ================= «Свойства» of placed objects: place, turn, height, support and look ================= */
/** A folded block of the card that remembers whether it was open. @param {() => (HTMLElement|null)[]} build */
function objectSection(key, title, build) {
  const section = foldedSection(key, title, () => build().filter(Boolean));
  section.classList.add('objectsection');
  section.addEventListener('toggle', () => (moreOpen[key] = section.open));
  return section;
}

/** @param {PlacedObject} record @param {string[]} own how it stands @returns {string[][]} */
function placedFacts(record, own) {
  const [w, h, d] = sizeOfPlaced(record);
  return [
    ['Что это', placedKind(record), !!record.component],
    ['Размер', `${metresText(w)} × ${metresText(d)} × ${metresText(h)}`],
    own,
  ];
}
/** Width, height and depth as they stand on the map. */
function sizeOfPlaced(record) {
  const {box, height} = shapeOfPlaced(record);
  return [box[2] - box[0], height, box[3] - box[1]].map((side) => side * record.scale);
}

/* ---------- something shown over the map until it is done or left ---------- */

/** @type {?{key: string, record: object, marks: (project: Function) => object[]}} */
let objectPreview = null;
function showObjectPreview(preview) {
  objectPreview = preview;
  followObjectFrame();
}
function hasObjectWork() {
  if (objectPreview && !selectedRefs().some(({record}) => record === objectPreview.record))
    objectPreview = null;
  return !!objectPreview || !!groveInWork() || !!townInWork();
}
const workMarks = (project) => [
  ...(hasObjectWork() && objectPreview ? objectPreview.marks(project) : []),
  ...(groveInWork() ? groveMarks(project) : []),
  ...(townInWork() ? townMarks(project) : []),
];

/* ---------- one object ---------- */

const onePlaced = (refs, label, change) => changePlaced(refs, label, change);

/** The numbers of one object. */
function placeRows(refs, record) {
  const mpp = mppNow();
  const moveTo = (field) => (metres) =>
    shiftRefs(refs, {
      shift: field === 'x' ? [metres / mpp - record.x, 0] : [0, metres / mpp - record.y],
    });
  return [
    gridOf([
      sumRow('placedX', 'X, м', record.x * mpp, moveTo('x')),
      sumRow('placedY', 'Y, м', record.y * mpp, moveTo('y')),
      sumRow('placedTurn', 'Поворот, °', record.turn, (turn) =>
        onePlaced(refs, 'Повернуть', (one) => (one.turn = roundTurn(turn))),
      ),
      sumRow('placedScale', 'Масштаб', record.scale, (scale) =>
        onePlaced(refs, 'Изменить масштаб', (one) => (one.scale = clamp(scale, 0.01, 100))),
      ),
      sumRow('placedLift', 'Над опорой, м', liftOfPlaced(record), (lift) =>
        onePlaced(refs, 'Изменить высоту', (one) => setLift(one, clamp(lift, -H_MAX, H_MAX))),
      ),
    ]),
  ];
}

/** How objects stand: for one and for several at once. */
function supportRows(refs) {
  const records = refs.map(({record}) => record);
  const areOnSurface = records.every(({isOnSurface}) => isOnSurface);
  const axes = new Set(records.map(({axis}) => axis));
  const axis = axes.size === 1 ? [...axes][0] : '';
  const choices = [
    ...(axis ? [] : [['', 'Разная']]),
    ['upright', 'Вертикально'],
    ['normal', 'По наклону земли'],
    ...(axis === 'pad' ? [['pad', 'На площадке']] : []),
  ];
  return [
    buttonRow(
      cardButton('placedToGround', 'На землю', () => changePlaced(refs, 'На землю', putOnGround), {
        title: 'Один раз опустить или поднять до земли',
      }),
      cardButton(
        'placedOnSurface',
        'По поверхности',
        () => changePlaced(refs, 'По поверхности', (one) => setOnSurface(one, !areOnSurface)),
        {isOn: areOnSurface, title: 'Высота следует за землёй, когда меняется она или место'},
      ),
    ),
    choiceRow('placedAxis', 'Ось', choices, axis, (next) => {
      if (next) changePlaced(refs, 'Изменить ось', (one) => (one.axis = next));
    }),
  ];
}

function lookRows(refs, record) {
  if (!record.model) return [];
  const size = record.size || MODELS[record.model].size;
  const names = ['Ширина, м', 'Высота, м', 'Глубина, м'];
  const put = (k) => (side) =>
    onePlaced(refs, 'Изменить размер', (one) => {
      const next = [...(one.size || MODELS[one.model].size)];
      next[k] = clamp(side, 0.1, MAX_OBJECT_SIDE);
      one.size = next;
    });
  return [
    gridOf([0, 2, 1].map((k) => sumRow(`placedSize${k}`, names[k], size[k], put(k)))),
    colourRow('placedColour', record.colour || MODELS[record.model].colour, (colour) =>
      onePlaced(refs, 'Изменить цвет', (one) => (one.colour = colour)),
    ),
  ];
}
function colourRow(id, colour, change) {
  const input = document.createElement('input');
  Object.assign(input, {type: 'color', value: colour});
  input.onchange = () => change(input.value);
  return labelledField(id, 'Цвет', input);
}

/* ---------- «Подготовить площадку» ---------- */

const padDraft = {margin: 3, level: null};
/** What the pad would do. @returns {{pts: number[][], level: number, cut: number, fill: number, cells: number}} */
function padPlan(record) {
  const pts = placedOutline(record);
  const mpp = mppNow();
  const margin = Math.max(0.8, padDraft.margin / mpp);
  const [xs, ys] = [0, 1].map((axis) => pts.map((place) => place[axis]));
  const range = (values) => [
    clamp(Math.floor(Math.min(...values) - margin - 1), 0, N - 1),
    clamp(Math.ceil(Math.max(...values) + margin + 1), 0, N - 1),
  ];
  const [[x0, x1], [y0, y1]] = [range(xs), range(ys)];
  const cells = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const isInside = pointInPoly(x + 0.5, y + 0.5, pts);
      const away = isInside ? 0 : distToPolyEdge(x + 0.5, y + 0.5, pts) / margin;
      if (away < 1) cells.push({height: elev[y * N + x], away});
    }
  const inside = cells.filter(({away}) => !away).map(({height}) => height);
  inside.sort((a, b) => a - b);
  const middle = inside.length ? inside[inside.length >> 1] : mapGroundAt(record.x, record.y);
  const level = padDraft.level ?? Math.round(middle * 4) / 4;
  let [cut, fill] = [0, 0];
  for (const {height, away} of cells) {
    const change = (level - height) * (1 - smooth(away)) * mpp * mpp;
    if (change > 0) fill += change;
    else cut -= change;
  }
  return {pts, level, cut, fill, cells: inside.length};
}
const volumeText = (cubic) => `${Math.round(cubic).toLocaleString('ru-RU')} м³`;

/** The pad and its slopes as lines over the view. */
function padMarks(record, project) {
  const {pts, level} = padPlan(record);
  const more = padDraft.margin / mppNow();
  const wide = pts.map(([x, y]) => {
    const [dx, dy] = [x - record.x, y - record.y];
    const share = 1 + more / (Math.hypot(dx, dy) || 1);
    return [record.x + dx * share, record.y + dy * share];
  });
  const lines = [frameMark('pad', pathOf(pts.map((place) => project(place, heightIn3D(level)))))];
  const rim = wide.map((place) => project(place, shownGroundAt(...place)));
  return [...lines, frameMark('padrim', pathOf(rim))];
}
function preparePad(record) {
  const ref = {list: 'placed', record};
  if (!mayEdit() || !mayChangeRefs([ref]) || !mayChangeHeights()) return;
  const {pts, level, cells} = padPlan(record);
  if (!cells) {
    showBlock(null, {
      reason: `Одна клетка этой карты — ${fmtLen(mppNow())}: она больше объекта. Откройте регион, там земля подробнее`,
    });
    return;
  }
  pushUndo();
  applyPlot({pts, margin: padDraft.margin, flatten: true, fixedLevel: level});
  record.axis = 'pad';
  if (!record.isOnSurface) record.base = level;
  else record.lift = 0;
  objectPreview = null;
  padDraft.level = null;
  placedChanged();
  if (isSceneShown() && T3) build3D(true);
}
function padSection(record) {
  return objectSection('objectPad', 'Подготовить площадку', () => {
    const {level, cut, fill, cells} = padPlan(record);
    showObjectPreview({
      ...{key: 'pad', record},
      marks: (project) => padMarks(record, project),
    });
    const again = () => renderToolBody();
    return [
      hintLine(
        'Земля под объектом выравнивается, вокруг остаётся откос. Контур на карте показывает, что изменится. Отмена вернёт и землю, и объект.',
      ),
      gridOf([
        sumRow('padLevel', 'Уровень, м', level, (metres) => {
          padDraft.level = clamp(metres, -H_MAX, H_MAX);
          again();
        }),
        sumRow('padMargin', 'Откос, м', padDraft.margin, (metres) => {
          padDraft.margin = clamp(metres, 0, 200);
          again();
        }),
      ]),
      makeElement(
        'p',
        'hint mono',
        cells
          ? `${tr('Срезать')} ${volumeText(cut)} · ${tr('насыпать')} ${volumeText(fill)}`
          : tr('Клетка карты больше объекта: площадка здесь не получится'),
      ),
      buttonRow(
        cardButton('padApply', 'Выровнять землю', () => preparePad(record)),
        cardButton('padLeave', 'Не менять', () => {
          moreOpen.objectPad = false;
          padDraft.level = null;
          objectPreview = null;
          renderToolBody();
        }),
      ),
    ];
  });
}

/* ---------- the card ---------- */

/** What is moved with the mouse, for those who do not know it yet. */
const handleHint = () =>
  hintLine(
    'Тяните сам объект, чтобы двигать; круглую ручку — чтобы повернуть; квадраты — чтобы изменить размер; крест — точка поворота. Во время движения можно набрать число, X и Y держат направление, Esc возвращает на место.',
  );

/** @param {Ref[]} refs @returns {HTMLElement[]} */
function placedSections(refs) {
  const placed = refs.filter(({list}) => list === 'placed');
  followObjectFrame();
  if (!placed.length) {
    setSeriesSight(null);
    return refs.some(isMovable) ? [arrangeSection(refs)] : [];
  }
  if (placed.length === 1 && refs.length === 1) {
    const [{record}] = placed;
    return [
      handleHint(),
      ...troubleNote(record),
      ...placeRows(placed, record),
      ...supportRows(placed),
      objectSection('objectLook', 'Размер и цвет', () =>
        record.model
          ? lookRows(placed, record)
          : [hintLine('Размеры частей меняются в разделе «Серия и варианты».')],
      ),
      padSection(record),
      ...commonSections(refs, placed),
    ];
  }
  return [handleHint(), ...supportRows(placed), ...commonSections(refs, placed)];
}
/** What one object and several have alike. */
const commonSections = (refs, placed) => [
  ...seriesSections(placed),
  arrangeSection(refs),
  ...arraySection(placed),
  ...cutsSection(placed),
];
