/* ================= Several objects together: shift, mirror, align, distribute, repeat, copy a transform, replace ================= */
/** What the fields of «Расположение» hold until they are used. */
const groupDraft = {x: 0, y: 0, turn: 0, scale: 1};
/** @type {?{turn: number, scale: number, axis: string, isOnSurface: boolean, lift: number, isMirrored: boolean}} */
let copiedTransform = null;

/** The chosen directions as two lines over the map. @returns {number[][]} */
const axesOf = (refs) => {
  const main = refs.find(isMovable);
  const [cos, sin] = turnOf(main ? axesTurn(main) : 0);
  return [
    [cos, sin],
    [-sin, cos],
  ];
};

function shiftByFields(refs) {
  const [east, south] = axesOf(refs);
  const [x, y] = [groupDraft.x, groupDraft.y].map((metres) => metres / mppNow());
  const move = {shift: [0, 1].map((axis) => east[axis] * x + south[axis] * y)};
  lastTransform = move;
  shiftRefs(refs, move);
}
function turnByField(refs) {
  lastTransform = {turn: groupDraft.turn};
  shiftRefs(refs, lastTransform, 'Повернуть');
}
function scaleByField(refs) {
  lastTransform = {scale: clamp(groupDraft.scale, 0.05, 20)};
  shiftRefs(refs, lastTransform, 'Изменить масштаб');
}
function repeatTransform(refs) {
  const {pivot: _, ...move} = lastTransform;
  shiftRefs(refs, move, 'Повторить');
}

/** @param {boolean} isAcross the line of the mirror goes along the second axis: left and right change places */
function mirrorRefs(refs, isAcross) {
  const pivot = pivotOf(refs.filter(isMovable));
  const way = axesOf(refs)[isAcross ? 1 : 0];
  const line = (Math.atan2(way[1], way[0]) * 180) / Math.PI;
  changeMovable(refs, 'Отразить', (free) => {
    for (const {list, record} of free) {
      const [dx, dy] = [record.x - pivot[0], record.y - pivot[1]];
      const along = dx * way[0] + dy * way[1];
      record.x = roundPlace(clamp(pivot[0] + 2 * along * way[0] - dx, 0, N - POI_EDGE));
      record.y = roundPlace(clamp(pivot[1] + 2 * along * way[1] - dy, 0, N - POI_EDGE));
      if (list !== 'placed') continue;
      record.turn = roundTurn(2 * line - record.turn + 180);
      if (record.isMirrored) delete record.isMirrored;
      else record.isMirrored = true;
    }
    followArrays(free, null);
  });
}

/** How far an object reaches along a direction, in cells. @returns {number[]} from, to */
function reachAlong({list, record}, way) {
  const at = recordOutline(list, record).map(([x, y]) => x * way[0] + y * way[1]);
  return [Math.min(...at), Math.max(...at)];
}
const pushAlong = (record, way, cells) => {
  record.x = roundPlace(clamp(record.x + way[0] * cells, 0, N - POI_EDGE));
  record.y = roundPlace(clamp(record.y + way[1] * cells, 0, N - POI_EDGE));
};
/** @param {number} axis 0 or 1 of the chosen directions @param {number} share 0: to the start, 0.5: middles, 1: to the end */
function alignRefs(refs, axis, share) {
  const way = axesOf(refs)[axis];
  changeMovable(refs, 'Выровнять', (free) => {
    const spans = free.map((ref) => reachAlong(ref, way));
    const [from, to] = [Math.min(...spans.map(([a]) => a)), Math.max(...spans.map(([, b]) => b))];
    free.forEach(({record}, k) => {
      const [a, b] = spans[k];
      pushAlong(record, way, lerp(from, to, share) - lerp(a, b, share));
    });
    followArrays(free, null);
  });
}
/** The same gap between neighbours; the outer two stay. */
function distributeRefs(refs, axis) {
  const way = axesOf(refs)[axis];
  changeMovable(refs, 'Распределить', (free) => {
    const row = free
      .map((ref) => ({ref, span: reachAlong(ref, way)}))
      .sort((a, b) => a.span[0] + a.span[1] - b.span[0] - b.span[1]);
    const filled = row.reduce((sum, {span}) => sum + span[1] - span[0], 0);
    const gap = (row.at(-1).span[1] - row[0].span[0] - filled) / Math.max(1, row.length - 1);
    let at = row[0].span[0];
    for (const {ref, span} of row) {
      pushAlong(ref.record, way, at - span[0]);
      at += span[1] - span[0] + gap;
    }
    followArrays(free, null);
  });
}

