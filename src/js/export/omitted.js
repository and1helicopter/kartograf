/* ================= Export: what the game does not get yet, in numbers ================= */
// The game files know old kinds of records only. What they do not carry is told where the archive is put together, so
// that nobody takes the scene in the game for the whole one.

/** @param {object} doc a map or a region @returns {number[]} numbers in the order of `OMITTED_WORDS` */
function omittedOf({placed = [], vegZones: groves = [], roads: lines = []}) {
  const isExported = (record) => !record.isExcluded;
  const [objects, groveList, roadList] = [placed, groves, lines].map((list) =>
    list.filter(isExported),
  );
  const count = (list, numberOf) => list.reduce((sum, one) => sum + numberOf(one), 0);
  const cutsOf = ({cuts = [], openings = []}) =>
    cuts.filter(({isEnabled}) => isEnabled).length + openings.length;
  return [
    objects.length,
    count(objects, cutsOf),
    count(groveList, groveEditCount),
    groveList.filter(({placement}) => placement).length,
    count(roadList, ({spans = []}) => spans.length),
    roadList.filter(({surface, lanes, shoulder, isMarked}) =>
      [surface, lanes > 1, shoulder, isMarked].some(Boolean),
    ).length,
  ];
}
const OMITTED_WORDS = [
  'Размещённых объектов',
  'Срезов и вырезов',
  'Ручных правок рощ',
  'Рощ с правилами посадки',
  'Мостов и тоннелей дорог',
  'Дорог с покрытием, полосами и обочинами',
];

/** @returns {[string, number][]} what the archive of the open map leaves out, its regions included when they go along */
function omittedFromGame() {
  const regions = !isRegion() && $('exRegions').checked ? exportedRegions() : [];
  const numbers = [{...active, ...objectLists()}, ...regions].map(omittedOf);
  return OMITTED_WORDS.map((word, k) => [
    word,
    numbers.reduce((sum, row) => sum + row[k], 0),
  ]).filter(([, number]) => number > 0);
}

/** The notice beside the contents of the archive. */
function syncOmittedNotice() {
  const omitted = $('exEngine').checked || $('exGlb').checked ? omittedFromGame() : [];
  setHidden($('exOmitted'), !omitted.length);
  if (!omitted.length) return;
  const rows = omitted.map(([name, number]) => makeElement('li', '', `${tr(name)}: ${number}`));
  const list = makeElement('ul', 'contents');
  list.append(...rows);
  $('exOmitted').replaceChildren(
    makeElement('b', '', 'В игру не попадёт'),
    list,
    makeElement(
      'p',
      '',
      'Игровые файлы этого пока не передают, сцена в игре будет неполной. В файле проекта всё сохранится.',
    ),
  );
}
/** The same in the check of the world. @param {HTMLElement} box */
function reviewOmitted(box) {
  for (const [name, number] of omittedFromGame())
    box.append(makeElement('p', 'hint', `${tr('Не выгружается')} · ${tr(name)}: ${number}`));
}
