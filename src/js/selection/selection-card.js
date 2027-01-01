/* ================= «Свойства» of what has no editor of its own, and of several objects at once ================= */
/** Kinds where one value can be given to all without a change of the ground. */
const SHARED_TYPES = {zones: () => ZONE_TYPES, plots: () => PLOT_TYPES};

const lineLength = (points) => {
  let length = 0;
  for (let k = 1; k < points.length; k++)
    length += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]);
  return length * mppNow();
};
function outlineArea(points) {
  const doubled = points.reduce((sum, [x, y], k) => {
    const [nextX, nextY] = points[(k + 1) % points.length];
    return sum + x * nextY - nextX * y;
  }, 0);
  return (Math.abs(doubled) / 2) * mppNow() ** 2;
}
const holesArea = ({holes = []}) => holes.reduce((sum, ring) => sum + outlineArea(ring), 0);
const areaText = (metres) =>
  metres >= 1e6 ? `${(metres / 1e6).toFixed(1)} км²` : `${(metres / 1e4).toFixed(1)} га`;

/** @param {Ref} ref @returns {string[][]} */
function itemFacts({list, record}) {
  const outline = recordOutline(list, record);
  const size = isClosedList(list)
    ? ['Площадь', areaText(outlineArea(outline) - holesArea(record))]
    : ['Длина', fmtLen(lineLength(outline))];
  const own = {
    rivers: () => ['Ширина', fmtLen(record.width)],
    roads: () => ['Ширина', fmtLen(record.width)],
    lakes: () => ['Уровень воды', `${Math.round(record.level)} м`],
    cliffs: () => ['Перепад', fmtLen(record.height)],
    canyons: () => ['Глубина', fmtLen(record.depth)],
    plots: () => ['Вид', recordType(list, record)],
    zones: () => ['Вид', recordType(list, record)],
    vegZones: () => ['Деревьев на гектар', String(Math.round(record.perHa))],
    placed: () => ['Опора', contactOf(record).text, true],
  }[list]();
  return list === 'placed' ? placedFacts(record, own) : [size, own];
}

/** @param {Ref[]} refs @returns {string[][]} what they are, and how many of them a change would reach */
function severalFacts(refs) {
  const counts = new Map();
  for (const {list} of refs) counts.set(list, (counts.get(list) || 0) + 1);
  const {free, locked} = splitLocked(refs);
  return [
    ...[...counts].map(([list, count]) => [OBJECT_KINDS[list].many, String(count)]),
    ['Можно изменить', String(free.length)],
    ['Заблокировано', String(locked.length)],
  ];
}

/** One type for all selected objects of a kind, in one step. The locked ones are left out and told about. */
function setSharedType(refs, type) {
  const changed = changeRefs(refs, {
    ...{action: 'type', value: type, done: 'Изменено'},
    label: `Изменить: ${splitLocked(refs).free.length}`,
    apply(free) {
      for (const {record} of free) record.type = type;
    },
  });
  if (!changed.length) renderToolBody(); // the field shows what the objects still have
}

function sharedTypeField(refs) {
  const [{list}] = refs;
  const field = document.createElement('label');
  field.className = 'field';
  const title = document.createElement('span');
  title.textContent = list === 'zones' ? 'Вид области' : 'Вид участка';
  const select = document.createElement('select');
  select.id = 'sharedType';
  const types = new Set(refs.map(({record}) => record.type));
  if (types.size > 1) select.add(new Option('Разные', '', true, true));
  for (const {id, name} of SHARED_TYPES[list]())
    select.add(new Option(name, id, false, types.size === 1 && types.has(id)));
  if (types.size > 1) select.options[0].disabled = true;
  select.onchange = () => setSharedType(refs, select.value);
  field.append(title, select);
  return field;
}

/** «Удалить: 3, заблокировано 2» */
function deleteLabel(refs) {
  const {free, locked} = splitLocked(refs);
  return locked.length
    ? `Удалить: ${free.length}, заблокировано ${locked.length}`
    : `Удалить: ${free.length}`;
}

/** @param {Ref[]} refs */
function fillSelectionCard(refs) {
  const parts = [];
  const isOneKind = refs.every(({list}) => list === refs[0].list);
  if (isOneKind && SHARED_TYPES[refs[0].list]) parts.push(sharedTypeField(refs));
  parts.push(
    ...batchSections(refs),
    ...areaSections(refs),
    ...areaBiomeButton(refs),
    ...riverSections(refs),
    ...roadSections(refs),
    ...lakeSections(refs),
    ...placedSections(refs),
    ...groveSections(refs),
    ...nameSections(refs),
  );
  const button = document.createElement('button');
  button.className = 'btn danger';
  button.id = 'dropSelected';
  button.textContent = refs.length > 1 ? deleteLabel(refs) : 'Удалить объект';
  button.onclick = () => deleteRefs(refs);
  parts.push(button);
  putKeepingFocus($('selectionBody'), parts);
}