function copyTransform({record}) {
  const {turn, scale, axis, isOnSurface, isMirrored} = record;
  copiedTransform = {turn, scale, axis, isOnSurface, isMirrored, lift: liftOfPlaced(record)};
  renderToolBody();
  toast('Поворот, масштаб и опора скопированы');
}
const pasteTransform = (refs) =>
  changePlaced(refs, 'Вставить преобразование', (record) => {
    const {turn, scale, axis, isOnSurface, isMirrored, lift} = copiedTransform;
    Object.assign(record, {turn, scale, axis: axis === 'pad' ? 'upright' : axis});
    if (isMirrored) record.isMirrored = true;
    else delete record.isMirrored;
    setOnSurface(record, isOnSurface);
    setLift(record, lift);
  });

/** Another model in the place of each object. @param {string} choice a model, or «series:» and an id */
function replaceModels(refs, choice) {
  const series = choice.startsWith('series:') ? componentById(choice.slice(7)) : null;
  changePlaced(refs, 'Заменить модель', (record) => {
    for (const field of [
      'parts',
      'size',
      'colour',
      'overrides',
      'component',
      'version',
      'openings',
    ])
      delete record[field];
    if (series) toSeries(record, series);
    else record.model = choice;
  });
}

/* ---------- «Свойства» ---------- */

function replaceRow(refs) {
  const select = document.createElement('select');
  select.add(areaOption('', 'Выберите модель'));
  for (const [id, {name}] of Object.entries(MODELS)) select.add(areaOption(id, name));
  for (const {id, name} of active.components) select.add(areaOption(`series:${id}`, name, true));
  select.onchange = () => select.value && replaceModelsAsked(refs, select.value);
  return labelledField('placedReplace', 'Заменить модель, место и поворот останутся', select);
}
function groupFields(refs) {
  const field = (key, label) =>
    sumRow(`group-${key}`, label, groupDraft[key], (value) => (groupDraft[key] = value));
  return [
    choiceRow('objectAxes', 'Направления', Object.entries(OBJECT_AXES_OF), axesKind, (kind) => {
      axesKind = kind;
    }),
    gridOf([
      field('x', 'Вдоль X, м'),
      field('y', 'Вдоль Y, м'),
      field('turn', 'Повернуть на, °'),
      field('scale', 'Масштаб ×'),
    ]),
    buttonRow(
      cardButton('groupShift', 'Сдвинуть', () => shiftByFields(refs)),
      cardButton('groupTurn', 'Повернуть', () => turnByField(refs)),
      cardButton('groupScale', 'Изменить масштаб', () => scaleByField(refs)),
      cardButton('groupRepeat', 'Повторить последнее', () => repeatTransform(refs), {
        blocked: lastTransform ? '' : 'Ещё ничего не двигали',
      }),
    ),
  ];
}
function alignButtons(refs, isMany, isRow) {
  const few = isMany ? '' : 'Выделите несколько объектов';
  const fewer = isRow ? '' : 'Выделите хотя бы три объекта';
  const names = [
    ['К началу', 'К середине', 'К концу'],
    ['Вдоль X', 'Вдоль Y'],
  ];
  return [0, 1].flatMap((axis) => [
    heading(names[1][axis]),
    buttonRow(
      ...names[0].map((name, k) =>
        cardButton(`align-${axis}-${k}`, name, () => alignRefs(refs, axis, k / 2), {blocked: few}),
      ),
      cardButton(`spread-${axis}`, 'Поровну', () => distributeRefs(refs, axis), {
        blocked: fewer,
        title: 'Одинаковые промежутки между соседями',
      }),
    ),
  ]);
}
/** @param {Ref[]} refs everything that is selected */
function arrangeSection(refs) {
  return objectSection('objectArrange', 'Расположение', () => {
    const {movable, baked} = splitMovable(refs);
    const placed = movable.filter(({list}) => list === 'placed');
    return [
      baked > 0 && hintLine(`Форма в земле, их это не сдвинет: ${baked}`),
      ...groupFields(refs),
      buttonRow(
        cardButton('mirrorAcross', 'Отразить слева направо', () => mirrorRefs(refs, true)),
        cardButton('mirrorAlong', 'Отразить сверху вниз', () => mirrorRefs(refs, false)),
      ),
      ...alignButtons(refs, movable.length > 1, movable.length > 2),
      placed.length > 0 && heading('Преобразование и модель'),
      placed.length > 0 &&
        buttonRow(
          cardButton('transformCopy', 'Скопировать', () => copyTransform(placed[0])),
          cardButton('transformPaste', 'Вставить', () => pasteTransform(placed), {
            blocked: copiedTransform ? '' : 'Сначала скопируйте преобразование другого объекта',
          }),
        ),
      placed.length > 0 && replaceRow(placed),
    ];
  });
}
