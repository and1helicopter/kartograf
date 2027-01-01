/* ================= Arrays of placed objects: in a line, in a ring, in a grid, along a line, in an area ================= */
// The array keeps its settings and a sample; its members are ordinary placed objects that know their number. A change of
// the settings makes the members anew, except those with a place of their own.

const ARRAY_NAMES = {
  line: 'В ряд',
  ring: 'По кругу',
  grid: 'Сеткой',
  path: 'Вдоль линии',
  area: 'Внутри контура',
};
const ARRAY_FACES = {keep: 'Как у образца', along: 'Вдоль линии', out: 'От середины'};
const MOST_MEMBERS = 1000;
const membersOf = (id) => active.placed.filter(({array}) => array === id);

/** Three random numbers for a member. */
const slotDice = ({seed}, slot) => [...cellDice(slot, seed, 71), ...cellDice(slot, seed, 72)];

/** Places at equal steps along a line. @returns {{at: number[], way: number}[]} */
function stepsAlong(points, step, most) {
  const found = [];
  let rest = 0;
  for (let k = 1; k < points.length; k++) {
    const [a, b] = [points[k - 1], points[k]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!length) continue;
    const way = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    for (; rest <= length && found.length < most; rest += step)
      found.push({at: [0, 1].map((axis) => lerp(a[axis], b[axis], rest / length)), way});
    rest -= length;
  }
  return found;
}
/** The places of an array before the random part. @returns {{at: number[], way: number}[]} */
function arrayPlaces(array) {
  const {kind, x, y, count, rows, turn, ring} = array;
  const [step, rowStep, radius] = [array.step, array.rowStep, array.radius].map(
    (m) => m / mppNow(),
  );
  const way = turnOf(turn);
  const from = (point) => turnedPoint(point, way).map((v, axis) => v + [x, y][axis]);
  if (kind === 'line')
    return Array.from({length: count}, (_, k) => ({at: from([k * step, 0]), way: turn}));
  if (kind === 'grid')
    return Array.from({length: Math.min(MOST_MEMBERS, count * rows)}, (_, k) => ({
      at: from([(k % count) * step, Math.floor(k / count) * rowStep]),
      way: turn,
    }));
  if (kind === 'ring')
    return Array.from({length: count}, (_, k) => {
      const angle = turn + (360 * k) / count;
      const [cos, sin] = turnOf(angle);
      return {at: [x + cos * radius, y + sin * radius], way: angle + 90, out: angle};
    });
  if (!ring) return [];
  if (kind === 'path') return stepsAlong(ring, step, MOST_MEMBERS);
  return placesInside(ring, step, way, turn);
}
/** A grid over the outline, of which the places inside stay. */
function placesInside(ring, step, way, turn) {
  const {x, y, span} = townBounds(ring);
  const half = Math.ceil((span * 0.75) / step);
  const places = [];
  for (let row = -half; row <= half; row++)
    for (let column = -half; column <= half && places.length < MOST_MEMBERS; column++) {
      const [dx, dy] = turnedPoint([column * step, row * step], way);
      if (pointInPoly(x + dx, y + dy, ring)) places.push({at: [x + dx, y + dy], way: turn});
    }
  return places;
}
/** @returns {{x: number, y: number, turn: number, scale: number}[]} by the number of the member */
function arraySlots(array) {
  const {facing, spread, turnSpread, sizeSpread, sample} = array;
  const edge = N - POI_EDGE;
  const cells = spread / mppNow();
  const places = arrayPlaces(array);
  const middle = [0, 1].map(
    (axis) => places.reduce((sum, {at}) => sum + at[axis], 0) / (places.length || 1),
  );
  return places.map(({at, way, out}, slot) => {
    const [east, south, angle, size] = slotDice(array, slot).map((v) => v * 2 - 1);
    const away = out ?? (Math.atan2(at[1] - middle[1], at[0] - middle[0]) * 180) / Math.PI;
    const base = {keep: sample.turn, along: way, out: away + 90}[facing];
    return {
      x: roundPlace(clamp(at[0] + east * cells, 0, edge)),
      y: roundPlace(clamp(at[1] + south * cells, 0, edge)),
      turn: roundTurn(base + angle * turnSpread),
      scale: clamp(+(sample.scale * (1 + size * sizeSpread)).toFixed(4), 0.01, 100),
    };
  });
}

/* ---------- making and changing ---------- */

const SAMPLE_OUT = ['id', 'uid', 'name', 'x', 'y', 'array', 'slot', 'isOwnPlace', 'cuts', 'folder'];
/** What a member looks like, without its own place. */
function sampleOf(record) {
  const sample = structuredClone(record);
  for (const field of SAMPLE_OUT) delete sample[field];
  return {...sample, name: 'sample'};
}
/**
 * Makes the members anew, inside a step. Those with a place of their own and the locked ones stay.
 * @returns {{made: number, kept: number}}
 */
function rebuildArray(array) {
  const members = membersOf(array.id);
  const isKept = (record) => record.isOwnPlace || isRecordLocked('placed', record);
  const kept = new Map(members.filter(isKept).map((record) => [record.slot, record]));
  const old = new Map(members.filter((record) => !isKept(record)).map((one) => [one.slot, one]));
  const slots = arraySlots(array);
  slots.forEach((place, slot) => {
    if (kept.has(slot)) return;
    const before = old.get(slot);
    old.delete(slot);
    const {name: _, ...look} = structuredClone(array.sample);
    if (before) {
      for (const field of ['model', 'size', 'colour', 'parts', 'component', 'version', 'overrides'])
        delete before[field];
      Object.assign(before, look, place);
      return;
    }
    const record = {id: newStructureId(), name: '', ...look, ...place, array: array.id, slot};
    record.name = freePlacedName(tr(placedKind(record)));
    active.placed.push(record);
  });
  if (old.size) {
    dropRecords(placedRefs([...old.values()]));
    dropPlacedLinks();
  }
  return {made: slots.length - kept.size, kept: kept.size};
}
/** Whether the members of an array fit into the document. */
function hasRoomForArray(array) {
  const slots = arrayPlaces(array).length;
  if (slots) return hasRoomForPlaced(Math.max(0, slots - membersOf(array.id).length));
  showBlock(null, {reason: 'Для такого массива нужна линия или контур: выберите их в списке'});
  return false;
}

/** @param {PlacedObject} record becomes the first member @param {string} kind of ARRAY_NAMES */
function makeArray(record, kind) {
  const refs = placedRefs([record]);
  if (!mayEdit() || !mayChangeRefs(refs) || !mayAddTo('placed')) return;
  if (active.arrays.length >= MAX_ARRAYS) {
    showBlock(null, {reason: ID_LISTS.arrays.over});
    return;
  }
  const [width, , depth] = sizeOfPlaced(record);
  const step = roundMetres(Math.max(width, depth) + 3);
  const line = ['path', 'area'].includes(kind) ? nearestLine(record, kind) : null;
  const array = {
    ...{
      id: newStructureId(),
      name: freeStructureWord(
        tr(ARRAY_NAMES[kind]),
        active.arrays.map(({name}) => name),
      ),
    },
    ...{kind, count: kind === 'grid' ? 3 : 5, rows: 3, step, rowStep: step},
    ...{radius: roundMetres(step * 1.2), turn: 0, facing: 'keep', spread: 0, turnSpread: 0},
    ...{sizeSpread: 0, seed: 1, sample: sampleOf(record), x: record.x, y: record.y},
    ...(line && {ring: line.pts}),
  };
  if (kind === 'ring') array.facing = 'out';
  if (kind === 'path') array.facing = 'along';
  if (!hasRoomForArray(array)) return;
  pushUndo();
  active.arrays.push(array);
  if (line) dropRecords(refs);
  else Object.assign(record, {array: array.id, slot: 0});
  rebuildArray(array);
  moreOpen.objectArray = true;
  const [first] = membersOf(array.id);
  putSelection(placedRefs([first]));
  placedChanged();
}
function changeArray(array, change) {
  const next = {...array, ...change};
  const members = placedRefs(membersOf(array.id));
  if (!mayEdit() || !mayChangeRefs(members) || !hasRoomForArray(next)) {
    renderToolBody();
    return;
  }
  const [selected] = selectedRefs();
  pushUndo();
  Object.assign(array, next);
  const {kept} = rebuildArray(array);
  const left = membersOf(array.id);
  if (!left.includes(selected?.record)) putSelection(placedRefs(left.slice(0, 1)));
  placedChanged();
  if (kept) toast(`${tr('Остались на своих местах')}: ${kept}`);
}
/** Takes members out of their array: they stay where they are. */
function leaveArray(refs) {
  changePlaced(refs, 'Отсоединить от массива', (record) => {
    for (const field of ['array', 'slot', 'isOwnPlace']) delete record[field];
  });
  active.arrays = active.arrays.filter(({id}) => membersOf(id).length);
}

/**
 * Members that were moved by hand keep their places; an array that was moved as a whole goes along.
 * @param {Ref[]} refs @param {?ObjectMove} move null when it was no simple move
 */
function followArrays(refs, move) {
  const moved = new Map();
  for (const {record} of refs)
    if (record.array) moved.set(record.array, [...(moved.get(record.array) || []), record]);
  for (const [id, records] of moved) {
    const array = arrayById(id);
    if (!array) continue;
    const isWhole = records.length === membersOf(id).length && records.length > 1;
    if (!isWhole || !move || move.scale) {
      for (const record of records) record.isOwnPlace = true;
      continue;
    }
    const way = turnOf(move.turn || 0);
    const [px, py] = move.pivot;
    const put = ([x, y]) => {
      const [dx, dy] = turnedPoint([x - px, y - py], way);
      return [px + dx, py + dy].map((v, axis) => roundPlace(v + (move.shift?.[axis] || 0)));
    };
    [array.x, array.y] = put([array.x, array.y]);
    if (array.ring) array.ring = array.ring.map(put);
    array.turn = roundTurn(array.turn + (move.turn || 0));
    array.sample.turn = roundTurn(array.sample.turn + (move.turn || 0));
    if (move.rise && array.sample.isOnSurface)
      array.sample.lift = roundMetres(array.sample.lift + move.rise);
  }
}

/* ---------- lines and outlines of the map ---------- */

/** What an array can follow. @returns {{name: string, pts: number[][]}[]} */
function linesForArray(kind) {
  const lists = objectLists();
  const wanted =
    kind === 'path' ? ['roads', 'rivers', 'cliffs'] : ['plots', 'zones', 'vegZones', 'lakes'];
  const found = wanted.flatMap((list) =>
    lists[list].map((record) => ({
      name: recordName(list, record),
      pts: recordOutline(list, record),
    })),
  );
  if (kind === 'path')
    found.push(
      ...(active.guides || []).map(({name, pts}) => ({name, pts: pts.map(([x, y]) => [x, y])})),
    );
  return found
    .filter(({pts}) => pts.length > (kind === 'path' ? 1 : 2))
    .map(({name, pts}) => ({name, pts: pts.map(([x, y]) => [x, y])}));
}
function nearestLine({x, y}, kind) {
  const away = ({pts}) =>
    kind === 'area' && pointInPoly(x, y, pts)
      ? -1
      : Math.min(...pts.slice(1).map((b, k) => distToSeg(x, y, pts[k][0], pts[k][1], b[0], b[1])));
  return linesForArray(kind).sort((a, b) => away(a) - away(b))[0] || null;
}

/* ---------- «Свойства» ---------- */

function arrayMakers(record) {
  return [
    hintLine(
      'Объект станет первым в массиве. Остальные повторят его вид; настройки можно менять потом.',
    ),
    buttonRow(
      ...Object.entries(ARRAY_NAMES).map(([kind, name]) =>
        cardButton(`array-${kind}`, name, () => makeArray(record, kind), {
          blocked:
            ['path', 'area'].includes(kind) && !linesForArray(kind).length
              ? kind === 'path'
                ? 'На карте нет дорог, рек и направляющих'
                : 'На карте нет участков и областей'
              : '',
        }),
      ),
    ),
  ];
}
function arrayFields(array) {
  const {kind} = array;
  const whole = (v) => clamp(Math.round(v), 1, MOST_MEMBERS);
  const length = (v) => clamp(v, 0.1, 1e5);
  const field = (key, label, read, factor = 1) =>
    sumRow(`array-${key}`, label, array[key] * factor, (value) =>
      changeArray(array, {[key]: read(value / factor)}),
    );
  const hasCount = ['line', 'ring', 'grid'].includes(kind);
  return [
    hasCount && field('count', kind === 'grid' ? 'В ряду' : 'Сколько', whole),
    kind === 'grid' && field('rows', 'Рядов', whole),
    kind !== 'ring' && field('step', 'Шаг, м', length),
    kind === 'grid' && field('rowStep', 'Между рядами, м', length),
    kind === 'ring' && field('radius', 'Радиус, м', length),
    kind !== 'path' && field('turn', 'Поворот массива, °', roundTurn),
    field('spread', 'Разброс места, м', (v) => clamp(v, 0, 1e4)),
    field('turnSpread', 'Разброс поворота, °', (v) => clamp(v, 0, 180)),
    field('sizeSpread', 'Разброс размера, %', (v) => clamp(v, 0, 0.9), 100),
  ].filter(Boolean);
}
function lineChoice(array) {
  const lines = linesForArray(array.kind);
  const select = document.createElement('select');
  select.add(areaOption('', 'Как сейчас'));
  lines.forEach(({name}, k) => select.add(areaOption(String(k), name, true)));
  select.onchange = () => select.value && changeArray(array, {ring: lines[+select.value].pts});
  return labelledField('arrayLine', 'Взять форму у объекта карты', select);
}
function arraySettings(array, refs) {
  const members = membersOf(array.id);
  const own = members.filter(({isOwnPlace}) => isOwnPlace);
  const isAllOwn = refs.every(({record}) => record.isOwnPlace);
  const pin = () =>
    changePlaced(refs, 'Закрепить место', (record) => {
      if (isAllOwn) delete record.isOwnPlace;
      else record.isOwnPlace = true;
    });
  return [
    makeElement(
      'p',
      'hint mono',
      `${tr('Объектов')}: ${members.length} · ${tr('со своим местом')}: ${own.length}`,
    ),
    gridOf(arrayFields(array)),
    choiceRow(
      'arrayFacing',
      'Куда повёрнуты',
      Object.entries(ARRAY_FACES),
      array.facing,
      (facing) => changeArray(array, {facing}),
    ),
    ['path', 'area'].includes(array.kind) && lineChoice(array),
    buttonRow(
      cardButton('arraySeed', 'Другой разброс', () =>
        changeArray(array, {seed: (array.seed % 1e6) + 1}),
      ),
      cardButton('arrayLook', 'Взять вид у этого', () =>
        changeArray(array, {
          sample: {...sampleOf(refs[0].record), turn: array.sample.turn, scale: array.sample.scale},
        }),
      ),
    ),
    buttonRow(
      cardButton('arrayPin', 'Закрепить место', pin, {
        isOn: isAllOwn,
        title: 'Изменение настроек массива не сдвинет этот объект',
      }),
      cardButton('arrayLeave', 'Отсоединить этот', () => leaveArray(refs)),
      cardButton('arrayBreak', 'Отсоединить все', () => leaveArray(placedRefs(members))),
    ),
  ];
}
/** @param {Ref[]} refs placed ones */
function arraySection(refs) {
  const [{record}] = refs;
  const array = record.array ? arrayById(record.array) : null;
  const isOneArray = array && refs.every((ref) => ref.record.array === array.id);
  if (refs.length > 1 && !isOneArray) return [];
  return [
    objectSection('objectArray', array ? `Массив: ${tr(ARRAY_NAMES[array.kind])}` : 'Массив', () =>
      array ? arraySettings(array, refs) : arrayMakers(record),
    ),
  ];
}
